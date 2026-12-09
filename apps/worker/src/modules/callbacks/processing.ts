import { PaymentCallbackSchema } from "@atlas/contract";
import {
  completeCheckoutSession,
  confirmPaymentCanceled,
  confirmPaymentFailed,
  confirmPaymentSucceeded,
  type DatabaseTransaction,
  findCheckoutSessionByPaymentId,
  findPaymentForCallback,
  type InvoicePaymentResult,
  lockInvoiceContext,
  lockPaymentById,
  lockSubscriptionById,
  type PaymentCommandResult,
  type PaymentProviderCallbackPayload,
  type ProviderPaymentOutcomeInput,
  recordInvoicePayment,
  type Subscription,
} from "@atlas/db";
import { CallbackRejectedError } from "./errors.js";

export async function processPaymentCallback(
  trx: DatabaseTransaction,
  inbox: PaymentProviderCallbackPayload,
) {
  if (
    !inbox.signature_valid ||
    inbox.payment_id === null ||
    inbox.normalized_payload === null ||
    inbox.body_sha256 === null ||
    inbox.body_bytes === null
  ) {
    throw new CallbackRejectedError("callback_metadata_missing");
  }

  const parsed = PaymentCallbackSchema.safeParse(inbox.normalized_payload);

  if (!parsed.success || parsed.data.dedupeKey !== inbox.dedupe_key) {
    throw new CallbackRejectedError("callback_snapshot_invalid");
  }

  const callback = parsed.data;
  const routed = await findPaymentForCallback(trx, inbox.payment_id);

  if (!routed) {
    throw new CallbackRejectedError("payment_not_found");
  }

  // The merchant comes exclusively from the stored payment.
  const target = {
    merchant_id: routed.merchant_id,
    payment_id: routed.id,
  };

  const invoiceTarget =
    callback.status === "succeeded" && routed.invoice_id !== null
      ? {
          merchant_id: routed.merchant_id,
          invoice_id: routed.invoice_id,
        }
      : null;

  const invoiceBefore =
    invoiceTarget === null ? null : await lockInvoiceContext(trx, invoiceTarget);
  const subscriptionBefore = invoiceBefore?.subscription_id
    ? await lockSubscriptionById(trx, {
        merchant_id: invoiceBefore.merchant_id,
        subscription_id: invoiceBefore.subscription_id,
      })
    : undefined;

  const payment = await lockPaymentById(trx, target);

  if (
    !payment ||
    payment.invoice_id !== routed.invoice_id ||
    payment.payment_provider_id !== inbox.payment_provider_id ||
    payment.order_ref !== callback.orderRef
  ) {
    throw new CallbackRejectedError("payment_binding_mismatch");
  }

  if (
    payment.amount_minor.toString() !== callback.amountMinor ||
    payment.currency !== callback.currency
  ) {
    throw new CallbackRejectedError("payment_amount_mismatch");
  }

  // Pending notifications never overwrite a later payment outcome.
  if (callback.status === "pending") {
    return {
      payment,
      paymentChanged: false,
      providerCapturedAt: null,
      checkout: null,
      invoicePayment: null,
      invoicePaidChanged: false,
      subscriptionChange: null,
    };
  }

  const providerCapturedAt =
    callback.status === "succeeded" && callback.succeededAt !== null
      ? new Date(callback.succeededAt)
      : null;

  const input: ProviderPaymentOutcomeInput = {
    ...target,
    actor: { kind: "system", name: "scheduler" },
    payment_provider_id: inbox.payment_provider_id,
    order_ref: callback.orderRef,
    provider_transaction_reference: callback.providerTransactionReference,
    amount_minor: BigInt(callback.amountMinor),
    currency: callback.currency,
    source: "payment_provider_callback",
  };

  let outcome: PaymentCommandResult;
  let invoicePayment: InvoicePaymentResult | null = null;
  let subscriptionChange: {
    previousStatus: Subscription["status"];
    subscription: Subscription;
  } | null = null;

  switch (callback.status) {
    case "succeeded":
      outcome = await confirmPaymentSucceeded(trx, {
        ...input,

        // Preserve the recorded capture time across retries.
        succeeded_at: providerCapturedAt ?? payment.succeeded_at ?? inbox.received_at,
      });

      // Also run on replay: the repository reuses an existing receipt safely.
      if (invoiceTarget !== null) {
        invoicePayment = await recordInvoicePayment(trx, {
          ...invoiceTarget,
          payment_id: outcome.payment.id,
          actor: input.actor,
        });
        if (subscriptionBefore) {
          const subscription = await lockSubscriptionById(trx, {
            merchant_id: subscriptionBefore.merchant_id,
            subscription_id: subscriptionBefore.id,
          });
          if (!subscription) throw new Error("Invoice subscription is missing.");
          if (subscription.status !== subscriptionBefore.status) {
            subscriptionChange = { previousStatus: subscriptionBefore.status, subscription };
          }
        }
      }
      break;

    case "failed":
      outcome = await confirmPaymentFailed(trx, {
        ...input,
        failure_code: "provider_rejected",
      });
      break;

    case "canceled":
      outcome = await confirmPaymentCanceled(trx, {
        ...input,
        failure_code: "provider_canceled",
      });
      break;
  }

  const session =
    callback.status === "succeeded" ? await findCheckoutSessionByPaymentId(trx, target) : undefined;

  const checkout = session
    ? await completeCheckoutSession(trx, {
        merchant_id: payment.merchant_id,
        checkout_session_id: session.id,
      })
    : null;

  return {
    payment: outcome.payment,
    paymentChanged: !outcome.replayed,
    providerCapturedAt,
    checkout,
    invoicePayment,
    invoicePaidChanged:
      invoiceBefore !== null &&
      invoiceBefore.status !== "paid" &&
      invoicePayment?.invoice.status === "paid",
    subscriptionChange,
  };
}
