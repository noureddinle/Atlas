import type { DatabaseClient, DatabaseTransaction, MainAccountOpeningClaim } from "@atlas/db";
import type { AccountOnboardingGateway, AccountOpeningGatewayResult } from "@atlas/gateways";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAccountOnboardingProcessing } from "../../src/bootstrap/accounts/onboarding/index.js";
import {
  AccountOnboardingProcessingError,
  createMainAccountOpeningsProcessor,
} from "../../src/modules/accounts/onboarding/index.js";
import { at, id } from "../support/money.js";

const mocks = vi.hoisted(() => ({
  withTransaction: vi.fn(),
  findPaymentProviderById: vi.fn(),
  lockMerchantById: vi.fn(),
  findMainAccountOpeningById: vi.fn(),
  claimMainAccountOpening: vi.fn(),
  recordMainAccountOpeningSubmission: vi.fn(),
  confirmMainAccountOpeningActivated: vi.fn(),
  confirmMainAccountOpeningFailed: vi.fn(),
}));

vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  ...mocks,
}));

const db = {} as DatabaseClient;
const trx = {} as DatabaseTransaction;
const claim: MainAccountOpeningClaim = {
  main_account_opening: {
    id: id(10),
    merchant_id: id(11),
    application_id: id(12),
    payment_provider_id: 7,
    limit_profile_id: id(13),
    currency: "MAD",
    status: "opening",
    wallet_id: null,
    provider_account_reference: null,
    rib_last4: null,
    opening_started_at: at,
    activated_at: null,
    created_at: at,
    updated_at: at,
  },
  provider_application_reference: "application-reference",
  provider_idempotency_key: `software:business-account:${id(10)}:opening`,
  claimed: true,
};
const payload = {
  version: 1,
  merchantId: claim.main_account_opening.merchant_id,
  mainAccountOpeningId: claim.main_account_opening.id,
} as const;
const gateway: AccountOnboardingGateway = {
  paymentProviderCode: "synthetic-partner",
  submitApplication: vi.fn(),
  recoverApplication: vi.fn(),
  submitAccountOpening: vi.fn(),
  recoverAccountOpening: vi.fn(),
};

function result(status: "pending" | "active" | "failed"): AccountOpeningGatewayResult {
  return {
    merchantId: claim.main_account_opening.merchant_id,
    mainAccountOpeningId: claim.main_account_opening.id,
    paymentProviderId: 7,
    currency: "MAD",
    status,
    providerAccountReference: "main-reference",
    ribLast4: "0221",
  };
}

function processor() {
  const processing = createAccountOnboardingProcessing({ db, resolveGatewayByCode: () => gateway });
  return createMainAccountOpeningsProcessor({ db, ...processing.mainAccountOpenings });
}

function expectNoRecordedOutcome() {
  expect(mocks.recordMainAccountOpeningSubmission).not.toHaveBeenCalled();
  expect(mocks.confirmMainAccountOpeningActivated).not.toHaveBeenCalled();
  expect(mocks.confirmMainAccountOpeningFailed).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.withTransaction.mockImplementation(
    async (_db, work: (trx: DatabaseTransaction) => Promise<unknown>) => work(trx),
  );
  mocks.findPaymentProviderById.mockResolvedValue({ id: 7, code: gateway.paymentProviderCode });
  mocks.lockMerchantById.mockResolvedValue({ id: claim.main_account_opening.merchant_id });
  mocks.findMainAccountOpeningById.mockResolvedValue(claim.main_account_opening);
  mocks.claimMainAccountOpening.mockResolvedValue(claim);
  for (const [method, status] of [
    [mocks.recordMainAccountOpeningSubmission, "opening"],
    [mocks.confirmMainAccountOpeningActivated, "active"],
    [mocks.confirmMainAccountOpeningFailed, "failed"],
  ] as const) {
    method.mockResolvedValue({
      main_account_opening: { ...claim.main_account_opening, status },
      replayed: false,
    });
  }
});

describe.each(["submit", "recover"] as const)("Main account opening %s", (operation) => {
  function respond(value: unknown) {
    mocks.claimMainAccountOpening.mockResolvedValue({
      ...claim,
      claimed: operation === "submit",
    });
    // Deliberately malformed provider values must also be checked at runtime.
    if (operation === "submit") {
      vi.mocked(gateway.submitAccountOpening).mockResolvedValue(
        value as AccountOpeningGatewayResult,
      );
    } else {
      vi.mocked(gateway.recoverAccountOpening).mockResolvedValue(
        value as AccountOpeningGatewayResult,
      );
    }
  }

  it.each([
    ["wrong currency", { ...result("active"), currency: "USD" }],
    ["unknown status", { ...result("active"), status: "unexpected" }],
  ])("rejects %s without recording a terminal outcome", async (_description, value) => {
    respond(value);
    await expect(processor().process(payload)).rejects.toMatchObject({
      name: "AccountOnboardingProcessingError",
      code: "result_binding_mismatch",
    });
    expectNoRecordedOutcome();
  });

  it.each(["pending", "active", "failed"] as const)(
    "records a valid %s outcome",
    async (status) => {
      respond(result(status));
      await expect(processor().process(payload)).resolves.toMatchObject({ status });
      const recorded =
        status === "pending"
          ? mocks.recordMainAccountOpeningSubmission
          : status === "active"
            ? mocks.confirmMainAccountOpeningActivated
            : mocks.confirmMainAccountOpeningFailed;
      expect(recorded).toHaveBeenCalledOnce();
      const dispatched =
        operation === "submit" ? gateway.submitAccountOpening : gateway.recoverAccountOpening;
      const other =
        operation === "submit" ? gateway.recoverAccountOpening : gateway.submitAccountOpening;
      expect(dispatched).toHaveBeenCalledWith(
        expect.objectContaining({
          currency: "MAD",
          idempotencyKey: claim.provider_idempotency_key,
        }),
        undefined,
      );
      expect(other).not.toHaveBeenCalled();
    },
  );
});

it("keeps an unknown recovery outcome pending", async () => {
  mocks.claimMainAccountOpening.mockResolvedValue({ ...claim, claimed: false });
  vi.mocked(gateway.recoverAccountOpening).mockResolvedValue(null);
  await expect(processor().process(payload)).rejects.toEqual(
    new AccountOnboardingProcessingError("recovery_pending"),
  );
  expectNoRecordedOutcome();
});
