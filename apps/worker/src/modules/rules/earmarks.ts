import {
  BillingPositiveMinorAmountSchema,
  type MoneyRuleAction,
  type MoneyRuleTrigger,
} from "@atlas/contract";
import {
  type DatabaseTransaction,
  EarmarkError,
  findEarmarkById,
  findOutboxEventById,
  findWalletBalance,
  type MoneyRuleRunOutcome,
  sumSuccessfulRuleAmountMinor,
  updateEarmark,
  wasMoneyRuleActiveAt,
} from "@atlas/db";
import { readCapturedPayment } from "./capture.js";
import type { MoneyRuleActionInput } from "./processing.js";

interface PaymentEarmarkPlanInput {
  merchant_id: string;
  source_event_id: string;
  rule_id: string;
  trigger: Extract<MoneyRuleTrigger, { type: "payment.succeeded" }>;
  action: Extract<MoneyRuleAction, { type: "set_earmark" }>;
}

type PaymentEarmarkPlan =
  | { status: "ready"; wallet_id: string; earmark_id: string; amount_minor: bigint }
  | Extract<MoneyRuleRunOutcome, { status: "skipped" | "failed" }>;

export async function planPaymentEarmark(
  trx: DatabaseTransaction,
  input: PaymentEarmarkPlanInput,
): Promise<PaymentEarmarkPlan> {
  const event = await findOutboxEventById(trx, {
    merchant_id: input.merchant_id,
    event_id: input.source_event_id,
  });

  if (!event) return { status: "failed", failure_code: "target_not_eligible" };
  if (event.type !== "payment.succeeded") {
    return { status: "skipped", skip_reason: "trigger_mismatch" };
  }

  const capture = readCapturedPayment(event);
  if (!capture) return { status: "failed", failure_code: "internal_error" };

  const { payment, capturedAt } = capture;
  const captured = BillingPositiveMinorAmountSchema.safeParse(payment.amountMinor);
  if (!captured.success) {
    return { status: "failed", failure_code: "internal_error" };
  }

  if (capturedAt === null) {
    return { status: "skipped", skip_reason: "capture_time_unavailable" };
  }

  if (
    !(await wasMoneyRuleActiveAt(trx, {
      merchant_id: input.merchant_id,
      rule_id: input.rule_id,
      occurred_at: capturedAt,
    }))
  ) {
    return { status: "skipped", skip_reason: "captured_before_activation" };
  }

  const walletId = payment.walletId.toLowerCase();
  const capturedMinor = BigInt(captured.data);
  const { trigger, action } = input;
  if (
    (trigger.walletId !== undefined && trigger.walletId.toLowerCase() !== walletId) ||
    capturedMinor < BigInt(trigger.minimumAmountMinor ?? "0")
  ) {
    return { status: "skipped", skip_reason: "conditions_not_met" };
  }

  const { allocation } = action;
  const amountMinor =
    allocation.type === "fixed"
      ? BigInt(allocation.amountMinor)
      : (capturedMinor * BigInt(allocation.basisPoints)) / 10_000n;

  if (amountMinor === 0n) return { status: "skipped", skip_reason: "amount_rounds_to_zero" };

  return {
    status: "ready",
    wallet_id: walletId,
    earmark_id: action.earmarkId.toLowerCase(),
    amount_minor: amountMinor,
  };
}

export async function executePaymentEarmark(
  trx: DatabaseTransaction,
  input: MoneyRuleActionInput,
): Promise<MoneyRuleRunOutcome> {
  const { trigger, action, dailyAmountCapMinor } = input.definition;
  if (trigger.type !== "payment.succeeded" || action.type !== "set_earmark") {
    return { status: "failed", failure_code: "action_unavailable" };
  }

  const plan = await planPaymentEarmark(trx, { ...input, trigger, action });
  if (plan.status !== "ready") return plan;

  if (dailyAmountCapMinor !== null) {
    const periodStart = new Date(input.started_at.getTime());
    periodStart.setUTCHours(0, 0, 0, 0);
    const periodEnd = new Date(periodStart.getTime());
    periodEnd.setUTCDate(periodEnd.getUTCDate() + 1);

    const used = await sumSuccessfulRuleAmountMinor(trx, {
      merchant_id: input.merchant_id,
      rule_id: input.rule_id,
      period_start: periodStart,
      period_end: periodEnd,
    });

    if (used + plan.amount_minor > BigInt(dailyAmountCapMinor)) {
      return { status: "skipped", skip_reason: "daily_cap_exceeded" };
    }
  }

  const target = { merchant_id: input.merchant_id, earmark_id: plan.earmark_id };
  const earmark = await findEarmarkById(trx, target);
  if (!earmark || earmark.archived_at !== null || earmark.wallet_id !== plan.wallet_id) {
    return { status: "failed", failure_code: "target_not_eligible" };
  }

  const balance = await findWalletBalance(trx, {
    merchant_id: input.merchant_id,
    wallet_id: plan.wallet_id,
    currency: "MAD",
  });

  if (!balance) throw new Error("Wallet balance is unavailable for the earmark rule.");
  if (balance.status !== "active") return { status: "failed", failure_code: "target_not_eligible" };
  if (plan.amount_minor > balance.free_to_pay_out_minor) {
    return { status: "skipped", skip_reason: "insufficient_free_balance" };
  }

  try {
    await updateEarmark(trx, {
      ...target,
      amount_minor: earmark.amount_minor + plan.amount_minor,
      actor: { kind: "system", name: "scheduler" },
      request_id: input.run_id,
    });
  } catch (error) {
    if (!(error instanceof EarmarkError)) throw error;
    return {
      status: "failed",
      failure_code:
        error.code === "merchant_not_eligible" ? "access_denied" : "target_not_eligible",
    };
  }

  return {
    status: "succeeded",
    result: {
      type: "earmark_updated",
      earmarkId: plan.earmark_id,
      amountMinor: plan.amount_minor.toString(),
    },
  };
}
