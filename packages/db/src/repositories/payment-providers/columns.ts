import type { Database } from "../../client/types.js";

export const paymentProviderColumns = [
  "id",
  "code",
  "name",
  "active",
] as const satisfies readonly (keyof Database["payment_providers"])[];
