import {
  activateSubscriptionFromInvoice,
  advanceSubscriptionPeriod,
  cancelSubscription,
  changeSubscriptionStatus,
  type DatabaseTransaction,
  findMerchantPriceById,
  type Invoice,
  lockMerchantById,
  lockSubscriptionById,
  type Subscription,
  SubscriptionError,
  type SubscriptionTarget,
} from "@atlas/db";
import { appendSubscriptionStatusEvent } from "./events.js";
import { createSubscriptionInvoiceIssuer } from "./invoice.js";
import { calculateNextSubscriptionPeriod } from "./schedule.js";
import type { SubscriptionsServiceOptions } from "./types.js";

const DAY_MS = 24 * 60 * 60 * 1_000;
const actor = { kind: "system", name: "scheduler" } as const;

export interface SubscriptionProcessingResult {
  outcome: "idle" | "waiting" | "void" | "scheduled" | "canceled";
  invoicesCreated: number;
  invoicesIssued: number;
  periodsAdvanced: number;
}

export function createSubscriptionsProcessor(
  options: Pick<SubscriptionsServiceOptions, "encryption" | "prepareInvoiceDetails">,
) {
  const issuer = createSubscriptionInvoiceIssuer(options);

  async function scheduleNextCheck(
    trx: DatabaseTransaction,
    subscription: Subscription,
    invoice: Invoice,
    asOf: Date,
    signal?: AbortSignal,
  ): Promise<SubscriptionProcessingResult["outcome"]> {
    const status = subscription.status;

    if (status !== "pending" && status !== "active" && status !== "past_due") {
      return "idle";
    }

    const paid = invoice.status === "paid";
    const voided = invoice.status === "void";
    const overdue =
      !paid &&
      !voided &&
      (invoice.status === "uncollectible" ||
        (invoice.due_at ?? subscription.current_period_end).getTime() <= asOf.getTime());

    const nextStatus =
      status === "pending" ? "pending" : status === "past_due" || overdue ? "past_due" : "active";

    const futureDates = [
      subscription.current_period_end,
      ...(!paid && invoice.due_at !== null ? [invoice.due_at] : []),
    ].filter((date) => date.getTime() > asOf.getTime());

    const nextCheck = paid
      ? subscription.current_period_end
      : new Date(
          futureDates.length > 0
            ? Math.min(...futureDates.map((date) => date.getTime()))
            : asOf.getTime() + DAY_MS,
        );

    signal?.throwIfAborted();

    const updated = await changeSubscriptionStatus(trx, {
      merchant_id: subscription.merchant_id,
      subscription_id: subscription.id,
      status: nextStatus,
      next_invoice_at: nextCheck,
      actor,
    });
    await appendSubscriptionStatusEvent(trx, updated, status);

    signal?.throwIfAborted();

    return voided ? "void" : paid ? "scheduled" : "waiting";
  }

  /** The workflow owns the transaction and must roll back thrown errors. */
  async function process(
    trx: DatabaseTransaction,
    target: SubscriptionTarget,
    asOf: Date,
    signal?: AbortSignal,
  ): Promise<SubscriptionProcessingResult> {
    signal?.throwIfAborted();

    if (!Number.isFinite(asOf.getTime())) {
      throw new RangeError("Invalid subscription processing time");
    }

    const result: SubscriptionProcessingResult = {
      outcome: "idle",
      invoicesCreated: 0,
      invoicesIssued: 0,
      periodsAdvanced: 0,
    };

    if (!(await lockMerchantById(trx, target.merchant_id))) {
      throw new SubscriptionError("merchant_not_found");
    }

    let subscription = await lockSubscriptionById(trx, target);

    if (!subscription) {
      throw new SubscriptionError("subscription_not_found");
    }

    signal?.throwIfAborted();

    if (!["pending", "active", "past_due"].includes(subscription.status)) {
      return result;
    }

    if (
      subscription.cancel_at_period_end &&
      subscription.current_period_end.getTime() <= asOf.getTime()
    ) {
      const canceled = await cancelSubscription(trx, { ...target, actor });
      await appendSubscriptionStatusEvent(trx, canceled, subscription.status);
      signal?.throwIfAborted();

      return { ...result, outcome: "canceled" };
    }

    if (
      subscription.next_invoice_at === null ||
      subscription.next_invoice_at.getTime() > asOf.getTime()
    ) {
      return result;
    }

    let issued = await issuer.issueCurrentPeriod(trx, subscription, signal);

    result.invoicesCreated += Number(issued.created);
    result.invoicesIssued += Number(issued.issued);

    if (issued.invoice.status === "paid") {
      // Issuing a zero-total invoice may already have activated this subscription.
      const beforeActivation = await lockSubscriptionById(trx, target);
      if (!beforeActivation) throw new SubscriptionError("subscription_not_found");
      const activated = await activateSubscriptionFromInvoice(trx, {
        merchant_id: subscription.merchant_id,
        invoice_id: issued.invoice.id,
        actor,
      });

      signal?.throwIfAborted();

      if (!activated) {
        throw new SubscriptionError("invalid_transition");
      }

      await appendSubscriptionStatusEvent(trx, activated, beforeActivation.status);
      subscription = activated;

      if (subscription.status === "canceled") {
        return { ...result, outcome: "canceled" };
      }

      if (subscription.status !== "active") {
        throw new SubscriptionError("invalid_transition");
      }

      if (subscription.current_period_end.getTime() <= asOf.getTime()) {
        const price = await findMerchantPriceById(trx, {
          merchant_id: subscription.merchant_id,
          price_id: subscription.price_id,
        });

        if (!price) {
          throw new SubscriptionError("price_not_eligible");
        }

        const nextPeriod = calculateNextSubscriptionPeriod(subscription, price);

        subscription = await advanceSubscriptionPeriod(trx, {
          ...target,
          expected_period_start: subscription.current_period_start,
          current_period_end: nextPeriod.end,
          next_invoice_at: nextPeriod.end,
          actor,
        });

        signal?.throwIfAborted();

        issued = await issuer.issueCurrentPeriod(trx, subscription, signal);

        result.invoicesCreated += Number(issued.created);
        result.invoicesIssued += Number(issued.issued);
        result.periodsAdvanced += 1;
      }
    }

    result.outcome = await scheduleNextCheck(trx, subscription, issued.invoice, asOf, signal);

    return result;
  }

  return { process };
}

export type SubscriptionsProcessor = ReturnType<typeof createSubscriptionsProcessor>;
