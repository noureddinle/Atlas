import { getSimulatorConfig } from "@atlas/config";
import { paymentCallbacksContract } from "@atlas/contract";
import {
  type DatabaseClient,
  findCheckoutSessionByPaymentId,
  findPaymentById,
  findPaymentProviderById,
  type PaymentClaimResult,
  type PayoutProcessingResult,
  type RefundProcessingResult,
} from "@atlas/db";
import {
  createSimulatorAccountOnboardingGateway,
  createSimulatorAccountVerifications,
  createSimulatorPaymentCallback,
  createSimulatorPayouts,
  createSimulatorPotGateway,
  createSimulatorRefunds,
  createSimulatorStatements,
  SIMULATOR_PROVIDER_CODE,
  type SimulatorFixtureSource,
} from "@atlas/gateways";
import type { RecipientVerificationDispatch } from "../../modules/verifications/index.js";
import { createAccountOnboardingProcessing } from "../accounts/onboarding/index.js";
import { createPotsProcessing } from "../pots/index.js";
import type { WorkerProcessingOptions, WorkerRuntime } from "../types.js";
import { readSimulatorFixtures } from "./fixtures.js";

export { writeSimulatorFixtures } from "./fixtures.js";

type Processing<K extends keyof WorkerProcessingOptions> = NonNullable<WorkerProcessingOptions[K]>;

function unassigned(): Error {
  return new Error("The record is not assigned to the partner simulator.");
}

/**
 * Maps worker claims to the local partner simulator and its results back to the
 * existing workers, which keep claims, transactions, retries, ledger and events.
 */
