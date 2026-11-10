export function parseRetry(
  value: string | undefined,
  nowMs = Date.now(),
): number | undefined {
  if (value === undefined) return undefined;

  const input = value.trim();

  if (/^\d+$/.test(input)) {
    const seconds = Number(input);
    return Number.isInteger(seconds) ? seconds : undefined;
  }

  const timestamp = Date.parse(input);

  if (!Number.isFinite(timestamp)) return undefined;

  return Math.max(0, Math.ceil((timestamp - nowMs) / 1_000));
}