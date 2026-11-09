import {
  type CreatePaymentLinkBody,
  CreatePaymentLinkBodySchema,
  HttpsUrlSchema,
  IdempotencyKeySchema,
  MerchantModeParamsSchema,
  type OpenPaymentLinkBody,
  OpenPaymentLinkBodySchema,
  type OpenPaymentLinkResponse,
  OpenPaymentLinkResponseSchema,
  type PaginationQuery,
  PaginationQuerySchema,
  type PaymentLinkListResponse,
  type PaymentLinkResponse,
  PaymentLinkResponseSchema,
  PaymentLinkSlugSchema,
  paymentLinksContract,
  type PublicPaymentLinkResponse,
  type UpdatePaymentLinkBody,
  UpdatePaymentLinkBodySchema,
  UuidSchema,
} from "@software/contract";
import { randomBase62 } from "@software/crypto";
import {
  type AuditActor,
  changePaymentLinkExpiry,
  createPaymentLink,
  type DatabaseClient,
  type DatabaseTransaction,
  deactivatePaymentLink,
  findPaymentLinkById,
  findPublicPaymentLinkBySlug,
  listMerchantPaymentLinks,
  lockActiveApiKeyByHash,
  type PaymentLink,
  PaymentLinkError,
  type PaymentLinkScope,
  type PaymentLinkTarget,
  reactivatePaymentLink,
  renamePaymentLink,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { lockMerchantAccess } from "../merchants/access.js";
import {
  toPaymentLinkDto,
  toPublicPaymentLinkDto,
} from "./mappers.js";

const MAX_INT64 = 9223372036854775807n;

type MerchantOperation = "create" | "list" | "get" | "update";

export interface PaymentLinksServiceOptions {
  db: DatabaseClient;

  /** Configured public page prefix, for example https://pay.example.ma/l/. */
  publicPaymentLinkBaseUrl: string;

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

function requireAccess(
  context: AuthContext | null,
  operation: MerchantOperation,
) {
  if (!context) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  const { principal, merchant } = context;
  const policy = paymentLinksContract[operation].config.access;

  if (!merchant || principal.kind === "checkout_token") {
    throw new AppError("forbidden", "Merchant access is required.");
  }

  const parsed = MerchantModeParamsSchema.safeParse({
    merchantId: merchant.merchantId,
    mode: merchant.mode,
  });

  if (!parsed.success) {
    throw new AppError(
      "forbidden",
      "Merchant and mode access is required.",
    );
  }

  const scope: PaymentLinkScope = {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
  };

  if (principal.kind === "session") {
    if (!policy.roles.some((role) => role === merchant.role)) {
      throw new AppError(
        "forbidden",
        "Your merchant role does not permit this operation.",
      );
    }
  } else if (
    principal.apiKey.merchant_id !== scope.merchant_id ||
    principal.apiKey.mode !== scope.mode ||
    !principal.apiKey.permissions.includes(policy.apiKeyPermission)
  ) {
    throw new AppError(
      "forbidden",
      "The API key does not permit this operation.",
    );
  }

  const actor: AuditActor =
    principal.kind === "session"
      ? { kind: "user", id: principal.user.id }
      : { kind: "api_key", id: principal.apiKey.id };

  return { scope, principal, actor };
}

async function authorizeWrite(
  trx: DatabaseTransaction,
  access: ReturnType<typeof requireAccess>,
  operation: "create" | "update",
): Promise<void> {
  const policy = paymentLinksContract[operation].config.access;
  const { scope, principal } = access;

  if (principal.kind === "session") {
    await lockMerchantAccess(
      trx,
      principal.user.id,
      scope.merchant_id,
      policy.roles,
    );
    return;
  }

  const key = await lockActiveApiKeyByHash(trx, {
    key_hash: principal.keyHash,
    mode: scope.mode,
    required_permission: policy.apiKeyPermission,
  });

  if (
    !key ||
    key.id !== principal.apiKey.id ||
    key.merchant_id !== scope.merchant_id
  ) {
    throw new AppError("unauthorized", "Authentication failed.");
  }
}

function parseLinkId(value: string): string {
  const parsed = UuidSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid payment link identifier.",
    );
  }

  return parsed.data.toLowerCase();
}

function parseSlug(value: string): string {
  const parsed = PaymentLinkSlugSchema.safeParse(value);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid payment link slug.",
    );
  }

  return parsed.data;
}

function throwLinkError(error: unknown): never {
  if (error instanceof PaymentLinkError) {
    switch (error.code) {
      case "merchant_not_found":
      case "link_not_found":
        throw new AppError("not_found", "Payment link not found.");

      case "merchant_not_eligible":
        throw new AppError(
          "forbidden",
          "Merchant cannot manage payment links in this mode.",
        );

      case "link_expired":
        throw new AppError(
          "conflict",
          "Set a future expiry before reactivating this link.",
        );

      case "expiry_in_past":
        throw new AppError(
          "validation_error",
          "Expiry must be in the future and within 365 days.",
        );

      case "slug_taken":
        throw new AppError(
          "service_unavailable",
          "Could not create the link. Retry with the same key.",
        );
    }
  }

  throw error;
}

