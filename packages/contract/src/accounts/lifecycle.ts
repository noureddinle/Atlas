import { z } from "zod";

export const AccountKindSchema = z.enum(["main", "pot"]);
export type AccountKind = z.infer<typeof AccountKindSchema>;

export const AccountStatusSchema = z.enum([
  "opening",
  "active",
  "frozen",
  "closing",
  "closed",
  "failed",
]);
export type AccountStatus = z.infer<typeof AccountStatusSchema>;