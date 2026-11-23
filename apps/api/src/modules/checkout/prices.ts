import {
  BillingPositiveMinorAmountSchema,
  type CreatePriceCheckoutSessionBody,
  CurrencySchema,
} from "@atlas/contract";
import {
  type CheckoutScope,
  type DatabaseTransaction,
  findMerchantPriceById,
  findPlanById,
  findProductById,
  lockMerchantById,
} from "@atlas/db";
import { AppError } from "@atlas/shared";

export async function resolveCheckoutPrice(
  trx: DatabaseTransaction,
  scope: CheckoutScope,
  input: Pick<CreatePriceCheckoutSessionBody, "priceId" | "quantity">,
) {
  const merchant = await lockMerchantById(trx, scope.merchant_id);
  if (!merchant) {
    throw new AppError("not_found", "Merchant not found.");
  }

  const price = await findMerchantPriceById(trx, {
    ...scope,
    price_id: input.priceId,
  });

  if (!price?.active) {
    throw new AppError("conflict", "Selected price is unavailable for checkout.");
  }

  const product = await findProductById(trx, {
    ...scope,
    product_id: price.product_id,
  });

  if (!product?.active) {
    throw new AppError("conflict", "Selected product is unavailable for checkout.");
  }

  if (price.plan_id !== null) {
    const plan = await findPlanById(trx, {
      ...scope,
      product_id: product.id,
      plan_id: price.plan_id,
    });

    if (!plan?.active) {
      throw new AppError("conflict", "Selected plan is unavailable for checkout.");
    }
  }

  const currency = CurrencySchema.safeParse(price.currency);
  if (!currency.success) {
    throw new AppError("conflict", "Price currency is unsupported for checkout.");
  }

  const quantity = input.quantity ?? 1;
  const subtotal = BillingPositiveMinorAmountSchema.safeParse(
    (price.unit_amount_minor * BigInt(quantity)).toString(),
  );

  if (!subtotal.success) {
    throw new AppError("validation_error", "Checkout subtotal exceeds the supported range.");
  }

  return {
    price,
    product,
    quantity,
    currency: currency.data,
    subtotalMinor: BigInt(subtotal.data),
  };
}
