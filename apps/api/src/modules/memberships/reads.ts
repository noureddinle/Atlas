import {
  type MembershipListResponse,
  type MembershipResponse,
  membershipsContract,
  type PaginationQuery,
  PaginationQuerySchema,
  UuidSchema,
} from "@software/contract";
import {
  type DatabaseClient,
  findMerchantMember,
  listMerchantMembers,
  withTransaction,
} from "@software/db";
import { AppError } from "@software/shared";
import { lockMerchantAccess } from "../../middleware/index.js";
import { toMembershipDto } from "./mappers.js";
import { loadMembership } from "./resources.js";
import { parseMemberIds, parseMerchantId } from "./validation.js";

export interface MembershipsReadServiceOptions {
  db: DatabaseClient;
}

export function createMembershipsReadService({ db }: MembershipsReadServiceOptions) {
  async function list(
    actorId: string,
    merchantId: string,
    query: PaginationQuery,
  ): Promise<MembershipListResponse> {
    const targetId = parseMerchantId(merchantId);
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid pagination parameters.");
    }

    const cursor =
      parsed.data.cursor === undefined ? undefined : UuidSchema.safeParse(parsed.data.cursor);

    if (cursor && !cursor.success) {
      throw new AppError("validation_error", "Invalid membership cursor.");
    }

    return withTransaction(db, async (trx) => {
      await lockMerchantAccess(
        trx,
        actorId,
        targetId,
        membershipsContract.list.config.access.roles,
      );

      if (cursor?.success && !(await findMerchantMember(trx, targetId, cursor.data))) {
        throw new AppError(
          "validation_error",
          "The membership cursor is no longer valid. Restart the list.",
        );
      }

      const page = await listMerchantMembers(trx, {
        merchant_id: targetId,
        limit: Number(parsed.data.limit ?? "50"),
        ...(cursor?.success ? { after_user_id: cursor.data } : {}),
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

      const member = await loadMembership(trx, ids.merchantId, ids.userId);

      return { membership: toMembershipDto(member) };
    });
  }

  return { list, get };
}

export type MembershipsReadService = ReturnType<typeof createMembershipsReadService>;
