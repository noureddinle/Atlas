import type { CreateBankAccountInput } from "./types.js";

export function assertCreateBankAccountInput(
  input: CreateBankAccountInput,
): void {
  if (
    input.id !== undefined &&
    (
      typeof input.id !== "string" ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(input.id)
    )
  ) {
    throw new RangeError("Bank account ID must be a UUID");
  }

  if (
    typeof input.holder_name !== "string" ||
    input.holder_name.trim().length === 0
  ) {
    throw new RangeError(
      "Bank account holder name must not be blank",
    );
  }

  if (
    input.bank_name != null &&
    (
      typeof input.bank_name !== "string" ||
      input.bank_name.trim().length === 0
    )
  ) {
    throw new RangeError("Bank name must not be blank");
  }

  if (
    !Buffer.isBuffer(input.rib_encrypted) ||
    input.rib_encrypted.length === 0
  ) {
    throw new RangeError("An encrypted RIB buffer is required");
  }

  if (
    typeof input.rib_last4 !== "string" ||
    !/^\d{4}$/.test(input.rib_last4)
  ) {
    throw new RangeError(
      "RIB display suffix must contain four digits",
    );
  }
}