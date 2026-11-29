/**
 * Moroccan RIB (relevé d'identité bancaire) validation.
 *
 * Bank Al-Maghrib, Décision réglementaire n°321/W/2018 relative au relevé
 * d'identité bancaire: 24 numeric positions (3-digit bank code, 3-digit
 * locality code, 16-digit account reference, 2-digit key). With N the first
 * 22 digits, the key is 97 - ((N × 100) mod 97), so it is always 01-97.
 */
const RIB_PATTERN = /^[0-9]{24}$/;

export function moroccanRibKey(first22Digits: string): string {
  if (!/^[0-9]{22}$/.test(first22Digits)) {
    throw new RangeError("A RIB key is computed from exactly 22 digits");
  }

  const remainder = (BigInt(first22Digits) * 100n) % 97n;
  return (97n - remainder).toString().padStart(2, "0");
}

/** True for a 24-digit RIB whose printed key matches its computed key. */
export function isValidMoroccanRib(value: string): boolean {
  if (typeof value !== "string" || !RIB_PATTERN.test(value)) return false;
  return moroccanRibKey(value.slice(0, 22)) === value.slice(22);
}
