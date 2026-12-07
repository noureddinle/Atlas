import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDatabase, withTransaction } from "../../src/client/index.js";
import {
  AccountApplicationError,
  AccountApplicationOutcomeConflictError,
  applyRecipientVerificationResult,
  cancelPotTransferRequest,
  claimAccountApplicationSubmission,
  claimMainAccountOpening,
  claimPaymentForProcessing,
  claimPayoutForProcessing,
  claimPotForClosing,
  claimPotForOpening,
  claimPotTransferForProcessing,
  claimRecipientVerificationDispatch,
  closePot,
  confirmMainAccountOpeningActivated,
  confirmPaymentSucceeded,
  confirmPayoutFailed,
  confirmPayoutPaid,
  confirmPotClosed,
  confirmPotClosureRefused,
  confirmPotOpeningSucceeded,
  confirmPotTransferSucceeded,
  confirmRecipient,
  createAccountApplication,
  createPayment,
  createPot,
  createRecipient,
  createRecipientVerificationRequest,
  disableRecipient,
  findAccount,
  findAccountBalance,
  findRecipientById,
  findRecipientCredentialsById,
  findWalletBalance,
  findWalletByScope,
  findWalletLimits,
  issueRecipientConfirmationChallenge,
  LedgerPostingError,
  listAccounts,
  listMerchantRecipientVerifications,
  listRecipients,
  MainAccountOpeningError,
  PayoutError,
  PotError,
  PotTransferError,
  postLedgerTransaction,
  provisionPaymentProviderReceivableAccount,
  provisionPaymentProviderSafeguardAccount,
  provisionWallet,
  RecipientError,
  RecipientVerificationConflictError,
  recordAccountApplicationResult,
  recordAccountReconciliation,
  recordRecipientVerificationSubmission,
  requestPayout,
  requestPotTransfer,
  submitAccountApplication,
  withReconciliationTransaction,
} from "../../src/index.js";

const url = process.env.DATABASE_URL;
const system = { kind: "system", name: "api" } as const;
const businessLimits = {
  max_balance_minor: 1_000_000_000n,
  max_monthly_in_minor: 5_000_000_000n,
  max_single_txn_minor: 100_000_000n,
};

/**
 * Repository and SQL-guard acceptance for Main account openings with synthetic
 * partner outcomes. No real partner is contacted; money movement is ledger-only.
 */
