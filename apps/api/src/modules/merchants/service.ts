import {
  type CreateMerchantBody,
  CreateMerchantBodySchema,
  type MerchantListResponse,
  MerchantParamsSchema,
  type MerchantResponse,
  MerchantResponseSchema,
  merchantsContract,
  type PaginationQuery,
  PaginationQuerySchema,
  type UpdateMerchantDraftBody,
  UpdateMerchantDraftBodySchema,
  type UpdateMerchantProfileBody,
  UpdateMerchantProfileBodySchema,
  UuidSchema,
} from "@software/contract";
import {
  addMerchantMember,
  appendAuditLog,
  createMerchant,
  type DatabaseClient,
  listUserMerchants,
  updateMerchantDraft,
  updateMerchantProfile,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import {
  lockMerchantAccess,
  lockVerifiedUser,
  requireMerchantAccess,
  requireVerifiedUser,
} from "./access.js";
import {
  toCreateMerchantInput,
  toMerchantDraftChanges,
  toMerchantDto,
  toMerchantProfileChanges,
} from "./mappers.js";

export interface MerchantsServiceOptions {
  db: DatabaseClient;
}

function parseMerchantId(value: string): string {
  const parsed = MerchantParamsSchema.safeParse({
    merchantId: value,
  });

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid merchant identifier.",
    );
  }

  return parsed.data.merchantId.toLowerCase();
}

function requireChanges(changes: object): void {
  if (Object.keys(changes).length === 0) {
    throw new AppError(
      "validation_error",
      "Provide at least one field.",
    );
  }
}

export function createMerchantsService({
  db,
}: MerchantsServiceOptions) {
  async function create(
    userId: string,
    body: CreateMerchantBody,
    key: string,
  ): Promise<MerchantResponse> {
    const parsed = CreateMerchantBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid merchant details.",
      );
    }

    return executeIdempotently<MerchantResponse>({
      db,
      scope: { user_id: userId },
      key,
      method: merchantsContract.create.method,
      path: merchantsContract.create.url,
      body: parsed.data,
      responseCode: 201,
      responseSchema: MerchantResponseSchema,

      authorize: async (trx) => {
        await lockVerifiedUser(trx, userId);
      },

      execute: async (trx) => {
        const merchant = await createMerchant(
          trx,
          toCreateMerchantInput(parsed.data),
        );

        const owner = await addMerchantMember(trx, {
          merchant_id: merchant.id,
          user_id: userId,
          role: "owner",
        });

        if (!owner) {
          throw new Error(
            "The new merchant owner could not be created",
          );
        }

        await appendAuditLog(trx, {
          merchant_id: merchant.id,
          actor: { kind: "user", id: userId },
          action: "merchant.created",
          target: { kind: "merchant", id: merchant.id },
        });

        await appendAuditLog(trx, {
          merchant_id: merchant.id,
          actor: { kind: "user", id: userId },
          action: "merchant.member_added",
          target: { kind: "merchant", id: merchant.id },
          metadata: {
            related_user_id: userId,
            to_role: "owner",
          },
        });

        return { merchant: toMerchantDto(merchant) };
      },
    });
  }

  async function list(
    userId: string,
    query: PaginationQuery,
  ): Promise<MerchantListResponse> {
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
        "Invalid merchant cursor.",
      );
    }

    await requireVerifiedUser(db, userId);

    const page = await listUserMerchants(db, {
      user_id: userId,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor?.success
        ? { after_merchant_id: cursor.data }
        : {}),
    });

    return {
      items: page.items.map((merchant) => ({
        merchant: toMerchantDto(merchant),
        role: merchant.membership_role,
      })),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    userId: string,
    merchantId: string,
  ): Promise<MerchantResponse> {
    const merchant = await requireMerchantAccess(
      db,
      userId,
      parseMerchantId(merchantId),
      merchantsContract.get.config.access.roles,
    );

    return { merchant: toMerchantDto(merchant) };
  }

  async function updateProfile(
    userId: string,
    merchantId: string,
    body: UpdateMerchantProfileBody,
    key: string,
  ): Promise<MerchantResponse> {
    const targetId = parseMerchantId(merchantId);
    const parsed = UpdateMerchantProfileBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid merchant profile update.",
      );
    }

    const changes = toMerchantProfileChanges(parsed.data);
    requireChanges(changes);

    return executeIdempotently<MerchantResponse>({
      db,
      scope: { user_id: userId },
      key,
      method: merchantsContract.updateProfile.method,
      path: merchantsContract.updateProfile.url.replace(
        ":merchantId",
        targetId,
      ),
      body: parsed.data,
      responseCode: 200,
      responseSchema: MerchantResponseSchema,

      authorize: async (trx) => {
        await lockMerchantAccess(
          trx,
          userId,
          targetId,
          merchantsContract.updateProfile.config.access.roles,
        );
      },

      execute: async (trx) => {
        const merchant = await updateMerchantProfile(
          trx,
          targetId,
          changes,
        );

        if (!merchant) {
          throw new Error(
            "The locked merchant could not be updated",
          );
        }

        await appendAuditLog(trx, {
          merchant_id: targetId,
          actor: { kind: "user", id: userId },
          action: "merchant.updated",
          target: { kind: "merchant", id: targetId },
        });

        return { merchant: toMerchantDto(merchant) };
      },
    });
  }

  async function updateDraft(
    userId: string,
    merchantId: string,
    body: UpdateMerchantDraftBody,
    key: string,
  ): Promise<MerchantResponse> {
    const targetId = parseMerchantId(merchantId);
    const parsed = UpdateMerchantDraftBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid merchant draft update.",
      );
    }

    const changes = toMerchantDraftChanges(parsed.data);
    requireChanges(changes);

    return executeIdempotently<MerchantResponse>({
      db,
      scope: { user_id: userId },
      key,
      method: merchantsContract.updateDraft.method,
      path: merchantsContract.updateDraft.url.replace(
        ":merchantId",
        targetId,
      ),
      body: parsed.data,
      responseCode: 200,
      responseSchema: MerchantResponseSchema,

      authorize: async (trx) => {
        await lockMerchantAccess(
          trx,
          userId,
          targetId,
          merchantsContract.updateDraft.config.access.roles,
        );
      },

      execute: async (trx) => {
        const merchant = await updateMerchantDraft(
          trx,
          targetId,
          changes,
        );

        if (!merchant) {
          throw new AppError(
            "conflict",
            "Legal identity can only be changed while the merchant is a draft.",
          );
        }

        await appendAuditLog(trx, {
          merchant_id: targetId,
          actor: { kind: "user", id: userId },
          action: "merchant.updated",
          target: { kind: "merchant", id: targetId },
        });

        return { merchant: toMerchantDto(merchant) };
      },
    });
  }

  return { create, list, get, updateProfile, updateDraft };
}

export type MerchantsService =
  ReturnType<typeof createMerchantsService>;