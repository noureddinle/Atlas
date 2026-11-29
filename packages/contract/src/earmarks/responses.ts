import { z } from "zod";
import { pageSchema } from "../common/index.js";
import { TransferSchema } from "../transfers/schemas.js";
import { EarmarkSchema } from "./schemas.js";

export const EarmarkResponseSchema = z.strictObject({
  earmark: EarmarkSchema,
});
export type EarmarkResponse = z.infer<typeof EarmarkResponseSchema>;

export const EarmarkListResponseSchema = pageSchema(EarmarkSchema);
export type EarmarkListResponse = z.infer<typeof EarmarkListResponseSchema>;

export const ConvertEarmarkToPotResponseSchema = z
  .strictObject({
    earmark: EarmarkSchema,
    transfer: TransferSchema,
  })
  .superRefine(({ earmark, transfer }, ctx) => {
    // Earmarks allocate the Main account; conversion moves the allocation to a pot.
    if (
      transfer.merchantId !== earmark.merchantId ||
      transfer.mainAccountId !== earmark.walletId ||
      transfer.sourceAccountId !== earmark.walletId
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["transfer"],
        message: "Conversion must move money from the earmark's Main account to one of its pots.",
      });
    }
  });

export type ConvertEarmarkToPotResponse = z.infer<typeof ConvertEarmarkToPotResponseSchema>;
