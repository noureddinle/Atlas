"use client";

// Transactions: every movement of money (card payments in; fees, refunds, disputes and payouts out).
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowDownUp,
  ArrowUpRight,
  Calendar,
  ChevronDown,
  ChevronUp,
  CircleArrowRight,
  CircleCheck,
  CircleDashed,
  Download,
  Landmark,
  ListFilter,
  Receipt,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
  CreditCard,
} from "@/components/ui/icons";
import { useFormatter, useTranslations } from "next-intl";
import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Tooltip,
} from "@/components/ui/menu";
import { Input, Kbd, Skeleton } from "@/components/ui/primitives";
import { Link } from "@/i18n/navigation";
import { listTransactions } from "@/mock/api";
import type { Transaction, TxnType } from "@/mock/types";
import { cn, isTyping } from "@/lib/utils";
import { CopyButton, EmptyState, isFresh, Money, PageHeader, SwitchToTestButton } from "./bits";
import { useMode } from "./providers";

const TYPES = ["payment", "fee", "refund", "dispute", "payout", "card"] as const satisfies readonly TxnType[];
const DIRS = ["in", "out"] as const;
const RANGES = ["today", "7d", "30d", "all"] as const;
const DAY = 86400000;
const filterBtn = "h-8 rounded-full bg-transparent px-2.5 text-[13px] font-normal text-fg-secondary hover:bg-soft [&_svg]:text-fg-muted";

const TYPE_ICON: Record<TxnType, React.ElementType> = {
  payment: ArrowDownLeft,
  fee: Receipt,
  refund: RotateCcw,
  dispute: ShieldAlert,
  payout: Landmark,
  card: CreditCard,
};

function useDescribe() {
  const t = useTranslations("transactions");
  return (x: Transaction) =>
    x.type === "fee"
      ? t("feeDesc", { count: x.count ?? 0 })
      : x.type === "payout"
        ? t("payoutDesc", { count: x.count ?? 0 })
        : x.type === "dispute"
          ? t("disputeDesc")
          : x.description;
}

