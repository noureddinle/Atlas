import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createSimulatorAccountOnboardingGateway,
  createSimulatorAccountVerifications,
  createSimulatorPaymentCallback,
  createSimulatorPaymentGateway,
  createSimulatorPayouts,
  createSimulatorPotGateway,
  createSimulatorRefunds,
  createSimulatorStatements,
  EMPTY_SIMULATOR_FIXTURES,
  parseSimulatorFixtures,
  SIMULATOR_HOSTED_ORIGIN,
  SimulatorBindingError,
  type SimulatorFixtureSet,
  serializeSimulatorFixtures,
  simulatorPaymentTransactionReference,
} from "../../src/index.js";

const merchantId = "5e5e5e5e-0000-4000-8000-000000000001";
const otherMerchantId = "5e5e5e5e-0000-4000-8000-0000000000ff";
const walletId = "5e5e5e5e-0000-4000-8000-000000000011";
const potId = "5e5e5e5e-0000-4000-8000-000000000012";
const recipientId = "5e5e5e5e-0000-4000-8000-000000000013";
const payoutId = "5e5e5e5e-0000-4000-8000-000000000014";
const paymentId = "5e5e5e5e-0000-4000-8000-000000000015";
const secret = Buffer.alloc(32, 9);
const aborted = AbortSignal.abort(new Error("Synthetic cancellation"));
const fixed = (fixtures: Partial<SimulatorFixtureSet>) => async () => ({
  ...EMPTY_SIMULATOR_FIXTURES,
  ...fixtures,
});

describe("simulator accounts and pots", () => {
  const application = {
    merchantId,
    applicationId: "5e5e5e5e-0000-4000-8000-000000000021",
    paymentProviderId: 7,
    idempotencyKey: "synthetic-application-key",
    providerApplicationReference: null,
    business: {
      type: "company" as const,
      legalName: "Simulator Demo SARL",
      registrationNumber: "RC-1",
      taxIdentifier: null,
      activity: "Retail",
      addressLine: "1 Simulator street",
      city: "Rabat",
      expectedMonthlyVolumeMinor: 500_000n,
      currency: "MAD" as const,
    },
  };

  it("returns the same outcome for the same instruction across adapter instances", async () => {
    const submitted =
      await createSimulatorAccountOnboardingGateway().submitApplication(application);
    const recovered = await createSimulatorAccountOnboardingGateway().recoverApplication({
      ...application,
      providerApplicationReference: submitted.providerApplicationReference,
    });
    expect(recovered).toEqual(submitted);
    expect(submitted.status).toBe("approved");

    const opening = {
      merchantId,
      mainAccountOpeningId: "5e5e5e5e-0000-4000-8000-000000000022",
      paymentProviderId: 7,
      currency: "MAD" as const,
      idempotencyKey: "synthetic-opening-key",
      providerApplicationReference: submitted.providerApplicationReference,
      providerAccountReference: null,
    };
    const active = await createSimulatorAccountOnboardingGateway().submitAccountOpening(opening);
    expect(active).toMatchObject({ status: "active", ribLast4: expect.stringMatching(/^\d{4}$/) });
    expect(
      await createSimulatorAccountOnboardingGateway().recoverAccountOpening({
        ...opening,
        providerAccountReference: active.providerAccountReference,
      }),
    ).toEqual(active);
  });

  it("rejects a recovery whose stored reference belongs to another binding", async () => {
    const gateway = createSimulatorAccountOnboardingGateway();
    const submitted = await gateway.submitApplication(application);
    await expect(
      gateway.recoverApplication({
        ...application,
        merchantId: otherMerchantId,
        providerApplicationReference: submitted.providerApplicationReference,
      }),
    ).rejects.toBeInstanceOf(SimulatorBindingError);
    await expect(gateway.submitApplication(application, aborted)).rejects.toThrow(
      "Synthetic cancellation",
    );
  });

  it("binds transfers to their endpoints, amount and stored references", async () => {
    const gateway = createSimulatorPotGateway();
    const pot = { merchantId, walletId, potId, paymentProviderId: 7, currency: "MAD" as const };
    const opened = await gateway.submitPotOpening({
      ...pot,
      idempotencyKey: "synthetic-pot-key",
      providerPotReference: null,
    });
    if (opened.status !== "active") throw new Error("The pot did not open.");
    const transfer = {
      merchantId,
      walletId,
      potTransferId: "5e5e5e5e-0000-4000-8000-000000000031",
      paymentProviderId: 7,
      currency: "MAD" as const,
      source: { kind: "main" as const },
      destination: {
        kind: "pot" as const,
        potId,
        providerPotReference: opened.providerPotReference,
      },
      amountMinor: 40_000n,
      idempotencyKey: "synthetic-transfer-key",
      providerTransferReference: null,
    };
    const moved = await gateway.submitPotTransfer(transfer);
    expect(moved.status).toBe("succeeded");
    expect(
      await createSimulatorPotGateway().recoverPotTransfer({
        ...transfer,
        providerTransferReference: moved.providerTransferReference,
      }),
    ).toEqual(moved);
    for (const tampered of [
      { amountMinor: 40_001n },
      { destination: { kind: "pot" as const, potId, providerPotReference: "sim_pot_forged" } },
    ]) {
      await expect(
        gateway.recoverPotTransfer({
          ...transfer,
          ...tampered,
          providerTransferReference: moved.providerTransferReference,
        }),
      ).rejects.toBeInstanceOf(SimulatorBindingError);
    }
    expect(
      await gateway.submitPotClosure({
        ...pot,
        idempotencyKey: "synthetic-closure-key",
        providerPotReference: opened.providerPotReference,
      }),
    ).toMatchObject({ status: "closed" });
  });
});

