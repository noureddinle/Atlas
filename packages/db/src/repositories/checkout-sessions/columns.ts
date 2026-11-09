import type { Database } from "../../client/types.js";

// Default projection: no token digest and no customer contact data.
export const checkoutSessionColumns = [
  "id",
  "merchant_id",
  "wallet_id",
  "mode",
  "status",
  "payment_link_id",
  "payment_id",
  "amount_minor",
  "currency",
  "locale",
  "success_url",
  "cancel_url",
  "branding",
  "metadata",
  "expires_at",
  "completed_at",
  "created_at",
] as const satisfies readonly (keyof Database["checkout_sessions"])[];

export const checkoutContactColumns = [
  "customer_email",
  "customer_phone",
  "customer_name",
] as const satisfies readonly (keyof Database["checkout_sessions"])[];

export const checkoutLineItemColumns = [
  "id",
  "checkout_session_id",
  "name",
  "quantity",
  "unit_amount_minor",
  "image_url",
] as const satisfies readonly (keyof Database["checkout_line_items"])[];
