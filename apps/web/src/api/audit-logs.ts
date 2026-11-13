import { auditLogsContract, type MerchantParams } from "@software/contract";
import type { ApiClient, AuthCredential, RequestOptions, RouteQuery } from "./client.js";

export type AuditLogListQuery = RouteQuery<typeof auditLogsContract.list>;

/** Merchant-wide audit records; not partitioned by test/live mode. */
export function listAuditLogs(
  client: ApiClient,
  auth: AuthCredential,
  target: MerchantParams,
  query: AuditLogListQuery = {},
  options: RequestOptions = {},
) {
  return client.request(auditLogsContract.list, { auth, params: target, query, ...options });
}
