import { z } from "zod";
import { SecretTokenSchema } from "../auth/schemas.js";
import { UuidSchema } from "../common/identifiers.js";
import { MerchantParamsSchema } from "../common/params.js";
import { EmailSchema } from "../common/text.js";
import { InvitationRoleSchema } from "./schemas.js";

export const InvitationParamsSchema = MerchantParamsSchema.extend({ invitationId: UuidSchema });
export type InvitationParams = z.infer<typeof InvitationParamsSchema>;

export const CreateInvitationBodySchema = z.strictObject({
  email: EmailSchema,
  role: InvitationRoleSchema,
});
export type CreateInvitationBody = z.infer<typeof CreateInvitationBodySchema>;

export const AcceptInvitationBodySchema = z.strictObject({ token: SecretTokenSchema });
export type AcceptInvitationBody = z.infer<typeof AcceptInvitationBodySchema>;
