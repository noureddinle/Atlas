import { z } from "zod";

const NullableBooleanSchema = z.boolean().nullable();

export const KybScreeningMatchSchema = z.enum([
  "none",
  "possible",
  "confirmed",
]);

export type KybScreeningMatch = z.infer<typeof KybScreeningMatchSchema>;

/** Internal normalized evidence used by the KYB policy engine. */
export const KybFactsSchema = z.strictObject({
  companyFound: NullableBooleanSchema,
  companyActive: NullableBooleanSchema,
  nameMatches: NullableBooleanSchema,
  registrationMatches: NullableBooleanSchema,
  ownersIdentified: NullableBooleanSchema,
  ownersVerified: NullableBooleanSchema,
  sanctionsHit: KybScreeningMatchSchema.nullable(),
  pepHit: KybScreeningMatchSchema.nullable(),
  documentsValid: NullableBooleanSchema,
  activityCategory: z.string().trim().min(1).max(128).nullable(),
  country: z
    .string()
    .trim()
    .regex(/^[A-Z]{2}$/, "Must be an uppercase two-letter country code")
    .nullable(),
});

export type KybFacts = z.infer<typeof KybFactsSchema>;

export const UNKNOWN_KYB_FACTS: Readonly<KybFacts> = Object.freeze({
  companyFound: null,
  companyActive: null,
  nameMatches: null,
  registrationMatches: null,
  ownersIdentified: null,
  ownersVerified: null,
  sanctionsHit: null,
  pepHit: null,
  documentsValid: null,
  activityCategory: null,
  country: null,
});