describe("simulator payments", () => {
  const facts = { orderRef: "synthetic-order", amountMinor: 150_000n, currency: "MAD" };

  it("redirects to the simulated hosted page and recovers the same redirect", async () => {
    const gateway = createSimulatorPaymentGateway({ callbackSecret: secret });
    const input = {
      idempotencyKey: "synthetic-payment-key",
      orderRef: facts.orderRef,
      amountMinor: facts.amountMinor,
      currency: "MAD" as const,
      successUrl: "https://shop.example.invalid/ok",
      cancelUrl: "https://shop.example.invalid/cancel",
      callbackUrl: "https://api.example.invalid/v1/callbacks/payments/1",
    };
    const created = await gateway.createPayment(input);
    expect(new URL(created.redirectUrl).origin).toBe(SIMULATOR_HOSTED_ORIGIN);
    expect(created.orderRef).toBe(facts.orderRef);
    expect(await gateway.recoverPayment?.(input)).toEqual(created);
    expect(() => createSimulatorPaymentGateway({ callbackSecret: Buffer.alloc(8) })).toThrow();
  });

  it("authenticates the raw body before interpreting it", async () => {
    const gateway = createSimulatorPaymentGateway({ callbackSecret: secret });
    const succeededAt = new Date("2026-12-01T10:00:00Z");
    const signed = createSimulatorPaymentCallback(secret, {
      ...facts,
      status: "succeeded",
      succeededAt,
    });
    const sign = (body: string) => ({
      "x-simulator-signature": `v1=${createHmac("sha256", secret).update(body).digest("hex")}`,
    });

    expect(await gateway.verifyCallback(signed.body, {})).toEqual({ kind: "invalid_signature" });
    expect(await gateway.verifyCallback(`${signed.body} `, signed.headers)).toEqual({
      kind: "invalid_signature",
    });
    const forged = createSimulatorPaymentCallback(Buffer.alloc(32, 1), {
      ...facts,
      status: "succeeded",
    });
    expect(await gateway.verifyCallback(forged.body, forged.headers)).toEqual({
      kind: "invalid_signature",
    });
    expect(await gateway.verifyCallback("{", sign("{"))).toEqual({
      kind: "invalid_payload",
      signatureValid: true,
    });
    const other = JSON.stringify({ event: "payout.updated" });
    expect(await gateway.verifyCallback(other, sign(other))).toEqual({
      kind: "unsupported_event",
      signatureValid: true,
    });
    const rebound = JSON.stringify({ ...JSON.parse(signed.body), amountMinor: "149999" });
    expect(await gateway.verifyCallback(rebound, sign(rebound))).toEqual({
      kind: "invalid_payload",
      signatureValid: true,
    });

    expect(await gateway.verifyCallback(signed.body, signed.headers)).toEqual({
      kind: "verified",
      callback: {
        version: 1,
        dedupeKey: expect.stringMatching(/^sim_callback_/),
        orderRef: facts.orderRef,
        amountMinor: "150000",
        currency: "MAD",
        providerTransactionReference: simulatorPaymentTransactionReference(facts),
        status: "succeeded",
        succeededAt: succeededAt.toISOString(),
      },
    });
    const undated = createSimulatorPaymentCallback(secret, { ...facts, status: "succeeded" });
    expect(await gateway.verifyCallback(undated.body, undated.headers)).toMatchObject({
      kind: "verified",
      callback: { succeededAt: null },
    });
  });

  it("refunds only simulator captures within their amount", async () => {
    const refund = {
      merchantId,
      refundId: "5e5e5e5e-0000-4000-8000-000000000041",
      paymentId,
      paymentProviderId: 7,
      idempotencyKey: "synthetic-refund-key",
      payment: {
        ...facts,
        providerTransactionReference: simulatorPaymentTransactionReference(facts),
      },
      amountMinor: 20_000n,
      currency: "MAD",
      providerRefundReference: null,
      requestedAt: new Date("2026-12-07T10:00:00Z"),
    };
    const result = await createSimulatorRefunds().submitRefund(refund);
    expect(result).toMatchObject({ status: "succeeded", succeededAt: refund.requestedAt });
    expect(
      await createSimulatorRefunds().recoverRefund({
        ...refund,
        providerRefundReference: result.providerRefundReference,
      }),
    ).toEqual(result);
    for (const tampered of [
      { amountMinor: 150_001n },
      { payment: { ...refund.payment, providerTransactionReference: "sim_payment_forged" } },
      { providerRefundReference: "sim_refund_forged" },
    ]) {
      await expect(
        createSimulatorRefunds().submitRefund({ ...refund, ...tampered }),
      ).rejects.toBeInstanceOf(SimulatorBindingError);
    }
  });
});

