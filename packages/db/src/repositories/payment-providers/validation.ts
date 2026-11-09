export function assertPaymentProviderId(value: number): void {
  if (!Number.isInteger(value) || value < 1 || value > 32767) {
    throw new RangeError("Payment provider ID must be a positive SMALLINT");
  }
}

export function assertPaymentProviderCode(value: string): void {
  if (typeof value !== "string" || !/^[a-z][a-z0-9_]{1,63}$/.test(value)) {
    throw new RangeError("Payment provider code must be a lowercase technical identifier");
  }
}

export function assertPaymentProviderName(value: string): void {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new RangeError("Payment provider name must not be blank");
  }
}
