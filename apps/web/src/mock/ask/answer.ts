// Ask Mizan, preview answers.
//
// Until the dashboard is wired to the real Ask endpoint (NEXT_PUBLIC_MIZAN_ASK_URL), questions are
// answered here, from the same data the screens show. No model is involved: each answer is computed
// from payments, invoices, payouts, products and customers, and the chat says so under the composer.
import { getBalances } from "@/mock/balances";
import { listCustomers } from "@/mock/customers";
import { listInvoices } from "@/mock/invoices";
import { listPayments } from "@/mock/api";
import { listProducts } from "@/mock/products";
import type { Mode } from "@/mock/types";

export type AskRow = { label: string; sub?: string; amount?: number; value?: string; href?: string };
export type AskBlock =
  | { type: "text"; text: string }
  | { type: "rows"; rows: AskRow[] }
  | { type: "actions"; items: { label: string; href: string }[] };

export type AskIntent = "week" | "attention" | "payout" | "products" | "customers";

export interface AskHelpers {
  t: (key: string, values?: Record<string, string | number>) => string;
  money: (minor: number) => string;
  date: (iso: string) => string;
}

const DAY = 86_400_000;

const MATCHERS: [AskIntent, RegExp][] = [
  ["payout", /payout|paid out|bank|virement|versement|banque|تحويل|البنك|الأداء القادم/i],
  ["attention", /attention|overdue|late|urgent|failed|risk|dispute|retard|échou|echou|litige|risque|متأخر|انتباه|فشل|نزاع/i],
  ["products", /product|sell|selling|catalog|produit|vend|catalogue|منتج|منتجات|مبيع/i],
  ["customers", /customer|client|buyer|زبون|زبناء|عملاء|عميل/i],
  ["week", /week|today|came in|revenue|income|sales|money|semaine|aujourd|revenu|encaiss|ventes|أسبوع|اليوم|مداخيل|إيرادات/i],
];

export function detectIntent(q: string): AskIntent | null {
  return MATCHERS.find(([, re]) => re.test(q))?.[0] ?? null;
}