export function createPaymentLinksService({
  db,
  publicPaymentLinkBaseUrl,
  openCheckout: openCheckoutSession,
}: PaymentLinksServiceOptions) {
  const configuredUrl = HttpsUrlSchema.safeParse(
    publicPaymentLinkBaseUrl,
  );

  if (!configuredUrl.success) {
    throw new Error("Invalid public payment link base URL");
  }

  const baseUrl = new URL(configuredUrl.data);

  if (baseUrl.search || baseUrl.hash) {
    throw new Error(
      "Public payment link base URL must not contain a query or fragment",
    );
  }

  baseUrl.pathname = `${baseUrl.pathname.replace(/\/+$/, "")}/`;

  function toDto(link: PaymentLink) {
    const url = new URL(
      encodeURIComponent(link.slug),
      baseUrl,
    ).href;

    return toPaymentLinkDto(link, url);
  }

  async function loadLink(
    target: PaymentLinkTarget,
    client = db,
  ): Promise<PaymentLink> {
    const link = await findPaymentLinkById(client, target);

    if (!link) {
      throw new AppError("not_found", "Payment link not found.");
    }

    return link;
  }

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
        (parsed.data.amountMinor.length > 19 ||
          BigInt(parsed.data.amountMinor) > MAX_INT64))
    ) {
      throw new AppError(
        "validation_error",
        "Invalid payment link details or amount.",
      );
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
        path: route.url
          .replace(":merchantId", scope.merchant_id)
          .replace(":mode", scope.mode),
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
            amount_minor:
              input.amountMinor === null
                ? null
                : BigInt(input.amountMinor),
            currency: input.currency,
            ...(input.expiresAt === undefined
              ? {}
              : { expires_at: new Date(input.expiresAt) }),
          });

          return { paymentLink: toDto(link) };
        },
      });
    } catch (error) {
      throwLinkError(error);
    }
  }

  async function list(
    context: AuthContext | null,
    query: PaginationQuery,
  ): Promise<PaymentLinkListResponse> {
    const { scope } = requireAccess(context, "list");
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
        : parseLinkId(parsed.data.cursor);

    if (
      cursor !== undefined &&
      !(await findPaymentLinkById(db, {
        ...scope,
        payment_link_id: cursor,
      }))
    ) {
      throw new AppError(
        "validation_error",
        "Invalid payment link cursor.",
      );
    }

    const page = await listMerchantPaymentLinks(db, {
      ...scope,
      include_inactive: true,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined
        ? {}
        : { after_payment_link_id: cursor }),
    });

    return {
      items: page.items.map(toDto),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    paymentLinkId: string,
  ): Promise<PaymentLinkResponse> {
    const { scope } = requireAccess(context, "get");

    const link = await loadLink({
      ...scope,
      payment_link_id: parseLinkId(paymentLinkId),
    });

    return { paymentLink: toDto(link) };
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
      throw new AppError(
        "validation_error",
        "Invalid payment link update.",
      );
    }

    const input: UpdatePaymentLinkBody = {
      ...(parsed.data.title === undefined
        ? {}
        : { title: parsed.data.title.trim() }),
      ...(parsed.data.active === undefined
        ? {}
        : { active: parsed.data.active }),
      ...(parsed.data.expiresAt === undefined
        ? {}
        : {
            expiresAt:
              parsed.data.expiresAt === null
                ? null
                : new Date(parsed.data.expiresAt).toISOString(),
          }),
    };

    if (Object.keys(input).length === 0) {
      throw new AppError(
        "validation_error",
        "Provide at least one payment link field.",
      );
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
          let link = await loadLink(target, trx);
          const auditedTarget = {
            ...target,
            actor: access.actor,
          };

          if (input.expiresAt !== undefined) {
            link = await changePaymentLinkExpiry(trx, {
              ...auditedTarget,
              expires_at:
                input.expiresAt === null
                  ? null
                  : new Date(input.expiresAt),
            });
          }

          if (
            input.title !== undefined &&
            input.title !== link.title
          ) {
            link = await renamePaymentLink(trx, {
              ...auditedTarget,
              title: input.title,
            });
          }

          if (
            input.active !== undefined &&
            input.active !== link.active
          ) {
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

  async function publicGet(
    slug: string,
  ): Promise<PublicPaymentLinkResponse> {
    const link = await findPublicPaymentLinkBySlug(
      db,
      parseSlug(slug),
    );

    if (!link) {
      throw new AppError("not_found", "Payment link not found.");
    }

    return {
      paymentLink: toPublicPaymentLinkDto(link),
    };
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
      throw new AppError(
        "validation_error",
        "Invalid checkout request or Idempotency-Key.",
      );
    }

    return OpenPaymentLinkResponseSchema.parse(
      await openCheckoutSession({
        slug: parsedSlug,
        body: parsedBody.data,
        key: parsedKey.data,
      }),
    );
  }

  return { create, list, get, update, publicGet, openCheckout };
}

export type PaymentLinksService = ReturnType<
  typeof createPaymentLinksService
>;