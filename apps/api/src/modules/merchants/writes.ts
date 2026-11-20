import {
  type CreateMerchantBody,
  CreateMerchantBodySchema,
  type MerchantResponse,
  type MerchantTaxSettingsResponse,
  MerchantTaxSettingsResponseSchema,
  merchantsContract,
  type UpdateMerchantDraftBody,
  UpdateMerchantDraftBodySchema,
  type UpdateMerchantProfileBody,
  UpdateMerchantProfileBodySchema,
  type UpdateMerchantTaxSettingsBody,
  UpdateMerchantTaxSettingsBodySchema,
} from "@atlas/contract";
import {
  addMerchantMember,
  appendAuditLog,
  createMerchant,
  type DatabaseClient,
  updateMerchantDraft,
  updateMerchantProfile,
  updateMerchantTaxSettings,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import { type AuthContext, lockVerifiedUser } from "../auth/identity/index.js";
import { throwTaxRateError } from "../tax-rates/index.js";
import {
  authorizeMerchantWrite,
  lockMerchantAccess,
  requireMerchantActor,
} from "./access/index.js";
import {
  toCreateMerchantInput,
  toMerchantDraftChanges,
  toMerchantDto,
  toMerchantProfileChanges,
  toMerchantTaxSettingsDto,
} from "./mappers.js";
import { MerchantMutationResponseSchema } from "./responses.js";
import { parseMerchantId, requireChanges } from "./validation.js";

export interface MerchantsWriteServiceOptions {
  db: DatabaseClient;
}

export function createMerchantsWriteService({ db }: MerchantsWriteServiceOptions) {
  async function create(
    userId: string,
    body: CreateMerchantBody,
    key: string,
  ): Promise<MerchantResponse> {
    const parsed = CreateMerchantBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid merchant details.");
    }

    return executeIdempotently<MerchantResponse>({
      db,
      scope: { user_id: userId },
      key,
      method: merchantsContract.create.method,
      path: merchantsContract.create.url,
      body: parsed.data,
      responseCode: 201,
      responseSchema: MerchantMutationResponseSchema,

      authorize: async (trx) => {
        await lockVerifiedUser(trx, userId);
      },

      execute: async (trx) => {
        const merchant = await createMerchant(trx, toCreateMerchantInput(parsed.data));

        const owner = await addMerchantMember(trx, {
          merchant_id: merchant.id,
          user_id: userId,
          role: "owner",
        });

        if (!owner) {
          throw new Error("The new merchant owner could not be created");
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

  async function updateProfile(
    userId: string,
    merchantId: string,
    body: UpdateMerchantProfileBody,
    key: string,
  ): Promise<MerchantResponse> {
    const targetId = parseMerchantId(merchantId);
    const parsed = UpdateMerchantProfileBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid merchant profile update.");
    }

    const changes = toMerchantProfileChanges(parsed.data);
    requireChanges(changes);

    return executeIdempotently<MerchantResponse>({
      db,
      scope: { user_id: userId },
      key,
      method: merchantsContract.updateProfile.method,
      path: merchantsContract.updateProfile.url.replace(":merchantId", targetId),
      body: parsed.data,
      responseCode: 200,
      responseSchema: MerchantMutationResponseSchema,

      authorize: async (trx) => {
        await lockMerchantAccess(
          trx,
          userId,
          targetId,
          merchantsContract.updateProfile.config.access.roles,
        );
      },

      execute: async (trx) => {
        const merchant = await updateMerchantProfile(trx, targetId, changes);

        if (!merchant) {
          throw new Error("The locked merchant could not be updated");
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
      throw new AppError("validation_error", "Invalid merchant draft update.");
    }

    const changes = toMerchantDraftChanges(parsed.data);
    requireChanges(changes);

    return executeIdempotently<MerchantResponse>({
      db,
      scope: { user_id: userId },
      key,
      method: merchantsContract.updateDraft.method,
      path: merchantsContract.updateDraft.url.replace(":merchantId", targetId),
      body: parsed.data,
      responseCode: 200,
      responseSchema: MerchantMutationResponseSchema,

      authorize: async (trx) => {
        await lockMerchantAccess(
          trx,
          userId,
          targetId,
          merchantsContract.updateDraft.config.access.roles,
        );
      },

      execute: async (trx) => {
        const merchant = await updateMerchantDraft(trx, targetId, changes);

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

  async function updateTaxSettings(
    context: AuthContext | null,
    body: UpdateMerchantTaxSettingsBody,
    key: string,
  ): Promise<MerchantTaxSettingsResponse> {
    const access = requireMerchantActor(context);
    const parsed = UpdateMerchantTaxSettingsBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid merchant tax settings.");
    }

    const input = parsed.data;
    const route = merchantsContract.updateTaxSettings;

    try {
      return await executeIdempotently<MerchantTaxSettingsResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", access.scope.merchant_id)
          .replace(":mode", access.scope.mode),
        body: input,
        responseCode: 200,
        responseSchema: MerchantTaxSettingsResponseSchema,

        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const settings = await updateMerchantTaxSettings(trx, {
            ...access.scope,
            default_tax_rate_id: input.defaultTaxRateId,
          });

          await appendAuditLog(trx, {
            merchant_id: settings.merchant_id,
            actor: access.actor,
            action: "merchant.updated",
            target: {
              kind: "merchant",
              id: settings.merchant_id,
            },
            metadata: {
              mode: settings.mode,
            },
          });

          return {
            taxSettings: toMerchantTaxSettingsDto(settings),
          };
        },
      });
    } catch (error) {
      throwTaxRateError(error);
    }
  }

  return {
    create,
    updateProfile,
    updateDraft,
    updateTaxSettings,
  };
}

export type MerchantsWriteService = ReturnType<typeof createMerchantsWriteService>;
