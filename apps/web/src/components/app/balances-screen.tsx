"use client";

// Balances: what's available, what's incoming, what's on the way to the bank, upcoming and past payouts.
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CircleArrowRight, CircleCheck, Landmark, Settings2 } from "@/components/ui/icons";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, Skeleton } from "@/components/ui/primitives";
import { Link, useRouter } from "@/i18n/navigation";
import { getBalances, type Balances } from "@/mock/balances";
import { BALANCE_TABS } from "@/lib/nav";
import type { Transaction } from "@/mock/types";
import { cn } from "@/lib/utils";
import { EmptyState, Money, PageHeader, SwitchToTestButton } from "./bits";
import { useMode } from "./providers";

type BalanceTab = (typeof BALANCE_TABS)[number]["key"];

/** Balances holds two tabs: the overview and payouts. The full ledger is Transactions. */
export function BalancesScreen({ tab = "overview" }: { tab?: BalanceTab }) {
  return <BalancesBody tab={tab} />;
}

export function BalanceTabs({ current }: { current: BalanceTab }) {
  const t = useTranslations("balances.tabs");
  return (
    <nav aria-label={t("label")} className="flex shrink-0 items-center gap-1 px-4 pt-4 md:px-6">
      {BALANCE_TABS.map((x) => {
        const on = x.key === current;
        return (
          <Link
            key={x.key}
            href={x.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "inline-flex h-8 items-center rounded-full px-3 text-[13px] transition-colors",
              on ? "bg-soft font-medium text-fg" : "text-fg-muted hover:text-fg",
            )}
          >
            {t(x.key)}
          </Link>
        );
      })}
    </nav>
  );
}

function BalancesBody({ tab }: { tab: BalanceTab }) {
  const t = useTranslations("balances");
  const tn = useTranslations("nav");
  const { mode } = useMode();
  const { data, isLoading } = useQuery({ queryKey: ["balances", mode], queryFn: () => getBalances(mode), placeholderData: (p) => p });
  const paidOut = data?.payouts.reduce((n, p) => n - p.amount, 0) ?? 0;

  return (
    <div className="flex-1 overflow-y-auto">
      <BalanceTabs current={tab} />
      <PageHeader
        title={tab === "payouts" ? t("tabs.payouts") : tn("balance")}
        actions={
          <Button asChild size="sm" className="rounded-full">
            <Link href="/settings/payouts">
              <Settings2 />
              {t("payoutSettings")}
            </Link>
          </Button>
        }
      >
        {tab === "payouts" ? (
          <dl className="rise flex flex-wrap gap-x-10 gap-y-3">
            <div>
              <dt className="text-[12px] font-medium text-fg-muted">{t("paidOutTotal", { count: data?.payouts.length ?? 0 })}</dt>
              <dd className="mt-0.5 hero-num text-[20px] font-normal tracking-[-0.02em]">{data ? <Money animate value={paidOut} /> : <Skeleton className="mt-1 h-6 w-28" />}</dd>
            </div>
            <div>
              <dt className="text-[12px] font-medium text-fg-muted">{t("inTransit")}</dt>
              <dd className="mt-0.5 hero-num text-[20px] font-normal tracking-[-0.02em]">{data ? <Money animate value={data.inTransit} /> : <Skeleton className="mt-1 h-6 w-28" />}</dd>
            </div>
          </dl>
        ) : (
          <p className="rise text-[13px] text-fg-muted">{t("intro")}</p>
        )}
      </PageHeader>

      {mode === "live" && !isLoading ? (
        <EmptyState illustration="coins" title={t("emptyLive")} body={t("emptyLiveBody")} action={<SwitchToTestButton />} />
      ) : tab === "payouts" ? (
        <div className="px-4 pb-10 md:px-6">
          <PayoutsCard data={data} full />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 px-4 pb-10 md:px-6 lg:grid-cols-3 [&>*]:min-w-0">
          <BalanceCard data={data} />
          <NextPayoutCard data={data} />
          <PayoutsCard data={data} />
          <MonthCard data={data} />
        </div>
      )}
    </div>
  );
}

const label = "text-[13px] text-fg-muted";

