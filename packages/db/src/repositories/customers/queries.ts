import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { paymentColumns } from "../payments/columns.js";
import type { PaymentPage } from "../payments/types.js";
import { pageLimit } from "../shared/validation.js";
import { customerColumns, customerPrivateColumns } from "./columns.js";
import type {
  Customer,
  CustomerPage,
  CustomerPrivate,
  CustomerScope,
  CustomerTarget,
  FindCustomerByEmailIndexInput,
  ListCustomerPaymentsInput,
  ListCustomersByPhoneIndexInput,
  ListCustomersInput,
} from "./types.js";
import {
  assertCustomerIndex,
  normalizeCustomerListInput,
  normalizeCustomerScope,
  normalizeCustomerUuid,
} from "./validation.js";

function scopedCustomers(db: Kysely<Database>, scope: CustomerScope) {
  return db
    .selectFrom("customers")
    .where("customers.merchant_id", "=", scope.merchant_id)
    .where("customers.mode", "=", scope.mode);
}

export async function findCustomerById(
  db: Kysely<Database>,
  input: CustomerTarget,
): Promise<Customer | undefined> {
  return scopedCustomers(db, normalizeCustomerScope(input))
    .select(customerColumns)
    .where("customers.id", "=", normalizeCustomerUuid(input.customer_id))
    .executeTakeFirst();
}

export async function findCustomerPrivateById(
  db: Kysely<Database>,
  input: CustomerTarget,
): Promise<CustomerPrivate | undefined> {
  return scopedCustomers(db, normalizeCustomerScope(input))
    .select(customerPrivateColumns)
    .where("customers.id", "=", normalizeCustomerUuid(input.customer_id))
    .executeTakeFirst();
}

export async function findCustomerByEmailIndex(
  db: Kysely<Database>,
  input: FindCustomerByEmailIndexInput,
): Promise<Customer | undefined> {
  const scope = normalizeCustomerScope(input);
  assertCustomerIndex(input.email_index);

  return scopedCustomers(db, scope)
    .select(customerColumns)
    .where("customers.email_index", "=", input.email_index)
    .where("customers.anonymized_at", "is", null)
    .executeTakeFirst();
}

async function listCustomerPage(
  db: Kysely<Database>,
  input: ListCustomersInput,
  phoneIndex?: string,
): Promise<CustomerPage> {
  const scope = normalizeCustomerListInput(input);

  let query = scopedCustomers(db, scope)
    .select(customerColumns)
    .orderBy("customers.created_at", "desc")
    .orderBy("customers.id", "desc")
    .limit(scope.limit + 1);

  if (!scope.include_anonymized) {
    query = query.where("customers.anonymized_at", "is", null);
  }

  if (phoneIndex !== undefined) {
    query = query.where("customers.phone_index", "=", phoneIndex);
  }

  if (scope.after_customer_id !== undefined) {
    const cursor = scopedCustomers(db, scope)
      .select(["customers.created_at", "customers.id"])
      .where("customers.id", "=", scope.after_customer_id);

    query = query.where(
      sql<boolean>`(customers.created_at, customers.id) < (${cursor})`,
    );
  }

  const rows = await query.execute();
  const items = rows.slice(0, scope.limit);

  return {
    items,
    next_cursor:
      rows.length > scope.limit ? (items.at(-1)?.id ?? null) : null,
  };
}

export async function listCustomers(
  db: Kysely<Database>,
  input: ListCustomersInput,
): Promise<CustomerPage> {
  return listCustomerPage(db, input);
}

export async function listCustomersByPhoneIndex(
  db: Kysely<Database>,
  input: ListCustomersByPhoneIndexInput,
): Promise<CustomerPage> {
  assertCustomerIndex(input.phone_index);

  return listCustomerPage(
    db,
    { ...input, include_anonymized: false },
    input.phone_index,
  );
}

export async function listCustomerPayments(
  db: Kysely<Database>,
  input: ListCustomerPaymentsInput,
): Promise<PaymentPage> {
  const scope = normalizeCustomerScope(input);
  const customerId = normalizeCustomerUuid(input.customer_id);
  const limit = pageLimit(input.limit, "Customer payments");

  const baseQuery = db
    .selectFrom("payments")
    .where("payments.merchant_id", "=", scope.merchant_id)
    .where("payments.mode", "=", scope.mode)
    .where("payments.customer_id", "=", customerId);

  let query = baseQuery
    .select(paymentColumns)
    .orderBy("payments.created_at", "desc")
    .orderBy("payments.id", "desc")
    .limit(limit + 1);

  if (input.after_payment_id !== undefined) {
    const cursor = baseQuery
      .select(["payments.created_at", "payments.id"])
      .where("payments.id", "=", normalizeCustomerUuid(input.after_payment_id));

    query = query.where(
      sql<boolean>`(payments.created_at, payments.id) < (${cursor})`,
    );
  }

  const rows = await query.execute();
  const items = rows.slice(0, limit);

  return {
    items,
    next_cursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null,
  };
}