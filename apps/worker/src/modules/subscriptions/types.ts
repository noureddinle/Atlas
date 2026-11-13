import type { InvoiceBillingDetails } from "@software/contract";
import type { FieldEncryptor } from "@software/crypto";
import type { DatabaseClient, DatabaseTransaction, Subscription } from "@software/db";

export interface SubscriptionInvoiceDetails {
  description: string;
  billingDetails: InvoiceBillingDetails;
  discountMinor: bigint;
  taxMinor: bigint;
  dueAt: Date | null;
}

export interface SubscriptionsServiceOptions {
  db: DatabaseClient;
  encryption: Pick<FieldEncryptor, "encrypt" | "decrypt">;
  batchSize?: number;

  /** Read billing data and calculate totals in the coordinator's transaction. */
  prepareInvoiceDetails(
    trx: DatabaseTransaction,
    subscription: Subscription,
    signal?: AbortSignal,
  ): Promise<SubscriptionInvoiceDetails>;
}