function createSimulatorProcessing({
  db,
  fixtures,
  apiPort,
  callbackSecret,
}: {
  db: DatabaseClient;
  fixtures: SimulatorFixtureSource;
  apiPort: number;
  callbackSecret: Buffer;
}): WorkerProcessingOptions {
  const onboarding = createSimulatorAccountOnboardingGateway();
  const pots = createSimulatorPotGateway();
  const refunds = createSimulatorRefunds();
  const payouts = createSimulatorPayouts({ fixtures });
  const verifications = createSimulatorAccountVerifications();
  const statements = createSimulatorStatements({ fixtures });

  async function requireSimulator(
    paymentProviderId: number | null,
    signal?: AbortSignal,
  ): Promise<number> {
    signal?.throwIfAborted();
    const provider =
      paymentProviderId === null ? undefined : await findPaymentProviderById(db, paymentProviderId);
    signal?.throwIfAborted();
    if (provider?.code !== SIMULATOR_PROVIDER_CODE) throw unassigned();
    return provider.id;
  }

  function resolveGatewayByCode<T>(gateway: T) {
    return (code: string): T => {
      if (code !== SIMULATOR_PROVIDER_CODE) throw unassigned();
      return gateway;
    };
  }

  async function submitPayment({ payment }: PaymentClaimResult, signal?: AbortSignal) {
    await requireSimulator(payment.payment_provider_id, signal);
    // Recovery can also see checkout payments that still await a partner callback.
    const checkout = await findCheckoutSessionByPaymentId(db, {
      merchant_id: payment.merchant_id,
      payment_id: payment.id,
    });
    signal?.throwIfAborted();
    if (checkout) return;
    if (payment.pending_at === null) {
      throw new Error("Simulator payment has no processing timestamp.");
    }

    const path = paymentCallbacksContract.receive.url.replace(":paymentId", payment.id);
    const callback = createSimulatorPaymentCallback(callbackSecret, {
      orderRef: payment.order_ref,
      amountMinor: payment.amount_minor,
      currency: payment.currency,
      status: "succeeded",
      // The simulator captures at submission. A retry sends the same signed timestamp.
      succeededAt: payment.pending_at,
    });
    const timeout = AbortSignal.timeout(5_000);
    const response = await fetch(new URL(path, `http://127.0.0.1:${apiPort}`), {
      method: "POST",
      ...callback,
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    await response.body?.cancel();
    if (response.status !== 202) {
      throw new Error(`Simulator payment callback was rejected (${response.status}).`);
    }
  }

  async function payoutInstruction(claim: PayoutProcessingResult, signal?: AbortSignal) {
    const { payout } = claim;
    return {
      merchantId: payout.merchant_id,
      payoutId: payout.id,
      paymentProviderId: await requireSimulator(payout.payment_provider_id, signal),
      recipientId: payout.recipient_id,
      amountMinor: payout.amount_minor,
      currency: payout.currency,
      providerTransferReference: payout.provider_transfer_reference,
      requestedAt: payout.processing_started_at ?? payout.requested_at,
    };
  }

  async function submitPayout(claim: PayoutProcessingResult, signal?: AbortSignal) {
    const result = await payouts.submitPayout(await payoutInstruction(claim, signal), signal);
    const binding = {
      merchant_id: result.merchantId,
      payout_id: result.payoutId,
      payment_provider_id: result.paymentProviderId,
      account_id: result.recipientId,
      provider_transfer_reference: result.providerTransferReference,
      amount_minor: result.amountMinor,
      currency: result.currency,
    };
    return result.status === "paid"
      ? { ...binding, status: "paid" as const, paid_at: result.paidAt }
      : { ...binding, status: "failed" as const, failure_code: result.failureCode };
  }

  async function refundInstruction(claim: RefundProcessingResult, signal?: AbortSignal) {
    const { refund } = claim;
    if (refund.merchant_id === null || refund.currency === null) throw unassigned();
    const payment = await findPaymentById(db, {
      merchant_id: refund.merchant_id,
      payment_id: refund.payment_id,
    });
    if (!payment) throw unassigned();
    return {
      merchantId: refund.merchant_id,
      refundId: refund.id,
      paymentId: payment.id,
      paymentProviderId: await requireSimulator(payment.payment_provider_id, signal),
      idempotencyKey: claim.provider_idempotency_key,
      payment: {
        orderRef: payment.order_ref,
        amountMinor: payment.amount_minor,
        currency: payment.currency,
        providerTransactionReference: claim.provider_transaction_reference,
      },
      amountMinor: refund.amount_minor,
      currency: refund.currency,
      providerRefundReference: refund.provider_refund_reference,
      requestedAt: refund.processing_started_at ?? refund.created_at,
    };
  }

  async function submitRefund(claim: RefundProcessingResult, signal?: AbortSignal) {
    const result = await refunds.submitRefund(await refundInstruction(claim, signal), signal);
    return {
      merchant_id: result.merchantId,
      refund_id: result.refundId,
      payment_id: result.paymentId,
      payment_provider_id: result.paymentProviderId,
      provider_transaction_reference: result.providerTransactionReference,
      amount_minor: result.amountMinor,
      currency: result.currency,
      provider_refund_reference: result.providerRefundReference,
      status: result.status,
      succeeded_at: result.succeededAt,
    };
  }

  async function verify(dispatch: RecipientVerificationDispatch, signal?: AbortSignal) {
    const { verification } = dispatch;
    await requireSimulator(verification.payment_provider_id, signal);
    const result = await verifications.submitVerification(
      {
        merchantId: verification.merchant_id,
        recipientId: verification.recipient_id,
        verificationId: verification.id,
        paymentProviderId: verification.payment_provider_id,
        method: verification.method,
        idempotencyKey: dispatch.provider_idempotency_key,
        providerReference: verification.provider_reference,
      },
      signal,
    );
    return {
      merchant_id: result.merchantId,
      recipient_id: result.recipientId,
      payment_provider_id: result.paymentProviderId,
      verification_id: result.verificationId,
      provider_reference: result.providerReference,
      status: result.status,
    };
  }

  const payoutReturns: Processing<"payoutReturns"> = {
    async fetchPayoutReturns(input, signal) {
      const page = await payouts.fetchPayoutReturns(input, signal);
      const items = [];
      for (const item of page.items) {
        await requireSimulator(item.paymentProviderId, signal);
        items.push({
          merchant_id: item.merchantId,
          payout_id: item.payoutId,
          payment_provider_id: item.paymentProviderId,
          account_id: item.recipientId,
          provider_transfer_reference: item.providerTransferReference,
          amount_minor: item.amountMinor,
          currency: item.currency,
          provider_return_reference: item.providerReturnReference,
          reason_code: item.reasonCode,
          returned_at: item.returnedAt,
        });
      }
      return { items, nextPage: page.nextPage };
    },
  };

  const settlements: Processing<"settlements"> = {
    async fetchSettlement(payload, signal) {
      await requireSimulator(payload.paymentProviderId, signal);
      const report = await statements.fetchSettlement(payload, signal);
      return {
        merchant_id: report.merchantId,
        payment_provider_id: report.paymentProviderId,
        provider_reference: report.providerReference,
        period_start: report.periodStart,
        period_end: report.periodEnd,
        settled_at: report.settledAt,
        confirmation_source: "provider_report",
        currency: report.currency,
        gross_minor: report.grossMinor,
        fees_minor: report.feesMinor,
        net_minor: report.netMinor,
        lines: report.lines.map((line) => ({
          payment_id: line.paymentId,
          provider_transaction_reference: line.providerTransactionReference,
          amount_minor: line.amountMinor,
          fee_minor: line.feeMinor,
        })),
      };
    },
  };

  const reconciliation: Processing<"reconciliation"> = {
    async fetchStatement(payload, signal) {
      await requireSimulator(payload.paymentProviderId, signal);
      const statement = await statements.fetchProviderStatement(payload, signal);
      return {
        payment_provider_id: statement.paymentProviderId,
        currency: statement.currency,
        statement_reference: statement.statementReference,
        statement_as_of: statement.statementAsOf,
        provider_reported_minor: statement.reportedMinor,
      };
    },
  };

  const accountReconciliation: Processing<"accountReconciliation"> = {
    async fetchAccountStatement(payload, signal) {
      const statement = await statements.fetchAccountStatement(payload, signal);
      await requireSimulator(statement.paymentProviderId, signal);
      return {
        merchant_id: statement.merchantId,
        account_id: statement.accountId,
        payment_provider_id: statement.paymentProviderId,
        currency: statement.currency,
        provider_account_reference: statement.providerAccountReference,
        statement_reference: statement.statementReference,
        statement_as_of: statement.statementAsOf,
        provider_reported_minor: statement.reportedMinor,
      };
    },
  };

  return {
    ...createAccountOnboardingProcessing({
      db,
      resolveGatewayByCode: resolveGatewayByCode(onboarding),
    }),
    ...createPotsProcessing({ db, resolveGatewayByCode: resolveGatewayByCode(pots) }),
    payments: {
      submitPayment,
      async recoverPayment(claim, signal) {
        await submitPayment(claim, signal);
        return true;
      },
    },
    payouts: { submitPayout, recoverPayout: submitPayout },
    refunds: { submitRefund, recoverRefund: submitRefund },
    verifications: { submitVerification: verify, recoverVerification: verify },
    payoutReturns,
    settlements,
    reconciliation,
    accountReconciliation,
  };
}

/**
 * Processing for ACCOUNT_ONBOARDING_PROVIDER_CODE=simulator outside production;
 * undefined for regular startup, which leaves simulator processing disabled.
 */
export function configureSimulatorProcessing(
  env: NodeJS.ProcessEnv = process.env,
): ((runtime: WorkerRuntime) => WorkerProcessingOptions) | undefined {
  const simulator = getSimulatorConfig(env);
  if (!simulator) return undefined;
  const fixtures = readSimulatorFixtures(simulator.SIMULATOR_FIXTURES_FILE);
  const callbackSecret = Buffer.from(simulator.SIMULATOR_CALLBACK_SECRET, "hex");
  return ({ db, config }) =>
    createSimulatorProcessing({ db, fixtures, apiPort: config.PORT, callbackSecret });
}
