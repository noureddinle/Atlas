import {
  changeSubscriptionStatus,
  type DatabaseClient,
  type DatabaseTransaction,
  InvoiceError,
  lockDueSubscriptions,
  lockMerchantById,
  lockNextDueSubscriptionScope,
  lockSubscriptionById,
  type Subscription,
  SubscriptionError,
  type SubscriptionTarget,
  withTransaction,
} from "@software/db";
import { cancelDueSubscriptions } from "./cancellation.js";
import type {
  SubscriptionProcessingResult,
  SubscriptionsProcessor,
} from "./processing.js";

const RETRY_DELAY_MS = 5 * 60 * 1_000;

export type SubscriptionWorkflowResult =
  | { status: "idle" }
  | {
      status: "processed";
      target: SubscriptionTarget | null;
      result: SubscriptionProcessingResult;
    }
  | {
      status: "retry_scheduled" | "stale";
      target: SubscriptionTarget;
      errorCode: string;
    };

async function readClock(trx: DatabaseTransaction): Promise<Date> {
  const row = await trx
    .selectNoFrom((eb) => eb.fn<Date>("clock_timestamp", []).as("now"))
    .executeTakeFirstOrThrow();

  return row.now;
}

function failureCode(error: unknown): string {
  if (error instanceof InvoiceError) return `invoice_${error.code}`;
  if (error instanceof SubscriptionError) return `subscription_${error.code}`;
  if (error instanceof RangeError) return "invalid_billing_data";

  return "subscription_processing_failed";
}

export function createSubscriptionsWorkflow({
  db,
  processor,
}: {
  db: DatabaseClient;
  processor: SubscriptionsProcessor;
}) {
  async function processNext(
    signal?: AbortSignal,
  ): Promise<SubscriptionWorkflowResult> {
    signal?.throwIfAborted();

    let claimed: Subscription | undefined;

    try {
      return await withTransaction<SubscriptionWorkflowResult>(db, async (trx) => {
        signal?.throwIfAborted();

        const asOf = await readClock(trx);
        const scope = await lockNextDueSubscriptionScope(trx, { as_of: asOf });

        if (!scope) return { status: "idle" };

        const canceled = await cancelDueSubscriptions(
          trx,
          { ...scope, as_of: asOf, limit: 1 },
          signal,
        );

        if (canceled.canceledCount > 0) {
          signal?.throwIfAborted();

          return {
            status: "processed",
            target: null,
            result: {
              outcome: "canceled",
              invoicesCreated: 0,
              invoicesIssued: 0,
              periodsAdvanced: 0,
            },
          };
        }

        const [subscription] = await lockDueSubscriptions(trx, {
          ...scope,
          as_of: asOf,
          limit: 1,
        });

        if (!subscription) return { status: "idle" };

        claimed = subscription;

        const target = { ...scope, subscription_id: subscription.id };
        const result = await processor.process(trx, target, asOf, signal);

        signal?.throwIfAborted();

        return { status: "processed", target, result };
      });
    } catch (error) {
      signal?.throwIfAborted();

      const original = claimed;
      if (!original) throw error;

      const target: SubscriptionTarget = {
        merchant_id: original.merchant_id,
        mode: original.mode,
        subscription_id: original.id,
      };

      const status = await withTransaction<"retry_scheduled" | "stale">(
        db,
        async (trx) => {
          signal?.throwIfAborted();

          if (!(await lockMerchantById(trx, target.merchant_id))) {
            return "stale";
          }

          const current = await lockSubscriptionById(trx, target);
          if (!current) return "stale";

          const currentStatus = current.status;

          if (
            currentStatus !== "pending" &&
            currentStatus !== "active" &&
            currentStatus !== "past_due"
          ) {
            return "stale";
          }

          if (
            currentStatus !== original.status ||
            current.updated_at.getTime() !== original.updated_at.getTime() ||
            current.current_period_start.getTime() !==
              original.current_period_start.getTime() ||
            current.current_period_end.getTime() !==
              original.current_period_end.getTime() ||
            current.price_id !== original.price_id ||
            current.quantity !== original.quantity ||
            current.cancel_at_period_end !== original.cancel_at_period_end ||
            current.next_invoice_at?.getTime() !==
              original.next_invoice_at?.getTime()
          ) {
            return "stale";
          }

          const now = await readClock(trx);

          if (
            current.next_invoice_at === null ||
            current.next_invoice_at.getTime() > now.getTime() ||
            (current.cancel_at_period_end &&
              current.current_period_end.getTime() <= now.getTime())
          ) {
            return "stale";
          }

          signal?.throwIfAborted();

          await changeSubscriptionStatus(trx, {
            ...target,
            status: currentStatus,
            next_invoice_at: new Date(now.getTime() + RETRY_DELAY_MS),
            actor: { kind: "system", name: "scheduler" },
          });

          signal?.throwIfAborted();

          return "retry_scheduled";
        },
      );

      return { status, target, errorCode: failureCode(error) };
    }
  }

  return { processNext };
}

export type SubscriptionsWorkflow = ReturnType<typeof createSubscriptionsWorkflow>;