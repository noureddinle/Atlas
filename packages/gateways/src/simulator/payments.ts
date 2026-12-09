import { createHmac, timingSafeEqual } from "node:crypto";
import { PaymentCallbackSchema } from "@atlas/contract";
import { assertPositiveMinor, type Minor } from "@atlas/shared";
import type { CallbackResult, CreatePaymentInput, PaymentGateway } from "../payments/types.js";
import { bindReference, SimulatorBindingError, simulatorReference } from "./references.js";

/** Origin of the simulated hosted payment page; it is never served. */
export const SIMULATOR_HOSTED_ORIGIN = "https://partner.simulator.invalid";

/** `v1=<hex HMAC-SHA256 of the raw body>` with the local callback secret. */
const SIMULATOR_SIGNATURE_HEADER = "x-simulator-signature";

const MIN_SECRET_BYTES = 32;

type SimulatorPaymentStatus = "pending" | "succeeded" | "failed" | "canceled";

interface SimulatorPaymentFacts {
  orderRef: string;
  amountMinor: Minor;
  currency: string;
}

/** The capture reference the simulator issues for one order, amount and currency. */
export function simulatorPaymentTransactionReference(payment: SimulatorPaymentFacts): string {
  return simulatorReference("payment", [payment.orderRef, payment.amountMinor, payment.currency]);
}

function assertSecret(secret: Buffer): void {
  if (!Buffer.isBuffer(secret) || secret.length < MIN_SECRET_BYTES) {
    throw new RangeError("The simulator callback secret must contain at least 32 bytes.");
  }
}

function sign(secret: Buffer, rawBody: string): string {
  return `v1=${createHmac("sha256", secret).update(rawBody, "utf8").digest("hex")}`;
}

/** Builds the signed partner notification that the demo delivers to Atlas. */
export function createSimulatorPaymentCallback(
  callbackSecret: Buffer,
  payment: SimulatorPaymentFacts & { status: SimulatorPaymentStatus; succeededAt?: Date },
): { body: string; headers: Record<string, string> } {
  assertSecret(callbackSecret);
  const body = JSON.stringify({
    version: 1,
    event: "payment.updated",
    orderRef: payment.orderRef,
    amountMinor: payment.amountMinor.toString(),
    currency: payment.currency,
    status: payment.status,
    transactionReference:
      payment.status === "succeeded" ? simulatorPaymentTransactionReference(payment) : null,
    ...(payment.status === "succeeded" && payment.succeededAt !== undefined
      ? { succeededAt: payment.succeededAt.toISOString() }
      : {}),
  });

  return {
    body,
    headers: {
      "content-type": "application/json",
      [SIMULATOR_SIGNATURE_HEADER]: sign(callbackSecret, body),
    },
  };
}

