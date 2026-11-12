import type { InvoiceResponse } from "@software/contract";
import {
  InvoiceResponseSchema,
  invoicesContract,
} from "@software/contract";
import type {
  DatabaseClient,
  InvoiceTarget,
} from "@software/db";
import {
  finalizeInvoice,
  markInvoiceUncollectible,
  voidInvoice,
} from "@software/db";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import {
  authorizeMerchantWrite,
  requireMerchantActor,
} from "../../middleware/index.js";
import { throwInvoiceError } from "./errors.js";
import { toInvoiceDto } from "./mappers.js";
import { parseInvoiceId } from "./validation.js";

export interface InvoicesDocumentServiceOptions {
  db: DatabaseClient;
}

const documentCommands = {
  finalize: finalizeInvoice,
  void: voidInvoice,
  markUncollectible: markInvoiceUncollectible,
};

type DocumentOperation = keyof typeof documentCommands;

export function createInvoicesDocumentService({
  db,
}: InvoicesDocumentServiceOptions) {
  async function transition(
    operation: DocumentOperation,
    context: AuthContext | null,
    invoiceId: string,
    key: string,
  ): Promise<InvoiceResponse> {
    const access = requireMerchantActor(context);
    const target: InvoiceTarget = {
      ...access.scope,
      invoice_id: parseInvoiceId(invoiceId),
    };
    const route = invoicesContract[operation];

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
        body: {},
        responseCode: 200,
        responseSchema: InvoiceResponseSchema,
        authorize: (trx) =>
          authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          const invoice = await documentCommands[operation](trx, {
            ...target,
            actor: access.actor,
          });

          return { invoice: toInvoiceDto(invoice) };
        },
      });
    } catch (error) {
      throwInvoiceError(error);
    }
  }

  return {
    finalize(
      context: AuthContext | null,
      invoiceId: string,
      key: string,
    ): Promise<InvoiceResponse> {
      return transition("finalize", context, invoiceId, key);
    },

    void(
      context: AuthContext | null,
      invoiceId: string,
      key: string,
    ): Promise<InvoiceResponse> {
      return transition("void", context, invoiceId, key);
    },

    markUncollectible(
      context: AuthContext | null,
      invoiceId: string,
      key: string,
    ): Promise<InvoiceResponse> {
      return transition(
        "markUncollectible",
        context,
        invoiceId,
        key,
      );
    },
  };
}

export type InvoicesDocumentService = ReturnType<
  typeof createInvoicesDocumentService
>;