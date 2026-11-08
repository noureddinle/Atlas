import { assertAcquirerId } from "../acquirers/validation.js";
import type { PartnerReceivableScope } from "./types.js";

export function normalizePartnerReceivableScope(
  input: PartnerReceivableScope,
): PartnerReceivableScope {
  assertAcquirerId(input.acquirer_id);
  if (input.mode !== "test" && input.mode !== "live")
    throw new RangeError("Unknown receivable mode");
  if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency))
    throw new RangeError("Receivable currency must contain three uppercase letters");
  return { acquirer_id: input.acquirer_id, mode: input.mode, currency: input.currency };
}

export function partnerReceivableCode(scope: PartnerReceivableScope): string {
  return `partner:${scope.acquirer_id}:receivable:${scope.mode}:${scope.currency}`;
}
