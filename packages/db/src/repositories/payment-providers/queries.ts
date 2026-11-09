import type { Kysely, Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { paymentProviderColumns } from "./columns.js";
import type { ListPaymentProvidersInput, PaymentProvider, PaymentProviderPage } from "./types.js";
import { assertPaymentProviderId } from "./validation.js";

export function findPaymentProviderById(
  db: Kysely<Database>,
  paymentProviderId: number,
): Promise<PaymentProvider | undefined> {
  assertPaymentProviderId(paymentProviderId);
  return db
    .selectFrom("payment_providers")
    .select(paymentProviderColumns)
    .where("id", "=", paymentProviderId)
    .executeTakeFirst();
}

export function findPaymentProviderByCode(
  db: Kysely<Database>,
  code: string,
): Promise<PaymentProvider | undefined> {
  return db
    .selectFrom("payment_providers")
    .select(paymentProviderColumns)
    .where("code", "=", code)
    .executeTakeFirst();
}

export function lockPaymentProviderById(
  trx: Transaction<Database>,
  paymentProviderId: number,
): Promise<PaymentProvider | undefined> {
  assertPaymentProviderId(paymentProviderId);
  return trx
    .selectFrom("payment_providers")
    .select(paymentProviderColumns)
    .where("id", "=", paymentProviderId)
    .forUpdate()
    .executeTakeFirst();
}

export async function listPaymentProviders(
  db: Kysely<Database>,
  input: ListPaymentProvidersInput = {},
): Promise<PaymentProviderPage> {
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError("Payment provider page limit must be between 1 and 100");
  let query = db
    .selectFrom("payment_providers")
    .select(paymentProviderColumns)
    .orderBy("id", "asc")
    .limit(limit + 1);
  if (input.include_inactive !== true) query = query.where("active", "=", true);
  if (input.after_payment_provider_id !== undefined) {
    assertPaymentProviderId(input.after_payment_provider_id);
    query = query.where("id", ">", input.after_payment_provider_id);
  }
  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return { items, next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null };
}
