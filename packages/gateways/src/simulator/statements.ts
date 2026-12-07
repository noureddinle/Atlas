import type { Minor } from "@atlas/shared";
import type {
  SimulatorAccountStatementFixture,
  SimulatorFixtureSource,
  SimulatorProviderStatementFixture,
} from "./fixtures.js";
import { simulatorPaymentTransactionReference } from "./payments.js";
import { SimulatorBindingError } from "./references.js";

interface SimulatorSettlementReport {
  merchantId: string;
  paymentProviderId: number;
  providerReference: string;
  periodStart: string;
  periodEnd: string;
  settledAt: Date;
  currency: "MAD";
  grossMinor: Minor;
  feesMinor: Minor;
  netMinor: Minor;
  lines: {
    paymentId: string;
    providerTransactionReference: string;
    amountMinor: Minor;
    feeMinor: Minor;
  }[];
}

function missing(kind: string, reference: string): Error {
  return new Error(`The simulator has no ${kind} ${reference}.`);
}

/** Settlement reports and balance statements served only from explicit fixtures. */
export function createSimulatorStatements({ fixtures }: { fixtures: SimulatorFixtureSource }) {
  async function fetchSettlement(
    request: { merchantId: string; paymentProviderId: number; providerReference: string },
    signal?: AbortSignal,
  ): Promise<SimulatorSettlementReport> {
    signal?.throwIfAborted();
    const fixture = (await fixtures(signal)).settlements.find(
      (item) =>
        item.paymentProviderId === request.paymentProviderId &&
        item.providerReference === request.providerReference,
    );
    signal?.throwIfAborted();
    if (!fixture) throw missing("settlement report", request.providerReference);
    if (fixture.merchantId !== request.merchantId.toLowerCase()) {
      throw new SimulatorBindingError("settlement");
    }
    let grossMinor = 0n;
    let feesMinor = 0n;
    const lines = fixture.lines.map((line) => {
      // Only captures this simulator issued for the order and amount can settle.
      const issued = simulatorPaymentTransactionReference({
        orderRef: line.orderRef,
        amountMinor: line.amountMinor,
        currency: "MAD",
      });
      if (line.providerTransactionReference !== issued || line.feeMinor >= line.amountMinor) {
        throw new SimulatorBindingError("settlement");
      }
      grossMinor += line.amountMinor;
      feesMinor += line.feeMinor;
      return {
        paymentId: line.paymentId,
        providerTransactionReference: line.providerTransactionReference,
        amountMinor: line.amountMinor,
        feeMinor: line.feeMinor,
      };
    });

    return {
      merchantId: fixture.merchantId,
      paymentProviderId: fixture.paymentProviderId,
      providerReference: fixture.providerReference,
      periodStart: fixture.periodStart,
      periodEnd: fixture.periodEnd,
      settledAt: fixture.settledAt,
      currency: "MAD",
      grossMinor,
      feesMinor,
      netMinor: grossMinor - feesMinor,
      lines,
    };
  }

  async function fetchProviderStatement(
    request: { paymentProviderId: number; currency: string; statementReference: string },
    signal?: AbortSignal,
  ): Promise<SimulatorProviderStatementFixture> {
    signal?.throwIfAborted();
    const fixture = (await fixtures(signal)).providerStatements.find(
      (item) => item.statementReference === request.statementReference,
    );
    signal?.throwIfAborted();
    if (!fixture) throw missing("provider statement", request.statementReference);
    if (
      fixture.paymentProviderId !== request.paymentProviderId ||
      fixture.currency !== request.currency
    ) {
      throw new SimulatorBindingError("provider statement");
    }
    return { ...fixture };
  }

  async function fetchAccountStatement(
    request: { merchantId: string; accountId: string; statementReference: string },
    signal?: AbortSignal,
  ): Promise<SimulatorAccountStatementFixture> {
    signal?.throwIfAborted();
    const fixture = (await fixtures(signal)).accountStatements.find(
      (item) => item.statementReference === request.statementReference,
    );
    signal?.throwIfAborted();
    if (!fixture) throw missing("account statement", request.statementReference);
    if (
      fixture.merchantId !== request.merchantId.toLowerCase() ||
      fixture.accountId !== request.accountId.toLowerCase()
    ) {
      throw new SimulatorBindingError("account statement");
    }
    return { ...fixture };
  }

  return { fetchSettlement, fetchProviderStatement, fetchAccountStatement };
}
