export function assertTokenHash(value: Buffer): void {
  if (!Buffer.isBuffer(value) || value.length !== 32) {
    throw new RangeError("Session token hash must be a 32-byte SHA-256 digest");
  }
}

export function assertPositiveSeconds(value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError("Session duration must be a positive safe integer in seconds");
  }
}

export function assertPageLimit(value: number): void {
  if (!Number.isInteger(value) || value < 1 || value > 100) {
    throw new RangeError("Session page limit must be between 1 and 100");
  }
}
