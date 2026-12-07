import type { Minor } from "@atlas/shared";
import type {
  SimulatorFixtureSource,
  SimulatorPayoutFailureCode,
  SimulatorPayoutReturnFixture,
} from "./fixtures.js";
import { bindReference, SimulatorBindingError, simulatorReference } from "./references.js";

/** One atomic transfer to one destination recipient. */
interface SimulatorPayoutInstruction {
  merchantId: string;
  payoutId: string;
  paymentProviderId: number;
  recipientId: string;
  amountMinor: Minor;
  currency: string;
  providerTransferReference: string | null;
  /** Stored time Atlas started processing; the simulator pays then. */
  requestedAt: Date;
}

type PayoutBinding = Pick<
  SimulatorPayoutInstruction,
  "merchantId" | "payoutId" | "paymentProviderId" | "recipientId" | "amountMinor" | "currency"
> & { providerTransferReference: string };

type SimulatorPayoutResult = PayoutBinding &
  (
    | { status: "paid"; paidAt: Date }
    | { status: "failed"; failureCode: SimulatorPayoutFailureCode }
  );

type SimulatorPayoutReturn = PayoutBinding & {
  providerReturnReference: string;
  reasonCode: SimulatorPayoutReturnFixture["reasonCode"];
  returnedAt: Date;
};

const RETURNS_PAGE_SIZE = 100;

// Derived from the payout's operation ID, which also fixes its retry key, so a later
// return can be checked against the same binding without the original request.
function transferReference(binding: Omit<PayoutBinding, "providerTransferReference">): string {
  return simulatorReference("payout", [
    binding.merchantId,
    binding.payoutId,
    binding.paymentProviderId,
    binding.recipientId,
    binding.amountMinor,
    binding.currency,
  ]);
}

/**
 * Payouts succeed unless a fixture names the recipient as a failing destination.
 * Returns are reported only for payouts listed in the return fixtures.
 */
export function createSimulatorPayouts({ fixtures }: { fixtures: SimulatorFixtureSource }) {
  async function pay(
    input: SimulatorPayoutInstruction,
    signal?: AbortSignal,
  ): Promise<SimulatorPayoutResult> {
    signal?.throwIfAborted();
    if (input.amountMinor <= 0n) throw new SimulatorBindingError("payout");
    const binding = {
      merchantId: input.merchantId,
      payoutId: input.payoutId,
      paymentProviderId: input.paymentProviderId,
      recipientId: input.recipientId,
      amountMinor: input.amountMinor,
      currency: input.currency,
    };
    const reference = bindReference(
      "payout",
      input.providerTransferReference,
      transferReference(binding),
    );
    const failure = (await fixtures(signal)).payoutFailures.find(
      (item) => item.recipientId === input.recipientId.toLowerCase(),
    );
    signal?.throwIfAborted();

    return failure
      ? {
          ...binding,
          providerTransferReference: reference,
          status: "failed",
          failureCode: failure.failureCode,
        }
      : {
          ...binding,
          providerTransferReference: reference,
          status: "paid",
          paidAt: input.requestedAt,
        };
  }

  async function fetchPayoutReturns(
    input: { since: Date; page: string | null },
    signal?: AbortSignal,
  ): Promise<{ items: SimulatorPayoutReturn[]; nextPage: string | null }> {
    signal?.throwIfAborted();
    const offset = input.page === null ? 0 : Number.parseInt(input.page, 10);
    if (!Number.isSafeInteger(offset) || offset < 0) throw new RangeError("Invalid returns page.");
    const returns = (await fixtures(signal)).payoutReturns
      .filter((item) => item.returnedAt.getTime() >= input.since.getTime())
      .sort(
        (a, b) =>
          a.returnedAt.getTime() - b.returnedAt.getTime() || (a.payoutId < b.payoutId ? -1 : 1),
      );
    signal?.throwIfAborted();
    const items = returns.slice(offset, offset + RETURNS_PAGE_SIZE).map((item) => {
      // A return must name the transfer the simulator issued for this exact payout.
      if (item.providerTransferReference !== transferReference(item)) {
        throw new SimulatorBindingError("payout return");
      }
      return {
        merchantId: item.merchantId,
        payoutId: item.payoutId,
        paymentProviderId: item.paymentProviderId,
        recipientId: item.recipientId,
        amountMinor: item.amountMinor,
        currency: item.currency,
        providerTransferReference: item.providerTransferReference,
        providerReturnReference: simulatorReference("return", [
          item.providerTransferReference,
          item.reasonCode,
        ]),
        reasonCode: item.reasonCode,
        returnedAt: item.returnedAt,
      };
    });
    const next = offset + RETURNS_PAGE_SIZE;

    return { items, nextPage: next < returns.length ? String(next) : null };
  }

  return {
    submitPayout: pay,
    recoverPayout: pay,
    fetchPayoutReturns,
  };
}
