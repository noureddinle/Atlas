import { createHash, randomUUID } from "node:crypto";
import { type Kysely, sql, type Transaction } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { createDatabase } from "../../src/client/index.js";
import type { Database } from "../../src/client/types.js";
import {
  approveOauthGrant,
  createOauthClient,
  findActiveOauthAccess,
  findActiveOauthClient,
  issueOauthCode,
  issueOauthTokens,
  redeemOauthCode,
  revokeOauthGrantByToken,
  rotateOauthRefreshToken,
} from "../../src/repositories/oauth/index.js";

const RESOURCE = "https://api.example.test/mcp";
const digest = (value: string) => createHash("sha256").update(value).digest();

class Rollback extends Error {}

describe.skipIf(!process.env.DATABASE_URL)("oauth repository", () => {
  const db: Kysely<Database> = createDatabase({ DATABASE_URL: process.env.DATABASE_URL ?? "" });
  afterAll(() => db.destroy());

  type Trx = Transaction<Database>;

  function inRollback(fn: (trx: Trx) => Promise<void>): Promise<void> {
    return db
      .transaction()
      .execute(async (trx) => {
        await fn(trx);
        throw new Rollback();
      })
      .catch((error: unknown) => {
        if (!(error instanceof Rollback)) throw error;
      });
  }

  async function seed(trx: Trx) {
    const merchant_id = randomUUID();
    const user_id = randomUUID();
    await trx
      .insertInto("users")
      .values({
        id: user_id,
        email: `${user_id}@example.test`,
        password_hash: "synthetic",
        full_name: "Test Owner",
      })
      .execute();
    await trx
      .insertInto("merchants")
      .values({ id: merchant_id, type: "company", legal_name: "Test", display_name: "Test" })
      .execute();
    await trx
      .insertInto("merchant_members")
      .values({ merchant_id, user_id, role: "owner" })
      .execute();

    const client = await createOauthClient(trx, {
      name: "Desktop client",
      redirect_uris: ["http://127.0.0.1/callback"],
    });
    const member = { client_id: client.id, merchant_id, user_id, scopes: ["accounts:read"] };
    const grant = await approveOauthGrant(trx, member);
    const binding = { client_id: client.id, grant_id: grant.id, resource: RESOURCE };

    const code = { client_id: client.id, code_hash: digest("code"), pkce_s256: digest("verifier") };
    const issueCode = () =>
      issueOauthCode(trx, {
        ...binding,
        ...code,
        redirect_uri: "http://127.0.0.1:51234/callback",
        ttl_seconds: 60,
      });
    const issueTokens = (name: string) =>
      issueOauthTokens(trx, {
        ...binding,
        access_token_hash: digest(`access-${name}`),
        access_ttl_seconds: 900,
        refresh_token_hash: digest(`refresh-${name}`),
        refresh_ttl_seconds: 3600,
      });
    const access = (name: string, resource = RESOURCE) =>
      findActiveOauthAccess(trx, { token_hash: digest(`access-${name}`), resource });
    const rotate = (name: string, client_id = client.id) =>
      rotateOauthRefreshToken(trx, { client_id, token_hash: digest(`refresh-${name}`) });

    return { client, member, grant, code, issueCode, issueTokens, access, rotate };
  }

  it("finds a registered client until it is disabled", () =>
    inRollback(async (trx) => {
      const { client } = await seed(trx);
      expect(await findActiveOauthClient(trx, client.id)).toEqual(client);

      await trx
        .updateTable("oauth_clients")
        .set({ disabled_at: sql<Date>`statement_timestamp()` })
        .where("id", "=", client.id)
        .execute();
      expect(await findActiveOauthClient(trx, client.id)).toBeUndefined();
    }));

  it("redeems a code once and revokes the grant on replay", () =>
    inRollback(async (trx) => {
      const { grant, code, issueCode, issueTokens, access } = await seed(trx);
      await issueCode();

      const wrongVerifier = { ...code, pkce_s256: digest("guess") };
      expect(await redeemOauthCode(trx, wrongVerifier)).toEqual({ outcome: "invalid" });
      expect(await redeemOauthCode(trx, code)).toEqual({
        outcome: "accepted",
        grant,
        redirect_uri: "http://127.0.0.1:51234/callback",
        resource: RESOURCE,
      });
      await issueTokens("first");

      // A stolen code without its verifier must not disconnect the user.
      expect(await redeemOauthCode(trx, wrongVerifier)).toEqual({ outcome: "invalid" });
      expect((await access("first"))?.grant).toEqual(grant);

      expect(await redeemOauthCode(trx, code)).toEqual({ outcome: "replayed", grant });
      expect(await access("first")).toBeUndefined();
    }));

  it("rotates a refresh token once and revokes the grant on replay", () =>
    inRollback(async (trx) => {
      const { grant, issueTokens, access, rotate } = await seed(trx);
      await issueTokens("first");

      expect(await rotate("first", randomUUID())).toEqual({ outcome: "invalid" });
      expect(await rotate("first")).toEqual({ outcome: "accepted", grant, resource: RESOURCE });
      await issueTokens("second");
      expect(await access("second")).toBeDefined();

      expect(await rotate("first")).toEqual({ outcome: "replayed", grant });
      expect(await access("second")).toBeUndefined();
      expect(await rotate("second")).toEqual({ outcome: "invalid" });
    }));

  it("accepts an access token only for its resource and before it expires", () =>
    inRollback(async (trx) => {
      const { grant, issueTokens, access } = await seed(trx);
      await issueTokens("first");
      expect((await access("first"))?.grant).toEqual(grant);
      expect(await access("first", "https://other.example.test/mcp")).toBeUndefined();

      await trx
        .updateTable("oauth_access_tokens")
        .set({
          created_at: sql<Date>`statement_timestamp() - interval '2 hours'`,
          expires_at: sql<Date>`statement_timestamp() - interval '1 hour'`,
        })
        .where("grant_id", "=", grant.id)
        .execute();
      expect(await access("first")).toBeUndefined();
    }));

  it("stops codes and tokens issued before a password change", () =>
    inRollback(async (trx) => {
      const { member, code, issueCode, issueTokens, access, rotate } = await seed(trx);
      await issueCode();
      await issueTokens("old");
      await trx
        .updateTable("users")
        .set({ password_changed_at: sql<Date>`statement_timestamp()` })
        .where("id", "=", member.user_id)
        .execute();

      expect(await access("old")).toBeUndefined();
      expect(await rotate("old")).toEqual({ outcome: "invalid" });
      expect(await redeemOauthCode(trx, code)).toEqual({ outcome: "invalid" });

      await issueTokens("new");
      expect(await access("new")).toBeDefined();
    }));

  it("loses access when the member is removed", () =>
    inRollback(async (trx) => {
      const { member, issueTokens, access } = await seed(trx);
      await issueTokens("first");
      await trx.deleteFrom("merchant_members").where("user_id", "=", member.user_id).execute();
      expect(await access("first")).toBeUndefined();
    }));

  it("revokes by either token and starts a new grant on the next approval", () =>
    inRollback(async (trx) => {
      const { client, member, grant, issueTokens, access } = await seed(trx);
      await issueTokens("first");
      expect(await approveOauthGrant(trx, member)).toEqual(grant);

      const token = { client_id: client.id, token_hash: digest("access-first") };
      expect(
        await revokeOauthGrantByToken(trx, { ...token, client_id: randomUUID() }),
      ).toBeUndefined();
      expect(await revokeOauthGrantByToken(trx, token)).toEqual(grant);
      expect(await access("first")).toBeUndefined();
      expect(
        await revokeOauthGrantByToken(trx, { ...token, token_hash: digest("refresh-first") }),
      ).toBeUndefined();

      expect((await approveOauthGrant(trx, member)).id).not.toBe(grant.id);
    }));
});
