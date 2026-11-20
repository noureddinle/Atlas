import {
  type AccountVerificationResponse,
  AccountVerificationResponseSchema,
  accountVerificationsContract,
  type StartAccountVerificationBody,
  StartAccountVerificationBodySchema,
  UuidSchema,
} from "@atlas/contract";
import {
  appendAuditLog,
  createAccountVerificationRequest,
  findAccountById,
  findLatestAccountVerification,
  findPaymentProviderByCode,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { lockMerchantAccess } from "../merchants/access/index.js";
import { requireActor } from "./access.js";
import { toAccountVerificationDto } from "./mappers.js";
import type { VerificationsServiceOptions } from "./types.js";

export type VerificationsWriteServiceOptions = Pick<
  VerificationsServiceOptions,
  "db" | "resolveProvider" | "enqueueDispatch"
>;

export function createVerificationsWriteService({
  db,
  resolveProvider,
  enqueueDispatch,
}: VerificationsWriteServiceOptions) {
  async function start(
    context: AuthContext | null,
    accountId: string,
    body: StartAccountVerificationBody,
    key: string,
  ): Promise<AccountVerificationResponse> {
    const actor = requireActor(context);
    const parsedAccountId = UuidSchema.safeParse(accountId);
    const parsed = StartAccountVerificationBodySchema.safeParse(body);

    if (!parsedAccountId.success || !parsed.success) {
      throw new AppError("validation_error", "Invalid bank verification request.");
    }

    const route = accountVerificationsContract.start;
    const target = {
      merchant_id: actor.merchantId,
      account_id: parsedAccountId.data.toLowerCase(),
    };

    return executeIdempotently<AccountVerificationResponse>({
      db,
      scope: { user_id: actor.userId },
      key,
      method: route.method,
      path: route.url
        .replace(":merchantId", actor.merchantId)
        .replace(":mode", actor.mode)
        .replace(":accountId", target.account_id),
      body: parsed.data,
      responseCode: 201,
      responseSchema: AccountVerificationResponseSchema,

      authorize: async (trx) => {
        await lockMerchantAccess(trx, actor.userId, actor.merchantId, route.config.access.roles);
      },

      execute: async (trx) => {
        const account = await findAccountById(trx, target);

        if (!account) {
          throw new AppError("not_found", "Bank account not found.");
        }

        if (account.disabled_at !== null) {
          throw new AppError("conflict", "A disabled bank account cannot be verified.");
        }

        const routing = await resolveProvider(trx, {
          merchantId: actor.merchantId,
          mode: actor.mode,
        });

        if (!routing || routing.mode !== actor.mode) {
          throw new AppError(
            "service_unavailable",
            "Bank verification is unavailable for this mode.",
          );
        }

        if (!routing.supportedMethods.includes(parsed.data.method)) {
          throw new AppError(
            "validation_error",
            "The selected bank verification method is unavailable.",
          );
        }

        const provider = await findPaymentProviderByCode(trx, routing.paymentProviderCode);

        if (!provider?.active) {
          throw new AppError(
            "service_unavailable",
            "The bank verification provider is unavailable.",
          );
        }

        const scope = {
          ...target,
          payment_provider_id: provider.id,
          mode: actor.mode,
        };

        const latest = await findLatestAccountVerification(trx, scope);

        if (latest?.status === "pending") {
          throw new AppError(
            "conflict",
            "A bank verification is already pending for this provider and mode.",
          );
        }

        const verification = await createAccountVerificationRequest(trx, {
          ...scope,
          method: parsed.data.method,
        });

        if (!verification) {
          throw new AppError(
            "conflict",
            "The bank account or provider configuration is not eligible for verification.",
          );
        }

        await enqueueDispatch(trx, {
          ...scope,
          verification_id: verification.id,
        });

        await appendAuditLog(trx, {
          merchant_id: actor.merchantId,
          actor: { kind: "user", id: actor.userId },
          action: "account_verification.created",
          target: { kind: "account_verification", id: verification.id },
          metadata: { mode: actor.mode },
        });

        return {
          verification: toAccountVerificationDto(verification, provider.code),
        };
      },
    });
  }

  return { start };
}

export type VerificationsWriteService = ReturnType<typeof createVerificationsWriteService>;
