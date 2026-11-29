import type { BusinessAccountOpeningClaim, DatabaseClient, DatabaseTransaction } from "@atlas/db";
import type { AccountOpeningGatewayResult, BusinessAccountGateway } from "@atlas/gateways";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBusinessAccountsProcessing } from "../../src/bootstrap/business-accounts/index.js";
import {
  BusinessOnboardingProcessingError,
  createBusinessAccountOpeningsProcessor,
} from "../../src/modules/business-accounts/index.js";
import { at, id } from "../support/money.js";

const mocks = vi.hoisted(() => ({
  withTransaction: vi.fn(),
  findPaymentProviderById: vi.fn(),
  lockMerchantById: vi.fn(),
  findBusinessAccountById: vi.fn(),
  claimBusinessAccountOpening: vi.fn(),
  recordBusinessAccountSubmission: vi.fn(),
  confirmBusinessAccountActivated: vi.fn(),
  confirmBusinessAccountFailed: vi.fn(),
}));

vi.mock("@atlas/db", async (original) => ({
  ...(await original<typeof import("@atlas/db")>()),
  ...mocks,
}));

const db = {} as DatabaseClient;
const trx = {} as DatabaseTransaction;
const claim: BusinessAccountOpeningClaim = {
  business_account: {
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
  merchantId: claim.business_account.merchant_id,
  businessAccountId: claim.business_account.id,
} as const;
const gateway: BusinessAccountGateway = {
  paymentProviderCode: "synthetic-partner",
  submitApplication: vi.fn(),
  recoverApplication: vi.fn(),
  submitAccountOpening: vi.fn(),
  recoverAccountOpening: vi.fn(),
};

function result(status: "pending" | "active" | "failed"): AccountOpeningGatewayResult {
  return {
    merchantId: claim.business_account.merchant_id,
    businessAccountId: claim.business_account.id,
    paymentProviderId: 7,
    currency: "MAD",
    status,
    providerAccountReference: "main-reference",
    ribLast4: "0221",
  };
}

function processor() {
  const processing = createBusinessAccountsProcessing({ db, resolveGatewayByCode: () => gateway });
  return createBusinessAccountOpeningsProcessor({ db, ...processing.businessAccountOpenings });
}

function expectNoRecordedOutcome() {
  expect(mocks.recordBusinessAccountSubmission).not.toHaveBeenCalled();
  expect(mocks.confirmBusinessAccountActivated).not.toHaveBeenCalled();
  expect(mocks.confirmBusinessAccountFailed).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.withTransaction.mockImplementation(
    async (_db, work: (trx: DatabaseTransaction) => Promise<unknown>) => work(trx),
  );
  mocks.findPaymentProviderById.mockResolvedValue({ id: 7, code: gateway.paymentProviderCode });
  mocks.lockMerchantById.mockResolvedValue({ id: claim.business_account.merchant_id });
  mocks.findBusinessAccountById.mockResolvedValue(claim.business_account);
  mocks.claimBusinessAccountOpening.mockResolvedValue(claim);
  for (const [method, status] of [
    [mocks.recordBusinessAccountSubmission, "opening"],
    [mocks.confirmBusinessAccountActivated, "active"],
    [mocks.confirmBusinessAccountFailed, "failed"],
  ] as const) {
    method.mockResolvedValue({
      business_account: { ...claim.business_account, status },
      replayed: false,
    });
  }
});

describe.each(["submit", "recover"] as const)("Main account opening %s", (operation) => {
  function respond(value: unknown) {
    mocks.claimBusinessAccountOpening.mockResolvedValue({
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
      name: "BusinessOnboardingProcessingError",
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
          ? mocks.recordBusinessAccountSubmission
          : status === "active"
            ? mocks.confirmBusinessAccountActivated
            : mocks.confirmBusinessAccountFailed;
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
  mocks.claimBusinessAccountOpening.mockResolvedValue({ ...claim, claimed: false });
  vi.mocked(gateway.recoverAccountOpening).mockResolvedValue(null);
  await expect(processor().process(payload)).rejects.toEqual(
    new BusinessOnboardingProcessingError("recovery_pending"),
  );
  expectNoRecordedOutcome();
});
