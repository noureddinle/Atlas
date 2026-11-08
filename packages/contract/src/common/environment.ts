import { z } from "zod";

export const EnvironmentModeSchema = z.enum(["test", "live"]);
export type EnvironmentMode = z.infer<typeof EnvironmentModeSchema>;
