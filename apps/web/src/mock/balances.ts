// Balances: built from the same overview and ledger as Home and Transactions, so the numbers always agree.
import { getOverview, listTransactions } from "./api";
import { getPayoutSettings, type PayoutSchedule } from "./settings";
import type { Transaction } from "./types";

export interface Balances {
  /** settled and not yet paid out */
  available: number;
  /** recent payments that settle in about 2 business days */
  incoming: number;
  /** paid out, on the way to the bank */
  inTransit: number;
  nextPayout: { amount: number; date: string; bank: string; last4: string; schedule: PayoutSchedule; weekday: number } | null;
  payouts: Transaction[];
  month: { payments: number; paymentsCount: number; fees: number; refunds: number; disputes: number; payouts: number };
}

const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;

/** Next payout day for a schedule, counted from tomorrow. */
export function nextPayoutDate(schedule: PayoutSchedule, weekday: number, from = new Date()): Date {
  const d = new Date(from);
  d.setHours(9, 0, 0, 0);
  if (schedule === "monthly") {
    d.setMonth(d.getMonth() + 1, 1);
    while (isWeekend(d)) d.setDate(d.getDate() + 1);
    return d;
  }
  d.setDate(d.getDate() + 1);
  if (schedule === "daily") {
    while (isWeekend(d)) d.setDate(d.getDate() + 1);
    return d;
  }
  while (d.getDay() !== weekday) d.setDate(d.getDate() + 1);
  return d;
}

export async function getBalances(mode: "test" | "live"): Promise<Balances> {
  const [ov, ledger, settings] = await Promise.all([getOverview(mode), listTransactions(mode), getPayoutSettings()]);
  const payouts = ledger.filter((x) => x.type === "payout");
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  const thisMonth = ledger.filter((x) => Date.parse(x.at) >= start.getTime());
  const sum = (type: Transaction["type"]) => thisMonth.filter((x) => x.type === type).reduce((n, x) => n + Math.abs(x.amount), 0);

  return {
    available: ov.available,
    incoming: ov.pending,
    inTransit: payouts.filter((p) => p.status === "in_transit").reduce((n, p) => n - p.amount, 0),
    nextPayout:
      mode === "live"
        ? null
        : {
            amount: ov.available,
            date: nextPayoutDate(settings.schedule, settings.weekday).toISOString(),
            bank: settings.bank,
            last4: settings.last4,
            schedule: settings.schedule,
            weekday: settings.weekday,
          },
    payouts,
    month: {
      payments: sum("payment"),
      paymentsCount: thisMonth.filter((x) => x.type === "payment").length,
      fees: sum("fee"),
      refunds: sum("refund"),
      disputes: sum("dispute"),
      payouts: sum("payout"),
    },
  };
}
