import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { InvitationSchema } from "./schemas.js";

export const InvitationResponseSchema = z.strictObject({ invitation: InvitationSchema });
export type InvitationResponse = z.infer<typeof InvitationResponseSchema>;

export const InvitationListResponseSchema = pageSchema(InvitationSchema);
export type InvitationListResponse = z.infer<typeof InvitationListResponseSchema>;
