import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { paymentProviderColumns } from "./columns.js";
import type {
  ChangePaymentProviderStatusInput,
  CreatePaymentProviderInput,
  PaymentProvider,
} from "./types.js";
import {
  assertPaymentProviderCode,
  assertPaymentProviderId,
  assertPaymentProviderName,
} from "./validation.js";

// Operator configuration only. Registering a code does not install a gateway
// adapter, establish a payment provider agreement or verify connectivity.
export function createPaymentProvider(
  trx: Transaction<Database>,
  input: CreatePaymentProviderInput,
): Promise<PaymentProvider | undefined> {
  assertPaymentProviderCode(input.code);
  assertPaymentProviderName(input.name);
  return trx
    .insertInto("payment_providers")
    .values({ code: input.code, name: input.name, active: false })
    .onConflict((conflict) => conflict.column("code").doNothing())
    .returning(paymentProviderColumns)
    .executeTakeFirst();
}

export function renamePaymentProvider(
  trx: Transaction<Database>,
  paymentProviderId: number,
  name: string,
): Promise<PaymentProvider | undefined> {
  assertPaymentProviderId(paymentProviderId);
  assertPaymentProviderName(name);
  return trx
    .updateTable("payment_providers")
    .set({ name })
    .where("id", "=", paymentProviderId)
    .returning(paymentProviderColumns)
    .executeTakeFirst();
}

export function changePaymentProviderStatus(
  trx: Transaction<Database>,
  input: ChangePaymentProviderStatusInput,
): Promise<PaymentProvider | undefined> {
  assertPaymentProviderId(input.payment_provider_id);
  if (typeof input.active !== "boolean" || typeof input.expected_active !== "boolean")
    throw new RangeError("Payment provider status must be boolean");
  return trx
    .updateTable("payment_providers")
    .set({ active: input.active })
    .where("id", "=", input.payment_provider_id)
    .where("active", "=", input.expected_active)
    .returning(paymentProviderColumns)
    .executeTakeFirst();
}