describe.skipIf(!url)("Main account openings, transfers and recipients PostgreSQL", () => {
  const db = createDatabase({ DATABASE_URL: url ?? "" });
  let providerId: number;
  let profileId: string;
  let safeguardId: string;

  beforeAll(async () => {
    const provider = await db
      .insertInto("payment_providers")
      .values({ code: `partner_${randomUUID().slice(0, 8)}`, name: "Synthetic partner" })
      .returning("id")
      .executeTakeFirstOrThrow();
    providerId = provider.id;
    const profile = await db
      .insertInto("account_limit_profiles")
      .values({
        payment_provider_id: providerId,
        currency: "MAD",
        ...businessLimits,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    profileId = profile.id;
    const safeguard = await withTransaction(db, (trx) =>
      provisionPaymentProviderSafeguardAccount(trx, {
        payment_provider_id: providerId,
        currency: "MAD",
        actor: system,
      }),
    );
    safeguardId = safeguard.account.id;
    await withTransaction(db, (trx) =>
      provisionPaymentProviderReceivableAccount(trx, {
        payment_provider_id: providerId,
        currency: "MAD",
        actor: system,
      }),
    );
  });

  afterAll(() => db.destroy());

  async function merchant(paymentProviderId = providerId) {
    const merchantId = randomUUID();
    const user = await db
      .insertInto("users")
      .values({
        email: `owner-${randomUUID()}@fixture.invalid`,
        full_name: "Synthetic owner",
        password_hash: "synthetic",
        email_verified_at: new Date(),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    await db
      .insertInto("merchants")
      .values({
        id: merchantId,
        type: "company",
        status: "approved",
        legal_name: "Synthetic SARL",
        display_name: "Synthetic",
        rc_number: "RC-1",
        ice: "001",
        activity: "Retail",
        city: "Rabat",
      })
      .execute();
    await db
      .insertInto("merchant_members")
      .values({ merchant_id: merchantId, user_id: user.id, role: "owner" })
      .execute();
    await db
      .insertInto("provider_accounts")
      .values({
        merchant_id: merchantId,
        payment_provider_id: paymentProviderId,
        external_merchant_id: randomUUID(),
      })
      .execute();
    await db
      .insertInto("merchant_verifications")
      .values({
        merchant_id: merchantId,
        payment_provider_id: paymentProviderId,
        method: "provider_kyc",
        provider_reference: randomUUID(),
        status: "verified",
        level: "level_2",
      })
      .execute();
    return { merchantId, userId: user.id };
  }

  async function approvedApplication(
    merchantId: string,
    userId: string,
    paymentProviderId = providerId,
  ) {
    const application = await withTransaction(db, (trx) =>
      createAccountApplication(trx, {
        merchant_id: merchantId,
        payment_provider_id: paymentProviderId,
        created_by: userId,
        activity: "Retail",
        address_line: "1 Synthetic street",
        city: "Rabat",
        expected_monthly_volume_minor: 100_000n,
        actor: system,
      }),
    );
    const target = { merchant_id: merchantId, application_id: application.id, actor: system };
    await withTransaction(db, (trx) =>
      submitAccountApplication(trx, { ...target, submitted_by: userId }),
    );
    await withTransaction(db, (trx) => claimAccountApplicationSubmission(trx, target));
    return { application, target };
  }

  /** Approval, opening claim and a synthetic provider-confirmed activation. */
  async function mainAccountOpening() {
    const { merchantId, userId } = await merchant();
    const { target } = await approvedApplication(merchantId, userId);
    const approved = await withTransaction(db, (trx) =>
      recordAccountApplicationResult(trx, {
        ...target,
        payment_provider_id: providerId,
        provider_application_reference: `app-${randomUUID()}`,
        status: "approved",
      }),
    );
    const opening = approved.main_account_opening;
    if (!opening) throw new Error("Approval must create an opening");
    const openingTarget = {
      merchant_id: merchantId,
      main_account_opening_id: opening.id,
      actor: system,
    };
    await withTransaction(db, (trx) => claimMainAccountOpening(trx, openingTarget));
    const activated = await withTransaction(db, (trx) =>
      confirmMainAccountOpeningActivated(trx, {
        ...openingTarget,
        payment_provider_id: providerId,
        provider_account_reference: `main-${randomUUID()}`,
        rib_last4: "0221",
      }),
    );
    const walletId = activated.main_account_opening.wallet_id;
    if (!walletId) throw new Error("Activation must bind the Main wallet");
    return { merchantId, userId, opening: activated.main_account_opening, mainId: walletId };
  }

  async function fundMain(merchantId: string, mainId: string, amount: bigint) {
    const available = await db
      .selectFrom("ledger_accounts")
      .select("id")
      .where("wallet_id", "=", mainId)
      .where("type", "=", "merchant_available")
      .executeTakeFirstOrThrow();
    // Synthetic incoming settlement into the Main account's available bucket.
    await withTransaction(db, (trx) =>
      postLedgerTransaction(trx, {
        merchant_id: merchantId,
        type: "adjustment",
        actor: system,
        idempotency_key: randomUUID(),
        reason: "test.synthetic_incoming_funds",
        entries: [
          { account_id: safeguardId, direction: "debit", amount_minor: amount, currency: "MAD" },
          {
            account_id: available.id,
            direction: "credit",
            amount_minor: amount,
            currency: "MAD",
          },
        ],
      }),
    );
  }

  async function activePot(merchantId: string, mainId: string, name = "Taxes") {
    const pot = await withTransaction(db, (trx) =>
      createPot(trx, { merchant_id: merchantId, wallet_id: mainId, name, actor: system }),
    );
    const target = { merchant_id: merchantId, pot_id: pot.id, actor: system };
    await withTransaction(db, (trx) => claimPotForOpening(trx, target));
    await withTransaction(db, (trx) =>
      confirmPotOpeningSucceeded(trx, {
        ...target,
        wallet_id: mainId,
        payment_provider_id: providerId,
        currency: "MAD",
        provider_pot_reference: `pot-${pot.id}`,
        rib_last4: "0318",
      }),
    );
    return pot.id;
  }

  async function recipient(merchantId: string, userId: string, confirm = true) {
    const recipientId = randomUUID();
    await withTransaction(db, (trx) =>
      createRecipient(trx, {
        merchant_id: merchantId,
        recipient_id: recipientId,
        display_name: "Supplier",
        holder_name: "Supplier SARL",
        bank_name: null,
        rib_encrypted: Buffer.from("synthetic-ciphertext"),
        rib_last4: "6066",
        actor: system,
      }),
    );
    if (confirm) await approve(merchantId, userId, recipientId);
    return recipientId;
  }

  async function approve(merchantId: string, userId: string, recipientId: string) {
    const approval = {
      merchant_id: merchantId,
      recipient_id: recipientId,
      user_id: userId,
      token_hash: randomBytes(32),
      actor: { kind: "user" as const, id: userId },
    };
    await withTransaction(db, async (trx) => {
      await issueRecipientConfirmationChallenge(trx, { ...approval, ttl_seconds: 600 });
      await confirmRecipient(trx, approval);
    });
  }

  async function totals(merchantId: string, mainId: string) {
    const page = await listAccounts(db, { merchant_id: merchantId });
    let sum = 0n;
    for (const account of page.items) {
      const balance = await findAccountBalance(db, {
        merchant_id: merchantId,
        account_id: account.id,
      });
      if (!balance) throw new Error("Missing balance");
      sum += balance.available_minor + balance.reserved_minor;
    }
    const wallet = await findWalletBalance(db, {
      merchant_id: merchantId,
      wallet_id: mainId,
      currency: "MAD",
    });
    if (!wallet) throw new Error("Missing wallet");
    return {
      accounts: sum,
      ledger: wallet.available_minor + wallet.reserved_minor + wallet.pots_minor,
    };
  }

  async function transfer(
    merchantId: string,
    source: string,
    destination: string,
    amount: bigint,
    key = randomUUID(),
  ) {
    const requested = await withTransaction(db, (trx) =>
      requestPotTransfer(trx, {
        merchant_id: merchantId,
        source_account_id: source,
        destination_account_id: destination,
        amount_minor: amount,
        idempotency_key: key,
        actor: system,
      }),
    );
    return requested.transfer;
  }

  async function completeTransfer(merchantId: string, transferId: string) {
    const target = { merchant_id: merchantId, pot_transfer_id: transferId, actor: system };
    const claim = await withTransaction(db, (trx) => claimPotTransferForProcessing(trx, target));
    return withTransaction(db, (trx) =>
      confirmPotTransferSucceeded(trx, {
        ...target,
        payment_provider_id: providerId,
        source_provider_pot_reference: claim.source_provider_pot_reference,
        destination_provider_pot_reference: claim.destination_provider_pot_reference,
        provider_transfer_reference: `ptr-${transferId}`,
        amount_minor: claim.transfer.amount_minor,
        currency: "MAD",
      }),
    );
  }

  it("never opens an account from a rejected application", async () => {
    const { merchantId, userId } = await merchant();
    const { application, target } = await approvedApplication(merchantId, userId);
    const reference = `app-${randomUUID()}`;
    const rejected = await withTransaction(db, (trx) =>
      recordAccountApplicationResult(trx, {
        ...target,
        payment_provider_id: providerId,
        provider_application_reference: reference,
        status: "rejected",
      }),
    );
    expect(rejected.application.status).toBe("rejected");
    expect(rejected.main_account_opening).toBeNull();

    // A later approval for the same request conflicts with the recorded decision.
    await expect(
      withTransaction(db, (trx) =>
        recordAccountApplicationResult(trx, {
          ...target,
          payment_provider_id: providerId,
          provider_application_reference: reference,
          status: "approved",
        }),
      ),
    ).rejects.toBeInstanceOf(AccountApplicationOutcomeConflictError);

    // The database refuses an opening even when application code is bypassed.
    await expect(
      db
        .insertInto("main_account_openings")
        .values({
          merchant_id: merchantId,
          application_id: application.id,
          payment_provider_id: providerId,
          limit_profile_id: profileId,
        })
        .execute(),
    ).rejects.toThrow("Main account openings require an approved application");
    expect(await listAccounts(db, { merchant_id: merchantId })).toEqual({
      items: [],
      next_cursor: null,
    });
  });

  it("keeps one open application and activates only on a recorded provider outcome", async () => {
    const { merchantId, userId } = await merchant();
    const { target } = await approvedApplication(merchantId, userId);
    await expect(approvedApplication(merchantId, userId)).rejects.toBeInstanceOf(
      AccountApplicationError,
    );

    const approved = await withTransaction(db, (trx) =>
      recordAccountApplicationResult(trx, {
        ...target,
        payment_provider_id: providerId,
        provider_application_reference: `app-${randomUUID()}`,
        status: "approved",
      }),
    );
    const opening = approved.main_account_opening;
    if (!opening) throw new Error("Missing opening");
    expect(opening).toMatchObject({ status: "opening", wallet_id: null });

    // Approval alone cannot fabricate an active Main account.
    await expect(
      db
        .updateTable("main_account_openings")
        .set({ status: "active", provider_account_reference: "fabricated", rib_last4: "0000" })
        .where("id", "=", opening.id)
        .execute(),
    ).rejects.toThrow();

    const openingTarget = {
      merchant_id: merchantId,
      main_account_opening_id: opening.id,
      actor: system,
    };
    const first = await withTransaction(db, (trx) => claimMainAccountOpening(trx, openingTarget));
    const retry = await withTransaction(db, (trx) => claimMainAccountOpening(trx, openingTarget));
    expect(first.claimed).toBe(true);
    expect(retry).toMatchObject({
      claimed: false,
      provider_idempotency_key: first.provider_idempotency_key,
    });

    const result = {
      ...openingTarget,
      payment_provider_id: providerId,
      provider_account_reference: `main-${randomUUID()}`,
      rib_last4: "0221",
    };
    const activated = await withTransaction(db, (trx) =>
      confirmMainAccountOpeningActivated(trx, result),
    );
    const replayed = await withTransaction(db, (trx) =>
      confirmMainAccountOpeningActivated(trx, result),
    );
    expect(replayed).toMatchObject({ replayed: true });
    expect(replayed.main_account_opening.wallet_id).toBe(activated.main_account_opening.wallet_id);
    const wallets = await db
      .selectFrom("wallets")
      .select("id")
      .where("merchant_id", "=", merchantId)
      .execute();
    expect(wallets).toEqual([{ id: activated.main_account_opening.wallet_id }]);
    await expect(approvedApplication(merchantId, userId)).rejects.toMatchObject({
      code: "main_account_opening_exists",
    });
  });

  it("scopes recipient pagination and credentials to the owning merchant", async () => {
    const a = await merchant();
    const b = await merchant();
    const first = await recipient(a.merchantId, a.userId, false);
    const second = await recipient(a.merchantId, a.userId, false);
    const foreign = await recipient(b.merchantId, b.userId, false);
    const scope = { merchant_id: a.merchantId };

    const page = await listRecipients(db, { ...scope, limit: 1 });
    expect(page.items.map((item) => item.id)).toEqual([second]);
    expect(page.next_cursor).toBe(second);
    expect(page.items[0]).not.toHaveProperty("rib_encrypted");
    const next = await listRecipients(db, { ...scope, limit: 1, after_recipient_id: second });
    expect(next.items.map((item) => item.id)).toEqual([first]);
    expect(next.next_cursor).toBeNull();
    expect(await listRecipients(db, { ...scope, after_recipient_id: foreign })).toEqual({
      items: [],
      next_cursor: null,
    });
    expect(await findRecipientById(db, { ...scope, recipient_id: foreign })).toBeUndefined();
    expect(
      await findRecipientCredentialsById(db, { ...scope, recipient_id: foreign }),
    ).toBeUndefined();
    expect(await findRecipientCredentialsById(db, { ...scope, recipient_id: first })).toMatchObject(
      { rib_encrypted: Buffer.from("synthetic-ciphertext") },
    );

    await approve(a.merchantId, a.userId, first);
    expect(
      (await listRecipients(db, { ...scope, status: "active" })).items.map((r) => r.id),
    ).toEqual([first]);
  });

  it("keeps recipient verification retries stable and rejects reused partner references", async () => {
    const { merchantId, userId } = await merchant();
    const recipientId = await recipient(merchantId, userId, false);
    const scope = {
      merchant_id: merchantId,
      recipient_id: recipientId,
      payment_provider_id: providerId,
    };
    const request = () =>
      withTransaction(db, (trx) =>
        createRecipientVerificationRequest(trx, { ...scope, method: "name_check" }),
      );
    const first = await request();
    const second = await request();
    if (!first || !second) throw new Error("Verification fixtures must be created");
    const firstTarget = { ...scope, verification_id: first.id };
    const secondTarget = { ...scope, verification_id: second.id };
    const claim = (target: typeof firstTarget) =>
      withTransaction(db, (trx) => claimRecipientVerificationDispatch(trx, target));
    const claimed = await claim(firstTarget);
    const retried = await claim(firstTarget);
    expect(claimed).toMatchObject({
      kind: "claimed",
      provider_idempotency_key: `software:account-verification:${first.id}`,
    });
    expect(retried).toMatchObject({
      kind: "recovery_required",
      provider_idempotency_key: `software:account-verification:${first.id}`,
    });
    await claim(secondTarget);

    const reference = `verification-${randomUUID()}`;
    const record = (target: typeof firstTarget) =>
      withTransaction(db, (trx) =>
        recordRecipientVerificationSubmission(trx, { ...target, provider_reference: reference }),
      );
    expect(await record(firstTarget)).toMatchObject({ replayed: false });
    expect(await record(firstTarget)).toMatchObject({ replayed: true });
    await expect(record(secondTarget)).rejects.toBeInstanceOf(RecipientVerificationConflictError);

    const result = await withTransaction(db, (trx) =>
      applyRecipientVerificationResult(trx, {
        ...firstTarget,
        provider_reference: reference,
        expected_status: "pending",
        status: "verified",
      }),
    );
    expect(result).toMatchObject({ recipient_id: recipientId, status: "verified" });
    expect(await findRecipientById(db, scope)).toMatchObject({
      recipient_status: "pending_confirmation",
    });
    const page = await listMerchantRecipientVerifications(db, { ...scope, limit: 1 });
    expect(page.items.map((item) => item.id)).toEqual([second.id]);
    const next = await listMerchantRecipientVerifications(db, {
      ...scope,
      limit: 1,
      after_verification_id: second.id,
    });
    expect(next.items.map((item) => item.id)).toEqual([first.id]);
    expect(next.next_cursor).toBeNull();
  });

  it("credits incoming money to Main and keeps a separate ledger balance per account", async () => {
    const { merchantId, mainId } = await mainAccountOpening();
    const potId = await activePot(merchantId, mainId);
    await fundMain(merchantId, mainId, 10_000n);

    // Payment links and checkout route money to the merchant's Main wallet.
    expect((await findWalletByScope(db, { merchant_id: merchantId, currency: "MAD" }))?.id).toBe(
      mainId,
    );
    const main = await findAccountBalance(db, { merchant_id: merchantId, account_id: mainId });
    const pot = await findAccountBalance(db, { merchant_id: merchantId, account_id: potId });
    expect(main).toMatchObject({ available_minor: 10_000n, reserved_minor: 0n });
    expect(main?.account).toMatchObject({ kind: "main", status: "active", rib_last4: "0221" });
    expect(pot).toMatchObject({ available_minor: 0n, reserved_minor: 0n });
    expect(pot?.account).toMatchObject({ kind: "pot", wallet_id: mainId, rib_last4: "0318" });
  });

  it("moves money Main to pot, pot to pot and pot to Main while conserving funds", async () => {
    const { merchantId, mainId } = await mainAccountOpening();
    const taxes = await activePot(merchantId, mainId, "Taxes");
    const payroll = await activePot(merchantId, mainId, "Payroll");
    await fundMain(merchantId, mainId, 10_000n);
    const start = await totals(merchantId, mainId);
    expect(start).toEqual({ accounts: 10_000n, ledger: 10_000n });

    const key = randomUUID();
    const first = await transfer(merchantId, mainId, taxes, 3_000n, key);
    const retried = await transfer(merchantId, mainId, taxes, 3_000n, key);
    expect(retried.id).toBe(first.id);
    expect(await totals(merchantId, mainId)).toEqual(start);
    await completeTransfer(merchantId, first.id);
    expect(await totals(merchantId, mainId)).toEqual(start);

    const potToPot = await transfer(merchantId, taxes, payroll, 1_000n);
    await completeTransfer(merchantId, potToPot.id);
    const potToMain = await transfer(merchantId, payroll, mainId, 400n);
    await completeTransfer(merchantId, potToMain.id);

    const balance = (accountId: string) =>
      findAccountBalance(db, { merchant_id: merchantId, account_id: accountId });
    expect((await balance(mainId))?.available_minor).toBe(7_400n);
    expect((await balance(taxes))?.available_minor).toBe(2_000n);
    expect((await balance(payroll))?.available_minor).toBe(600n);
    expect(await totals(merchantId, mainId)).toEqual(start);
    const journals = await db
      .selectFrom("ledger_transactions")
      .select(sql<string>`count(*)::text`.as("count"))
      .where("pot_transfer_id", "=", first.id)
      .executeTakeFirstOrThrow();
    expect(journals.count).toBe("2");
  });

  it("releases reservations of canceled transfers and failed payouts exactly once", async () => {
    const { merchantId, userId, mainId } = await mainAccountOpening();
    const potId = await activePot(merchantId, mainId);
    const recipientId = await recipient(merchantId, userId);
    await fundMain(merchantId, mainId, 10_000n);
    const funded = await transfer(merchantId, mainId, potId, 5_000n);
    await completeTransfer(merchantId, funded.id);

    const pending = await transfer(merchantId, potId, mainId, 2_000n);
    expect(
      (await findAccountBalance(db, { merchant_id: merchantId, account_id: potId }))
        ?.reserved_minor,
    ).toBe(2_000n);
    const cancel = { merchant_id: merchantId, pot_transfer_id: pending.id, actor: system };
    await withTransaction(db, (trx) => cancelPotTransferRequest(trx, cancel));
    expect(await withTransaction(db, (trx) => cancelPotTransferRequest(trx, cancel))).toMatchObject(
      { replayed: true },
    );

    const payout = await withTransaction(db, (trx) =>
      requestPayout(trx, {
        merchant_id: merchantId,
        source_account_id: potId,
        recipient_id: recipientId,
        currency: "MAD",
        amount_minor: 1_000n,
        fee_minor: 20n,
        idempotency_key: randomUUID(),
        actor: system,
      }),
    );
    expect(payout.payout).toMatchObject({ source_pot_id: potId, recipient_verification_id: null });
    expect(
      (await findAccountBalance(db, { merchant_id: merchantId, account_id: potId }))
        ?.reserved_minor,
    ).toBe(1_020n);
    const target = { merchant_id: merchantId, payout_id: payout.payout.id, actor: system };
    await withTransaction(db, (trx) => claimPayoutForProcessing(trx, target));
    const failure = {
      ...target,
      payment_provider_id: providerId,
      provider_transfer_reference: `po-${payout.payout.id}`,
      amount_minor: 1_000n,
      currency: "MAD",
      failure_code: "rejected" as const,
    };
    await withTransaction(db, (trx) => confirmPayoutFailed(trx, failure));
    expect(await withTransaction(db, (trx) => confirmPayoutFailed(trx, failure))).toMatchObject({
      replayed: true,
    });

    expect(
      await findAccountBalance(db, { merchant_id: merchantId, account_id: potId }),
    ).toMatchObject({ available_minor: 5_000n, reserved_minor: 0n });
    expect(await totals(merchantId, mainId)).toEqual({ accounts: 10_000n, ledger: 10_000n });
  });

  it("pays only active recipients, in persistence as well as in the repository", async () => {
    const { merchantId, userId, mainId } = await mainAccountOpening();
    await fundMain(merchantId, mainId, 10_000n);
    const pending = await recipient(merchantId, userId, false);
    const payout = (recipientId: string) =>
      withTransaction(db, (trx) =>
        requestPayout(trx, {
          merchant_id: merchantId,
          source_account_id: mainId,
          recipient_id: recipientId,
          currency: "MAD",
          amount_minor: 1_000n,
          fee_minor: 20n,
          idempotency_key: randomUUID(),
          actor: system,
        }),
      );

    await expect(payout(pending)).rejects.toMatchObject({ code: "recipient_not_eligible" });

    // Legacy ownership verification does not activate a recipient.
    await db
      .insertInto("recipient_verifications")
      .values({
        merchant_id: merchantId,
        recipient_id: pending,
        payment_provider_id: providerId,
        method: "name_check",
        status: "verified",
        provider_reference: randomUUID(),
      })
      .execute();
    await expect(payout(pending)).rejects.toBeInstanceOf(PayoutError);

    // The SQL guard refuses a payout row for a pending recipient even without the repository.
    const provider = await db
      .selectFrom("provider_accounts")
      .select("id")
      .where("merchant_id", "=", merchantId)
      .executeTakeFirstOrThrow();
    await expect(
      db
        .insertInto("payouts")
        .values({
          merchant_id: merchantId,
          wallet_id: mainId,
          recipient_id: pending,
          amount_minor: 1n,
          idempotency_key: randomUUID(),
          request_hash: "a".repeat(64),
          payment_provider_id: providerId,
          provider_account_id: provider.id,
        })
        .execute(),
    ).rejects.toThrow("Payouts require an active confirmed recipient");

    await approve(merchantId, userId, pending);
    const accepted = await payout(pending);
    expect(accepted.payout.status).toBe("requested");

    await withTransaction(db, (trx) =>
      disableRecipient(trx, { merchant_id: merchantId, recipient_id: pending, actor: system }),
    );
    await expect(payout(pending)).rejects.toMatchObject({ code: "recipient_not_eligible" });
    // The earlier request is not dispatched to a recipient disabled since.
    await expect(
      withTransaction(db, (trx) =>
        claimPayoutForProcessing(trx, {
          merchant_id: merchantId,
          payout_id: accepted.payout.id,
          actor: system,
        }),
      ),
    ).rejects.toMatchObject({ code: "recipient_not_eligible" });
  });

  it("rejects references to another merchant's accounts, recipients and challenges", async () => {
    const a = await mainAccountOpening();
    const b = await mainAccountOpening();
    const potA = await activePot(a.merchantId, a.mainId);
    const recipientA = await recipient(a.merchantId, a.userId, false);
    await fundMain(b.merchantId, b.mainId, 5_000n);

    expect(await findAccount(db, { merchant_id: b.merchantId, account_id: potA })).toBeUndefined();
    await expect(transfer(b.merchantId, b.mainId, potA, 100n)).rejects.toMatchObject({
      code: "account_not_found",
    });
    await expect(transfer(b.merchantId, a.mainId, b.mainId, 100n)).rejects.toBeInstanceOf(
      PotTransferError,
    );
    await expect(
      withTransaction(db, (trx) =>
        requestPayout(trx, {
          merchant_id: b.merchantId,
          source_account_id: b.mainId,
          recipient_id: recipientA,
          currency: "MAD",
          amount_minor: 100n,
          fee_minor: 2n,
          idempotency_key: randomUUID(),
          actor: system,
        }),
      ),
    ).rejects.toMatchObject({ code: "recipient_not_found" });

    // A challenge issued for merchant A cannot confirm anything under merchant B.
    const tokenHash = randomBytes(32);
    await withTransaction(db, (trx) =>
      issueRecipientConfirmationChallenge(trx, {
        merchant_id: a.merchantId,
        recipient_id: recipientA,
        user_id: a.userId,
        token_hash: tokenHash,
        ttl_seconds: 600,
        actor: system,
      }),
    );
    await expect(
      withTransaction(db, (trx) =>
        confirmRecipient(trx, {
          merchant_id: b.merchantId,
          recipient_id: recipientA,
          user_id: b.userId,
          token_hash: tokenHash,
          actor: system,
        }),
      ),
    ).rejects.toBeInstanceOf(RecipientError);
    // Nor by another user of the right merchant.
    await expect(
      withTransaction(db, (trx) =>
        confirmRecipient(trx, {
          merchant_id: a.merchantId,
          recipient_id: recipientA,
          user_id: b.userId,
          token_hash: tokenHash,
          actor: system,
        }),
      ),
    ).rejects.toMatchObject({ code: "challenge_invalid" });
  });

  it("serializes concurrent spending so no account is overdrawn", async () => {
    const { merchantId, userId, mainId } = await mainAccountOpening();
    const potId = await activePot(merchantId, mainId);
    const recipientId = await recipient(merchantId, userId);
    await fundMain(merchantId, mainId, 10_000n);

    const attempts = await Promise.allSettled(
      Array.from({ length: 6 }, (_, index) =>
        index % 2 === 0
          ? withTransaction(db, (trx) =>
              requestPayout(trx, {
                merchant_id: merchantId,
                source_account_id: mainId,
                recipient_id: recipientId,
                currency: "MAD",
                amount_minor: 3_000n,
                fee_minor: 0n,
                idempotency_key: randomUUID(),
                actor: system,
              }),
            )
          : transfer(merchantId, mainId, potId, 3_000n),
      ),
    );

    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(3);
    for (const attempt of attempts) {
      if (attempt.status === "rejected") {
        expect(attempt.reason).toBeInstanceOf(LedgerPostingError);
      }
    }
    expect(
      await findAccountBalance(db, { merchant_id: merchantId, account_id: mainId }),
    ).toMatchObject({ available_minor: 1_000n, reserved_minor: 9_000n });
  });

  it("closes a pot only when empty and after a provider-confirmed closure", async () => {
    const { merchantId, mainId } = await mainAccountOpening();
    const potId = await activePot(merchantId, mainId);
    await fundMain(merchantId, mainId, 1_000n);
    const funded = await transfer(merchantId, mainId, potId, 1_000n);
    await completeTransfer(merchantId, funded.id);
    const target = { merchant_id: merchantId, pot_id: potId, actor: system };

    await expect(withTransaction(db, (trx) => closePot(trx, target))).rejects.toMatchObject({
      code: "pot_not_empty",
    });
    const emptied = await transfer(merchantId, potId, mainId, 1_000n);
    await completeTransfer(merchantId, emptied.id);

    const requested = await withTransaction(db, (trx) => closePot(trx, target));
    expect(requested).toMatchObject({ closure_requested: true, pot: { status: "closing" } });
    await expect(
      db.updateTable("pots").set({ status: "closed" }).where("id", "=", potId).execute(),
    ).rejects.toThrow("Pot closure requires a recorded provider outcome");
    await expect(transfer(merchantId, mainId, potId, 1n)).rejects.toMatchObject({
      code: "pot_not_eligible",
    });

    const claim = await withTransaction(db, (trx) => claimPotForClosing(trx, target));
    expect(claim.claimed).toBe(true);
    const closed = await withTransaction(db, (trx) =>
      confirmPotClosed(trx, {
        ...target,
        payment_provider_id: providerId,
        provider_pot_reference: claim.pot.provider_pot_reference,
        closure_attempt_id: claim.pot.closure_attempt_id,
      }),
    );
    expect(closed.pot.status).toBe("closed");
    await expect(withTransaction(db, (trx) => closePot(trx, target))).resolves.toMatchObject({
      replayed: true,
    });
    await expect(
      withTransaction(db, (trx) => claimPotForClosing(trx, target)),
    ).rejects.toBeInstanceOf(PotError);
  });

  it("keeps closure retries stable, creates a new attempt after refusal and rejects late results", async () => {
    const { merchantId, mainId } = await mainAccountOpening();
    const potId = await activePot(merchantId, mainId);
    const target = { merchant_id: merchantId, pot_id: potId, actor: system };

    await withTransaction(db, (trx) => closePot(trx, target));
    const first = await withTransaction(db, (trx) => claimPotForClosing(trx, target));
    const retry = await withTransaction(db, (trx) => claimPotForClosing(trx, target));
    expect(first.claimed).toBe(true);
    expect(first.pot.closure_attempt_id).not.toBeNull();
    expect(retry.claimed).toBe(false);
    expect(retry.provider_idempotency_key).toBe(first.provider_idempotency_key);

    const previousResult = {
      ...target,
      payment_provider_id: providerId,
      provider_pot_reference: first.pot.provider_pot_reference,
      closure_attempt_id: first.pot.closure_attempt_id,
    };
    await withTransaction(db, (trx) => confirmPotClosureRefused(trx, previousResult));

    await withTransaction(db, (trx) => closePot(trx, target));
    const second = await withTransaction(db, (trx) => claimPotForClosing(trx, target));
    expect(second.claimed).toBe(true);
    expect(second.provider_idempotency_key).not.toBe(first.provider_idempotency_key);

    await expect(
      withTransaction(db, (trx) => confirmPotClosed(trx, previousResult)),
    ).rejects.toMatchObject({ name: "PotOutcomeConflictError" });
    await expect(
      withTransaction(db, (trx) => confirmPotClosureRefused(trx, previousResult)),
    ).rejects.toMatchObject({ name: "PotOutcomeConflictError" });
    await expect(
      db
        .updateTable("pots")
        .set({ closure_attempt_id: randomUUID() })
        .where("id", "=", potId)
        .execute(),
    ).rejects.toThrow("Closure identity can only change");

    const closed = await withTransaction(db, (trx) =>
      confirmPotClosed(trx, {
        ...previousResult,
        closure_attempt_id: second.pot.closure_attempt_id,
      }),
    );
    expect(closed.pot.status).toBe("closed");
  });

  it("releases a payout rejected for insufficient provider funds exactly once", async () => {
    const { merchantId, userId, mainId } = await mainAccountOpening();
    const recipientId = await recipient(merchantId, userId);
    await fundMain(merchantId, mainId, 5_000n);
    const requested = await withTransaction(db, (trx) =>
      requestPayout(trx, {
        merchant_id: merchantId,
        source_account_id: mainId,
        recipient_id: recipientId,
        amount_minor: 1_000n,
        fee_minor: 20n,
        currency: "MAD",
        idempotency_key: randomUUID(),
        actor: system,
      }),
    );
    const target = { merchant_id: merchantId, payout_id: requested.payout.id, actor: system };
    await withTransaction(db, (trx) => claimPayoutForProcessing(trx, target));
    const failure = {
      ...target,
      payment_provider_id: providerId,
      provider_transfer_reference: `failed-${requested.payout.id}`,
      amount_minor: 1_000n,
      currency: "MAD",
      failure_code: "insufficient_payment_provider_funds" as const,
    };
    const failed = await withTransaction(db, (trx) => confirmPayoutFailed(trx, failure));
    const repeated = await withTransaction(db, (trx) => confirmPayoutFailed(trx, failure));
    expect(failed.payout.status).toBe("failed");
    expect(repeated.replayed).toBe(true);
    expect(repeated.payout.completion_transaction_id).toBe(failed.payout.completion_transaction_id);
    expect(
      await findAccountBalance(db, { merchant_id: merchantId, account_id: mainId }),
    ).toMatchObject({
      available_minor: 5_000n,
      reserved_minor: 0n,
    });
  });

  it("reconciles one account against the partner statement for that account only", async () => {
    const { merchantId, userId, mainId, opening } = await mainAccountOpening();
    const recipientId = await recipient(merchantId, userId);
    await fundMain(merchantId, mainId, 10_000n);
    await withTransaction(db, (trx) =>
      requestPayout(trx, {
        merchant_id: merchantId,
        source_account_id: mainId,
        recipient_id: recipientId,
        currency: "MAD",
        amount_minor: 1_000n,
        fee_minor: 20n,
        idempotency_key: randomUUID(),
        actor: system,
      }),
    );
    const reference = opening.provider_account_reference ?? "";
    const statement = {
      merchant_id: merchantId,
      account_id: mainId,
      payment_provider_id: providerId,
      currency: "MAD",
      provider_account_reference: reference,
      statement_reference: `stmt-${randomUUID()}`,
      statement_as_of: new Date(),
      actor: system,
    };

    // The partner still holds the reserved payout until it executes it.
    const reconciled = await withReconciliationTransaction(db, (trx) =>
      recordAccountReconciliation(trx, {
        ...statement,
        run_key: randomUUID(),
        provider_reported_minor: 10_000n,
      }),
    );
    expect(reconciled.reconciliation).toMatchObject({
      status: "reconciled",
      ledger_balance_minor: 8_980n,
      in_flight_minor: 1_020n,
    });

    const mismatch = await withReconciliationTransaction(db, (trx) =>
      recordAccountReconciliation(trx, {
        ...statement,
        statement_reference: `stmt-${randomUUID()}`,
        run_key: randomUUID(),
        provider_reported_minor: 9_000n,
      }),
    );
    expect(mismatch.reconciliation.status).toBe("mismatch");

    await expect(
      withReconciliationTransaction(db, (trx) =>
        recordAccountReconciliation(trx, {
          ...statement,
          provider_account_reference: "another-partner-account",
          run_key: randomUUID(),
          provider_reported_minor: 10_000n,
        }),
      ),
    ).rejects.toMatchObject({ code: "account_reference_mismatch" });
  });

  describe("Main account opening limits", () => {
    const setLimits = (limits: Partial<typeof businessLimits>) =>
      db.updateTable("account_limit_profiles").set(limits).where("id", "=", profileId).execute();

    beforeEach(() => setLimits(businessLimits));

    const payment = (fixture: { merchantId: string; mainId: string }, amount: bigint) =>
      withTransaction(db, (trx) =>
        createPayment(trx, {
          merchant_id: fixture.merchantId,
          wallet_id: fixture.mainId,
          currency: "MAD",
          amount_minor: amount,
          idempotency_key: randomUUID(),
          actor: system,
        }),
      );

    it("rolls approval back without a configured profile and binds it when retried", async () => {
      const provider = await db
        .insertInto("payment_providers")
        .values({ code: `limits_${randomUUID().slice(0, 8)}`, name: "Unconfigured partner" })
        .returning("id")
        .executeTakeFirstOrThrow();
      const owner = await merchant(provider.id);
      const { target } = await approvedApplication(owner.merchantId, owner.userId, provider.id);
      const result = {
        ...target,
        payment_provider_id: provider.id,
        provider_application_reference: `app-${randomUUID()}`,
        status: "approved" as const,
      };
      await expect(
        withTransaction(db, (trx) => recordAccountApplicationResult(trx, result)),
      ).rejects.toBeInstanceOf(MainAccountOpeningError);
      expect(
        await db
          .selectFrom("account_applications")
          .select("status")
          .where("id", "=", target.application_id)
          .executeTakeFirstOrThrow(),
      ).toEqual({ status: "submitted" });
      expect(
        await db
          .selectFrom("main_account_openings")
          .select("id")
          .where("application_id", "=", target.application_id)
          .executeTakeFirst(),
      ).toBeUndefined();
      const profile = await db
        .insertInto("account_limit_profiles")
        .values({ payment_provider_id: provider.id, currency: "MAD", ...businessLimits })
        .returning("id")
        .executeTakeFirstOrThrow();
      const approved = await withTransaction(db, (trx) =>
        recordAccountApplicationResult(trx, result),
      );
      const opening = approved.main_account_opening;
      if (!opening) throw new Error("Missing opening");
      expect(opening).toMatchObject({ limit_profile_id: profile.id });
      await expect(
        db
          .updateTable("main_account_openings")
          .set({ limit_profile_id: profileId })
          .where("id", "=", opening.id)
          .execute(),
      ).rejects.toMatchObject({ code: "23514" });
    });

    it("reads business and legacy limits in a read-only snapshot without leaking another merchant", async () => {
      const business = await mainAccountOpening();
      const owner = await merchant();
      const legacy = await withTransaction(db, (trx) =>
        provisionWallet(trx, {
          merchant_id: owner.merchantId,
          payment_provider_id: providerId,
          currency: "MAD",
        }),
      );
      if (!legacy) throw new Error("Missing legacy wallet");
      const tier = await db
        .selectFrom("wallet_tier_limits")
        .selectAll()
        .where("tier", "=", legacy.wallet.tier)
        .executeTakeFirstOrThrow();
      const scope = {
        merchant_id: business.merchantId,
        wallet_id: business.mainId,
        currency: "MAD",
      };
      await db
        .transaction()
        .setIsolationLevel("repeatable read")
        .setAccessMode("read only")
        .execute(async (trx) => {
          expect(await findWalletLimits(trx, scope)).toMatchObject(businessLimits);
          expect(
            await findWalletLimits(trx, { ...scope, merchant_id: owner.merchantId }),
          ).toBeUndefined();
          expect(
            await findWalletLimits(trx, {
              ...scope,
              merchant_id: owner.merchantId,
              wallet_id: legacy.wallet.id,
            }),
          ).toEqual(tier);
          // Read-only callers must not block a policy update or change their snapshot.
          await setLimits({ max_single_txn_minor: 90_000_000n });
          expect(await findWalletLimits(trx, scope)).toMatchObject(businessLimits);
        });
      expect(await findWalletLimits(db, scope)).toMatchObject({
        max_single_txn_minor: 90_000_000n,
      });
    });

    it("holds the business policy lock until a money transaction commits", async () => {
      const business = await mainAccountOpening();
      const contender = createDatabase({ DATABASE_URL: url ?? "" });
      try {
        await withTransaction(db, async (trx) => {
          await findWalletLimits(trx, {
            merchant_id: business.merchantId,
            wallet_id: business.mainId,
            currency: "MAD",
          });
          await expect(
            contender.transaction().execute(async (other) => {
              await sql`SET LOCAL lock_timeout = '100ms'`.execute(other);
              await other
                .updateTable("account_limit_profiles")
                .set({ max_single_txn_minor: 1n })
                .where("id", "=", profileId)
                .execute();
            }),
          ).rejects.toMatchObject({ code: "55P03" });
        });
        await setLimits({ max_single_txn_minor: 1n });
      } finally {
        await contender.destroy();
      }
    });

    it("rejects over-limit direct SQL payouts and transfers before any reservation is created", async () => {
      const fixture = await mainAccountOpening();
      const potId = await activePot(fixture.merchantId, fixture.mainId);
      const recipientId = await recipient(fixture.merchantId, fixture.userId);
      const provider = await db
        .selectFrom("provider_accounts")
        .select("id")
        .where("merchant_id", "=", fixture.merchantId)
        .executeTakeFirstOrThrow();
      await setLimits({ max_single_txn_minor: 1_000n });
      await expect(
        db
          .insertInto("payouts")
          .values({
            merchant_id: fixture.merchantId,
            wallet_id: fixture.mainId,
            payment_provider_id: providerId,
            provider_account_id: provider.id,
            recipient_id: recipientId,
            currency: "MAD",
            amount_minor: 981n,
            fee_minor: 20n,
            idempotency_key: randomUUID(),
            request_hash: "a".repeat(64),
          })
          .execute(),
      ).rejects.toMatchObject({
        code: "23514",
        message: "Payout exceeds the single-transaction limit",
      });
      await expect(
        db
          .insertInto("pot_transfers")
          .values({
            merchant_id: fixture.merchantId,
            wallet_id: fixture.mainId,
            payment_provider_id: providerId,
            source_pot_id: null,
            destination_pot_id: potId,
            currency: "MAD",
            amount_minor: 1_001n,
            idempotency_key: randomUUID(),
            request_hash: "b".repeat(64),
          })
          .execute(),
      ).rejects.toMatchObject({
        code: "23514",
        message: "Pot transfer exceeds the single-transaction limit",
      });
      expect(await totals(fixture.merchantId, fixture.mainId)).toEqual({
        accounts: 0n,
        ledger: 0n,
      });
    });

    it("uses profile payment caps before dispatch and preserves recovery after they tighten", async () => {
      const fixture = await mainAccountOpening();
      const requested = await payment(fixture, 600_000n);
      const target = {
        merchant_id: fixture.merchantId,
        payment_id: requested.payment.id,
        actor: system,
      };
      await setLimits({ max_single_txn_minor: 599_999n });
      await expect(payment(fixture, 600_000n)).rejects.toMatchObject({
        code: "single_transaction_limit",
      });
      await expect(
        withTransaction(db, (trx) => claimPaymentForProcessing(trx, target)),
      ).rejects.toMatchObject({ code: "single_transaction_limit" });
      await setLimits({ max_single_txn_minor: 600_000n });
      const claimed = await withTransaction(db, (trx) => claimPaymentForProcessing(trx, target));
      expect(claimed.claimed).toBe(true);
      await setLimits({ max_single_txn_minor: 1n });
      expect(
        await withTransaction(db, (trx) => claimPaymentForProcessing(trx, target)),
      ).toMatchObject({
        claimed: false,
        provider_idempotency_key: claimed.provider_idempotency_key,
      });
    });

    it("counts Main, pots and pending admissions together at the balance boundary", async () => {
      const fixture = await mainAccountOpening();
      const potId = await activePot(fixture.merchantId, fixture.mainId);
      await fundMain(fixture.merchantId, fixture.mainId, 1_000n);
      const moved = await transfer(fixture.merchantId, fixture.mainId, potId, 800n);
      await completeTransfer(fixture.merchantId, moved.id);
      await setLimits({ max_balance_minor: 1_500n });
      const over = await payment(fixture, 501n);
      const claim = (paymentId: string) =>
        withTransaction(db, (trx) =>
          claimPaymentForProcessing(trx, {
            merchant_id: fixture.merchantId,
            payment_id: paymentId,
            actor: system,
          }),
        );
      await expect(claim(over.payment.id)).rejects.toMatchObject({ code: "wallet_balance_limit" });
      const boundary = await payment(fixture, 500n);
      expect((await claim(boundary.payment.id)).claimed).toBe(true);
      const extra = await payment(fixture, 1n);
      await expect(claim(extra.payment.id)).rejects.toMatchObject({ code: "wallet_balance_limit" });
      expect(await totals(fixture.merchantId, fixture.mainId)).toEqual({
        accounts: 1_000n,
        ledger: 1_000n,
      });
    });

    it("counts captured payments toward monthly incoming and excludes internal transfers", async () => {
      const fixture = await mainAccountOpening();
      const potId = await activePot(fixture.merchantId, fixture.mainId);
      await fundMain(fixture.merchantId, fixture.mainId, 10_000n);
      const moved = await transfer(fixture.merchantId, fixture.mainId, potId, 6_000n);
      await completeTransfer(fixture.merchantId, moved.id);
      await setLimits({ max_monthly_in_minor: 1_000n });
      const captured = await payment(fixture, 900n);
      const target = {
        merchant_id: fixture.merchantId,
        payment_id: captured.payment.id,
        actor: system,
      };
      await withTransaction(db, (trx) => claimPaymentForProcessing(trx, target));
      await withTransaction(db, (trx) =>
        confirmPaymentSucceeded(trx, {
          ...target,
          payment_provider_id: providerId,
          order_ref: captured.payment.order_ref,
          provider_transaction_reference: `capture-${captured.payment.id}`,
          amount_minor: 900n,
          currency: "MAD",
          source: "payment_provider_callback",
          succeeded_at: new Date(),
        }),
      );
      const over = await payment(fixture, 101n);
      await expect(
        withTransaction(db, (trx) =>
          claimPaymentForProcessing(trx, {
            ...target,
            payment_id: over.payment.id,
          }),
        ),
      ).rejects.toMatchObject({ code: "monthly_incoming_limit" });
      const boundary = await payment(fixture, 100n);
      expect(
        (
          await withTransaction(db, (trx) =>
            claimPaymentForProcessing(trx, {
              ...target,
              payment_id: boundary.payment.id,
            }),
          )
        ).claimed,
      ).toBe(true);
    });

    it("records an actual capture after caps tighten and freezes the wallet once for review", async () => {
      const fixture = await mainAccountOpening();
      const requested = await payment(fixture, 600_000n);
      const target = {
        merchant_id: fixture.merchantId,
        payment_id: requested.payment.id,
        actor: system,
      };
      await withTransaction(db, (trx) => claimPaymentForProcessing(trx, target));
      await setLimits({ max_single_txn_minor: 1n });
      const outcome = {
        ...target,
        payment_provider_id: providerId,
        order_ref: requested.payment.order_ref,
        provider_transaction_reference: `capture-${requested.payment.id}`,
        amount_minor: 600_000n,
        currency: "MAD",
        source: "payment_provider_callback" as const,
        succeeded_at: new Date(),
      };
      expect(
        (await withTransaction(db, (trx) => confirmPaymentSucceeded(trx, outcome))).payment.status,
      ).toBe("succeeded");
      expect(
        (await withTransaction(db, (trx) => confirmPaymentSucceeded(trx, outcome))).replayed,
      ).toBe(true);
      expect(
        await db
          .selectFrom("wallets")
          .select(["status", "frozen_reason"])
          .where("id", "=", fixture.mainId)
          .executeTakeFirstOrThrow(),
      ).toEqual({ status: "frozen", frozen_reason: "payment_limit_review" });
      expect(
        await db
          .selectFrom("audit_logs")
          .select("id")
          .where("merchant_id", "=", fixture.merchantId)
          .where("action", "=", "wallet.limit_review_required")
          .execute(),
      ).toHaveLength(1);
      expect(
        await findWalletBalance(db, {
          merchant_id: fixture.merchantId,
          wallet_id: fixture.mainId,
          currency: "MAD",
        }),
      ).toMatchObject({ pending_minor: 600_000n });
    });

    it.each(["Main", "pot"])(
      "checks %s payout principal plus fee before dispatch and completes after caps tighten",
      async (source) => {
        const fixture = await mainAccountOpening();
        const recipientId = await recipient(fixture.merchantId, fixture.userId);
        await fundMain(fixture.merchantId, fixture.mainId, 1_000_000n);
        let sourceId = fixture.mainId;
        if (source === "pot") {
          sourceId = await activePot(fixture.merchantId, fixture.mainId);
          const moved = await transfer(fixture.merchantId, fixture.mainId, sourceId, 700_000n);
          await completeTransfer(fixture.merchantId, moved.id);
        }
        const input = {
          merchant_id: fixture.merchantId,
          source_account_id: sourceId,
          recipient_id: recipientId,
          currency: "MAD" as const,
          amount_minor: 600_000n,
          fee_minor: 12_000n,
          idempotency_key: randomUUID(),
          actor: system,
        };
        const requested = await withTransaction(db, (trx) => requestPayout(trx, input));
        const target = {
          merchant_id: fixture.merchantId,
          payout_id: requested.payout.id,
          actor: system,
        };
        await setLimits({ max_single_txn_minor: 611_999n });
        await expect(
          withTransaction(db, (trx) =>
            requestPayout(trx, { ...input, idempotency_key: randomUUID() }),
          ),
        ).rejects.toMatchObject({ code: "single_transaction_limit" });
        expect((await withTransaction(db, (trx) => requestPayout(trx, input))).replayed).toBe(true);
        await expect(
          withTransaction(db, (trx) => claimPayoutForProcessing(trx, target)),
        ).rejects.toMatchObject({ code: "single_transaction_limit" });
        await setLimits({ max_single_txn_minor: 612_000n });
        const claimed = await withTransaction(db, (trx) => claimPayoutForProcessing(trx, target));
        expect(claimed.claimed).toBe(true);
        await setLimits({ max_single_txn_minor: 1n });
        expect(
          await withTransaction(db, (trx) => claimPayoutForProcessing(trx, target)),
        ).toMatchObject({
          claimed: false,
          provider_idempotency_key: claimed.provider_idempotency_key,
        });
        const outcome = {
          ...target,
          payment_provider_id: providerId,
          provider_transfer_reference: `payout-${requested.payout.id}`,
          amount_minor: input.amount_minor,
          currency: "MAD",
          paid_at: new Date(),
        };
        expect(
          (await withTransaction(db, (trx) => confirmPayoutPaid(trx, outcome))).payout.status,
        ).toBe("paid");
        expect((await withTransaction(db, (trx) => confirmPayoutPaid(trx, outcome))).replayed).toBe(
          true,
        );
        expect(await totals(fixture.merchantId, fixture.mainId)).toEqual({
          accounts: 388_000n,
          ledger: 388_000n,
        });
      },
    );

    it.each(["Main to pot", "pot to Main", "pot to pot"])(
      "checks %s transfer caps and recovers after dispatch",
      async (route) => {
        const fixture = await mainAccountOpening();
        const potId = await activePot(fixture.merchantId, fixture.mainId);
        await fundMain(fixture.merchantId, fixture.mainId, 1_000_000n);
        let from = fixture.mainId;
        let to = potId;
        if (route !== "Main to pot") {
          const funded = await transfer(fixture.merchantId, fixture.mainId, potId, 700_000n);
          await completeTransfer(fixture.merchantId, funded.id);
          from = potId;
          to =
            route === "pot to Main"
              ? fixture.mainId
              : await activePot(fixture.merchantId, fixture.mainId, "Payroll");
        }
        const key = randomUUID();
        const requested = await transfer(fixture.merchantId, from, to, 600_000n, key);
        const target = {
          merchant_id: fixture.merchantId,
          pot_transfer_id: requested.id,
          actor: system,
        };
        await setLimits({ max_single_txn_minor: 599_999n });
        await expect(transfer(fixture.merchantId, from, to, 600_000n)).rejects.toMatchObject({
          code: "single_transaction_limit",
        });
        expect((await transfer(fixture.merchantId, from, to, 600_000n, key)).id).toBe(requested.id);
        await expect(
          withTransaction(db, (trx) => claimPotTransferForProcessing(trx, target)),
        ).rejects.toMatchObject({ code: "single_transaction_limit" });
        await setLimits({ max_single_txn_minor: 600_000n });
        const claimed = await withTransaction(db, (trx) =>
          claimPotTransferForProcessing(trx, target),
        );
        expect(claimed.claimed).toBe(true);
        await setLimits({ max_single_txn_minor: 1n });
        expect(
          await withTransaction(db, (trx) => claimPotTransferForProcessing(trx, target)),
        ).toMatchObject({
          claimed: false,
          provider_idempotency_key: claimed.provider_idempotency_key,
        });
        await completeTransfer(fixture.merchantId, requested.id);
        expect(await totals(fixture.merchantId, fixture.mainId)).toEqual({
          accounts: 1_000_000n,
          ledger: 1_000_000n,
        });
      },
    );
  });
});
