import { randomUUID } from "node:crypto";
import {
  type InvoiceBillingDetails,
  type MerchantTaxProfile,
  MerchantTaxProfileSchema,
} from "@atlas/contract";
import {
  allocateInvoiceNumber,
  createSubscriptionInvoice,
  type DatabaseTransaction,
  finalizeInvoice,
  findSubscriptionInvoice,
  type Invoice,
  InvoiceError,
  lockInvoiceContext,
  lockMerchantById,
  lockSubscriptionById,
  type Subscription,
  type UpdateInvoiceDraftInput,
  updateInvoiceDraft,
} from "@atlas/db";
import { appendInvoiceEvent } from "../invoices/index.js";
import { decryptInvoiceBillingDetails, encryptInvoiceBillingDetails } from "./encryption.js";
import { appendSubscriptionStatusEvent } from "./events.js";
import type { SubscriptionsServiceOptions } from "./types.js";

export interface SubscriptionInvoiceIssueResult {
  invoice: Invoice;
  created: boolean;
  issued: boolean;
}

export function createSubscriptionInvoiceIssuer({
  encryption,
  prepareInvoiceDetails,
}: Pick<SubscriptionsServiceOptions, "encryption" | "prepareInvoiceDetails">) {
  if (typeof prepareInvoiceDetails !== "function") {
    throw new Error("Subscription invoice preparation must be configured");
  }

  /** The coordinator owns this transaction and must roll back thrown errors. */
  async function issueCurrentPeriod(
    trx: DatabaseTransaction,
    expected: Subscription,
    signal?: AbortSignal,
  ): Promise<SubscriptionInvoiceIssueResult> {
    signal?.throwIfAborted();

    const scope = {
      merchant_id: expected.merchant_id,
    };

    const merchant = await lockMerchantById(trx, scope.merchant_id);
    if (!merchant) {
      throw new InvoiceError("merchant_not_found");
    }

    const subscription = await lockSubscriptionById(trx, {
      ...scope,
      subscription_id: expected.id,
    });

    if (
      !subscription ||
      !["pending", "active", "past_due"].includes(subscription.status) ||
      subscription.current_period_start.getTime() !== expected.current_period_start.getTime() ||
      subscription.current_period_end.getTime() !== expected.current_period_end.getTime() ||
      subscription.price_id !== expected.price_id ||
      subscription.quantity !== expected.quantity
    ) {
      throw new InvoiceError("subscription_not_billable");
    }

    const existing = await findSubscriptionInvoice(
      trx,
      {
        ...scope,
        subscription_id: subscription.id,
        period_start: subscription.current_period_start,
      },
      { include_void: true },
    );

    if (
      existing &&
      (existing.customer_id !== subscription.customer_id ||
        existing.currency !== subscription.currency ||
        existing.period_end?.getTime() !== subscription.current_period_end.getTime() ||
        existing.subscription_price_id !== subscription.price_id ||
        existing.subscription_quantity !== subscription.quantity)
    ) {
      throw new InvoiceError("subscription_terms_mismatch");
    }

    signal?.throwIfAborted();

    if (existing && existing.status !== "draft") {
      return { invoice: existing, created: false, issued: false };
    }

    const target = {
      ...scope,
      invoice_id: existing?.id ?? randomUUID(),
    };
    const actor = { kind: "system", name: "scheduler" } as const;
    let issuerTaxProfile: MerchantTaxProfile | undefined;

    const applyIssuerTaxProfile = (billingDetails: InvoiceBillingDetails): void => {
      if (merchant.vat_status === "unknown") throw new InvoiceError("vat_status_unknown");
      issuerTaxProfile = MerchantTaxProfileSchema.parse({
        identifiantFiscal: merchant.identifiant_fiscal,
        vatStatus: merchant.vat_status,
        vatExemptionReason: merchant.vat_exemption_reason,
        vatExemptionReference: merchant.vat_exemption_reference,
      });
      billingDetails.issuer = {
        ...billingDetails.issuer,
        name: merchant.legal_name,
        ice: merchant.ice,
        taxId: merchant.identifiant_fiscal,
        taxProfile: issuerTaxProfile,
      };
    };

    if (existing) {
      const draft = await lockInvoiceContext(trx, target, true);
      // Writes into an existing invoice keep that row's encryption version.
      const encryptionTarget = target;
      const changes: Pick<UpdateInvoiceDraftInput, "number" | "billing_details_encrypted"> = {};

      if (draft.number === null) {
        changes.number = await allocateInvoiceNumber(trx, scope);
      }

      if (draft.billing_details_encrypted === null || draft.tax_calculation === "rates") {
        const billingDetails =
          draft.billing_details_encrypted === null
            ? (await prepareInvoiceDetails(trx, subscription, signal)).billingDetails
            : await decryptInvoiceBillingDetails(
                encryption,
                encryptionTarget,
                draft.billing_details_encrypted,
                signal,
              );
        if (draft.tax_calculation === "rates") {
          applyIssuerTaxProfile(billingDetails);
        }
        changes.billing_details_encrypted = await encryptInvoiceBillingDetails(
          encryption,
          encryptionTarget,
          billingDetails,
          signal,
        );
      }

      if (Object.keys(changes).length > 0) {
        signal?.throwIfAborted();
        await updateInvoiceDraft(trx, { ...target, ...changes, actor });
      }
    } else {
      const number = await allocateInvoiceNumber(trx, scope);
      const details = await prepareInvoiceDetails(trx, subscription, signal);
      if (subscription.tax_calculation === "rates") applyIssuerTaxProfile(details.billingDetails);
      const ciphertext = await encryptInvoiceBillingDetails(
        encryption,
        target,
        details.billingDetails,
        signal,
      );

      await createSubscriptionInvoice(trx, {
        ...scope,
        id: target.invoice_id,
        subscription_id: subscription.id,
        expected_period_start: subscription.current_period_start,
        description: details.description,
        number,
        billing_details_encrypted: ciphertext,
        discount_minor: details.discountMinor,
        ...(subscription.tax_calculation === "manual" ? { tax_minor: details.taxMinor } : {}),
        due_at: details.dueAt,
        actor,
      });
    }

    signal?.throwIfAborted();

    const invoice = await finalizeInvoice(trx, {
      ...target,
      actor,
      ...(issuerTaxProfile === undefined ? {} : { issuer_tax_profile: issuerTaxProfile }),
    });

    signal?.throwIfAborted();

    await appendInvoiceEvent(trx, invoice, "invoice.issued");
    if (invoice.status === "paid") {
      await appendInvoiceEvent(trx, invoice, "invoice.paid");
      const updated = await lockSubscriptionById(trx, {
        ...scope,
        subscription_id: subscription.id,
      });
      if (!updated) throw new InvoiceError("subscription_not_billable");
      await appendSubscriptionStatusEvent(trx, updated, subscription.status);
    }

    return { invoice, created: existing === undefined, issued: true };
  }

  return { issueCurrentPeriod };
}