function BalanceCard({ data }: { data?: Balances }) {
  const t = useTranslations("balances");
  const total = data ? data.available + data.incoming : 0;
  const share = (n: number) => (total > 0 ? Math.max(n > 0 ? 2 : 0, (n / total) * 100) : 0);

  const parts = data
    ? ([
        ["available", data.available, "bg-accent"],
        ["incoming", data.incoming, "bg-accent/35"],
      ] as const)
    : [];

  return (
    <Card className="rise p-6 lg:col-span-2" style={{ "--i": 1 } as React.CSSProperties}>
      <p className={label}>{t("total")}</p>
      {data ? (
        <p className="mt-1 text-[26px] font-medium tracking-[-0.015em]">
          <Money animate value={total} />
        </p>
      ) : (
        <Skeleton className="mt-2 h-8 w-48" />
      )}

      {/* Composition bar */}
      <div className="mt-5 flex h-2 gap-0.5 overflow-hidden rounded-full bg-bg-hover" aria-hidden>
        {parts.map(([k, v, cls]) => (
          <span key={k} className={cn("grow-x h-full origin-left rounded-full rtl:origin-right", cls)} style={{ width: `${share(v)}%` }} />
        ))}
      </div>

      <dl className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-3">
        {data ? (
          <>
            <Part dot="bg-accent" label={t("available")} hint={t("availableHint")} value={data.available} />
            <Part dot="bg-accent/35" label={t("incoming")} hint={t("incomingHint")} value={data.incoming} />
            <Part
              icon={<CircleArrowRight className="size-3 text-info" strokeWidth={2.4} />}
              label={t("inTransit")}
              hint={t("inTransitHint")}
              value={data.inTransit}
            />
          </>
        ) : (
          Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14" />)
        )}
      </dl>
    </Card>
  );
}

function Part({ dot, icon, label: l, hint, value }: { dot?: string; icon?: React.ReactNode; label: string; hint: string; value: number }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-[13px] text-fg-secondary">
        {icon ?? <span className={cn("size-2 rounded-full", dot)} />}
        {l}
      </dt>
      <dd className="mt-1 text-[15px] font-medium">
        <Money animate value={value} />
      </dd>
      <p className="mt-0.5 text-[12px] leading-snug text-fg-muted">{hint}</p>
    </div>
  );
}

function NextPayoutCard({ data }: { data?: Balances }) {
  const t = useTranslations("balances");
  const format = useFormatter();
  const next = data?.nextPayout;
  const scheduleLabel = next
    ? next.schedule === "weekly"
      ? t("weekly", { day: format.dateTime(new Date(2024, 0, next.weekday), { weekday: "long" }) })
      : t(next.schedule)
    : "";

  return (
    <Card className="rise flex flex-col p-6" style={{ "--i": 2 } as React.CSSProperties}>
      <p className={label}>{t("next")}</p>
      {next ? (
        <>
          <p className="mt-1 hero-num text-[24px] font-normal tracking-[-0.025em]">
            <Money animate value={next.amount} />
          </p>
          <p className="mt-1 text-[13px] text-fg-secondary first-letter:uppercase">
            {format.dateTime(new Date(next.date), { weekday: "long", day: "numeric", month: "long" })}
          </p>
          <div className="mt-5 flex items-center gap-3 rounded-lg border border-border px-3 py-2.5">
            <span className="grid size-5 shrink-0 place-items-center text-fg-muted">
              <Landmark className="size-4" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-medium">{next.bank}</span>
              <span className="block text-[12px] text-fg-muted" dir="ltr">
                RIB •••• {next.last4}
              </span>
            </span>
          </div>
          <p className="mt-auto flex items-center justify-between gap-2 pt-5 text-[12px] text-fg-muted">
            <span>{scheduleLabel}</span>
            <Link href="/settings/payouts" className="text-fg-secondary underline-offset-4 hover:underline">
              {t("change")}
            </Link>
          </p>
        </>
      ) : (
        <>
          <Skeleton className="mt-2 h-7 w-36" />
          <Skeleton className="mt-2 h-4 w-28" />
          <Skeleton className="mt-5 h-14" />
        </>
      )}
    </Card>
  );
}

