import type { InvoiceResponse, MerchantTaxProfile } from "@atlas/contract";
import { invoicesContract, MerchantTaxProfileSchema } from "@atlas/contract";
import type { DatabaseClient, DatabaseTransaction, InvoiceTarget } from "@atlas/db";
import {
  finalizeInvoice,
  findMerchantById,
  InvoiceError,
  lockInvoiceContext,
  lockSubscriptionById,
  markInvoiceUncollectible,
  type Subscription,
  updateInvoiceDraft,
  voidInvoice,
} from "@atlas/db";
import { executeIdempotently } from "../../idempotency/index.js";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeMerchantWrite, requireMerchantActor } from "../merchants/access/index.js";
import { appendSubscriptionStatusEvent, toSubscriptionDto } from "../subscriptions/index.js";
import type { InvoiceEncryption } from "./encryption.js";
import { throwInvoiceError } from "./errors.js";
import { appendInvoiceEvent } from "./events.js";
import { toInvoiceDto } from "./mappers.js";
import { InvoiceMutationResponseSchema } from "./responses.js";
import { parseInvoiceId } from "./validation.js";

export interface InvoicesDocumentServiceOptions {
  db: DatabaseClient;
  encryption: Pick<InvoiceEncryption, "encryptDetails" | "decryptDetails">;
  enqueuePublication(trx: DatabaseTransaction): Promise<void>;
}

const documentCommands = {
  finalize: finalizeInvoice,
  void: voidInvoice,
  markUncollectible: markInvoiceUncollectible,
};

type DocumentOperation = keyof typeof documentCommands;

export function createInvoicesDocumentService({
  db,
  encryption,
  enqueuePublication,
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
          .replace(":invoiceId", target.invoice_id),
        body: {},
        responseCode: 200,
        responseSchema: InvoiceMutationResponseSchema,
        authorize: (trx) => authorizeMerchantWrite(trx, access, route.config.access),

        execute: async (trx) => {
          let wasDraft = false;
          let subscriptionBefore: Subscription | undefined;
          let issuerTaxProfile: MerchantTaxProfile | undefined;

          if (operation === "finalize") {
            const current = await lockInvoiceContext(trx, target, true);
            wasDraft = current.status === "draft";
            if (current.subscription_id !== null) {
              subscriptionBefore = await lockSubscriptionById(trx, {
                ...target,
                subscription_id: current.subscription_id,
              });
              if (!subscriptionBefore) throw new InvoiceError("subscription_not_billable");
            }

            if (wasDraft && current.tax_calculation === "rates") {
              const merchant = await findMerchantById(trx, target.merchant_id);
              if (!merchant) throw new InvoiceError("merchant_not_found");
              if (merchant.vat_status === "unknown") {
                throw new InvoiceError("vat_status_unknown");
              }

              issuerTaxProfile = MerchantTaxProfileSchema.parse({
                identifiantFiscal: merchant.identifiant_fiscal,
                vatStatus: merchant.vat_status,
                vatExemptionReason: merchant.vat_exemption_reason,
                vatExemptionReference: merchant.vat_exemption_reference,
              });

              const details = await encryption.decryptDetails(current);
              if (details === null) {
                throw new InvoiceError("invoice_not_issuable");
              }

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

          const dto = toInvoiceDto(invoice);
          let eventsCreated = false;

          if (wasDraft) {
            eventsCreated = true;
            await appendInvoiceEvent(trx, dto, "invoice.issued");

            if (dto.status === "paid") {
              await appendInvoiceEvent(trx, dto, "invoice.paid");
            }
          }

          if (subscriptionBefore) {
            const subscription = await lockSubscriptionById(trx, {
              ...target,
              subscription_id: subscriptionBefore.id,
            });
            if (!subscription) throw new InvoiceError("subscription_not_billable");
            if (
              await appendSubscriptionStatusEvent(
                trx,
                toSubscriptionDto(subscription),
                subscriptionBefore.status,
              )
            ) {
              eventsCreated = true;
            }
          }
          if (eventsCreated) await enqueuePublication(trx);

          return { invoice: dto };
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
