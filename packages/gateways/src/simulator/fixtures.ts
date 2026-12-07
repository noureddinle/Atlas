import type { PayoutReturnReasonCode } from "@atlas/contract";
import type { Minor } from "@atlas/shared";

/** Explicit demo facts the simulated partner reports; nothing is read back from Atlas. */
interface SimulatorSettlementFixture {
  merchantId: string;
  paymentProviderId: number;
  providerReference: string;
  periodStart: string;
  periodEnd: string;
  settledAt: Date;
  lines: {
    paymentId: string;
    /** Lets the simulator confirm it issued the capture reference for this order. */
    orderRef: string;
    providerTransactionReference: string;
    amountMinor: Minor;
    feeMinor: Minor;
  }[];
}

export interface SimulatorProviderStatementFixture {
  paymentProviderId: number;
  currency: string;
  statementReference: string;
  statementAsOf: Date;
  /** The partner's own balance for the provider, supplied by the fixture. */
  reportedMinor: Minor;
}

export interface SimulatorAccountStatementFixture {
  merchantId: string;
  accountId: string;
  paymentProviderId: number;
  currency: string;
  providerAccountReference: string;
  statementReference: string;
  statementAsOf: Date;
  /** The partner's own balance for this account, supplied by the fixture. */
  reportedMinor: Minor;
}

export interface SimulatorPayoutReturnFixture {
  merchantId: string;
  payoutId: string;
  paymentProviderId: number;
  recipientId: string;
  amountMinor: Minor;
  currency: string;
  providerTransferReference: string;
  reasonCode: PayoutReturnReasonCode;
  returnedAt: Date;
}

export type SimulatorPayoutFailureCode =
  | "rejected"
  | "invalid_destination"
  | "account_closed"
  | "compliance_rejected"
  | "insufficient_payment_provider_funds"
  | "transfer_failed";

/** Payouts to this recipient fail definitively with the given code. */
interface SimulatorPayoutFailureFixture {
  recipientId: string;
  failureCode: SimulatorPayoutFailureCode;
}

export interface SimulatorFixtureSet {
  settlements: SimulatorSettlementFixture[];
  providerStatements: SimulatorProviderStatementFixture[];
  accountStatements: SimulatorAccountStatementFixture[];
  payoutReturns: SimulatorPayoutReturnFixture[];
  payoutFailures: SimulatorPayoutFailureFixture[];
}

/** Reads the current fixtures for each request; adapters keep no state of their own. */
export type SimulatorFixtureSource = (signal?: AbortSignal) => Promise<SimulatorFixtureSet>;

export const EMPTY_SIMULATOR_FIXTURES: SimulatorFixtureSet = {
  settlements: [],
  providerStatements: [],
  accountStatements: [],
  payoutReturns: [],
  payoutFailures: [],
};

class SimulatorFixtureError extends Error {
  constructor(message: string) {
    super(`Invalid simulator fixture: ${message}`);
    this.name = "SimulatorFixtureError";
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const REFERENCE = /^[!-~]{1,255}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const RETURN_REASONS = [
  "account_closed",
  "invalid_destination",
  "compliance_rejected",
  "bank_returned",
];
const FAILURE_CODES = [
  "rejected",
  "invalid_destination",
  "account_closed",
  "compliance_rejected",
  "insufficient_payment_provider_funds",
  "transfer_failed",
];

type Fields = Record<string, unknown>;

function record(value: unknown, path: string): Fields {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new SimulatorFixtureError(`${path} must be an object`);
  }
  return value as Fields;
}

function list(value: unknown, path: string): Fields[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new SimulatorFixtureError(`${path} must be an array`);
  return value.map((item, index) => record(item, `${path}[${index}]`));
}

function matching(fields: Fields, key: string, pattern: RegExp, path: string): string {
  const value = fields[key];
  if (typeof value !== "string" || !pattern.test(value)) {
    throw new SimulatorFixtureError(`${path}.${key} is invalid`);
  }
  return value;
}

const uuid = (fields: Fields, key: string, path: string) =>
  matching(fields, key, UUID, path).toLowerCase();
const reference = (fields: Fields, key: string, path: string) =>
  matching(fields, key, REFERENCE, path);
const currency = (fields: Fields, path: string) => matching(fields, "currency", /^[A-Z]{3}$/, path);

function providerId(fields: Fields, path: string): number {
  const value = fields.paymentProviderId;
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 32_767) {
    throw new SimulatorFixtureError(`${path}.paymentProviderId is invalid`);
  }
  return value as number;
}

