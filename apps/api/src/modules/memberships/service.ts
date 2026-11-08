import {
  type AddMemberBody,
  AddMemberBodySchema,
  type ChangeMemberRoleBody,
  ChangeMemberRoleBodySchema,
  type DeletedResponse,
  DeletedResponseSchema,
  MerchantParamsSchema,
  type MembershipListResponse,
  MembershipParamsSchema,
  type MembershipResponse,
  MembershipResponseSchema,
  membershipsContract,
  type PaginationQuery,
  PaginationQuerySchema,
  type RemoveMemberBody,
  RemoveMemberBodySchema,
  UuidSchema,
} from "@software/contract";
import {
  addMerchantMember,
  appendAuditLog,
  changeMerchantMemberRole,
  type DatabaseClient,
  findMerchantMember,
  findMerchantMemberDetails,
  findUserById,
  listMerchantMembers,
  MembershipConflictError,
  type MembershipDetails,
  removeMerchantMember,
  withTransaction,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import { lockMerchantAccess } from "../merchants/access.js";
import { toMembershipDto } from "./mappers.js";

export interface MembershipsServiceOptions {
  db: DatabaseClient;
}

function parseMerchantId(merchantId: string): string {
  const parsed = MerchantParamsSchema.safeParse({ merchantId });

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid merchant identifier.",
    );
  }

  return parsed.data.merchantId.toLowerCase();
}

function parseMemberIds(merchantId: string, userId: string) {
  const parsed = MembershipParamsSchema.safeParse({
    merchantId,
    userId,
  });

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid membership identifiers.",
    );
  }

  return {
    merchantId: parsed.data.merchantId.toLowerCase(),
    userId: parsed.data.userId.toLowerCase(),
  };
}

async function loadMembership(
  db: DatabaseClient,
  merchantId: string,
  userId: string,
): Promise<MembershipDetails> {
  const member = await findMerchantMemberDetails(
    db,
    merchantId,
    userId,
  );

  if (!member) {
    throw new AppError("not_found", "Member not found.");
  }

  return member;
}

async function membershipCommand<T>(
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof MembershipConflictError) {
      throw new AppError(
        "conflict",
        error.reason === "last_owner"
          ? "The merchant must retain at least one owner."
          : "An owner membership is required.",
      );
    }

    throw error;
  }
}

