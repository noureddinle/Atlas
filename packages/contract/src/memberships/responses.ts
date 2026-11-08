import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { MembershipSchema } from "./schemas.js";

export const MembershipResponseSchema = z.strictObject({ membership: MembershipSchema });
export type MembershipResponse = z.infer<typeof MembershipResponseSchema>;

export const MembershipListResponseSchema = pageSchema(MembershipSchema);
export type MembershipListResponse = z.infer<typeof MembershipListResponseSchema>;
