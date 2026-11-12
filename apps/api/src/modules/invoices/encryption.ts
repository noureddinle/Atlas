import type { InvoiceBillingDetails } from "@software/contract";
import {
  InvoiceBillingDetailsSchema,
  InvoiceParamsSchema,
} from "@software/contract";
import type {
  EncryptOptions,
  FieldEncryptor,
} from "@software/crypto";
import type {
  InvoicePrivate,
  InvoiceTarget,
} from "@software/db";
import { AppError } from "@software/shared";

export interface InvoiceEncryptionOptions {
  encryptor: Pick<FieldEncryptor, "encrypt" | "decrypt">;
}

function normalizeTarget(input: InvoiceTarget): InvoiceTarget {
  const parsed = InvoiceParamsSchema.safeParse({
    merchantId: input.merchant_id,
    mode: input.mode,
    invoiceId: input.invoice_id,
  });

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid invoice context.",
    );
  }

  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
    invoice_id: parsed.data.invoiceId.toLowerCase(),
  };
}

function encryptionOptions(
  target: InvoiceTarget,
): EncryptOptions {
  return {
    context: "invoice_billing_details",
    aad: `invoice:v1:${target.merchant_id}:${target.mode}:${target.invoice_id}:billing_details_encrypted`,
  };
}

export function createInvoiceEncryption({
  encryptor,
}: InvoiceEncryptionOptions) {
  async function encryptDetails(
    input: InvoiceTarget,
    billingDetails: InvoiceBillingDetails | null,
  ): Promise<string | null> {
    const target = normalizeTarget(input);

    if (billingDetails === null) return null;

    const parsed =
      InvoiceBillingDetailsSchema.safeParse(billingDetails);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid invoice billing details.",
      );
    }

    const plaintext = Buffer.from(
      JSON.stringify(parsed.data),
      "utf8",
    );

    try {
      return await encryptor.encrypt(
        plaintext,
        encryptionOptions(target),
      );
    } catch {
      throw new AppError(
        "service_unavailable",
        "Invoice data protection is unavailable.",
      );
    } finally {
      plaintext.fill(0);
    }
  }

  async function decryptDetails(
    invoice: InvoicePrivate,
  ): Promise<InvoiceBillingDetails | null> {
    const target = normalizeTarget({
      merchant_id: invoice.merchant_id,
      mode: invoice.mode,
      invoice_id: invoice.id,
    });

    if (invoice.billing_details_encrypted === null) return null;

    let plaintext: Buffer | undefined;

    try {
      plaintext = await encryptor.decrypt(
        invoice.billing_details_encrypted,
        encryptionOptions(target),
      );

      const decoded: unknown = JSON.parse(
        plaintext.toString("utf8"),
      );

      return InvoiceBillingDetailsSchema.parse(decoded);
    } catch {
      throw new AppError(
        "service_unavailable",
        "Invoice data protection is unavailable.",
      );
    } finally {
      plaintext?.fill(0);
    }
  }

  return { encryptDetails, decryptDetails };
}

export type InvoiceEncryption = ReturnType<
  typeof createInvoiceEncryption
>;