describe("simulator payouts, verifications and statements", () => {
  const payout = {
    merchantId,
    payoutId,
    paymentProviderId: 7,
    recipientId,
    amountMinor: 50_000n,
    currency: "MAD",
    providerTransferReference: null,
    requestedAt: new Date("2026-12-07T10:00:00Z"),
  };

  it("pays one destination, fails only fixture destinations and binds recovery", async () => {
    const paid = await createSimulatorPayouts({ fixtures: fixed({}) }).submitPayout(payout);
    expect(paid).toMatchObject({ status: "paid", paidAt: payout.requestedAt });
    const recovery = { ...payout, providerTransferReference: paid.providerTransferReference };
    expect(await createSimulatorPayouts({ fixtures: fixed({}) }).recoverPayout(recovery)).toEqual(
      paid,
    );
    await expect(
      createSimulatorPayouts({ fixtures: fixed({}) }).recoverPayout({
        ...recovery,
        recipientId: otherMerchantId,
      }),
    ).rejects.toBeInstanceOf(SimulatorBindingError);
    const failing = createSimulatorPayouts({
      fixtures: fixed({ payoutFailures: [{ recipientId, failureCode: "account_closed" }] }),
    });
    expect(await failing.submitPayout(payout)).toMatchObject({
      status: "failed",
      failureCode: "account_closed",
    });
    await expect(failing.submitPayout(payout, aborted)).rejects.toThrow("Synthetic cancellation");
  });

  it("reports returns only for the chosen fixture and its issued transfer", async () => {
    const { providerTransferReference } = await createSimulatorPayouts({
      fixtures: fixed({}),
    }).submitPayout(payout);
    const returned = {
      ...payout,
      providerTransferReference,
      reasonCode: "bank_returned" as const,
      returnedAt: new Date("2026-12-07T11:00:00Z"),
    };
    const since = new Date("2026-12-01T00:00:00Z");
    expect(
      await createSimulatorPayouts({ fixtures: fixed({}) }).fetchPayoutReturns({
        since,
        page: null,
      }),
    ).toEqual({ items: [], nextPage: null });
    const page = await createSimulatorPayouts({
      fixtures: fixed({ payoutReturns: [returned] }),
    }).fetchPayoutReturns({ since, page: null });
    expect(page.items).toEqual([
      expect.objectContaining({
        payoutId,
        providerTransferReference,
        providerReturnReference: expect.stringMatching(/^sim_return_/),
      }),
    ]);
    await expect(
      createSimulatorPayouts({
        fixtures: fixed({ payoutReturns: [{ ...returned, amountMinor: 40_000n }] }),
      }).fetchPayoutReturns({ since, page: null }),
    ).rejects.toBeInstanceOf(SimulatorBindingError);
  });

  it("verifies recipients deterministically", async () => {
    const instruction = {
      merchantId,
      recipientId,
      verificationId: "5e5e5e5e-0000-4000-8000-000000000051",
      paymentProviderId: 7,
      method: "name_check" as const,
      idempotencyKey: "synthetic-verification-key",
      providerReference: null,
    };
    const verified = await createSimulatorAccountVerifications().submitVerification(instruction);
    expect(verified.status).toBe("verified");
    expect(
      await createSimulatorAccountVerifications().recoverVerification({
        ...instruction,
        providerReference: verified.providerReference,
      }),
    ).toEqual(verified);
  });

  it("serves settlements and statements only from fixtures bound to the request", async () => {
    const settlement = {
      merchantId,
      paymentProviderId: 7,
      providerReference: "sim-settlement-1",
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
      settledAt: new Date("2026-12-07T12:00:00Z"),
      lines: [
        {
          paymentId,
          orderRef: "synthetic-order",
          providerTransactionReference: simulatorPaymentTransactionReference({
            orderRef: "synthetic-order",
            amountMinor: 150_000n,
            currency: "MAD",
          }),
          amountMinor: 150_000n,
          feeMinor: 3_000n,
        },
      ],
    };
    const statement = {
      merchantId,
      accountId: walletId,
      paymentProviderId: 7,
      currency: "MAD",
      providerAccountReference: "sim_account_1",
      statementReference: "sim-main-1",
      statementAsOf: new Date("2026-12-07T12:00:00Z"),
      reportedMinor: 99_000n,
    };
    const statements = createSimulatorStatements({
      fixtures: fixed({ settlements: [settlement], accountStatements: [statement] }),
    });
    const request = { merchantId, paymentProviderId: 7, providerReference: "sim-settlement-1" };
    expect(await statements.fetchSettlement(request)).toMatchObject({
      grossMinor: 150_000n,
      feesMinor: 3_000n,
      netMinor: 147_000n,
    });
    await expect(
      statements.fetchSettlement({ ...request, merchantId: otherMerchantId }),
    ).rejects.toBeInstanceOf(SimulatorBindingError);
    await expect(
      statements.fetchSettlement({ ...request, providerReference: "sim-settlement-2" }),
    ).rejects.toThrow("no settlement report");
    await expect(
      createSimulatorStatements({
        fixtures: fixed({
          settlements: [
            {
              ...settlement,
              lines: [{ ...settlement.lines[0], amountMinor: 150_001n }] as typeof settlement.lines,
            },
          ],
        }),
      }).fetchSettlement(request),
    ).rejects.toBeInstanceOf(SimulatorBindingError);
    expect(
      await statements.fetchAccountStatement({
        merchantId,
        accountId: walletId,
        statementReference: "sim-main-1",
      }),
    ).toEqual(statement);
    await expect(
      statements.fetchAccountStatement({
        merchantId,
        accountId: potId,
        statementReference: "sim-main-1",
      }),
    ).rejects.toBeInstanceOf(SimulatorBindingError);
  });

  it("round-trips fixture documents and rejects malformed ones", () => {
    const fixtures: SimulatorFixtureSet = {
      ...EMPTY_SIMULATOR_FIXTURES,
      payoutFailures: [{ recipientId, failureCode: "invalid_destination" }],
      providerStatements: [
        {
          paymentProviderId: 7,
          currency: "MAD",
          statementReference: "sim-provider-1",
          statementAsOf: new Date("2026-12-07T12:00:00Z"),
          reportedMinor: 0n,
        },
      ],
    };
    expect(parseSimulatorFixtures(JSON.parse(serializeSimulatorFixtures(fixtures)))).toEqual(
      fixtures,
    );
    for (const document of [
      null,
      { version: 2 },
      { version: 1, payoutFailures: [{ recipientId, failureCode: "unknown" }] },
      { version: 1, providerStatements: [{ paymentProviderId: 7, currency: "MAD" }] },
    ]) {
      expect(() => parseSimulatorFixtures(document)).toThrow("Invalid simulator fixture");
    }
  });
});
