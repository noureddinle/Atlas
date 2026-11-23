import { randomBytes, randomUUID } from "node:crypto";
import {
  type MerchantOnboardingResponse,
  MerchantOnboardingResponseSchema,
  type MerchantOnboardingStepKey,
  UNKNOWN_KYB_FACTS,
} from "@atlas/contract";
import { ApiKeyHasher } from "@atlas/crypto";
import { createSession, createVerificationCase, provisionWallet } from "@atlas/db";
import { createMockVerificationProvider } from "@atlas/gateways";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import Fastify from "fastify";
import { sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registerMiddleware } from "../../../../src/middleware/index.js";
import type { AuthContext, SessionPrincipal } from "../../../../src/modules/auth/identity/index.js";
import {
  createMerchantsService,
  merchantsRoutes,
} from "../../../../src/modules/merchants/index.js";
import { createMerchantOnboardingReadService } from "../../../../src/modules/merchants/onboarding/reads.js";
import { apiErrorHandler, configureValidation } from "../../../../src/plugins/index.js";
import { createIsolatedPostgres } from "../../../support/postgres.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;

describe.skipIf(!adminUrl)("merchant onboarding PostgreSQL", () => {
  const postgres = createIsolatedPostgres(
    adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres",
    "onboarding",
  );
  const { db } = postgres;
  const provider = createMockVerificationProvider().provider;
  const resolveRouting = vi.fn(async (_trx: unknown, _scope: { merchantId: string }) => ({
    paymentProviderCode: "onboarding_bank",
    supportedMethods: ["name_check" as const],
  }));
  const service = createMerchantsService({
    db,
    verificationProvider: provider,
    resolveAccountVerificationProvider: resolveRouting,
  });
  let context: AuthContext & { principal: SessionPrincipal };
  let merchantId: string;
  let paymentProviderId: number;

  beforeAll(async () => {
    await postgres.start();
    const paymentProvider = await db
      .insertInto("payment_providers")
      .values({ code: "onboarding_bank", name: "Synthetic bank", active: true })
      .returning("id")
      .executeTakeFirstOrThrow();
    paymentProviderId = paymentProvider.id;
  }, 30_000);
  afterAll(() => postgres.close());

  async function user(label: string) {
    const user = await db
      .insertInto("users")
      .values({
        email: `${label}-${randomUUID()}@fixture.invalid`,
        full_name: "Synthetic owner",
        password_hash: "synthetic",
        email_verified_at: new Date(),
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    const session = await db.transaction().execute((trx) =>
      createSession(trx, {
        user_id: user.id,
        token_hash: randomBytes(32),
        expected_password_hash: "synthetic",
        idle_ttl_seconds: 1800,
        ttl_seconds: 3600,
      }),
    );
    if (!session) throw new Error("Missing session fixture");
    return { user, session };
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    const identity = await user("owner");
    const merchant = await db
      .insertInto("merchants")
      .values({
        type: "company",
        legal_name: "Synthetic company",
        display_name: "Synthetic company",
        rc_number: "RC-12345",
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    merchantId = merchant.id;
    await db
      .insertInto("merchant_members")
      .values({ merchant_id: merchantId, user_id: identity.user.id, role: "owner" })
      .execute();
    context = {
      principal: { kind: "session", ...identity },
      merchant: { merchantId, role: "owner" },
    };
  });

  function step(response: MerchantOnboardingResponse, key: MerchantOnboardingStepKey) {
    const found = response.onboarding.steps.find((entry) => entry.key === key);
    if (!found) throw new Error(`Missing ${key} step`);
    return found;
  }

  async function hosted(
    kind: "kyb" | "kyc",
    subject = context.principal.user.id,
    environment: "sandbox" | "production" = "sandbox",
    code = provider.code,
  ) {
    const verification = await db.transaction().execute((trx) =>
      createVerificationCase(trx, {
        merchant_id: merchantId,
        verification_id: randomUUID(),
        kind,
        provider_code: code,
        provider_environment: environment,
        ...(kind === "kyc" ? { subject_user_id: subject } : {}),
      }),
    );
    if (!verification) throw new Error("Missing verification fixture");
    return verification;
  }

  async function setupFinancials() {
    // Financial steps require an approved merchant.
    await db
      .updateTable("merchants")
      .set({ status: "approved", approved_at: new Date() })
      .where("id", "=", merchantId)
      .execute();
    const scope = {
      merchant_id: merchantId,
      payment_provider_id: paymentProviderId,
    };
    await db
      .insertInto("provider_accounts")
      .values({
        ...scope,
        external_merchant_id: randomUUID(),
        active: true,
        credentials_encrypted: Buffer.from("private-provider-credentials"),
      })
      .execute();
    await db
      .insertInto("merchant_verifications")
      .values({
        ...scope,
        method: "provider_kyc",
        provider_reference: randomUUID(),
        status: "verified",
        level: "level_1",
      })
      .execute();
    const wallet = await db
      .transaction()
      .execute((trx) => provisionWallet(trx, { ...scope, currency: "MAD" }));
    if (!wallet) throw new Error("Missing wallet fixture");
    const account = await db
      .insertInto("accounts")
      .values({
        merchant_id: merchantId,
        holder_name: "Synthetic owner",
        bank_name: "Synthetic bank",
        rib_encrypted: Buffer.from("private-rib-ciphertext"),
        rib_last4: "1234",
        is_default: false,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return { scope, wallet: wallet.wallet, account };
  }

  it("returns exactly five typed steps and scopes routing to the authorized merchant", async () => {
    const response = await service.getOnboarding(context);
    expect(MerchantOnboardingResponseSchema.parse(response)).toEqual(response);
    expect(response.onboarding.steps.map((entry) => entry.key)).toEqual([
      "business_profile",
      "business_verification",
      "personal_verification",
      "payout_account",
      "payment_setup",
    ]);
    expect(step(response, "business_profile").status).toBe("complete");
    expect(step(response, "personal_verification")).toMatchObject({
      status: "not_started",
      actions: [{ type: "start_verification", kind: "kyc" }],
    });
    expect(resolveRouting).toHaveBeenCalledExactlyOnceWith(expect.anything(), { merchantId });
  });

  it("uses a read-only repeatable-read transaction for routing and the snapshot", async () => {
    const read = createMerchantOnboardingReadService({
      db,
      resolveAccountVerificationProvider: async (trx) => {
        const { rows } = await sql<{
          isolation: string;
          read_only: string;
        }>`SELECT current_setting('transaction_isolation') AS isolation, current_setting('transaction_read_only') AS read_only`.execute(
          trx,
        );
        expect(rows).toEqual([{ isolation: "repeatable read", read_only: "on" }]);
        return undefined;
      },
    });
    expect((await read.getOnboarding(context)).onboarding.kyb).toBeNull();
  });

  it("returns blocked verification steps when no hosted provider is configured", async () => {
    const response = await createMerchantsService({ db }).getOnboarding(context);
    expect(response.onboarding.kyb).toBeNull();
    expect(step(response, "business_verification").status).toBe("blocked");
    expect(step(response, "personal_verification").status).toBe("blocked");
  });

  it("does not reuse another owner's verified personal case", async () => {
    const other = await user("other-owner");
    await db
      .insertInto("merchant_members")
      .values({ merchant_id: merchantId, user_id: other.user.id, role: "owner" })
      .execute();
    const verification = await hosted("kyc", other.user.id);
    await db
      .updateTable("verification_cases")
      .set({ status: "verified" })
      .where("id", "=", verification.id)
      .execute();
    expect(step(await service.getOnboarding(context), "personal_verification").status).toBe(
      "not_started",
    );
    const otherContext: AuthContext = { ...context, principal: { kind: "session", ...other } };
    expect(step(await service.getOnboarding(otherContext), "personal_verification").status).toBe(
      "complete",
    );
  });

  it("uses fresh membership instead of the owner role captured in the context", async () => {
    await db
      .updateTable("merchant_members")
      .set({ role: "admin" })
      .where("merchant_id", "=", merchantId)
      .where("user_id", "=", context.principal.user.id)
      .execute();
    expect(step(await service.getOnboarding(context), "personal_verification").status).toBe(
      "not_required",
    );
  });

  it.each(["viewer", "developer"] as const)(
    "rejects a fresh %s role before resolving financial routing",
    async (role) => {
      await db
        .updateTable("merchant_members")
        .set({ role })
        .where("merchant_id", "=", merchantId)
        .where("user_id", "=", context.principal.user.id)
        .execute();
      await expect(service.getOnboarding(context)).rejects.toMatchObject({ code: "forbidden" });
      expect(resolveRouting).not.toHaveBeenCalled();
    },
  );

  it("rejects removed merchant membership", async () => {
    await db
      .deleteFrom("merchant_members")
      .where("merchant_id", "=", merchantId)
      .where("user_id", "=", context.principal.user.id)
      .execute();
    await expect(service.getOnboarding(context)).rejects.toMatchObject({ code: "not_found" });
    expect(resolveRouting).not.toHaveBeenCalled();
  });

  it.each(["revoked", "expired"])(
    "rejects a session that is %s even with a previously authenticated context",
    async (state) => {
      await db
        .updateTable("auth_sessions")
        .set(
          state === "revoked"
            ? { revoked_at: new Date() }
            : {
                created_at: new Date(Date.now() - 3_600_000),
                last_seen_at: new Date(Date.now() - 3_600_000),
                idle_expires_at: new Date(Date.now() - 1000),
              },
        )
        .where("id", "=", context.principal.session.id)
        .execute();
      await expect(service.getOnboarding(context)).rejects.toMatchObject({ code: "unauthorized" });
      expect(resolveRouting).not.toHaveBeenCalled();
    },
  );

  it.each(["disabled", "email_unverified"])("rechecks a user's %s state", async (state) => {
    await db
      .updateTable("users")
      .set(state === "disabled" ? { disabled_at: new Date() } : { email_verified_at: null })
      .where("id", "=", context.principal.user.id)
      .execute();
    await expect(service.getOnboarding(context)).rejects.toMatchObject({
      code: state === "disabled" ? "unauthorized" : "forbidden",
    });
    expect(resolveRouting).not.toHaveBeenCalled();
  });

  it("rejects absent identities, checkout principals and missing merchant scope", async () => {
    await expect(service.getOnboarding(null)).rejects.toMatchObject({ code: "unauthorized" });
    await expect(
      service.getOnboarding({
        principal: { kind: "checkout_token", checkoutSessionId: randomUUID() },
      }),
    ).rejects.toMatchObject({ code: "unauthorized" });
    await expect(service.getOnboarding({ principal: context.principal })).rejects.toMatchObject({
      code: "forbidden",
    });
    expect(resolveRouting).not.toHaveBeenCalled();
  });

  it("ignores hosted cases from other provider environments and previous providers", async () => {
    const production = await hosted("kyc", context.principal.user.id, "production");
    await db
      .updateTable("verification_cases")
      .set({ status: "verified" })
      .where("id", "=", production.id)
      .execute();
    expect(step(await service.getOnboarding(context), "personal_verification").status).toBe(
      "not_started",
    );
    const previous = await hosted("kyb", context.principal.user.id, "sandbox", "previous_provider");
    const response = await service.getOnboarding(context);
    expect(response.onboarding.kyb?.verificationId).toBeNull();
    expect(JSON.stringify(response)).not.toContain(previous.id);
  });

  it("keeps sandbox business approval separate from merchant production approval", async () => {
    const verification = await hosted("kyb");
    await db
      .updateTable("verification_cases")
      .set({ status: "completed" })
      .where("id", "=", verification.id)
      .execute();
    await db
      .insertInto("kyb_decisions")
      .values({
        verification_id: verification.id,
        merchant_id: merchantId,
        provider_environment: "sandbox",
        source_version: 0,
        decision: "approved",
        reasons: "[]",
        facts_snapshot: JSON.stringify(UNKNOWN_KYB_FACTS),
        ruleset_version: "test-v1",
        policy_version: "test-v1",
        policy_snapshot: JSON.stringify({
          policyVersion: "test-v1",
          providerEnvironment: "sandbox",
        }),
      })
      .execute();
    const response = await service.getOnboarding(context);
    expect(response.onboarding.kyb).toMatchObject({
      verificationId: verification.id,
      status: "approved",
      productionApproved: false,
    });
    expect(response.onboarding.merchantStatus).toBe("draft");
    expect(step(response, "payment_setup").status).toBe("blocked");
    expect(
      (
        await db
          .selectFrom("merchants")
          .select("status")
          .where("id", "=", merchantId)
          .executeTakeFirstOrThrow()
      ).status,
    ).toBe("draft");
  });

  it("exposes only safe KYB reasons and confirmed corrections", async () => {
    const verification = await hosted("kyb");
    await db
      .updateTable("verification_cases")
      .set({ status: "completed" })
      .where("id", "=", verification.id)
      .execute();
    await db
      .insertInto("kyb_decisions")
      .values({
        verification_id: verification.id,
        merchant_id: merchantId,
        provider_environment: "sandbox",
        source_version: 0,
        decision: "action_required",
        reasons: JSON.stringify(["name_mismatch", "sanctions_possible_match"]),
        merchant_fixable_reasons: JSON.stringify(["name_mismatch"]),
        facts_snapshot: JSON.stringify(UNKNOWN_KYB_FACTS),
        ruleset_version: "test-v1",
        policy_version: "test-v1",
        policy_snapshot: JSON.stringify({
          policyVersion: "test-v1",
          providerEnvironment: "sandbox",
        }),
      })
      .execute();
    const response = await service.getOnboarding(context);
    expect(response.onboarding.kyb?.reasons).toEqual([
      { messageKey: "kyb.update_company_name", fixable: true },
      { messageKey: "kyb.verification_pending", fixable: false },
    ]);
    expect(JSON.stringify(response)).not.toContain("sanctions_possible_match");
    expect(step(response, "business_verification")).toMatchObject({
      status: "action_required",
      actions: [{ type: "resubmit_verification", verificationId: verification.id }],
    });
  });

  it("does not report payout readiness until the merchant is approved", async () => {
    const fixture = await setupFinancials();
    await db
      .insertInto("account_verifications")
      .values({
        ...fixture.scope,
        account_id: fixture.account.id,
        method: "name_check",
        provider_reference: randomUUID(),
        status: "verified",
      })
      .execute();
    const approved = await service.getOnboarding(context);
    expect(step(approved, "payout_account").status).toBe("complete");
    expect(step(approved, "payment_setup").status).toBe("complete");
    await db
      .updateTable("merchants")
      .set({ status: "under_review", approved_at: null })
      .where("id", "=", merchantId)
      .execute();
    const pending = await service.getOnboarding(context);
    expect(step(pending, "payout_account").status).toBe("blocked");
    expect(step(pending, "payment_setup").status).toBe("blocked");
    expect(JSON.stringify(approved)).not.toMatch(
      /private-provider-credentials|private-rib-ciphertext|provider_reference|rib_last4|wallet_limits/,
    );
  });

  it("uses the latest scoped bank result and ignores the legacy verified flag", async () => {
    const fixture = await setupFinancials();
    await db
      .updateTable("accounts")
      .set({ verified: true })
      .where("id", "=", fixture.account.id)
      .execute();
    expect(step(await service.getOnboarding(context), "payout_account").status).toBe(
      "action_required",
    );
    await db
      .insertInto("account_verifications")
      .values({
        ...fixture.scope,
        account_id: fixture.account.id,
        method: "name_check",
        provider_reference: randomUUID(),
        status: "verified",
      })
      .execute();
    expect(step(await service.getOnboarding(context), "payout_account").status).toBe("complete");
    await db
      .insertInto("account_verifications")
      .values({
        ...fixture.scope,
        account_id: fixture.account.id,
        method: "name_check",
        provider_reference: randomUUID(),
        status: "pending",
        created_at: new Date(Date.now() + 1000),
      })
      .execute();
    expect(step(await service.getOnboarding(context), "payout_account")).toMatchObject({
      status: "in_progress",
      actions: [],
    });
  });

  it("does not choose an unverified default over an eligible non-default account", async () => {
    const fixture = await setupFinancials();
    await db
      .insertInto("account_verifications")
      .values({
        ...fixture.scope,
        account_id: fixture.account.id,
        method: "name_check",
        provider_reference: randomUUID(),
        status: "verified",
      })
      .execute();
    await db
      .insertInto("accounts")
      .values({
        merchant_id: merchantId,
        holder_name: "Synthetic owner",
        bank_name: null,
        rib_encrypted: Buffer.from("other-ciphertext"),
        rib_last4: "5678",
        is_default: true,
      })
      .execute();
    expect(step(await service.getOnboarding(context), "payout_account").status).toBe("complete");
  });

  it("registers the real HTTP route with session access, no-store and validated path parameters", async () => {
    const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    const authenticate = vi.fn(async () => ({
      user: context.principal.user,
      session: context.principal.session,
    }));
    configureValidation(app);
    app.setErrorHandler(apiErrorHandler);
    registerMiddleware(app, {
      db,
      sessions: { authenticate },
      apiKeyHasher: new ApiKeyHasher(Buffer.alloc(32, 7)),
      merchantRateLimit: async () => {},
      apiKeyRateLimit: async () => {},
    });
    await app.register(merchantsRoutes, { service });
    try {
      const url = `/v1/merchants/${merchantId}/onboarding`;
      const response = await app.inject({
        url,
        headers: { authorization: "Bearer synthetic-session" },
      });
      expect(response.statusCode).toBe(200);
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(MerchantOnboardingResponseSchema.parse(response.json()).onboarding.merchantId).toBe(
        merchantId,
      );
      expect((await app.inject({ url })).statusCode).toBe(401);
      authenticate.mockClear();
      const keyResponse = await app.inject({
        url,
        headers: { authorization: "Bearer sk_synthetic" },
      });
      expect(keyResponse.statusCode).toBe(401);
      expect(authenticate).not.toHaveBeenCalled();
      expect(
        (
          await app.inject({
            url: "/v1/merchants/not-a-uuid/onboarding",
            headers: { authorization: "Bearer synthetic-session" },
          })
        ).statusCode,
      ).toBe(400);
    } finally {
      await app.close();
    }
  });
});
