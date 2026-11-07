export function assertExternalMerchantId(value: string): void {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new RangeError("Partner merchant identifier must not be blank");
  }
}

export function assertEncryptedAcquirerCredentials(value: Buffer): void {
  if (!Buffer.isBuffer(value) || value.length === 0) {
    throw new RangeError("Encrypted partner credentials must be a nonempty buffer");
  }
}
