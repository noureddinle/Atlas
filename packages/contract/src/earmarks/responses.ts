import { z } from "zod";
import { pageSchema } from "../common/index.js";
import { EarmarkSchema } from "./schemas.js";
import { PotTransferSchema } from "../pots/transfers.js";

export const EarmarkResponseSchema = z.strictObject({
  earmark: EarmarkSchema,
});
export type EarmarkResponse = z.infer<typeof EarmarkResponseSchema>;

export const EarmarkListResponseSchema = pageSchema(EarmarkSchema);
export type EarmarkListResponse = z.infer<typeof EarmarkListResponseSchema>;

export const ConvertEarmarkToPotResponseSchema = z
  .strictObject({
    earmark: EarmarkSchema,
    transfer: PotTransferSchema,
  })
  .superRefine(({ earmark, transfer }, ctx) => {
    if (
      transfer.direction !== "in" ||
      transfer.merchantId !== earmark.merchantId ||
      transfer.walletId !== earmark.walletId
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["transfer"],
        message:
          "Conversion must fund a pot belonging to the earmark's merchant and wallet.",
      });
    }
  });

export type ConvertEarmarkToPotResponse = z.infer<
  typeof ConvertEarmarkToPotResponseSchema
>;