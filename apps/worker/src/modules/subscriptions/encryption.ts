import {
  type InvoiceBillingDetails,
  InvoiceBillingDetailsSchema,
  InvoiceParamsSchema,
} from "@software/contract";
import type { FieldEncryptor } from "@software/crypto";
import type { InvoiceTarget } from "@software/db";

function invoiceEncryptionOptions(target: InvoiceTarget) {
  const params = InvoiceParamsSchema.parse({
    merchantId: target.merchant_id,
    mode: target.mode,
    invoiceId: target.invoice_id,
  });
  return {
    context: "invoice_billing_details",
    aad: `invoice:v1:${params.merchantId.toLowerCase()}:${params.mode}:${params.invoiceId.toLowerCase()}:billing_details_encrypted`,
  };
}

export async function decryptInvoiceBillingDetails(
  encryption: Pick<FieldEncryptor, "decrypt">,
  target: InvoiceTarget,
  ciphertext: string,
  signal?: AbortSignal,
): Promise<InvoiceBillingDetails> {
  signal?.throwIfAborted();
  const plaintext = await encryption.decrypt(ciphertext, invoiceEncryptionOptions(target));
  try {
    signal?.throwIfAborted();
    return InvoiceBillingDetailsSchema.parse(JSON.parse(plaintext.toString("utf8")));
  } finally {
    plaintext.fill(0);
  }
}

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
    throw new RangeError("Invalid subscription invoice billing context or details");
  }

  const plaintext = Buffer.from(JSON.stringify(snapshot.data), "utf8");

  try {
    const ciphertext = await encryption.encrypt(plaintext, invoiceEncryptionOptions(target));

    signal?.throwIfAborted();
    return ciphertext;
  } finally {
    plaintext.fill(0);
  }
}
