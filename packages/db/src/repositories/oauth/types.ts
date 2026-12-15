import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { oauthGrantColumns } from "./columns.js";

type OauthClientRow = Selectable<Database["oauth_clients"]>;
type OauthGrantRow = Selectable<Database["oauth_grants"]>;
type OauthCodeRow = Selectable<Database["oauth_authorization_codes"]>;
type OauthAccessTokenRow = Selectable<Database["oauth_access_tokens"]>;

export type OauthClient = Pick<OauthClientRow, "id" | "name"> & { redirect_uris: string[] };

export interface CreateOauthClientInput {
  name: string;
  redirect_uris: readonly string[];
}

export type OauthGrant = Pick<OauthGrantRow, (typeof oauthGrantColumns)[number]>;

export type ApproveOauthGrantInput = Pick<
  OauthGrantRow,
  "client_id" | "merchant_id" | "user_id"
> & {
  scopes: readonly string[];
};

export type IssueOauthCodeInput = Pick<
  OauthCodeRow,
  "client_id" | "grant_id" | "redirect_uri" | "resource" | "code_hash" | "pkce_s256"
> & { ttl_seconds: number };

export type RedeemOauthCodeInput = Pick<OauthCodeRow, "client_id" | "code_hash" | "pkce_s256">;

export type IssueOauthTokensInput = Pick<
  OauthAccessTokenRow,
  "client_id" | "grant_id" | "resource"
> & {
  access_token_hash: Buffer;
  access_ttl_seconds: number;
  refresh_token_hash: Buffer;
  refresh_ttl_seconds: number;
};

export type OauthTokenTarget = Pick<OauthAccessTokenRow, "client_id" | "token_hash">;

export type FindOauthAccessTokenInput = Pick<OauthAccessTokenRow, "token_hash" | "resource">;

/** The grant behind a valid access token. */
export interface OauthAccess {
  grant: OauthGrant;
  expires_at: Date;
}

/** A replayed credential has already revoked its grant. */
type OauthRejection = { outcome: "invalid" } | { outcome: "replayed"; grant: OauthGrant };

export type OauthCodeRedemption =
  | ({ outcome: "accepted"; grant: OauthGrant } & Pick<OauthCodeRow, "redirect_uri" | "resource">)
  | OauthRejection;

export type OauthRefreshRotation =
  | ({ outcome: "accepted"; grant: OauthGrant } & Pick<OauthAccessTokenRow, "resource">)
  | OauthRejection;
