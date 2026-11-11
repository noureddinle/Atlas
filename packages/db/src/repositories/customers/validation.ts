import { serializeAuditActor } from "../audit-logs/validation.js";
import { assertJsonObject, pageLimit } from "../shared/validation.js";
import type {
  AnonymizeCustomerInput,
  CreateCustomerInput,
  CustomerScope,
  EncryptedCustomerContact,
  FindOrCreateCustomerByEmailInput,
  ListCustomersInput,
  UpdateCustomerInput,
} from "./types.js";

const UUID_PATTERN = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const INDEX_PATTERN = /^[a-z0-9]{1,8}_[A-Za-z0-9_-]{43}$/;
const MAX_CUSTOMER_METADATA_BYTES = 8 * 1024;

function assertCustomerCiphertext(value: string): void {
  if (typeof value !== "string" || value.length === 0) {
    throw new RangeError(
      "Customer ciphertext must be a nonempty string",
    );
  }
}

function assertEncryptedCustomerContact(
  value: EncryptedCustomerContact,
): void {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    throw new RangeError(
      "Customer contact must contain ciphertext and a blind index",
    );
  }

  assertCustomerCiphertext(value.ciphertext);
  assertCustomerIndex(value.blind_index);
}

function assertCustomerMutationScope(
  input:
    | CreateCustomerInput
    | UpdateCustomerInput
    | AnonymizeCustomerInput,
): void {
  normalizeCustomerScope(input);
  serializeAuditActor(input.actor);

  if (input.request_id !== undefined) {
    normalizeCustomerUuid(input.request_id);
  }
}

function assertCustomerWriteFields(
  input: CreateCustomerInput | UpdateCustomerInput,
): void {
  if (input.name_encrypted != null) {
    assertCustomerCiphertext(input.name_encrypted);
  }

  if (input.email != null) {
    assertEncryptedCustomerContact(input.email);
  }

  if (input.phone != null) {
    assertEncryptedCustomerContact(input.phone);
  }

  const reference = input.external_reference;

  if (
    reference != null &&
    (
      typeof reference !== "string" ||
      reference.length === 0 ||
      [...reference].length > 255 ||
      reference.includes("\0")
    )
  ) {
    throw new RangeError(
      "Customer external reference must contain 1-255 characters without NUL",
    );
  }

  if (input.metadata !== undefined) {
    assertJsonObject(
      input.metadata,
      "Customer metadata",
      MAX_CUSTOMER_METADATA_BYTES,
    );
  }
}

export function assertCreateCustomerInput(
  input: CreateCustomerInput,
): void {
  assertCustomerMutationScope(input);
  normalizeCustomerUuid(input.id);
  assertCustomerWriteFields(input);
}

export function assertFindOrCreateCustomerByEmailInput(
  input: FindOrCreateCustomerByEmailInput,
): void {
  if (input.email == null) {
    throw new RangeError(
      "Customer email is required for find-or-create",
    );
  }

  assertCreateCustomerInput(input);
}

export function assertUpdateCustomerInput(
  input: UpdateCustomerInput,
): void {
  assertCustomerMutationScope(input);
  normalizeCustomerUuid(input.customer_id);
  assertCustomerWriteFields(input);

  const fields = [
    input.name_encrypted,
    input.email,
    input.phone,
    input.external_reference,
    input.metadata,
  ];

  if (fields.every((value) => value === undefined)) {
    throw new RangeError(
      "Customer update must include at least one field",
    );
  }
}

export function assertAnonymizeCustomerInput(
  input: AnonymizeCustomerInput,
): void {
  assertCustomerMutationScope(input);
  normalizeCustomerUuid(input.customer_id);
}

export function normalizeCustomerUuid(value: string): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new RangeError("Customer identifiers must be UUIDs");
  }

  return value.toLowerCase();
}

export function normalizeCustomerScope(
  input: CustomerScope,
): CustomerScope {
  if (input.mode !== "test" && input.mode !== "live") {
    throw new RangeError("Customer mode must be test or live");
  }

  return {
    merchant_id: normalizeCustomerUuid(input.merchant_id),
    mode: input.mode,
  };
}

export function assertCustomerIndex(value: string): void {
  if (typeof value !== "string" || !INDEX_PATTERN.test(value)) {
    throw new RangeError(
      "Customer lookup requires a versioned blind index",
    );
  }
}

export function normalizeCustomerListInput(input: ListCustomersInput) {
  const scope = normalizeCustomerScope(input);

  if (
    input.include_anonymized !== undefined &&
    typeof input.include_anonymized !== "boolean"
  ) {
    throw new RangeError("include_anonymized must be a boolean");
  }

  return {
    ...scope,
    limit: pageLimit(input.limit, "Customers"),
    include_anonymized: input.include_anonymized ?? false,
    ...(input.after_customer_id === undefined
      ? {}
      : {
          after_customer_id: normalizeCustomerUuid(
            input.after_customer_id,
          ),
        }),
  };
}