export function TransactionsScreen() {
  const t = useTranslations();
  const tt = useTranslations("transactions");
  const format = useFormatter();
  const { mode } = useMode();
  const describe = useDescribe();

  const [q, setQ] = useQueryState("q", parseAsString.withDefault(""));
  const [type, setType] = useQueryState("type", parseAsStringLiteral(TYPES));
  const [dir, setDir] = useQueryState("dir", parseAsStringLiteral(DIRS));
  const [range, setRange] = useQueryState("range", parseAsStringLiteral(RANGES).withDefault("30d"));
  const [selected, setSelected] = useQueryState("txn");

  const { data, isLoading } = useQuery({
    queryKey: ["transactions", mode],
    queryFn: () => listTransactions(mode),
    placeholderData: (prev) => prev,
  });

  const month = React.useMemo(() => {
    const start = new Date();
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
    const list = (data ?? []).filter((x) => Date.parse(x.at) >= start.getTime());
    const inn = list.filter((x) => x.amount > 0).reduce((n, x) => n + x.amount, 0);
    const out = list.filter((x) => x.amount < 0).reduce((n, x) => n - x.amount, 0);
    return { inn, out, net: inn - out };
  }, [data]);

  const rows = React.useMemo(() => {
    const s = q.trim().toLowerCase();
    const now = Date.now();
    const startToday = new Date();
    startToday.setHours(0, 0, 0, 0);
    const since =
      range === "all" ? 0 : range === "today" ? startToday.getTime() : now - (range === "7d" ? 7 : 30) * DAY;
    return (data ?? []).filter(
      (x) =>
        Date.parse(x.at) >= since &&
        (!type || x.type === type) &&
        (!dir || (dir === "in" ? x.amount > 0 : x.amount < 0)) &&
        (!s ||
          x.counterparty.toLowerCase().includes(s) ||
          describe(x).toLowerCase().includes(s) ||
          x.id.toLowerCase().includes(s) ||
          (x.paymentId ?? "").toLowerCase().includes(s)),
    );
  }, [data, q, type, dir, range, describe]);

  // Keyboard: J/K move, Enter open, Esc close, / search
  const [cursor, setCursor] = React.useState(-1);
  React.useEffect(() => {
    if (selected) {
      const i = rows.findIndex((r) => r.id === selected);
      if (i >= 0) setCursor(i);
    }
  }, [selected, rows]);
  const move = React.useCallback(
    (d: number) => {
      if (!rows.length) return;
      setCursor((c) => {
        const n = Math.min(rows.length - 1, Math.max(0, c + d));
        document.querySelector(`[data-txn="${n}"]`)?.scrollIntoView({ block: "nearest" });
        if (selected) setSelected(rows[n].id);
        return n;
      });
    },
    [rows, selected, setSelected],
  );
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e)) return;
      if (document.querySelector("[role=dialog],[role=alertdialog],[role=menu]")) return;
      if (e.key === "j" || e.key === "ArrowDown") (e.preventDefault(), move(1));
      else if (e.key === "k" || e.key === "ArrowUp") (e.preventDefault(), move(-1));
      else if (e.key === "Enter" && rows[cursor]) setSelected(rows[cursor].id);
      else if (e.key === "Escape" && selected) setSelected(null);
      else if (e.key === "/") (e.preventDefault(), document.getElementById("txn-search")?.focus());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move, rows, cursor, selected, setSelected]);

  const filtersActive = !!q || !!type || !!dir || range !== "30d";
  const current = selected ? (data ?? []).find((x) => x.id === selected) : undefined;

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <PageHeader
          title={tt("title")}
          actions={
            <Tooltip content={t("common.comingSoon")}>
              <span>
                <Button variant="soft" disabled className="h-7 rounded-md px-2.5">
                  <Download />
                  <span className="hidden sm:inline">{t("payments.export")}</span>
                </Button>
              </span>
            </Tooltip>
          }
        >
          {mode === "test" && (
            <dl className="rise flex flex-wrap gap-x-10 gap-y-3">
              {(
                [
                  ["net", month.net, "text-fg", month.net < 0],
                  ["in", month.inn, "text-fg", false],
                  ["out", month.out, "text-fg", true],
                ] as const
              ).map(([k, v, cls, neg]) => (
                <div key={k}>
                  <dt className="text-[12px] font-medium text-fg-muted">{tt(`stats.${k}`)}</dt>
                  <dd className={cn("mt-0.5 hero-num text-[20px] font-normal tracking-[-0.02em]", cls)}>
                    {isLoading ? <Skeleton className="mt-1 h-6 w-28" /> : <Money animate value={Math.abs(v)} signed={neg && v !== 0} />}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </PageHeader>

        {mode === "live" && !isLoading ? (
          <EmptyState illustration="coins" title={tt("emptyLive")} body={tt("emptyLiveBody")} action={<SwitchToTestButton />} />
        ) : (
          <>
            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2 px-4 pb-4 md:px-6">
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-fg-subtle" />
                <Input
                  id="txn-search"
                  value={q}
                  onChange={(e) => setQ(e.target.value || null)}
                  placeholder={tt("search")}
                  className="h-7 rounded-full border-border bg-bg ps-8 pe-7 text-[12px] focus-visible:bg-bg"
                />
                {!q && <Kbd className="absolute end-2.5 top-1/2 -translate-y-1/2">/</Kbd>}
              </div>
              <Filter
                icon={ListFilter}
                label={type ? tt(`type.${type}`) : tt("filter.type")}
                active={!!type}
                value={type ?? "all"}
                onChange={(v) => setType(v === "all" ? null : (v as TxnType))}
                options={[["all", t("common.all")], ...TYPES.map((k) => [k, tt(`type.${k}`)] as [string, string])]}
              />
              <Filter
                icon={ArrowDownUp}
                label={dir ? tt(`filter.${dir}`) : tt("filter.direction")}
                active={!!dir}
                value={dir ?? "all"}
                onChange={(v) => setDir(v === "all" ? null : (v as "in" | "out"))}
                options={[
                  ["all", t("common.all")],
                  ["in", tt("filter.in")],
                  ["out", tt("filter.out")],
                ]}
              />
              <Filter
                icon={Calendar}
                label={t(`payments.range.${range}`)}
                active={range !== "30d"}
                value={range}
                onChange={(v) => setRange(v === "30d" ? null : (v as (typeof RANGES)[number]))}
                options={RANGES.map((r) => [r, t(`payments.range.${r}`)] as [string, string])}
              />
              {filtersActive && (
                <Button
                  variant="ghost"
                  className="h-7 rounded-full text-[12px]"
                  onClick={() => {
                    setQ(null);
                    setType(null);
                    setDir(null);
                    setRange(null);
                  }}
                >
                  <X />
                  {t("common.clear")}
                </Button>
              )}
            </div>

            {/* Table */}
            <div className="table-card">
              <table data-panel={!!selected} className="group/t w-full table-fixed border-separate border-spacing-0 text-[13px]">
                <thead className="sticky top-0 z-10 bg-bg">
                  <tr className="text-[13px] text-fg-muted">
                    <Th className="w-[76px] ps-4 md:w-[150px] md:ps-6">{tt("col.date")}</Th>
                    <Th>{tt("col.party")}</Th>
                    <Th className="hidden w-[160px] lg:table-cell group-data-[panel=true]/t:!hidden">{tt("col.type")}</Th>
                    <Th className="w-[128px] pe-4 text-end md:w-[150px] md:pe-6">{tt("col.amount")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading
                    ? Array.from({ length: 10 }).map((_, i) => (
                        <tr key={i}>
                          <td colSpan={4} className="h-14 border-b border-border px-4 md:px-6">
                            <Skeleton className="h-4 w-full" />
                          </td>
                        </tr>
                      ))
                    : rows.map((x, i) => {
                        const sel = x.id === selected;
                        const Icon = TYPE_ICON[x.type];
                        return (
                          <tr
                            key={x.id}
                            data-txn={i}
                            onClick={() => {
                              setCursor(i);
                              setSelected(x.id);
                            }}
                            className={cn(
                              "cursor-default",
                              sel ? "bg-bg-hover" : i === cursor ? "bg-bg-muted" : "hover:bg-bg-subtle",
                              !sel && i !== cursor && x.type === "payment" && isFresh(x.at) && "flash",
                            )}
                          >
                            <Td className="ps-4 md:ps-6">
                              <span className="num whitespace-nowrap text-fg">
                                {format.dateTime(new Date(x.at), { day: "numeric", month: "short" })}
                                <span className="ms-1.5 hidden text-fg-muted md:inline">
                                  {format.dateTime(new Date(x.at), { hour: "2-digit", minute: "2-digit" })}
                                </span>
                              </span>
                            </Td>
                            <Td>
                              <span className="block min-w-0">
                                <span className="block truncate text-fg">{x.counterparty}</span>
                                <span className="block truncate text-[12px] text-fg-muted">{describe(x)}</span>
                              </span>
                            </Td>
                            <Td className="hidden lg:table-cell group-data-[panel=true]/t:!hidden">
                              <span className="flex items-center gap-1.5 text-fg-secondary">
                                <Icon className="size-3.5 text-fg-muted" />
                                {tt(`type.${x.type}`)}
                              </span>
                            </Td>
                            <Td className="pe-4 text-end md:pe-6">
                              <Money
                                value={Math.abs(x.amount)}
                                signed={x.amount < 0}
                                plus={x.amount > 0}
                                className="text-[13px] font-medium text-fg"
                              />
                            </Td>
                          </tr>
                        );
                      })}
                </tbody>
              </table>
            </div>
            {!isLoading && rows.length === 0 && <EmptyState illustration="search" title={tt("empty")} className="py-12" />}
            {!isLoading && rows.length > 0 && (
              <p className="flex items-center gap-1 px-4 py-4 text-xs text-fg-subtle md:px-6">
                <span className="num me-2">{t("common.of", { from: 1, to: rows.length, total: rows.length })}</span>
                <Kbd>J</Kbd>
                <Kbd>K</Kbd>
                {t.rich("payments.keyboard", { enter: (c) => <Kbd>{c}</Kbd> })}
              </p>
            )}
          </>
        )}
      </div>

      {selected && current && (
        <TxnPanel txn={current} onClose={() => setSelected(null)} onPrev={() => move(-1)} onNext={() => move(1)} />
      )}
    </div>
  );
}

function Filter({
  icon: Icon,
  label,
  active,
  value,
  onChange,
  options,
}: {
  icon: React.ElementType;
  label: string;
  active: boolean;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" className={cn(filterBtn, active && "bg-bg-hover")}>
          <Icon />
          {label}
          <ChevronDown className="text-fg-subtle" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {options.map(([v, l]) => (
            <DropdownMenuRadioItem key={v} value={v}>
              {l}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TxnStatusTag({ status }: { status: Transaction["status"] }) {
  const t = useTranslations("transactions.status");
  const [Icon, tone] =
    status === "completed" ? [CircleCheck, "text-success"] : status === "in_transit" ? [CircleArrowRight, "text-info"] : [CircleDashed, "text-fg-subtle"];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-fg-secondary">
      <Icon className={cn("size-3.5 shrink-0", tone)} strokeWidth={2.2} />
      {t(status)}
    </span>
  );
}

function Th({ className, children }: { className?: string; children?: React.ReactNode }) {
  return <th className={cn("h-10 border-y border-border px-3 text-start font-normal", className)}>{children}</th>;
}
function Td({ className, children }: { className?: string; children?: React.ReactNode }) {
  return <td className={cn("h-14 overflow-hidden border-b border-border px-3", className)}>{children}</td>;
}

function TxnPanel({ txn, onClose, onPrev, onNext }: { txn: Transaction; onClose: () => void; onPrev: () => void; onNext: () => void }) {
  const t = useTranslations();
  const tt = useTranslations("transactions");
  const tp = useTranslations("transactions.panel");
  const format = useFormatter();
  const describe = useDescribe();
  const dt = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <aside className="fixed inset-0 z-40 flex w-full flex-col bg-bg animate-slide-in lg:static lg:z-auto lg:w-[400px] lg:shrink-0 lg:overflow-hidden lg:border-s lg:border-border lg:bg-bg">
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-border px-4">
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg-muted" dir="ltr">
          {txn.id}
        </span>
        <CopyButton value={txn.id} />
        <Tooltip content={t("common.previous")} shortcut={<Kbd>K</Kbd>}>
          <Button variant="ghost" size="icon-sm" onClick={onPrev} aria-label={t("common.previous")}>
            <ChevronUp />
          </Button>
        </Tooltip>
        <Tooltip content={t("common.next")} shortcut={<Kbd>J</Kbd>}>
          <Button variant="ghost" size="icon-sm" onClick={onNext} aria-label={t("common.next")}>
            <ChevronDown />
          </Button>
        </Tooltip>
        <Tooltip content={t("common.close")} shortcut={<Kbd>Esc</Kbd>}>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label={t("common.close")}>
            <X />
          </Button>
        </Tooltip>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="px-6 pb-6 pt-6">
          <span className="text-[13px] text-fg-muted">{tt(`type.${txn.type}`)}</span>
          <p className={cn("mt-3 hero-num text-[26px] font-normal leading-tight tracking-[-0.025em]")}>
            <Money value={Math.abs(txn.amount)} signed={txn.amount < 0} plus={txn.amount > 0} />
          </p>
          <p className="mt-1 text-[13px] text-fg-muted">
            {txn.counterparty} · {describe(txn)}
          </p>
          <div className="mt-4">
            <TxnStatusTag status={txn.status} />
          </div>
          {txn.paymentId && (
            <Button asChild variant="soft" className="mt-5 h-7 rounded-md px-2.5">
              <Link href={`/payments?payment=${txn.paymentId}`}>{tp("openPayment")}</Link>
            </Button>
          )}
        </div>

        {txn.type === "payout" && txn.arrival && (
          <section className="border-t border-border px-6 py-5">
            <h3 className="mb-3 text-[13px] text-fg-muted">{tp("flow")}</h3>
            <ol className="flex flex-col">
              {(
                [
                  ["created", txn.at, true],
                  ["transit", txn.at, true],
                  ["arrived", txn.arrival, txn.status === "completed"],
                ] as const
              ).map(([k, at, done], i, arr) => (
                <li key={k} className="relative flex gap-3 pb-4 last:pb-0">
                  {i < arr.length - 1 && <span className="absolute start-[4px] top-3.5 h-full border-s border-border-strong" />}
                  <span className={cn("relative mt-1.5 size-[9px] shrink-0 rounded-full", done ? "bg-accent" : "border border-border-strong bg-bg")} />
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-[13px]", done ? "text-fg" : "text-fg-muted")}>{tp(k)}</p>
                    <p className="text-[12px] text-fg-muted">{format.dateTime(new Date(at), { weekday: "short", day: "numeric", month: "short" })}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        <section className="border-t border-border px-6 py-5 pb-10">
          <h3 className="mb-3 text-[13px] text-fg-muted">{tp("details")}</h3>
          <dl className="flex flex-col gap-2.5 text-[13px]">
            <Row label={tp("date")}>{dt(txn.at)}</Row>
            <Row label={tp("direction")}>
              <span className="flex items-center gap-1.5">
                {txn.amount > 0 ? <ArrowDownLeft className="size-3.5 text-success" /> : <ArrowUpRight className="size-3.5 text-fg-muted" />}
                {txn.amount > 0 ? tt("filter.in") : tt("filter.out")}
              </span>
            </Row>
            {(txn.type === "payment" || txn.type === "refund" || txn.type === "dispute") && (
              <Row label={tp("customer")}>{txn.counterparty}</Row>
            )}
            {txn.type === "fee" && <Row label={tp("rate")}>{tp("rateValue")}</Row>}
            {txn.count !== undefined && <Row label={tp("included")}>{txn.count}</Row>}
            {txn.bank && <Row label={tp("bank")}>{txn.bank}</Row>}
            {txn.arrival && <Row label={tp("arrival")}>{format.dateTime(new Date(txn.arrival), { weekday: "short", day: "numeric", month: "short" })}</Row>}
            <Row label={tp("reference")}>
              <span className="truncate font-mono text-xs" dir="ltr">
                {txn.paymentId ?? txn.id}
              </span>
            </Row>
          </dl>
        </section>
      </div>
    </aside>
  );
}

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[140px_minmax(0,1fr)] items-center gap-3">
      <dt className="text-fg-muted">{label}</dt>
      <dd className="flex min-w-0 justify-end text-end text-fg">{children}</dd>
    </div>
  );
}