export function createMembershipsService({
  db,
}: MembershipsServiceOptions) {
  async function list(
    actorId: string,
    merchantId: string,
    query: PaginationQuery,
  ): Promise<MembershipListResponse> {
    const targetId = parseMerchantId(merchantId);
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid pagination parameters.",
      );
    }

    const cursor =
      parsed.data.cursor === undefined
        ? undefined
        : UuidSchema.safeParse(parsed.data.cursor);

    if (cursor && !cursor.success) {
      throw new AppError(
        "validation_error",
        "Invalid membership cursor.",
      );
    }

    return withTransaction(db, async (trx) => {
      await lockMerchantAccess(
        trx,
        actorId,
        targetId,
        membershipsContract.list.config.access.roles,
      );

      if (
        cursor?.success &&
        !(await findMerchantMember(trx, targetId, cursor.data))
      ) {
        throw new AppError(
          "validation_error",
          "The membership cursor is no longer valid. Restart the list.",
        );
      }

      const page = await listMerchantMembers(trx, {
        merchant_id: targetId,
        limit: Number(parsed.data.limit ?? "50"),
        ...(cursor?.success
          ? { after_user_id: cursor.data }
          : {}),
      });

      return {
        items: page.items.map(toMembershipDto),
        nextCursor: page.next_cursor,
      };
    });
  }

  async function get(
    actorId: string,
    merchantId: string,
    userId: string,
  ): Promise<MembershipResponse> {
    const ids = parseMemberIds(merchantId, userId);

    return withTransaction(db, async (trx) => {
      await lockMerchantAccess(
        trx,
        actorId,
        ids.merchantId,
        membershipsContract.get.config.access.roles,
      );

      const member = await loadMembership(
        trx,
        ids.merchantId,
        ids.userId,
      );

      return { membership: toMembershipDto(member) };
    });
  }

  async function add(
    actorId: string,
    merchantId: string,
    body: AddMemberBody,
    key: string,
  ): Promise<MembershipResponse> {
    const targetId = parseMerchantId(merchantId);
    const parsed = AddMemberBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid member details.",
      );
    }

    const input = {
      ...parsed.data,
      userId: parsed.data.userId.toLowerCase(),
    };

    return membershipCommand(() =>
      executeIdempotently<MembershipResponse>({
        db,
        scope: { user_id: actorId },
        key,
        method: membershipsContract.add.method,
        path: membershipsContract.add.url.replace(
          ":merchantId",
          targetId,
        ),
        body: input,
        responseCode: 201,
        responseSchema: MembershipResponseSchema,

        authorize: async (trx) => {
          await lockMerchantAccess(
            trx,
            actorId,
            targetId,
            membershipsContract.add.config.access.roles,
          );
        },

        execute: async (trx) => {
          const user = await findUserById(trx, input.userId);

          if (!user || user.disabled_at !== null) {
            throw new AppError("not_found", "User not found.");
          }

          const member = await addMerchantMember(trx, {
            merchant_id: targetId,
            user_id: input.userId,
            role: input.role,
          });

          if (!member) {
            throw new AppError(
              "conflict",
              "User is already a merchant member.",
            );
          }

          await appendAuditLog(trx, {
            merchant_id: targetId,
            actor: { kind: "user", id: actorId },
            action: "merchant.member_added",
            target: { kind: "merchant", id: targetId },
            metadata: {
              related_user_id: input.userId,
              to_role: member.role,
            },
          });

          return {
            membership: toMembershipDto({
              ...member,
              email: user.email,
              full_name: user.full_name,
              disabled_at: user.disabled_at,
            }),
          };
        },
      }),
    );
  }

  async function changeRole(
    actorId: string,
    merchantId: string,
    userId: string,
    body: ChangeMemberRoleBody,
    key: string,
  ): Promise<MembershipResponse> {
    const ids = parseMemberIds(merchantId, userId);
    const parsed = ChangeMemberRoleBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid member role change.",
      );
    }

    return membershipCommand(() =>
      executeIdempotently<MembershipResponse>({
        db,
        scope: { user_id: actorId },
        key,
        method: membershipsContract.changeRole.method,
        path: membershipsContract.changeRole.url
          .replace(":merchantId", ids.merchantId)
          .replace(":userId", ids.userId),
        body: parsed.data,
        responseCode: 200,
        responseSchema: MembershipResponseSchema,

        authorize: async (trx) => {
          await lockMerchantAccess(
            trx,
            actorId,
            ids.merchantId,
            membershipsContract.changeRole.config.access.roles,
          );
        },

        execute: async (trx) => {
          const before = await loadMembership(
            trx,
            ids.merchantId,
            ids.userId,
          );

          if (before.role !== parsed.data.expectedRole) {
            throw new AppError(
              "conflict",
              "The member role changed. Refresh and try again.",
            );
          }

          const member = await changeMerchantMemberRole(trx, {
            merchant_id: ids.merchantId,
            user_id: ids.userId,
            expected_role: parsed.data.expectedRole,
            role: parsed.data.role,
          });

          if (!member) {
            throw new AppError(
              "conflict",
              "The member role changed. Refresh and try again.",
            );
          }

          if (before.role !== member.role) {
            await appendAuditLog(trx, {
              merchant_id: ids.merchantId,
              actor: { kind: "user", id: actorId },
              action: "merchant.member_role_changed",
              target: {
                kind: "merchant",
                id: ids.merchantId,
              },
              metadata: {
                related_user_id: ids.userId,
                from_role: before.role,
                to_role: member.role,
              },
            });
          }

          return {
            membership: toMembershipDto({
              ...before,
              ...member,
            }),
          };
        },
      }),
    );
  }

  async function remove(
    actorId: string,
    merchantId: string,
    userId: string,
    body: RemoveMemberBody,
    key: string,
  ): Promise<DeletedResponse> {
    const ids = parseMemberIds(merchantId, userId);
    const parsed = RemoveMemberBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid member removal.",
      );
    }

    return membershipCommand(() =>
      executeIdempotently<DeletedResponse>({
        db,
        scope: { user_id: actorId },
        key,
        method: membershipsContract.remove.method,
        path: membershipsContract.remove.url
          .replace(":merchantId", ids.merchantId)
          .replace(":userId", ids.userId),
        body: parsed.data,
        responseCode: 200,
        responseSchema: DeletedResponseSchema,

        authorize: async (trx) => {
          await lockMerchantAccess(
            trx,
            actorId,
            ids.merchantId,
            membershipsContract.remove.config.access.roles,
          );
        },

        execute: async (trx) => {
          const before = await loadMembership(
            trx,
            ids.merchantId,
            ids.userId,
          );

          if (before.role !== parsed.data.expectedRole) {
            throw new AppError(
              "conflict",
              "The member role changed. Refresh and try again.",
            );
          }

          const removed = await removeMerchantMember(trx, {
            merchant_id: ids.merchantId,
            user_id: ids.userId,
            expected_role: parsed.data.expectedRole,
          });

          if (!removed) {
            throw new AppError(
              "conflict",
              "The membership changed. Refresh and try again.",
            );
          }

          await appendAuditLog(trx, {
            merchant_id: ids.merchantId,
            actor: { kind: "user", id: actorId },
            action: "merchant.member_removed",
            target: {
              kind: "merchant",
              id: ids.merchantId,
            },
            metadata: {
              related_user_id: ids.userId,
              from_role: before.role,
            },
          });

          return { deleted: true };
        },
      }),
    );
  }

  return { list, get, add, changeRole, remove };
}

export type MembershipsService =
  ReturnType<typeof createMembershipsService>;