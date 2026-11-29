import {
  type RecipientVerificationResponse,
  RecipientVerificationResponseSchema,
  recipientVerificationsContract,
  type StartRecipientVerificationBody,
  StartRecipientVerificationBodySchema,
  UuidSchema,
} from "@atlas/contract";
import {
  appendAuditLog,
  createRecipientVerificationRequest,
  findLatestRecipientVerification,
  findPaymentProviderByCode,
  findRecipientById,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { lockMerchantAccess } from "../merchants/access/index.js";
import { requireActor } from "./access.js";
import { toRecipientVerificationDto } from "./mappers.js";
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
    recipientId: string,
    body: StartRecipientVerificationBody,
    key: string,
  ): Promise<RecipientVerificationResponse> {
    const actor = requireActor(context);
    const parsedRecipientId = UuidSchema.safeParse(recipientId);
    const parsed = StartRecipientVerificationBodySchema.safeParse(body);

    if (!parsedRecipientId.success || !parsed.success) {
      throw new AppError("validation_error", "Invalid bank verification request.");
    }

    const route = recipientVerificationsContract.start;
    const target = {
      merchant_id: actor.merchantId,
      recipient_id: parsedRecipientId.data.toLowerCase(),
    };

    return executeIdempotently<RecipientVerificationResponse>({
      db,
      scope: { user_id: actor.userId },
      key,
      method: route.method,
      path: route.url
        .replace(":merchantId", actor.merchantId)
        .replace(":recipientId", target.recipient_id),
      body: parsed.data,
      responseCode: 201,
      responseSchema: RecipientVerificationResponseSchema,

      authorize: async (trx) => {
        await lockMerchantAccess(trx, actor.userId, actor.merchantId, route.config.access.roles);
      },

      execute: async (trx) => {
        // Ownership verification is informational; it never activates a recipient.
        const recipient = await findRecipientById(trx, {
          merchant_id: target.merchant_id,
          recipient_id: target.recipient_id,
        });

        if (!recipient) {
          throw new AppError("not_found", "Recipient not found.");
        }

        if (recipient.recipient_status === "disabled") {
          throw new AppError("conflict", "A disabled recipient cannot be verified.");
        }

        const routing = await resolveProvider(trx, { merchantId: actor.merchantId });

        if (!routing) {
          throw new AppError("service_unavailable", "Bank verification is unavailable.");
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
        };

        const latest = await findLatestRecipientVerification(trx, scope);

        if (latest?.status === "pending") {
          throw new AppError(
            "conflict",
            "A bank verification is already pending for this provider.",
          );
        }

        const verification = await createRecipientVerificationRequest(trx, {
          ...scope,
          method: parsed.data.method,
        });

        if (!verification) {
          throw new AppError(
            "conflict",
            "The recipient or provider configuration is not eligible for verification.",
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
        });

        return {
          verification: toRecipientVerificationDto(verification, provider.code),
        };
      },
    });
  }

  return { start };
}

export type VerificationsWriteService = ReturnType<typeof createVerificationsWriteService>;
