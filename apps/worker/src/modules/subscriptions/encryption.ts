import {
  type InvoiceBillingDetails,
  InvoiceBillingDetailsSchema,
  InvoiceParamsSchema,
} from "@software/contract";
import type { FieldEncryptor } from "@software/crypto";
import type { InvoiceTarget } from "@software/db";

export async function encryptInvoiceBillingDetails(
  encryption: Pick<FieldEncryptor, "encrypt">,
  target: InvoiceTarget,
  billingDetails: InvoiceBillingDetails,
  signal?: AbortSignal,
): Promise<string> {
  signal?.throwIfAborted();

  const params = InvoiceParamsSchema.safeParse({
    merchantId: target.merchant_id,
    mode: target.mode,
    invoiceId: target.invoice_id,
  });
  const snapshot = InvoiceBillingDetailsSchema.safeParse(billingDetails);

  if (!params.success || !snapshot.success) {
    throw new RangeError(
      "Invalid subscription invoice billing context or details",
    );
  }

  const merchantId = params.data.merchantId.toLowerCase();
  const invoiceId = params.data.invoiceId.toLowerCase();
  const plaintext = Buffer.from(JSON.stringify(snapshot.data), "utf8");

  try {
    const ciphertext = await encryption.encrypt(plaintext, {
      context: "invoice_billing_details",
      aad: `invoice:v1:${merchantId}:${params.data.mode}:${invoiceId}:billing_details_encrypted`,
    });

    signal?.throwIfAborted();
    return ciphertext;
  } finally {
    plaintext.fill(0);
  }
}