export const MAX_CODE_TTL_SECONDS = 5 * 60;
export const MAX_ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
export const MAX_REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

export function assertSha256Digest(value: Buffer, label: string): void {
  if (!Buffer.isBuffer(value) || value.length !== 32) {
    throw new RangeError(`${label} must be a 32-byte SHA-256 digest`);
  }
}

export function assertTtlSeconds(value: number, max: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new RangeError(`${label} duration must be between 1 and ${max} seconds`);
  }
}
