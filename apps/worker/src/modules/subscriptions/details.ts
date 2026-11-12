import { InvoiceBillingDetailsSchema } from "@software/contract";
import type { FieldEncryptor } from "@software/crypto";
import {
  type CustomerPrivate,
  findCustomerPrivateById,
  findMerchantPriceById,
  findPlanById,
  findProductById,
  InvoiceError,
  lockMerchantById,
} from "@software/db";
import type { SubscriptionsServiceOptions } from "./types.js";

type CustomerField = "name" | "email" | "phone";

export function createSubscriptionInvoiceDetailsPreparer({
  encryption,
}: {
  encryption: Pick<FieldEncryptor, "decrypt">;
}): SubscriptionsServiceOptions["prepareInvoiceDetails"] {
  async function decryptField(
    customer: CustomerPrivate,
    field: CustomerField,
    signal?: AbortSignal,
  ): Promise<string | null> {
    signal?.throwIfAborted();

    const column = `${field}_encrypted` as const;
    const ciphertext = customer[column];

    if (ciphertext === null) return null;

    const merchantId = customer.merchant_id.toLowerCase();
    const customerId = customer.id.toLowerCase();

    const plaintext = await encryption.decrypt(ciphertext, {
      context: `customer_${field}`,
      aad: `customer:v1:${merchantId}:${customer.mode}:${customerId}:${field}_encrypted`,
    });

    try {
      signal?.throwIfAborted();
      return plaintext.toString("utf8");
    } finally {
      plaintext.fill(0);
    }
  }

  return async (trx, subscription, signal) => {
    signal?.throwIfAborted();

    const scope = {
      merchant_id: subscription.merchant_id,
      mode: subscription.mode,
    };

    const merchant = await lockMerchantById(trx, scope.merchant_id);

    if (!merchant) {
      throw new InvoiceError("merchant_not_found");
    }

    const customer = await findCustomerPrivateById(trx, {
      ...scope,
      customer_id: subscription.customer_id,
    });

    if (!customer || customer.anonymized_at !== null) {
      throw new InvoiceError("customer_not_eligible");
    }

    if (customer.name_encrypted === null) {
      throw new RangeError(
        "Customer name is required for automatic invoicing",
      );
    }

    const price = await findMerchantPriceById(trx, {
      ...scope,
      price_id: subscription.price_id,
    });

    if (
      !price ||
      price.pricing_type !== "recurring" ||
      price.currency !== subscription.currency
    ) {
      throw new InvoiceError("price_not_eligible");
    }

    const product = await findProductById(trx, {
      ...scope,
      product_id: price.product_id,
    });

    if (!product) {
      throw new InvoiceError("price_not_eligible");
    }

    let description = product.name;

    if (price.plan_id !== null) {
      const plan = await findPlanById(trx, {
        ...scope,
        product_id: product.id,
        plan_id: price.plan_id,
      });

      if (!plan) {
        throw new InvoiceError("price_not_eligible");
      }

      description = `${product.name} (${plan.name})`;
    }

    const [name, email, phone] = await Promise.all([
      decryptField(customer, "name", signal),
      decryptField(customer, "email", signal),
      decryptField(customer, "phone", signal),
    ]);

    signal?.throwIfAborted();

    const billingDetails = InvoiceBillingDetailsSchema.safeParse({
      issuer: {
        name: merchant.legal_name,
        taxId: merchant.ice,
        registrationNumber: merchant.rc_number ?? merchant.ae_number,
      },
      recipient: { name, email, phone },
    });

    if (!billingDetails.success) {
      throw new RangeError("Invalid issuer or customer invoice details");
    }

    return {
      description,
      billingDetails: billingDetails.data,
      discountMinor: 0n,
      taxMinor: 0n,
      dueAt: null,
    };
  };
}