export async function answerLocally(mode: Mode, question: string, h: AskHelpers): Promise<AskBlock[]> {
  const intent = detectIntent(question);
  const { t, money, date } = h;
  const now = Date.now();

  if (intent === "week") {
    const all = await listPayments(mode);
    const ok = all.filter((p) => p.status === "succeeded" || p.status === "refunded");
    const inRange = (from: number, to: number) => ok.filter((p) => +new Date(p.createdAt) >= from && +new Date(p.createdAt) < to);
    const week = inRange(now - 7 * DAY, now + 1);
    const prev = inRange(now - 14 * DAY, now - 7 * DAY);
    const sum = (l: typeof ok) => l.reduce((n, p) => n + p.amount, 0);
    const total = sum(week);
    if (!week.length) return [{ type: "text", text: t("a.week.none") }, actions(t, ["payments"])];
    const change = sum(prev) ? Math.round(((total - sum(prev)) / sum(prev)) * 100) : null;
    const byCustomer = new Map<string, { name: string; amount: number; count: number }>();
    for (const p of week) {
      const c = byCustomer.get(p.customer.id) ?? { name: p.customer.name, amount: 0, count: 0 };
      c.amount += p.amount;
      c.count += 1;
      byCustomer.set(p.customer.id, c);
    }
    const top = [...byCustomer.values()].sort((a, b) => b.amount - a.amount).slice(0, 3);
    return [
      {
        type: "text",
        text:
          t("a.week.total", { total: money(total), count: week.length }) +
          (change === null ? "" : " " + t(change >= 0 ? "a.week.up" : "a.week.down", { pct: Math.abs(change) })),
      },
      { type: "text", text: t("a.week.top") },
      { type: "rows", rows: top.map((c) => ({ label: c.name, sub: t("a.payments", { count: c.count }), amount: c.amount })) },
      actions(t, ["payments"]),
    ];
  }

  if (intent === "attention") {
    const [invoices, payments] = await Promise.all([listInvoices(mode), listPayments(mode)]);
    const overdue = invoices.filter((i) => i.status === "overdue").sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const failed = payments.filter((p) => p.status === "failed" && +new Date(p.createdAt) > now - 7 * DAY);
    const disputed = payments.filter((p) => p.status === "disputed");
    if (!overdue.length && !failed.length && !disputed.length) return [{ type: "text", text: t("a.attention.none") }];
    const blocks: AskBlock[] = [];
    if (overdue.length) {
      blocks.push({
        type: "text",
        text: t("a.attention.overdue", { count: overdue.length, total: money(overdue.reduce((n, i) => n + i.total, 0)) }),
      });
      blocks.push({
        type: "rows",
        rows: overdue.slice(0, 4).map((i) => ({
          label: i.customer.name,
          sub: `${i.number} · ${t("a.attention.due", { date: date(i.dueDate) })}`,
          amount: i.total,
          href: `/invoices?invoice=${i.id}`,
        })),
      });
    }
    if (failed.length) blocks.push({ type: "text", text: t("a.attention.failed", { count: failed.length }) });
    if (disputed.length)
      blocks.push({
        type: "text",
        text: t("a.attention.disputed", { count: disputed.length, total: money(disputed.reduce((n, p) => n + p.amount, 0)) }),
      });
    blocks.push(actions(t, [...(overdue.length ? (["invoices"] as const) : []), ...(failed.length || disputed.length ? (["payments"] as const) : [])]));
    return blocks;
  }

  if (intent === "payout") {
    const b = await getBalances(mode);
    if (!b.nextPayout) return [{ type: "text", text: t("a.payout.live") }];
    return [
      {
        type: "text",
        text: t("a.payout.next", { amount: money(b.nextPayout.amount), date: date(b.nextPayout.date), bank: b.nextPayout.bank, last4: b.nextPayout.last4 }),
      },
      {
        type: "rows",
        rows: [
          { label: t("a.payout.available"), amount: b.available },
          { label: t("a.payout.incoming"), amount: b.incoming },
          ...(b.inTransit ? [{ label: t("a.payout.inTransit"), amount: b.inTransit }] : []),
        ],
      },
      actions(t, ["balances"]),
    ];
  }

  if (intent === "products") {
    const list = (await listProducts(mode)).filter((p) => p.active && p.sales > 0).sort((a, b) => b.revenue - a.revenue);
    if (!list.length) return [{ type: "text", text: t("a.products.none") }, actions(t, ["products"])];
    const top = list.slice(0, 5);
    const share = Math.round((top[0].revenue / list.reduce((n, p) => n + p.revenue, 0)) * 100);
    return [
      { type: "text", text: t("a.products.top", { name: top[0].name, pct: share }) },
      {
        type: "rows",
        rows: top.map((p) => ({ label: p.name, sub: t("a.sales", { count: p.sales }), amount: p.revenue, href: `/products?product=${p.id}` })),
      },
      actions(t, ["products"]),
    ];
  }

  if (intent === "customers") {
    const list = (await listCustomers(mode)).filter((c) => c.spent > 0).sort((a, b) => b.spent - a.spent);
    if (!list.length) return [{ type: "text", text: t("a.customers.none") }];
    const top = list.slice(0, 5);
    return [
      { type: "text", text: t("a.customers.top", { count: list.length }) },
      {
        type: "rows",
        rows: top.map((c) => ({ label: c.name, sub: t("a.payments", { count: c.payments }), amount: c.spent, href: `/customers?customer=${c.id}` })),
      },
      actions(t, ["customers"]),
    ];
  }

  return [{ type: "text", text: t("a.unknown") }];
}

type Dest = "payments" | "invoices" | "balances" | "products" | "customers";
const HREF: Record<Dest, string> = {
  payments: "/payments",
  invoices: "/invoices",
  balances: "/balance",
  products: "/products",
  customers: "/customers",
};
function actions(t: AskHelpers["t"], dests: readonly Dest[]): AskBlock {
  return { type: "actions", items: dests.map((d) => ({ label: t(`a.open.${d}`), href: HREF[d] })) };
}
