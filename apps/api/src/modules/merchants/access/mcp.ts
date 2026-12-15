import type { McpReadScope } from "@atlas/contract";
import type { DatabaseClient } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { McpPrincipal } from "../../auth/identity/index.js";
import type { MerchantOperationPolicy } from "./access.js";
import { requireMerchantAccess } from "./membership.js";

/** Fresh read authorization for an MCP client, which can never do more than its user. */
export async function authorizeMcpRead(
  db: DatabaseClient,
  { grant }: McpPrincipal,
  scope: McpReadScope,
  policy: Pick<MerchantOperationPolicy, "roles">,
) {
  if (!grant.scopes.includes(scope)) {
    throw new AppError("forbidden", "This connection was not given access to this data.");
  }

  await requireMerchantAccess(db, grant.user_id, grant.merchant_id, policy.roles);

  return { merchant_id: grant.merchant_id };
}
