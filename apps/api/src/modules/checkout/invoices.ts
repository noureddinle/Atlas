import { randomUUID } from "node:crypto";
import {
  InvoiceBillingDetailsSchema,
  type MerchantTaxProfile,
  MerchantTaxProfileSchema,
} from "@atlas/contract";
import {
  allocateInvoiceNumber,
  createSubscriptionInvoice,
  type DatabaseTransaction,
  finalizeInvoice,
  findCustomerPrivateById,
  type Invoice,
  lockMerchantById,
  lockSubscriptionById,
  type Subscription,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import { createCustomerEncryption } from "../customers/index.js";
import { createInvoiceEncryption } from "../invoices/encryption.js";
import { appendInvoiceEvent, toInvoiceDto } from "../invoices/index.js";
import type { MerchantActor } from "../merchants/access/index.js";
import { appendSubscriptionStatusEvent, toSubscriptionDto } from "../subscriptions/index.js";
import type { CheckoutServiceOptions } from "./service.js";

export function createCheckoutInvoiceIssuer({
  crypto,
  enqueuePublication,
}: Pick<CheckoutServiceOptions, "crypto" | "enqueuePublication">) {
  const customerEncryption = createCustomerEncryption({
    encryptor: crypto.fieldEncryptor,
    indexer: crypto.blindIndexer,
  });

  const invoiceEncryption = createInvoiceEncryption({
    encryptor: crypto.fieldEncryptor,
  });

  return async function issueCheckoutSubscriptionInvoice(
    trx: DatabaseTransaction,
    access: Pick<MerchantActor, "scope" | "actor">,
    subscription: Subscription,
    description: string,
  ): Promise<Invoice> {
    if (
      subscription.merchant_id !== access.scope.merchant_id ||
      subscription.status !== "pending"
    ) {
      throw new AppError("conflict", "Subscription is unavailable for checkout.");
    }

    const merchant = await lockMerchantById(trx, access.scope.merchant_id);
    if (!merchant) {
      throw new AppError("not_found", "Merchant not found.");
    }

    const customer = await findCustomerPrivateById(trx, {
      ...access.scope,
      customer_id: subscription.customer_id,
    });

    if (!customer || customer.anonymized_at !== null) {
      throw new AppError("conflict", "Customer is unavailable for checkout.");
    }

    let issuerTaxProfile: MerchantTaxProfile | undefined;

    if (subscription.tax_calculation === "rates") {
      const profile = MerchantTaxProfileSchema.safeParse({
        identifiantFiscal: merchant.identifiant_fiscal,
        vatStatus: merchant.vat_status,
        vatExemptionReason: merchant.vat_exemption_reason,
        vatExemptionReference: merchant.vat_exemption_reference,
      });

      if (!profile.success || profile.data.vatStatus === "unknown") {
        throw new AppError("conflict", "Complete the merchant tax profile before checkout.");
      }

      issuerTaxProfile = profile.data;
    }

    const recipient = await customerEncryption.decryptFields(customer);
    const details = InvoiceBillingDetailsSchema.safeParse({
      issuer: {
        name: merchant.legal_name,
        ice: merchant.ice,
        taxId: merchant.identifiant_fiscal,
        registrationNumber: merchant.rc_number ?? merchant.ae_number,
        ...(issuerTaxProfile === undefined ? {} : { taxProfile: issuerTaxProfile }),
      },
      recipient,
    });

    if (!details.success) {
      throw new AppError(
        "conflict",
        "Complete the merchant and customer billing details before checkout.",
      );
    }

    const target = {
      ...access.scope,
      invoice_id: randomUUID(),
    };

    const ciphertext = await invoiceEncryption.encryptDetails(target, details.data);
    const number = await allocateInvoiceNumber(trx, access.scope);

    await createSubscriptionInvoice(trx, {
      ...access.scope,
      actor: access.actor,
      id: target.invoice_id,
      subscription_id: subscription.id,
      expected_period_start: subscription.current_period_start,
      description,
      number,
      billing_details_encrypted: ciphertext,
    });

    const invoice = await finalizeInvoice(trx, {
      ...target,
      actor: access.actor,
      ...(issuerTaxProfile === undefined ? {} : { issuer_tax_profile: issuerTaxProfile }),
    });
    const dto = toInvoiceDto(invoice);
    await appendInvoiceEvent(trx, dto, "invoice.issued");
    if (invoice.status === "paid") {
      await appendInvoiceEvent(trx, dto, "invoice.paid");
      const updated = await lockSubscriptionById(trx, {
        ...access.scope,
        subscription_id: subscription.id,
      });
      if (!updated) throw new AppError("conflict", "Subscription is unavailable for checkout.");
      await appendSubscriptionStatusEvent(trx, toSubscriptionDto(updated), subscription.status);
    }
    await enqueuePublication(trx);
    return invoice;
  };
}
