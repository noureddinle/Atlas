import type { InvoiceResponse, MerchantTaxProfile } from "@software/contract";
import { invoicesContract, MerchantTaxProfileSchema } from "@software/contract";
import type { DatabaseClient, InvoiceTarget } from "@software/db";
import {
  finalizeInvoice,
  findMerchantById,
  InvoiceError,
  lockInvoiceContext,
  markInvoiceUncollectible,
  updateInvoiceDraft,
  voidInvoice,
} from "@software/db";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../../middleware/index.js";
import { authorizeMerchantWrite, requireMerchantActor } from "../../middleware/index.js";
import type { InvoiceEncryption } from "./encryption.js";
import { throwInvoiceError } from "./errors.js";
import { toInvoiceDto } from "./mappers.js";
import { InvoiceMutationResponseSchema } from "./responses.js";
import { parseInvoiceId } from "./validation.js";

export interface InvoicesDocumentServiceOptions {
  db: DatabaseClient;
  encryption: Pick<InvoiceEncryption, "encryptDetails" | "decryptDetails">;
}

const documentCommands = {
  finalize: finalizeInvoice,
  void: voidInvoice,
  markUncollectible: markInvoiceUncollectible,
};

type DocumentOperation = keyof typeof documentCommands;

export function createInvoicesDocumentService({ db, encryption }: InvoicesDocumentServiceOptions) {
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
        responseSchema: InvoiceMutationResponseSchema,
        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          let issuerTaxProfile: MerchantTaxProfile | undefined;
          if (operation === "finalize") {
            const current = await lockInvoiceContext(trx, target, true);
            if (current.status === "draft" && current.tax_calculation === "rates") {
              const merchant = await findMerchantById(trx, target.merchant_id);
              if (!merchant) throw new InvoiceError("merchant_not_found");
              if (merchant.vat_status === "unknown") throw new InvoiceError("vat_status_unknown");
              issuerTaxProfile = MerchantTaxProfileSchema.parse({
                identifiantFiscal: merchant.identifiant_fiscal,
                vatStatus: merchant.vat_status,
                vatExemptionReason: merchant.vat_exemption_reason,
                vatExemptionReference: merchant.vat_exemption_reference,
              });
              const details = await encryption.decryptDetails(current);
              if (details === null) throw new InvoiceError("invoice_not_issuable");
              const ciphertext = await encryption.encryptDetails(target, {
                ...details,
                issuer: {
                  ...details.issuer,
                  name: merchant.legal_name,
                  ice: merchant.ice,
                  taxId: merchant.identifiant_fiscal,
                  taxProfile: issuerTaxProfile,
                },
              });
              await updateInvoiceDraft(trx, {
                ...target,
                actor: access.actor,
                billing_details_encrypted: ciphertext,
              });
            }
          }
          const invoice = await documentCommands[operation](trx, {
            ...target,
            actor: access.actor,
            ...(issuerTaxProfile === undefined ? {} : { issuer_tax_profile: issuerTaxProfile }),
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

    void(context: AuthContext | null, invoiceId: string, key: string): Promise<InvoiceResponse> {
      return transition("void", context, invoiceId, key);
    },

    markUncollectible(
      context: AuthContext | null,
      invoiceId: string,
      key: string,
    ): Promise<InvoiceResponse> {
      return transition("markUncollectible", context, invoiceId, key);
    },
  };
}

export type InvoicesDocumentService = ReturnType<typeof createInvoicesDocumentService>;
