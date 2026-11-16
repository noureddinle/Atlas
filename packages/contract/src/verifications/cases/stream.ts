import { z } from "zod";
import { HostedVerificationCaseResponseSchema } from "./schemas.js";

/** Current authorized case state, sent initially and when it changes. */
export const VerificationCaseSnapshotEventSchema = z.strictObject({
  type: z.literal("verification.case.snapshot"),
  data: HostedVerificationCaseResponseSchema,
});

export type VerificationCaseSnapshotEvent = z.infer<typeof VerificationCaseSnapshotEventSchema>;

export const VerificationCaseStreamErrorEventSchema = z.strictObject({
  type: z.literal("verification.case.stream.error"),
  data: z.strictObject({
    code: z.enum(["access_denied", "stream_unavailable"]),
  }),
});

export type VerificationCaseStreamErrorEvent = z.infer<
  typeof VerificationCaseStreamErrorEventSchema
>;

export const VerificationCaseStreamEventSchema = z.discriminatedUnion("type", [
  VerificationCaseSnapshotEventSchema,
  VerificationCaseStreamErrorEventSchema,
]);

export type VerificationCaseStreamEvent = z.infer<typeof VerificationCaseStreamEventSchema>;
