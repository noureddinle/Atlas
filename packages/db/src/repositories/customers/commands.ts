import { sql, type Transaction, type Updateable } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import type { AuditAction } from "../audit-logs/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { customerColumns } from "./columns.js";
import { CustomerError } from "./errors.js";
import { findCustomerByEmailIndex } from "./queries.js";
import type {
  AnonymizeCustomerInput,
  CreateCustomerInput,
  Customer,
  CustomerScope,
  CustomerTarget,
  FindOrCreateCustomerByEmailInput,
  FindOrCreateCustomerResult,
  UpdateCustomerInput,
} from "./types.js";
import {
  assertAnonymizeCustomerInput,
  assertCreateCustomerInput,
  assertFindOrCreateCustomerByEmailInput,
  assertUpdateCustomerInput,
  normalizeCustomerScope,
  normalizeCustomerUuid,
} from "./validation.js";

// The caller owns the transaction. All writes lock merchant before customer.
async function lockMerchant(trx: Transaction<Database>, scope: CustomerScope): Promise<void> {
  if (!(await lockMerchantById(trx, scope.merchant_id))) {
    throw new CustomerError("merchant_not_found");
  }
}

async function lockCustomer(trx: Transaction<Database>, input: CustomerTarget): Promise<Customer> {
  const scope = normalizeCustomerScope(input);

  const customer = await trx
    .selectFrom("customers")
    .select(customerColumns)
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("id", "=", normalizeCustomerUuid(input.customer_id))
    .forUpdate()
    .executeTakeFirst();

  if (!customer) throw new CustomerError("customer_not_found");

  return customer;
}

async function auditCustomer(
  trx: Transaction<Database>,
  customer: Customer,
  action: Extract<AuditAction, `customer.${string}`>,
  input: Pick<CreateCustomerInput, "actor" | "request_id">,
): Promise<void> {
  await appendAuditLog(trx, {
    merchant_id: customer.merchant_id,
    actor: input.actor,
    action,
    target: { kind: "customer", id: customer.id },
    metadata: {
      mode: customer.mode,
      ...(input.request_id === undefined
        ? {}
        : { request_id: normalizeCustomerUuid(input.request_id) }),
    },
  });
}

async function insertCustomer(
  trx: Transaction<Database>,
  input: CreateCustomerInput,
): Promise<Customer | undefined> {
  const scope = normalizeCustomerScope(input);

  return (
    trx
      .insertInto("customers")
      .values({
        id: normalizeCustomerUuid(input.id),
        merchant_id: scope.merchant_id,
        mode: scope.mode,
        name_encrypted: input.name_encrypted ?? null,
        email_encrypted: input.email?.ciphertext ?? null,
        email_index: input.email?.blind_index ?? null,
        phone_encrypted: input.phone?.ciphertext ?? null,
        phone_index: input.phone?.blind_index ?? null,
        external_reference: input.external_reference ?? null,
        metadata: input.metadata ?? {},
        created_at: sql<Date>`statement_timestamp()`,
        updated_at: sql<Date>`statement_timestamp()`,
      })
      // Handle both UUID and email collisions without aborting the transaction.
      .onConflict((conflict) => conflict.doNothing())
      .returning(customerColumns)
      .executeTakeFirst()
  );
}

export async function createCustomer(
  trx: Transaction<Database>,
  input: CreateCustomerInput,
): Promise<Customer> {
  assertCreateCustomerInput(input);
  await lockMerchant(trx, normalizeCustomerScope(input));

  const customer = await insertCustomer(trx, input);

  if (!customer) throw new CustomerError("customer_conflict");

  await auditCustomer(trx, customer, "customer.created", input);

  return customer;
}

export async function findOrCreateCustomerByEmail(
  trx: Transaction<Database>,
  input: FindOrCreateCustomerByEmailInput,
): Promise<FindOrCreateCustomerResult> {
  assertFindOrCreateCustomerByEmailInput(input);

  const scope = normalizeCustomerScope(input);
  await lockMerchant(trx, scope);

  const customer = await insertCustomer(trx, input);

  if (customer) {
    await auditCustomer(trx, customer, "customer.created", input);
    return { customer, created: true };
  }

  const existing = await findCustomerByEmailIndex(trx, {
    ...scope,
    email_index: input.email.blind_index,
  });

  if (!existing) throw new CustomerError("customer_conflict");

  // Candidate ciphertext is bound to input.id; never copy it onto an existing row.
  return { customer: existing, created: false };
}

export async function updateCustomer(
  trx: Transaction<Database>,
  input: UpdateCustomerInput,
): Promise<Customer> {
  assertUpdateCustomerInput(input);
  await lockMerchant(trx, normalizeCustomerScope(input));

  const current = await lockCustomer(trx, input);

  if (current.anonymized_at !== null) {
    throw new CustomerError("customer_anonymized");
  }

  const changes: Updateable<Database["customers"]> = {};

  if (input.name_encrypted !== undefined) {
    changes.name_encrypted = input.name_encrypted;
  }

  if (input.email !== undefined) {
    changes.email_encrypted = input.email?.ciphertext ?? null;
    changes.email_index = input.email?.blind_index ?? null;
  }

  if (input.phone !== undefined) {
    changes.phone_encrypted = input.phone?.ciphertext ?? null;
    changes.phone_index = input.phone?.blind_index ?? null;
  }

  if (input.external_reference !== undefined) {
    changes.external_reference = input.external_reference;
  }

  if (input.metadata !== undefined) {
    changes.metadata = input.metadata;
  }

  let customer: Customer;

  try {
    customer = await trx
      .updateTable("customers")
      .set({
        ...changes,
        updated_at: sql<Date>`statement_timestamp()`,
      })
      .where("merchant_id", "=", current.merchant_id)
      .where("mode", "=", current.mode)
      .where("id", "=", current.id)
      .where("anonymized_at", "is", null)
      .returning(customerColumns)
      .executeTakeFirstOrThrow();
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "23505" &&
      "constraint" in error &&
      error.constraint === "customers_email_key"
    ) {
      throw new CustomerError("customer_conflict");
    }

    throw error;
  }

  await auditCustomer(trx, customer, "customer.updated", input);

  return customer;
}

export async function anonymizeCustomer(
  trx: Transaction<Database>,
  input: AnonymizeCustomerInput,
): Promise<Customer> {
  assertAnonymizeCustomerInput(input);
  await lockMerchant(trx, normalizeCustomerScope(input));

  const current = await lockCustomer(trx, input);

  if (current.anonymized_at !== null) return current;

  const customer = await trx
    .updateTable("customers")
    .set({
      name_encrypted: null,
      email_encrypted: null,
      email_index: null,
      phone_encrypted: null,
      phone_index: null,
      external_reference: null,
      metadata: {},
      anonymized_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("merchant_id", "=", current.merchant_id)
    .where("mode", "=", current.mode)
    .where("id", "=", current.id)
    .where("anonymized_at", "is", null)
    .returning(customerColumns)
    .executeTakeFirstOrThrow();

  await auditCustomer(trx, customer, "customer.anonymized", input);

  return customer;
}
