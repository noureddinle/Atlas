import { PasswordHasher } from "@atlas/crypto";
import {
  changeProviderAccountStatus,
  createProviderAccount,
  type DatabaseClient,
  findProviderAccount,
  provisionPaymentProviderReceivableAccount,
  provisionPaymentProviderSafeguardAccount,
  withTransaction,
} from "@atlas/db";
import { SIMULATOR_PROVIDER_CODE } from "@atlas/gateways";

/** Synthetic identities for the local demo; they never exist outside a local database. */
export const SIMULATOR_DEMO = {
  merchantId: "5e5e5e5e-0000-4000-8000-000000000001",
  ownerId: "5e5e5e5e-0000-4000-8000-000000000002",
  ownerEmail: "owner@simulator.atlas.invalid",
  ownerPassword: "simulator-local-demo-password",
} as const;

const actor = { kind: "system", name: "migration" } as const;

interface SimulatorSeedResult {
  merchantId: string;
  paymentProviderId: number;
}

/**
 * Idempotently seeds the active simulator provider and its MAD limits, a synthetic
 * approved merchant with a verified identity and owner, its active provider account
 * and the provider ledger accounts. Main is opened later through the normal flow.
 */
export async function seedSimulatorDemo(db: DatabaseClient): Promise<SimulatorSeedResult> {
  const owner = await db
    .selectFrom("users")
    .select("id")
    .where("id", "=", SIMULATOR_DEMO.ownerId)
    .executeTakeFirst();
  const passwordHash = owner
    ? undefined
    : await new PasswordHasher().hash(SIMULATOR_DEMO.ownerPassword);

  return withTransaction(db, async (trx) => {
    await trx
      .insertInto("payment_providers")
      .values({ code: SIMULATOR_PROVIDER_CODE, name: "Local partner simulator", active: true })
      .onConflict((conflict) => conflict.column("code").doNothing())
      .execute();
    const provider = await trx
      .selectFrom("payment_providers")
      .select(["id", "active"])
      .where("code", "=", SIMULATOR_PROVIDER_CODE)
      .forUpdate()
      .executeTakeFirstOrThrow();
    const paymentProviderId = provider.id;
    if (!provider.active) {
      await trx
        .updateTable("payment_providers")
        .set({ active: true })
        .where("id", "=", paymentProviderId)
        .execute();
    }

    await trx
      .insertInto("account_limit_profiles")
      .values({
        payment_provider_id: paymentProviderId,
        currency: "MAD",
        max_balance_minor: 1_000_000_000n,
        max_monthly_in_minor: 5_000_000_000n,
        max_single_txn_minor: 100_000_000n,
      })
      .onConflict((conflict) => conflict.columns(["payment_provider_id", "currency"]).doNothing())
      .execute();

    if (passwordHash !== undefined) {
      await trx
        .insertInto("users")
        .values({
          id: SIMULATOR_DEMO.ownerId,
          email: SIMULATOR_DEMO.ownerEmail,
          password_hash: passwordHash,
          full_name: "Simulator demo owner",
          email_verified_at: new Date(),
        })
        .onConflict((conflict) => conflict.column("id").doNothing())
        .execute();
    }

    const merchantId = SIMULATOR_DEMO.merchantId;
    await trx
      .insertInto("merchants")
      .values({
        id: merchantId,
        type: "company",
        status: "approved",
        approved_at: new Date(),
        legal_name: "Simulator Demo SARL",
        display_name: "Simulator Demo",
        rc_number: "RC-SIM-0001",
        ice: "000000000000001",
        activity: "Retail",
        city: "Rabat",
      })
      .onConflict((conflict) => conflict.column("id").doNothing())
      .execute();
    await trx
      .insertInto("merchant_members")
      .values({ merchant_id: merchantId, user_id: SIMULATOR_DEMO.ownerId, role: "owner" })
      .onConflict((conflict) => conflict.doNothing())
      .execute();

    const verified = await trx
      .selectFrom("merchant_verifications")
      .select("id")
      .where("merchant_id", "=", merchantId)
      .where("payment_provider_id", "=", paymentProviderId)
      .where("status", "=", "verified")
      .executeTakeFirst();
    if (!verified) {
      await trx
        .insertInto("merchant_verifications")
        .values({
          merchant_id: merchantId,
          payment_provider_id: paymentProviderId,
          method: "provider_kyc",
          provider_reference: `sim_identity_${merchantId}`,
          status: "verified",
          level: "level_1",
        })
        .execute();
    }

    const scope = { merchant_id: merchantId, payment_provider_id: paymentProviderId };
    await createProviderAccount(trx, { ...scope, external_merchant_id: `sim-${merchantId}` });
    const account = await findProviderAccount(trx, scope);
    if (!account) throw new Error("The simulator provider account was not created.");
    if (
      !account.active &&
      !(await changeProviderAccountStatus(trx, { ...scope, expected_active: false, active: true }))
    ) {
      throw new Error("The simulator provider account could not be activated.");
    }

    const ledger = { payment_provider_id: paymentProviderId, currency: "MAD", actor };
    await provisionPaymentProviderSafeguardAccount(trx, ledger);
    await provisionPaymentProviderReceivableAccount(trx, ledger);

    return { merchantId, paymentProviderId };
  });
}
