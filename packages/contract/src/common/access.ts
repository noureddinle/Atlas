import { z } from "zod";

export const MemberRoleSchema = z.enum(["owner", "admin", "developer", "viewer"]);
export type MemberRole = z.infer<typeof MemberRoleSchema>;

export const ApiKeyPermissionSchema = z.enum([
  "payments:read",
  "payments:write",
  "payment_links:read",
  "payment_links:write",
  "checkout:read",
  "checkout:write",
  "refunds:read",
  "refunds:write",
  "wallets:read",
  "earmarks:read",
  "earmarks:write",
  "payouts:read",
  "payouts:write",
  "webhooks:read",
  "webhooks:write",
  "customers:read",
  "customers:write",
  "products:read",
  "products:write",
  "prices:read",
  "prices:write",
  "plans:read",
  "plans:write",
  "invoices:read",
  "invoices:write",
  "subscriptions:read",
  "subscriptions:write",
  "tax_rates:read",
  "tax_rates:write",
  "pots:read",
  "pots:write",
]);

export type ApiKeyPermission = z.infer<typeof ApiKeyPermissionSchema>;
