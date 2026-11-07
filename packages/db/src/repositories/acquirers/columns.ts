import type { Database } from "../../client/types.js";

export const acquirerColumns = [
  "id",
  "code",
  "name",
  "active",
] as const satisfies readonly (keyof Database["acquirers"])[];
