import { z } from "zod";
import { UserSchema } from "./schemas.js";

export const UserResponseSchema = z.strictObject({ user: UserSchema });
export type UserResponse = z.infer<typeof UserResponseSchema>;
