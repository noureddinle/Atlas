export function assertExternalMerchantId(value: string): void {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new RangeError("Payment provider merchant identifier must not be blank");
  }
}

export function assertEncryptedProviderAccountCredentials(value: Buffer): void {
  if (!Buffer.isBuffer(value) || value.length === 0) {
    throw new RangeError("Encrypted payment provider credentials must be a nonempty buffer");
  }
}