function PayoutsCard({ data, full }: { data?: Balances; full?: boolean }) {
  const t = useTranslations("balances");
  const format = useFormatter();
  const router = useRouter();
  const day = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "short" });
  const open = (id: string) => router.push(`/transactions?txn=${id}`);
  const list = full ? data?.payouts : data?.payouts.slice(0, 4);

  return (
    <section className={cn("rise", !full && "lg:col-span-2")} style={{ "--i": 3 } as React.CSSProperties}>
      <div className={cn("mb-3 mt-4 flex items-end justify-between gap-3", full && "hidden")}>
        <div>
          <h2 className="text-[15px] font-medium">{t("payouts")}</h2>
          <p className="mt-0.5 text-[12px] text-fg-muted">{t("payoutsHint")}</p>
        </div>
        <Link href="/balance/payouts" className="flex shrink-0 items-center gap-1 whitespace-nowrap text-[12px] text-fg-secondary hover:text-fg">
          {t("viewAll")}
          <ArrowRight className="size-3 rtl:rotate-180" />
        </Link>
      </div>
      <div className="table-card !m-0">
        <table className="w-full table-fixed border-separate border-spacing-0 text-[13px]">
          <thead>
            <tr>
              <th className="h-10 w-[96px] border-b border-border px-3 text-start font-normal sm:w-[120px]">{t("col.date")}</th>
              <th className="h-10 border-b border-border px-3 text-start font-normal">{t("col.status")}</th>
              <th className="hidden h-10 w-[120px] border-b border-border px-3 text-start font-normal sm:table-cell">{t("col.arrival")}</th>
              <th className="hidden h-10 w-[110px] border-b border-border px-3 text-end font-normal md:table-cell">{t("col.payments")}</th>
              <th className="h-10 w-[140px] border-b border-border px-3 text-end font-normal">{t("col.amount")}</th>
            </tr>
          </thead>
          <tbody>
            {!data
              ? Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={5} className="h-12 border-b border-border px-3">
                      <Skeleton className="h-4 w-full" />
                    </td>
                  </tr>
                ))
              : list!.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => open(p.id)}
                    className="cursor-pointer hover:bg-bg-subtle"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && open(p.id)}
                  >
                    <td className="h-12 border-b border-border px-3 text-fg">{day(p.at)}</td>
                    <td className="h-12 border-b border-border px-3">
                      <PayoutStatus status={p.status} />
                    </td>
                    <td className="hidden h-12 border-b border-border px-3 text-fg-secondary sm:table-cell">{p.arrival ? day(p.arrival) : "—"}</td>
                    <td className="num hidden h-12 border-b border-border px-3 text-end text-fg-secondary md:table-cell">{p.count ?? "—"}</td>
                    <td className="h-12 border-b border-border px-3 text-end">
                      <Money value={-p.amount} className="font-medium" />
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
        {data && data.payouts.length === 0 && <p className="px-4 py-8 text-center text-[13px] text-fg-muted">{t("noPayouts")}</p>}
      </div>
    </section>
  );
}

function PayoutStatus({ status }: { status: Transaction["status"] }) {
  const t = useTranslations("balances.status");
  const Icon = status === "in_transit" ? CircleArrowRight : CircleCheck;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-fg-secondary">
      <Icon className={cn("size-3.5", status === "in_transit" ? "text-info" : "text-success")} strokeWidth={2.2} />
      {t(status === "in_transit" ? "inTransit" : "paid")}
    </span>
  );
}

function MonthCard({ data }: { data?: Balances }) {
  const t = useTranslations("balances");
  const format = useFormatter();
  const m = data?.month;
  const rows = m
    ? ([
        ["payments", m.payments, 1, t("paymentsCount", { count: m.paymentsCount })],
        ["fees", m.fees, -1],
        ["refunds", m.refunds, -1],
        ["disputes", m.disputes, -1],
      ] as const)
    : [];
  const net = m ? m.payments - m.fees - m.refunds - m.disputes : 0;

  return (
    <section className="rise" style={{ "--i": 4 } as React.CSSProperties}>
      <div className="mb-3 mt-4">
        <h2 className="text-[15px] font-medium first-letter:uppercase">
          {format.dateTime(new Date(), { month: "long", year: "numeric" })}
        </h2>
        <p className="mt-0.5 text-[12px] text-fg-muted">{t("monthHint")}</p>
      </div>
      <div className="settings-card">
        {!m ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="px-4 py-3">
              <Skeleton className="h-4" />
            </div>
          ))
        ) : (
          <>
            {rows.map(([k, v, sign, sub]) => (
              <div key={k} className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]">
                <span>
                  <span className="block text-fg-secondary">{t(`rows.${k}`)}</span>
                  {sub && <span className="block text-[12px] text-fg-muted">{sub}</span>}
                </span>
                <Money value={v} signed={sign < 0 && v > 0} plus={sign > 0 && v > 0} className="text-fg" />
              </div>
            ))}
            <div className="flex items-center justify-between gap-3 bg-bg-subtle/60 px-4 py-3 text-[13px]">
              <span className="font-medium">{t("rows.net")}</span>
              <Money value={Math.abs(net)} signed={net < 0} plus={net > 0} className="font-medium" />
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]">
              <span className="text-fg-secondary">{t("rows.paidOut")}</span>
              <Money value={m.payouts} className="text-fg-muted" />
            </div>
          </>
        )}
      </div>
    </section>
  );
}
