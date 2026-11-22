import { z } from "zod";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";
import { VerificationProviderEnvironmentSchema } from "../verifications/schemas.js";

export const ResourceChangeKindSchema = z.enum([
  "chat_run",
  "payment",
  "payout",
  "refund",
  "checkout_session",
  "verification_case",
  "invoice",
  "subscription",
  "transaction_feed",
]);

export type ResourceChangeKind = z.infer<typeof ResourceChangeKindSchema>;

const ModeScopedResourceChangeTargetSchema = z.strictObject({
  resource: ResourceChangeKindSchema.exclude(["verification_case"]),
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  resourceId: UuidSchema,
});

const VerificationCaseResourceChangeTargetSchema = z.strictObject({
  resource: z.literal("verification_case"),
  merchantId: UuidSchema,
  providerEnvironment: VerificationProviderEnvironmentSchema,
  resourceId: UuidSchema,
});

/** Scoped identifiers used to subscribe and reload authorized state. */
export const ResourceChangeTargetSchema = z.discriminatedUnion("resource", [
  ModeScopedResourceChangeTargetSchema,
  VerificationCaseResourceChangeTargetSchema,
]);

export type ResourceChangeTarget = z.infer<typeof ResourceChangeTargetSchema>;

const notificationVersion = {
  version: z.literal(1),
};

export const ResourceChangeNotificationSchema = z.discriminatedUnion("resource", [
  ModeScopedResourceChangeTargetSchema.extend(notificationVersion),
  VerificationCaseResourceChangeTargetSchema.extend(notificationVersion),
]);

export type ResourceChangeNotification = z.infer<typeof ResourceChangeNotificationSchema>;