function minor(fields: Fields, key: string, path: string, allowZero = false): Minor {
  const value = matching(fields, key, allowZero ? /^(0|[1-9]\d{0,17})$/ : /^[1-9]\d{0,17}$/, path);
  return BigInt(value);
}

function timestamp(fields: Fields, key: string, path: string): Date {
  const value = fields[key];
  const date = typeof value === "string" ? new Date(value) : new Date(Number.NaN);
  if (Number.isNaN(date.getTime())) throw new SimulatorFixtureError(`${path}.${key} is invalid`);
  return date;
}

function oneOf<T extends string>(fields: Fields, key: string, values: string[], path: string): T {
  const value = fields[key];
  if (typeof value !== "string" || !values.includes(value)) {
    throw new SimulatorFixtureError(`${path}.${key} is invalid`);
  }
  return value as T;
}

/** Validates the JSON fixture document written by the demo runner or a test. */
export function parseSimulatorFixtures(value: unknown): SimulatorFixtureSet {
  const document = record(value, "fixtures");
  if (document.version !== 1) throw new SimulatorFixtureError("version must be 1");

  return {
    settlements: list(document.settlements, "settlements").map((item, index) => {
      const path = `settlements[${index}]`;
      return {
        merchantId: uuid(item, "merchantId", path),
        paymentProviderId: providerId(item, path),
        providerReference: reference(item, "providerReference", path),
        periodStart: matching(item, "periodStart", DAY, path),
        periodEnd: matching(item, "periodEnd", DAY, path),
        settledAt: timestamp(item, "settledAt", path),
        lines: list(item.lines, `${path}.lines`).map((line, lineIndex) => {
          const linePath = `${path}.lines[${lineIndex}]`;
          return {
            paymentId: uuid(line, "paymentId", linePath),
            orderRef: reference(line, "orderRef", linePath),
            providerTransactionReference: reference(line, "providerTransactionReference", linePath),
            amountMinor: minor(line, "amountMinor", linePath),
            feeMinor: minor(line, "feeMinor", linePath, true),
          };
        }),
      };
    }),
    providerStatements: list(document.providerStatements, "providerStatements").map(
      (item, index) => {
        const path = `providerStatements[${index}]`;
        return {
          paymentProviderId: providerId(item, path),
          currency: currency(item, path),
          statementReference: reference(item, "statementReference", path),
          statementAsOf: timestamp(item, "statementAsOf", path),
          reportedMinor: minor(item, "reportedMinor", path, true),
        };
      },
    ),
    accountStatements: list(document.accountStatements, "accountStatements").map((item, index) => {
      const path = `accountStatements[${index}]`;
      return {
        merchantId: uuid(item, "merchantId", path),
        accountId: uuid(item, "accountId", path),
        paymentProviderId: providerId(item, path),
        currency: currency(item, path),
        providerAccountReference: reference(item, "providerAccountReference", path),
        statementReference: reference(item, "statementReference", path),
        statementAsOf: timestamp(item, "statementAsOf", path),
        reportedMinor: minor(item, "reportedMinor", path, true),
      };
    }),
    payoutReturns: list(document.payoutReturns, "payoutReturns").map((item, index) => {
      const path = `payoutReturns[${index}]`;
      return {
        merchantId: uuid(item, "merchantId", path),
        payoutId: uuid(item, "payoutId", path),
        paymentProviderId: providerId(item, path),
        recipientId: uuid(item, "recipientId", path),
        amountMinor: minor(item, "amountMinor", path),
        currency: currency(item, path),
        providerTransferReference: reference(item, "providerTransferReference", path),
        reasonCode: oneOf<PayoutReturnReasonCode>(item, "reasonCode", RETURN_REASONS, path),
        returnedAt: timestamp(item, "returnedAt", path),
      };
    }),
    payoutFailures: list(document.payoutFailures, "payoutFailures").map((item, index) => {
      const path = `payoutFailures[${index}]`;
      return {
        recipientId: uuid(item, "recipientId", path),
        failureCode: oneOf<SimulatorPayoutFailureCode>(item, "failureCode", FAILURE_CODES, path),
      };
    }),
  };
}

/** JSON form of a fixture set; amounts are decimal strings. */
export function serializeSimulatorFixtures(fixtures: SimulatorFixtureSet): string {
  return `${JSON.stringify(
    { version: 1, ...fixtures },
    (_key, value) => (typeof value === "bigint" ? value.toString() : value),
    2,
  )}\n`;
}
