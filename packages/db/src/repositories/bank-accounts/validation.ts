import type { CreateBankAccountInput } from "./types.js";

export function assertCreateBankAccountInput(input: CreateBankAccountInput): void {
  if (typeof input.holder_name !== "string" || input.holder_name.trim().length === 0) {
    throw new RangeError("Bank account holder name must not be blank");
  }
  if (
    input.bank_name != null &&
    (typeof input.bank_name !== "string" || input.bank_name.trim().length === 0)
  ) {
    throw new RangeError("Bank name must not be blank");
  }
  if (!Buffer.isBuffer(input.rib_encrypted) || input.rib_encrypted.length === 0) {
    throw new RangeError("An encrypted RIB buffer is required");
  }
  if (typeof input.rib_last4 !== "string" || !/^\d{4}$/.test(input.rib_last4)) {
    throw new RangeError("RIB display suffix must contain four digits");
  }
}
