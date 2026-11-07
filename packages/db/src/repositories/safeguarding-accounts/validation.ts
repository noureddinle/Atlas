import { assertAcquirerId } from "../acquirers/validation.js";
import type { PartnerSafeguardScope } from "./types.js";

export function normalizePartnerSafeguardScope(
  input: PartnerSafeguardScope,
): PartnerSafeguardScope {
  assertAcquirerId(input.acquirer_id);
  if (input.mode !== "test" && input.mode !== "live")
    throw new RangeError("Unknown safeguarding mode");
  if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency))
    throw new RangeError("Safeguarding currency must contain three uppercase letters");
  return { acquirer_id: input.acquirer_id, mode: input.mode, currency: input.currency };
}

export function partnerSafeguardCode(scope: PartnerSafeguardScope): string {
  return `partner:${scope.acquirer_id}:safeguard:${scope.mode}:${scope.currency}`;
}
