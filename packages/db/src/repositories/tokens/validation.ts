export function assertTokenHash(value: Buffer): void {
  if (!Buffer.isBuffer(value) || value.length !== 32) {
    throw new RangeError("Auth token hash must be a 32-byte SHA-256 digest");
  }
}

export function assertPositiveSeconds(value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError("Auth token duration must be a positive safe integer in seconds");
  }
}
