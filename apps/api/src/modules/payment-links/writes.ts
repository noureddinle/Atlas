import {
  type CreatePaymentLinkBody,
  CreatePaymentLinkBodySchema,
  IdempotencyKeySchema,
  type OpenPaymentLinkBody,
  OpenPaymentLinkBodySchema,
  type OpenPaymentLinkResponse,
  OpenPaymentLinkResponseSchema,
  type PaymentLinkResponse,
  PaymentLinkResponseSchema,
  paymentLinksContract,
  type UpdatePaymentLinkBody,
  UpdatePaymentLinkBodySchema,
} from "@software/contract";
import { randomBase62 } from "@software/crypto";
import {
  changePaymentLinkExpiry,
  createPaymentLink,
  type DatabaseClient,
  deactivatePaymentLink,
  PaymentLinkError,
  type PaymentLinkTarget,
  reactivatePaymentLink,
  renamePaymentLink,
  updatePaymentLinkTaxSettings,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { throwTaxRateError, toTaxConfigurationInput } from "../tax-rates/index.js";
import { authorizeWrite, requireAccess } from "./access.js";
import type { PaymentLinkDtoMapper } from "./mappers.js";
import { loadPaymentLink } from "./resources.js";
import { parseLinkId, parseSlug } from "./validation.js";

const MAX_INT64 = 9223372036854775807n;

export interface PaymentLinksWriteServiceOptions {
  db: DatabaseClient;
  toDto: PaymentLinkDtoMapper;

  /**
   * Checkout resolves merchant/pricing from the slug and owns link-scoped
   * public idempotency, capability tokens, and encrypted response replay.
   */
  openCheckout(input: {
    slug: string;
    body: OpenPaymentLinkBody;
    key: string;
  }): Promise<OpenPaymentLinkResponse>;
}

function throwLinkError(error: unknown): never {
  if (error instanceof PaymentLinkError) {
    switch (error.code) {
      case "merchant_not_found":
      case "link_not_found":
        throw new AppError("not_found", "Payment link not found.");

      case "merchant_not_eligible":
        throw new AppError("forbidden", "Merchant cannot manage payment links in this mode.");

      case "link_expired":
        throw new AppError("conflict", "Set a future expiry before reactivating this link.");

      case "expiry_in_past":
        throw new AppError("validation_error", "Expiry must be in the future and within 365 days.");

      case "slug_taken":
        throw new AppError(
          "service_unavailable",
          "Could not create the link. Retry with the same key.",
        );
    }
  }

  throwTaxRateError(error);
}

export function createPaymentLinksWriteService({
  db,
  toDto,
  openCheckout: openCheckoutSession,
}: PaymentLinksWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreatePaymentLinkBody,
    key: string,
  ): Promise<PaymentLinkResponse> {
    const access = requireAccess(context, "create");
    const parsed = CreatePaymentLinkBodySchema.safeParse(body);

    if (
      !parsed.success ||
      (parsed.data.amountMinor !== null &&
        (parsed.data.amountMinor.length > 19 || BigInt(parsed.data.amountMinor) > MAX_INT64))
    ) {
      throw new AppError("validation_error", "Invalid payment link details or amount.");
    }
    const input: CreatePaymentLinkBody = {
      ...parsed.data,
      title: parsed.data.title.trim(),
      ...(parsed.data.expiresAt === undefined
        ? {}
        : {
            expiresAt: new Date(parsed.data.expiresAt).toISOString(),
          }),
    };

    const { scope } = access;
    const route = paymentLinksContract.create;

    try {
      return await executeIdempotently<PaymentLinkResponse>({
        db,
        scope,
        key,
        method: route.method,
        path: route.url.replace(":merchantId", scope.merchant_id).replace(":mode", scope.mode),
        body: input,
        responseCode: 201,
        responseSchema: PaymentLinkResponseSchema,
        authorize: (trx) => authorizeWrite(trx, access, "create"),

        execute: async (trx) => {
          const link = await createPaymentLink(trx, {
            ...scope,
            actor: access.actor,
            slug: randomBase62(32),
            title: input.title,
            amount_minor: input.amountMinor === null ? null : BigInt(input.amountMinor),
            currency: input.currency,
            ...toTaxConfigurationInput(input),
            ...(input.expiresAt === undefined ? {} : { expires_at: new Date(input.expiresAt) }),
          });

          return { paymentLink: toDto(link) };
        },
      });
    } catch (error) {
      throwLinkError(error);
    }
  }

  async function update(
    context: AuthContext | null,
    paymentLinkId: string,
    body: UpdatePaymentLinkBody,
    key: string,
  ): Promise<PaymentLinkResponse> {
    const access = requireAccess(context, "update");

    const target: PaymentLinkTarget = {
      ...access.scope,
      payment_link_id: parseLinkId(paymentLinkId),
    };

    const parsed = UpdatePaymentLinkBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid payment link update.");
    }
    const input: UpdatePaymentLinkBody = {
      ...(parsed.data.taxCalculation === undefined
        ? {}
        : { taxCalculation: parsed.data.taxCalculation }),
      ...(parsed.data.defaultTaxRateId === undefined
        ? {}
        : { defaultTaxRateId: parsed.data.defaultTaxRateId?.toLowerCase() ?? null }),
      ...(parsed.data.title === undefined ? {} : { title: parsed.data.title.trim() }),
      ...(parsed.data.active === undefined ? {} : { active: parsed.data.active }),
      ...(parsed.data.expiresAt === undefined
        ? {}
        : {
            expiresAt:
              parsed.data.expiresAt === null ? null : new Date(parsed.data.expiresAt).toISOString(),
          }),
    };

    if (Object.keys(input).length === 0) {
      throw new AppError("validation_error", "Provide at least one payment link field.");
    }

    const route = paymentLinksContract.update;

    try {
      return await executeIdempotently<PaymentLinkResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":paymentLinkId", target.payment_link_id),
        body: input,
        responseCode: 200,
        responseSchema: PaymentLinkResponseSchema,
        authorize: (trx) => authorizeWrite(trx, access, "update"),

        execute: async (trx) => {
          let link = await loadPaymentLink(trx, target);
          const auditedTarget = {
            ...target,
            actor: access.actor,
          };

          if (input.taxCalculation !== undefined || input.defaultTaxRateId !== undefined) {
            link = await updatePaymentLinkTaxSettings(trx, {
              ...auditedTarget,
              ...toTaxConfigurationInput(input),
            });
          }

          if (input.expiresAt !== undefined) {
            link = await changePaymentLinkExpiry(trx, {
              ...auditedTarget,
              expires_at: input.expiresAt === null ? null : new Date(input.expiresAt),
            });
          }

          if (input.title !== undefined && input.title !== link.title) {
            link = await renamePaymentLink(trx, {
              ...auditedTarget,
              title: input.title,
            });
          }

          if (input.active !== undefined && input.active !== link.active) {
            link = input.active
              ? await reactivatePaymentLink(trx, auditedTarget)
              : await deactivatePaymentLink(trx, auditedTarget);
          }

          return { paymentLink: toDto(link) };
        },
      });
    } catch (error) {
      throwLinkError(error);
    }
  }

  async function openCheckout(
    slug: string,
    body: OpenPaymentLinkBody,
    key: string,
  ): Promise<OpenPaymentLinkResponse> {
    const parsedSlug = parseSlug(slug);
    const parsedBody = OpenPaymentLinkBodySchema.safeParse(body);
    const parsedKey = IdempotencyKeySchema.safeParse(key);

    if (
      !parsedBody.success ||
      !parsedKey.success ||
      (parsedBody.data.amountMinor !== undefined &&
        (parsedBody.data.amountMinor.length > 19 ||
          BigInt(parsedBody.data.amountMinor) > MAX_INT64))
    ) {
      throw new AppError("validation_error", "Invalid checkout request or Idempotency-Key.");
    }

    return OpenPaymentLinkResponseSchema.parse(
      await openCheckoutSession({
        slug: parsedSlug,
        body: parsedBody.data,
        key: parsedKey.data,
      }),
    );
  }

  return { create, update, openCheckout };
}

export type PaymentLinksWriteService = ReturnType<typeof createPaymentLinksWriteService>;
