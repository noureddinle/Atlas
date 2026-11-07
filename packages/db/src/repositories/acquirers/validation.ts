export function assertAcquirerId(value: number): void {
  if (!Number.isInteger(value) || value < 1 || value > 32767) {
    throw new RangeError("Acquirer ID must be a positive SMALLINT");
  }
}

export function assertAcquirerCode(value: string): void {
  if (typeof value !== "string" || !/^[a-z][a-z0-9_]{1,63}$/.test(value)) {
    throw new RangeError("Acquirer code must be a lowercase technical identifier");
  }
}

export function assertAcquirerName(value: string): void {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new RangeError("Acquirer name must not be blank");
  }
}