function authentic(
  secret: Buffer,
  rawBody: string,
  headers: Record<string, string | string[] | undefined>,
): boolean {
  const provided = headers[SIMULATOR_SIGNATURE_HEADER];
  if (typeof provided !== "string") return false;
  const expected = Buffer.from(sign(secret, rawBody), "utf8");
  const actual = Buffer.from(provided, "utf8");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function normalize(body: unknown): CallbackResult {
  if (body === null || typeof body !== "object") {
    return { kind: "invalid_payload", signatureValid: true };
  }
  const fields = body as Record<string, unknown>;
  if (fields.event !== "payment.updated") {
    return { kind: "unsupported_event", signatureValid: true };
  }
  const { orderRef, amountMinor, currency, status, transactionReference, succeededAt } = fields;
  if (
    fields.version !== 1 ||
    typeof orderRef !== "string" ||
    typeof amountMinor !== "string" ||
    !/^[1-9][0-9]{0,17}$/.test(amountMinor) ||
    typeof currency !== "string" ||
    !["pending", "succeeded", "failed", "canceled"].includes(status as string)
  ) {
    return { kind: "invalid_payload", signatureValid: true };
  }
  const facts = { orderRef, amountMinor: BigInt(amountMinor), currency };
  const expectedReference =
    status === "succeeded" ? simulatorPaymentTransactionReference(facts) : null;
  // The capture reference binds the notification to the order, amount and currency.
  if (transactionReference !== expectedReference) {
    return { kind: "invalid_payload", signatureValid: true };
  }
  const callback = PaymentCallbackSchema.safeParse({
    version: 1,
    dedupeKey: simulatorReference("callback", [orderRef, status as string, amountMinor, currency]),
    orderRef,
    amountMinor,
    currency,
    providerTransactionReference: expectedReference,
    status,
    ...(status === "succeeded" ? { succeededAt: succeededAt ?? null } : {}),
  });

  return callback.success
    ? { kind: "verified", callback: callback.data }
    : { kind: "invalid_payload", signatureValid: true };
}

interface SimulatorPaymentGatewayOptions {
  /** Local secret shared with the demo runner; at least 32 bytes. */
  callbackSecret: Buffer;
}

/** Hosted-checkout partner whose confirmations arrive as signed callbacks. */
export function createSimulatorPaymentGateway({
  callbackSecret,
}: SimulatorPaymentGatewayOptions): PaymentGateway {
  assertSecret(callbackSecret);

  async function redirect(input: CreatePaymentInput) {
    assertPositiveMinor(input.amountMinor);
    const reference = simulatorReference("checkout", [
      input.idempotencyKey,
      input.orderRef,
      input.amountMinor,
      input.currency,
    ]);

    return { redirectUrl: `${SIMULATOR_HOSTED_ORIGIN}/pay/${reference}`, orderRef: input.orderRef };
  }

  return {
    createPayment: redirect,
    recoverPayment: redirect,

    async verifyCallback(rawBody, headers) {
      // Authenticate the original bytes before interpreting any field.
      if (!authentic(callbackSecret, rawBody, headers)) return { kind: "invalid_signature" };
      try {
        return normalize(JSON.parse(rawBody));
      } catch {
        return { kind: "invalid_payload", signatureValid: true };
      }
    },

    async refund() {
      // Refunds need the operation binding and retry key carried by RefundInstruction.
      throw new Error("Simulator refunds are submitted through createSimulatorRefunds.");
    },
  };
}

interface SimulatorRefundInstruction {
  merchantId: string;
  refundId: string;
  paymentId: string;
  paymentProviderId: number;
  idempotencyKey: string;
  /** Stored facts of the captured payment being refunded. */
  payment: SimulatorPaymentFacts & { providerTransactionReference: string };
  amountMinor: Minor;
  currency: string;
  providerRefundReference: string | null;
  /** Stored time Atlas started processing; the simulator completes refunds then. */
  requestedAt: Date;
}

type SimulatorRefundResult = Pick<
  SimulatorRefundInstruction,
  "merchantId" | "refundId" | "paymentId" | "paymentProviderId" | "amountMinor" | "currency"
> & {
  providerTransactionReference: string;
  providerRefundReference: string;
  status: "succeeded";
  succeededAt: Date;
};

/** Refunds bound to the simulator-issued capture they reverse. */
export function createSimulatorRefunds() {
  function refund(input: SimulatorRefundInstruction, signal?: AbortSignal): SimulatorRefundResult {
    signal?.throwIfAborted();
    const { payment } = input;
    if (
      payment.providerTransactionReference !== simulatorPaymentTransactionReference(payment) ||
      input.currency !== payment.currency ||
      input.amountMinor <= 0n ||
      input.amountMinor > payment.amountMinor
    ) {
      throw new SimulatorBindingError("refund");
    }
    const reference = bindReference(
      "refund",
      input.providerRefundReference,
      simulatorReference("refund", [
        input.merchantId,
        input.refundId,
        input.paymentId,
        input.paymentProviderId,
        payment.providerTransactionReference,
        input.amountMinor,
        input.currency,
        input.idempotencyKey,
      ]),
    );

    return {
      merchantId: input.merchantId,
      refundId: input.refundId,
      paymentId: input.paymentId,
      paymentProviderId: input.paymentProviderId,
      amountMinor: input.amountMinor,
      currency: input.currency,
      providerTransactionReference: payment.providerTransactionReference,
      providerRefundReference: reference,
      status: "succeeded",
      succeededAt: input.requestedAt,
    };
  }

  return {
    submitRefund: async (input: SimulatorRefundInstruction, signal?: AbortSignal) =>
      refund(input, signal),
    recoverRefund: async (input: SimulatorRefundInstruction, signal?: AbortSignal) =>
      refund(input, signal),
  };
}
