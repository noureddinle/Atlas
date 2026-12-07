import { randomBytes, randomUUID } from "node:crypto";
import { LocalKeyProvider } from "@atlas/crypto";
import {
  claimPotForOpening,
  confirmPotOpeningSucceeded,
  createApiKey,
  createPot,
  createSession,
  postLedgerTransaction,
  provisionPaymentProviderSafeguardAccount,
  provisionWallet,
  withTransaction,
} from "@atlas/db";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";
import { createApiCrypto } from "../../../src/modules/crypto/index.js";
import { createRecipientsService } from "../../../src/modules/recipients/index.js";
import { createTransfersService } from "../../../src/modules/transfers/index.js";
import { createIsolatedPostgres } from "../../support/postgres.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;
const validRib = "001810007800020110620221";

describe.skipIf(!adminUrl)("recipient and transfer services with PostgreSQL authorization", () => {
  const postgres = createIsolatedPostgres(
    adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres",
    "recipients",
  );
  const { db } = postgres;
  const crypto = createApiCrypto({
    apiKeyPepper: Buffer.alloc(32, 1),
    blindIndexKey: Buffer.alloc(32, 2),
    keyProvider: new LocalKeyProvider({
      keys: { test: Buffer.alloc(32, 3) },
      currentKeyId: "test",
    }),
  });
  const notifyRecipientAdded = vi.fn().mockResolvedValue(undefined);
  const recipients = createRecipientsService({
    db,
    encryptor: crypto.fieldEncryptor,
    responseEncryption: crypto.fieldEncryptor,
    notifyRecipientAdded,
  });
  const enqueueProcessing = vi.fn().mockResolvedValue(undefined);
  const transfers = createTransfersService({ db, enqueueProcessing });

  beforeAll(() => postgres.start(), 30_000);
  afterAll(() => postgres.close(), 30_000);

  async function member(merchantId: string, role: "owner" | "admin" | "viewer") {
    const user = await db
      .insertInto("users")
      .values({
        email: `${role}-${randomUUID()}@fixture.invalid`,
        full_name: "Synthetic member",
        password_hash: "synthetic",
        email_verified_at: new Date(),
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    await db
      .insertInto("merchant_members")
      .values({ merchant_id: merchantId, user_id: user.id, role })
      .execute();
    const session = await withTransaction(db, (trx) =>
      createSession(trx, {
        user_id: user.id,
        token_hash: randomBytes(32),
        expected_password_hash: "synthetic",
        idle_ttl_seconds: 1800,
        ttl_seconds: 3600,
      }),
    );
    if (!session) throw new Error("Missing session fixture");
    const context: AuthContext = {
      principal: { kind: "session", user, session },
      merchant: { merchantId, role },
    };
    return { user, context };
  }

  async function merchant() {
    const merchantId = randomUUID();
    await db
      .insertInto("merchants")
      .values({
        id: merchantId,
        type: "company",
        status: "approved",
        legal_name: "Synthetic SARL",
        display_name: "Synthetic",
        rc_number: "RC-1",
      })
      .execute();
    return { merchantId, owner: await member(merchantId, "owner") };
  }

  const body = { displayName: "Supplier", holderName: "Supplier SARL", rib: validRib };

  it("adds recipients for owner sessions only and notifies the owners", async () => {
    const { merchantId, owner } = await merchant();
    const viewer = await member(merchantId, "viewer");

    await expect(recipients.create(viewer.context, body, randomUUID())).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(
      recipients.create(owner.context, { ...body, rib: "001810007800020110620222" }, randomUUID()),
    ).rejects.toMatchObject({ code: "validation_error" });

    const key = keyHash();
    const apiKey = await withTransaction(db, (trx) =>
      createApiKey(trx, {
        merchant_id: merchantId,
        key_hash: key,
        prefix: `sk_${"r".repeat(13)}`,
        label: "Payout key",
        permissions: ["payouts:write"],
        ttl_seconds: 3600,
      }),
    );
    if (!apiKey) throw new Error("Missing API key fixture");
    const apiKeyContext: AuthContext = {
      principal: { kind: "api_key", apiKey, keyHash: key },
      merchant: { merchantId },
    };
    await expect(recipients.create(apiKeyContext, body, randomUUID())).rejects.toMatchObject({
      code: "forbidden",
    });

    const created = await recipients.create(owner.context, body, randomUUID());
    expect(created.recipient).toMatchObject({ status: "pending_confirmation", ribLast4: "0221" });
    expect(JSON.stringify(created)).not.toContain(validRib);
    expect(notifyRecipientAdded).toHaveBeenCalledWith(expect.anything(), {
      merchant_id: merchantId,
    });
  });

  it("issues an encrypted single-use challenge bound to the confirming user", async () => {
    const { merchantId, owner } = await merchant();
    const admin = await member(merchantId, "admin");
    const { recipient } = await recipients.create(owner.context, body, randomUUID());

    const key = randomUUID();
    const challenge = await recipients.startConfirmation(owner.context, recipient.id, key);
    const replay = await recipients.startConfirmation(owner.context, recipient.id, key);
    expect(replay).toEqual(challenge);

    const stored = await db
      .selectFrom("idempotency_keys")
      .select("response_body")
      .where("user_id", "=", owner.user.id)
      .where("request_path", "like", "%/confirmation-challenges")
      .executeTakeFirstOrThrow();
    expect(stored.response_body).toMatchObject({ format: "encrypted" });
    expect(JSON.stringify(stored.response_body)).not.toContain(challenge.challengeToken);

    // Another member cannot use the owner's challenge.
    await expect(
      recipients.confirm(
        admin.context,
        recipient.id,
        { challengeToken: challenge.challengeToken },
        randomUUID(),
      ),
    ).rejects.toMatchObject({ code: "conflict" });

    const confirmed = await recipients.confirm(
      owner.context,
      recipient.id,
      { challengeToken: challenge.challengeToken },
      randomUUID(),
    );
    expect(confirmed.recipient.status).toBe("active");
    await expect(
      recipients.confirm(
        owner.context,
        recipient.id,
        { challengeToken: challenge.challengeToken },
        randomUUID(),
      ),
    ).rejects.toMatchObject({ code: "conflict" });

    // A stored response is returned only after current authorization succeeds.
    await db
      .deleteFrom("merchant_members")
      .where("merchant_id", "=", merchantId)
      .where("user_id", "=", owner.user.id)
      .execute();
    await expect(
      recipients.startConfirmation(owner.context, recipient.id, key),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("requires sessions for transfers and rejects another merchant's accounts", async () => {
    const a = await merchant();
    const b = await merchant();
    const response = transfers.create(
      b.owner.context,
      { sourceAccountId: randomUUID(), destinationAccountId: randomUUID(), amountMinor: "100" },
      randomUUID(),
    );
    await expect(response).rejects.toMatchObject({ code: "not_found" });
    expect(enqueueProcessing).not.toHaveBeenCalled();
    await expect(transfers.list(a.owner.context, {})).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
  });

  it("audits a matching chat proposal and rejects changed transfer details", async () => {
    const { merchantId, owner } = await merchant();
    const { id: providerId } = await db
      .insertInto("payment_providers")
      .values({ code: `chat_${randomUUID().slice(0, 8)}`, name: "Synthetic partner", active: true })
      .returning("id")
      .executeTakeFirstOrThrow();
    const scope = { merchant_id: merchantId, payment_provider_id: providerId };
    const actor = { kind: "system", name: "api" } as const;
    const currency = "MAD" as const;
    const body = await withTransaction(db, async (trx) => {
      await trx
        .insertInto("provider_accounts")
        .values({
          ...scope,
          external_merchant_id: randomUUID(),
          active: true,
        })
        .execute();
      await trx
        .insertInto("merchant_verifications")
        .values({
          ...scope,
          method: "provider_kyc",
          status: "verified",
          level: "level_1",
          provider_reference: randomUUID(),
        })
        .execute();
      const wallet = await provisionWallet(trx, { ...scope, currency });
      if (!wallet) throw new Error("Expected a fixture wallet");
      const safeguard = await provisionPaymentProviderSafeguardAccount(trx, {
        payment_provider_id: providerId,
        currency,
        actor,
      });
      const main = { merchant_id: merchantId, wallet_id: wallet.wallet.id };
      await postLedgerTransaction(trx, {
        merchant_id: merchantId,
        type: "adjustment",
        actor,
        idempotency_key: randomUUID(),
        reason: "test.synthetic_opening_balance",
        entries: [
          { account_id: safeguard.account.id, direction: "debit", amount_minor: 1000n, currency },
          {
            account_id: wallet.accounts.available.id,
            direction: "credit",
            amount_minor: 1000n,
            currency,
          },
        ],
      });
      const pot = await createPot(trx, { ...main, name: "Taxes", actor });
      const target = { ...main, pot_id: pot.id, actor };
      await claimPotForOpening(trx, target);
      await confirmPotOpeningSucceeded(trx, {
        ...target,
        payment_provider_id: providerId,
        currency,
        provider_pot_reference: `pot-${pot.id}`,
        rib_last4: "0318",
      });
      return {
        sourceAccountId: wallet.wallet.id,
        destinationAccountId: pot.id,
        amountMinor: "100",
      };
    });

    const ref = { chatRunId: randomUUID(), actionIndex: 0 };
    const enqueueProcessing = vi.fn().mockResolvedValue(undefined);
    const service = createTransfersService({
      db,
      enqueueProcessing,
      getRunAction: async () => ({
        ...ref,
        action: { type: "transfer_proposal", requiresConfirmation: true, ...body },
      }),
    });
    const key = randomUUID();
    await expect(
      service.create(owner.context, { ...body, amountMinor: "101" }, key, ref),
    ).rejects.toMatchObject({
      code: "conflict",
      message: "The transfer details do not match the chat proposal.",
    });
    await expect(service.list(owner.context, {})).resolves.toEqual({ items: [], nextCursor: null });
    expect(enqueueProcessing).not.toHaveBeenCalled();

    const created = await service.create(owner.context, body, key, ref);
    await expect(service.create(owner.context, body, key, ref)).resolves.toEqual(created);
    expect(enqueueProcessing).toHaveBeenCalledTimes(1);

    const audit = await db
      .selectFrom("audit_logs")
      .select(["actor", "target", "data"])
      .where("merchant_id", "=", merchantId)
      .where("action", "=", "pot_transfer.requested")
      .execute();
    expect(audit).toEqual([
      {
        actor: `user:${owner.user.id}`,
        target: `pot_transfer:${created.transfer.id}`,
        data: { chat_action: { chat_run_id: ref.chatRunId, action_index: ref.actionIndex } },
      },
    ]);
  });
});

function keyHash(): string {
  return randomBytes(32).toString("hex");
}
