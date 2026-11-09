import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { normalizeLedgerScope, normalizeLedgerUuid } from "../ledger/validation.js";
import { webhookEndpointColumns } from "./columns.js";
import type { WebhookEndpointCredentials, WebhookEndpointTarget } from "./types.js";

/** Trusted rotation/configuration only. Default endpoint queries never select the secret. */
export function findWebhookEndpointCredentials(
  db: Kysely<Database>,
  input: WebhookEndpointTarget,
): Promise<WebhookEndpointCredentials | undefined> {
  const scope = normalizeLedgerScope(input);
  return db
    .selectFrom("webhook_endpoints")
    .select([...webhookEndpointColumns, "secret_encrypted"])
    .where("id", "=", normalizeLedgerUuid(input.endpoint_id))
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .executeTakeFirst();
}
