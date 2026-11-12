import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { type AuditAction, appendAuditLog } from "../audit-logs/index.js";
import { lockMerchantById } from "../merchants/index.js";
import {
  type BillingAuditInput,
  billingAuditContext,
  billingScope,
  billingUuid,
} from "../shared/billing.js";
import { merchantMayOperate } from "../shared/validation.js";
import { InvoiceError } from "./errors.js";
import { findInvoiceById, lockInvoiceById } from "./queries.js";
import type { Invoice, InvoicePrivate, InvoiceScope, InvoiceTarget } from "./types.js";
import { lockSubscriptionById } from "../subscriptions/index.js";

export async function lockInvoiceMerchant(
  trx: Transaction<Database>,
  scope: InvoiceScope,
  eligible = false,
): Promise<void> {
  const merchant = await lockMerchantById(trx, scope.merchant_id);
  if (!merchant) throw new InvoiceError("merchant_not_found");
  if (eligible && !merchantMayOperate(merchant, scope.mode))
    throw new InvoiceError("merchant_not_eligible");
}

export async function requireInvoiceCustomer(
  trx: Transaction<Database>,
  scope: InvoiceScope,
  customerId: string,
): Promise<void> {
  const customer = await trx
    .selectFrom("customers")
    .select("anonymized_at")
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("id", "=", customerId)
    .forShare()
    .executeTakeFirst();
  if (!customer || customer.anonymized_at !== null) throw new InvoiceError("customer_not_eligible");
}

export async function lockInvoice(
  trx: Transaction<Database>,
  input: InvoiceTarget,
): Promise<InvoicePrivate> {
  const row = await lockInvoiceById(trx, input);
  if (!row) throw new InvoiceError("invoice_not_found");
  return row;
}

export async function lockInvoiceContext(
  trx: Transaction<Database>,
  input: InvoiceTarget,
  eligible = false,
): Promise<InvoicePrivate> {
  const scope = billingScope(input);
  await lockInvoiceMerchant(trx, scope, eligible);

  const target = {
    ...scope,
    invoice_id: billingUuid(input.invoice_id),
  };
  const invoice = await findInvoiceById(trx, target);

  if (!invoice) throw new InvoiceError("invoice_not_found");

  if (invoice.subscription_id !== null) {
    const subscription = await lockSubscriptionById(trx, {
      ...scope,
      subscription_id: invoice.subscription_id,
    });

    if (!subscription) {
      throw new InvoiceError("subscription_not_billable");
    }
  }

  return lockInvoice(trx, target);
}

export function requireDraft(invoice: Invoice): void {
  if (invoice.status !== "draft") throw new InvoiceError("invoice_not_draft");
}

export function publicInvoice(invoice: InvoicePrivate): Invoice {
  const { billing_details_encrypted: _ciphertext, ...result } = invoice;
  return result;
}

export function auditInvoice(
  trx: Transaction<Database>,
  invoice: Invoice,
  action: Extract<AuditAction, `invoice.${string}`>,
  input: BillingAuditInput,
): Promise<unknown> {
  const context = billingAuditContext(input);
  return appendAuditLog(trx, {
    merchant_id: invoice.merchant_id,
    actor: context.actor,
    action,
    target: { kind: "invoice", id: invoice.id },
    metadata: { ...context.metadata, mode: invoice.mode },
  });
}
