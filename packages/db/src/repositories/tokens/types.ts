import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { authTokenColumns } from "./columns.js";

type AuthTokenRow = Selectable<Database["auth_tokens"]>;

export type AuthToken = Pick<AuthTokenRow, (typeof authTokenColumns)[number]>;

export type AuthTokenPurpose = AuthTokenRow["purpose"];

export interface IssueAuthTokenInput {
  user_id: string;
  expected_email: string;
  purpose: AuthTokenPurpose;
  token_hash: Buffer;
  ttl_seconds: number;
  /** Under the user lock; throttles reissue across API instances. */
  min_issue_interval_seconds?: number;
}

export interface FindAuthTokenInput {
  token_hash: Buffer;
  purpose: AuthTokenPurpose;
}
