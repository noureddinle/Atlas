import { MerchantResponseSchema } from "@software/contract";
import { z } from "zod";

/** Historical replays describe the saved response, never today's merchant profile. */
export const MerchantMutationResponseSchema = z.preprocess((value) => {
  if (typeof value !== "object" || value === null || !("merchant" in value)) return value;
  const merchant = value.merchant;
  if (typeof merchant !== "object" || merchant === null || Array.isArray(merchant)) return value;
  if (
    ["identifiantFiscal", "vatStatus", "vatExemptionReason", "vatExemptionReference"].some(
      (field) => field in merchant,
    )
  )
    return value;
  return {
    ...value,
    merchant: {
      ...merchant,
      identifiantFiscal: null,
      vatStatus: "unknown",
      vatExemptionReason: null,
      vatExemptionReference: null,
    },
  };
}, MerchantResponseSchema);
