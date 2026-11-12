import { randomUUID } from "node:crypto";
import type {
  CreateInvoiceBody,
  InvoiceResponse,
  ReplaceInvoiceItemsBody,
  UpdateInvoiceDraftBody,
  UpdateInvoiceMetadataBody,
} from "@software/contract";
import {
  CreateInvoiceBodySchema,
  InvoiceResponseSchema,
  invoicesContract,
  ReplaceInvoiceItemsBodySchema,
  UpdateInvoiceDraftBodySchema,
  UpdateInvoiceMetadataBodySchema,
} from "@software/contract";
import type {
  DatabaseClient,
  InvoiceDraftFields,
  InvoiceTarget,
} from "@software/db";
import {
  createInvoice,
  replaceInvoiceItems,
  updateInvoiceDraft,
  updateInvoiceMetadata,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import {
  authorizeMerchantWrite,
  requireMerchantActor,
} from "../../middleware/index.js";
import type { InvoiceEncryption } from "./encryption.js";
import { throwInvoiceError } from "./errors.js";
import {
  toInvoiceDraftFields,
  toInvoiceItemInputs,
} from "./input.js";
import { toInvoiceDto } from "./mappers.js";
import { parseInvoiceId } from "./validation.js";

export interface InvoicesWriteServiceOptions {
  db: DatabaseClient;
  encryption: Pick<InvoiceEncryption, "encryptDetails">;
}

export function createInvoicesWriteService({
  db,
  encryption,
}: InvoicesWriteServiceOptions) {
  async function create(
    context: AuthContext | null,
    body: CreateInvoiceBody,
    key: string,
  ): Promise<InvoiceResponse> {
    const access = requireMerchantActor(context);
    const parsed = CreateInvoiceBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid invoice details.",
      );
    }

    const input = parsed.data;
    const route = invoicesContract.create;

    try {
      return await executeIdempotently<InvoiceResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", access.scope.merchant_id)
          .replace(":mode", access.scope.mode),
        body: input,
        responseCode: 201,
        responseSchema: InvoiceResponseSchema,
        authorize: (trx) =>
          authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const target: InvoiceTarget = {
            ...access.scope,
            invoice_id: randomUUID(),
          };

          const fields: InvoiceDraftFields =
            toInvoiceDraftFields(input);

          if (input.billingDetails !== undefined) {
            fields.billing_details_encrypted =
              await encryption.encryptDetails(
                target,
                input.billingDetails,
              );
          }

          const invoice = await createInvoice(trx, {
            ...access.scope,
            actor: access.actor,
            id: target.invoice_id,
            customer_id: input.customerId.toLowerCase(),
            currency: input.currency,
            ...fields,
            ...(input.items === undefined
              ? {}
              : { items: toInvoiceItemInputs(input.items) }),
          });

          return { invoice: toInvoiceDto(invoice) };
        },
      });
    } catch (error) {
      throwInvoiceError(error);
    }
  }

  async function update(
    context: AuthContext | null,
    invoiceId: string,
    body: UpdateInvoiceDraftBody,
    key: string,
  ): Promise<InvoiceResponse> {
    const access = requireMerchantActor(context);
    const target: InvoiceTarget = {
      ...access.scope,
      invoice_id: parseInvoiceId(invoiceId),
    };
    const parsed = UpdateInvoiceDraftBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid invoice draft update.",
      );
    }

    const input = parsed.data;
    const route = invoicesContract.update;

    try {
      return await executeIdempotently<InvoiceResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":invoiceId", target.invoice_id),
        body: input,
        responseCode: 200,
        responseSchema: InvoiceResponseSchema,
        authorize: (trx) =>
          authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const fields: InvoiceDraftFields =
            toInvoiceDraftFields(input);

          if (input.billingDetails !== undefined) {
            fields.billing_details_encrypted =
              await encryption.encryptDetails(
                target,
                input.billingDetails,
              );
          }

          const invoice = await updateInvoiceDraft(trx, {
            ...target,
            actor: access.actor,
            ...fields,
          });

          return { invoice: toInvoiceDto(invoice) };
        },
      });
    } catch (error) {
      throwInvoiceError(error);
    }
  }

  async function updateMetadata(
    context: AuthContext | null,
    invoiceId: string,
    body: UpdateInvoiceMetadataBody,
    key: string,
  ): Promise<InvoiceResponse> {
    const access = requireMerchantActor(context);
    const target: InvoiceTarget = {
      ...access.scope,
      invoice_id: parseInvoiceId(invoiceId),
    };
    const parsed =
      UpdateInvoiceMetadataBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid invoice metadata.",
      );
    }

    const input = parsed.data;
    const route = invoicesContract.updateMetadata;

    try {
      return await executeIdempotently<InvoiceResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":invoiceId", target.invoice_id),
        body: input,
        responseCode: 200,
        responseSchema: InvoiceResponseSchema,
        authorize: (trx) =>
          authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const invoice = await updateInvoiceMetadata(trx, {
            ...target,
            actor: access.actor,
            metadata: input.metadata,
          });

          return { invoice: toInvoiceDto(invoice) };
        },
      });
    } catch (error) {
      throwInvoiceError(error);
    }
  }

  async function replaceItems(
    context: AuthContext | null,
    invoiceId: string,
    body: ReplaceInvoiceItemsBody,
    key: string,
  ): Promise<InvoiceResponse> {
    const access = requireMerchantActor(context);
    const target: InvoiceTarget = {
      ...access.scope,
      invoice_id: parseInvoiceId(invoiceId),
    };
    const parsed =
      ReplaceInvoiceItemsBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid invoice line items.",
      );
    }

    const input = parsed.data;
    const route = invoicesContract.replaceItems;

    try {
      return await executeIdempotently<InvoiceResponse>({
        db,
        scope: access.scope,
        key,
        method: route.method,
        path: route.url
          .replace(":merchantId", target.merchant_id)
          .replace(":mode", target.mode)
          .replace(":invoiceId", target.invoice_id),
        body: input,
        responseCode: 200,
        responseSchema: InvoiceResponseSchema,
        authorize: (trx) =>
          authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const invoice = await replaceInvoiceItems(trx, {
            ...target,
            actor: access.actor,
            items: toInvoiceItemInputs(input.items),
          });

          return { invoice: toInvoiceDto(invoice) };
        },
      });
    } catch (error) {
      throwInvoiceError(error);
    }
  }

  return { create, update, updateMetadata, replaceItems };
}

export type InvoicesWriteService = ReturnType<
  typeof createInvoicesWriteService
>;