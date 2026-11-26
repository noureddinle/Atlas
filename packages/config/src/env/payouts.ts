import { z } from "zod";

const basisPointsSchema = z
  .union([
    z.number(),
    z
      .string()
      .regex(/^(0|[1-9][0-9]{0,4})$/)
      .pipe(z.coerce.number()),
  ])
  .pipe(z.number().int().min(0).max(10_000));

export const payoutsEnvSchema = z.object({
  PAYOUT_FEE_BASIS_POINTS: basisPointsSchema.default(200),
});

export type PayoutsConfig = z.infer<typeof payoutsEnvSchema>;