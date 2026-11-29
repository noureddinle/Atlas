import { billingScope, billingUuid } from "../shared/billing.js";
import { pageLimit } from "../shared/validation.js";
import type { CreateRecipientInput, ListRecipientsInput, RecipientTarget } from "./types.js";

const recipientStatuses = ["pending_confirmation", "active", "disabled"] as const;

function assertLabel(value: string, label: string): string {
  if (
    typeof value !== "string" ||
    value.length < 1 ||
    value.length > 200 ||
    !/[^\s]/u.test(value) ||
    /\p{Cc}/u.test(value)
  ) {
    throw new RangeError(`${label} must contain 1-200 characters without controls`);
  }
  return value;
}

export function normalizeRecipientTarget(input: RecipientTarget): RecipientTarget {
  return {
    ...billingScope(input),
    recipient_id: billingUuid(input.recipient_id),
  };
}

export function normalizeCreateRecipient(input: CreateRecipientInput) {
  const target = normalizeRecipientTarget(input);

  if (!Buffer.isBuffer(input.rib_encrypted) || input.rib_encrypted.length === 0) {
    throw new RangeError("An encrypted RIB buffer is required");
  }
  if (typeof input.rib_last4 !== "string" || !/^[0-9]{4}$/.test(input.rib_last4)) {
    throw new RangeError("RIB display suffix must contain four digits");
  }

  return {
    ...target,
    display_name: assertLabel(input.display_name, "Recipient display name"),
    holder_name: assertLabel(input.holder_name, "Recipient holder name"),
    bank_name:
      input.bank_name === null ? null : assertLabel(input.bank_name, "Recipient bank name"),
    rib_encrypted: input.rib_encrypted,
    rib_last4: input.rib_last4,
  };
}

export function assertTokenHash(value: Buffer): void {
  if (!Buffer.isBuffer(value) || value.length !== 32) {
    throw new RangeError("Recipient challenge token hash must be 32 bytes");
  }
}

export function normalizeListRecipients(input: ListRecipientsInput) {
  if (input.status !== undefined && !recipientStatuses.includes(input.status)) {
    throw new RangeError("Unknown recipient status");
  }

  return {
    ...billingScope(input),
    limit: pageLimit(input.limit, "Recipients"),
    ...(input.status === undefined ? {} : { status: input.status }),
    ...(input.after_recipient_id === undefined
      ? {}
      : { after_recipient_id: billingUuid(input.after_recipient_id) }),
  };
}
