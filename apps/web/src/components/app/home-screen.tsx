"use client";

import { useQuery } from "@tanstack/react-query";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import * as React from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileText,
  Info,
  Landmark,
  MoreVertical,
  Plus,
  Receipt,
  RotateCcw,
  Settings,
  ShieldAlert,
  WalletCards,
} from "@/components/ui/icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tooltip,
} from "@/components/ui/menu";
import { Card, Kbd, Skeleton } from "@/components/ui/primitives";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import { getOverview, listTransactions } from "@/mock/api";
import { listCards } from "@/mock/cards";
import { listInvoices, statusOf } from "@/mock/invoices";
import { getActivation } from "@/mock/onboarding";
import { getPayoutSettings, getProfile } from "@/mock/settings";
import type { Overview, Transaction, TxnType } from "@/mock/types";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useOpenActivation } from "../onboarding/activation-flow";
import { Money } from "./bits";
import { useMode } from "./providers";
import { useShell } from "./shell";

const label = "text-[13px] text-fg-muted";
const big = "hero-num text-[21px] font-normal leading-tight tracking-[-0.025em] text-fg";

/** Home modules share Mercury's thin solid outline and 12px corners. */
function HomeCard({ className, ...props }: React.ComponentProps<typeof Card>) {
  return <Card className={cn("border border-border shadow-none", className)} {...props} />;
}

export function HomeScreen() {
  const t = useTranslations();
  const { setNewLinkOpen } = useShell();
  const { mode } = useMode();
  const { data, isLoading } = useQuery({
    queryKey: ["overview", mode],
    queryFn: () => getOverview(mode),
  });
  const { data: profile } = useQuery({
    queryKey: ["settings", "profile"],
    queryFn: getProfile,
  });
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-8 px-4 py-6 md:px-8 md:py-8 xl:px-[112px]">
        {/* Same sections, same order as Mercury's Home */}
        <div className="flex flex-col gap-6">
          <h1 className="rise text-[28px] font-[var(--font-weight-display)] leading-9 tracking-[-0.025em]">
            {t("home.welcome", {
              name: (profile?.name || t("user.name")).split(" ")[0],
            })}
          </h1>
          <QuickActions onRequest={() => setNewLinkOpen(true)} />
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <BalanceCard data={data} loading={isLoading} />
          <React.Suspense fallback={<HomeCard className="min-h-[184px]" />}>
            <AccountsCard data={data} />
          </React.Suspense>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 [&>*]:min-w-0">
          <CardsModule />
          <PayoutsModule data={data} />
          <InvoicingModule />
        </div>

        <MoneyMovement />

        <TransactionsSection />
      </div>
    </div>
  );
}

/** Shared action pills: one blue primary, then quiet secondary actions. */
function QuickActions({ onRequest }: { onRequest: () => void }) {
  const t = useTranslations("home.actions");
  const links: { href: string; label: string; icon: React.ReactNode }[] = [
    { href: "/invoices/new", label: t("invoice"), icon: <FileText /> },
    { href: "/products?new=1", label: t("product"), icon: <Plus /> },
    { href: "/cards?new=1", label: t("card"), icon: <WalletCards /> },
    { href: "/balance/payouts", label: t("payouts"), icon: <Landmark /> },
  ];
  return (
    <div className="rise flex flex-wrap gap-3" style={{ "--i": 1 } as React.CSSProperties}>
      <Tooltip content={t("request")} shortcut={<Kbd>C</Kbd>}>
        <Button type="button" variant="primary" size="sm" onClick={onRequest}>
          <ArrowDownLeft />
          {t("request")}
        </Button>
      </Tooltip>
      {links.map((l) => (
        <Link key={l.href} href={l.href} className={buttonVariants({ variant: "secondary", size: "sm" })}>
          {l.icon}
          {l.label}
        </Link>
      ))}
    </div>
  );
}

function Num({
  loading,
  children,
  className,
}: {
  loading?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return loading ? (
    <Skeleton className="mt-1 h-8 w-36" />
  ) : (
    <div className={cn(big, className)}>{children}</div>
  );
}

/** Mercury-style balance: one big figure, then what it's made of, then a plain-language note. */
function BalanceCard({ data, loading }: { data?: Overview; loading: boolean }) {
  const t = useTranslations("home");
  const format = useFormatter();
  const volume = data?.series.reduce((s, d) => s + d.volume, 0) ?? 0;
  const value = "hero-num text-[14px] text-fg";

  return (
    <HomeCard className="rise flex flex-col" style={{ "--i": 2 } as React.CSSProperties}>
      <div className="px-5 pb-4 pt-5">
        <p className="text-[13px] text-fg-secondary">{t("balanceTitle")}</p>
        <Num loading={loading} className="mt-0.5 text-[28px] tracking-[-0.03em]">
          {data && <Money animate value={data.available + data.pending} />}
        </Num>
      </div>

      <dl className="flex flex-col gap-2 border-t border-border px-5 py-4 text-[14px]">
        {loading || !data ? (
          Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-5 w-full" />)
        ) : (
          <>
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="flex items-center gap-1.5 text-fg">
                  {t("available")}
                  <Tooltip content={t("availableHint")} side="top">
                    <button type="button" aria-label={t("availableHint")} className="text-fg-subtle hover:text-fg-muted">
                      <Info className="size-3.5" />
                    </button>
                  </Tooltip>
                </dt>
                <dd>
                  <Money animate value={data.available} className={value} />
                </dd>
              </div>
              {data.nextPayout && (
                <div className="mt-1 flex items-baseline justify-between gap-4 ps-5 text-[12px] text-fg-muted">
                  <dt>{t("nextPayout")}</dt>
                  <dd>
                    {format.dateTime(new Date(data.nextPayout.date), { weekday: "short", day: "numeric", month: "short" })}
                  </dd>
                </div>
              )}
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="flex items-center gap-1.5 text-fg">
                {t("pending")}
                <Tooltip content={t("pendingHint")} side="top">
                  <button type="button" aria-label={t("pendingHint")} className="text-fg-subtle hover:text-fg-muted">
                    <Info className="size-3.5" />
                  </button>
                </Tooltip>
              </dt>
              <dd>
                <Money animate value={data.pending} className={value} />
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-fg">{t("volumeRow")}</dt>
              <dd>
                <Money animate value={volume} className={value} />
              </dd>
            </div>
          </>
        )}
      </dl>

      <p className="mt-auto border-t border-border px-5 py-4 text-[13px] leading-relaxed text-fg-muted">
        {t("balanceNote")}
      </p>
    </HomeCard>
  );
}

// ── Shared bits ─────────────────────────────────────────────────────────────────

const rowLink =
  "-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-[14px] transition-colors hover:bg-bg-subtle";

function compact(minor: number, locale: string) {
  return formatMoney(minor, locale, { compact: true });
}

/** Mercury module header: title, one quick action, and a ⋮ menu. */
function ModuleHeader({
  title,
  action,
  menu,
  children,
}: {
  title: string;
  action?: { label: string; icon: React.ReactNode; href: string };
  menu: { label: string; href: string }[];
  children?: React.ReactNode;
}) {
  const t = useTranslations("home.modules");
  const router = useRouter();
  const btn = "grid size-8 place-items-center rounded-full text-fg-muted transition-colors hover:bg-soft hover:text-fg [&_svg]:size-4";
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-[14px] text-fg-secondary">{title}</h2>
        {children}
      </div>
      <div className="-me-2 -mt-1.5 flex shrink-0 items-center">
        {action && (
          <Tooltip content={action.label}>
            <Link href={action.href} aria-label={action.label} className={btn}>
              {action.icon}
            </Link>
          </Tooltip>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={t("more")} className={btn}>
            <MoreVertical />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {menu.map((m) => (
              <DropdownMenuItem key={m.href} onSelect={() => router.push(m.href)}>
                {m.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

function ModuleFooter({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-auto flex items-end justify-between gap-3 border-t border-border pt-3">
      {children}
    </div>
  );
}

function ViewLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex shrink-0 items-center gap-0.5 text-[14px] text-accent hover:underline">
      {children}
      <ChevronRight className="size-3.5 rtl:rotate-180" />
    </Link>
  );
}

function Stat({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className={label}>{k}</p>
      <p className="mt-0.5 truncate text-[14px] text-fg">{v}</p>
    </div>
  );
}

// ── Accounts (Mercury: Accounts) ────────────────────────────────────────────────

/** Where the merchant's money sits: the Mizan balance, each card, and the payout bank. */
function AccountsCard({ data }: { data?: Overview }) {
  const t = useTranslations("home.accounts");
  const { mode } = useMode();
  const openActivation = useOpenActivation();
  const { data: cards } = useQuery({ queryKey: ["cards", mode], queryFn: () => listCards(mode) });
  const { data: payout } = useQuery({ queryKey: ["settings", "payouts"], queryFn: getPayoutSettings });
  const { data: activation } = useQuery({ queryKey: ["activation"], queryFn: getActivation });
  const shown = (cards ?? []).filter((c) => c.status !== "canceled").slice(0, 3);
  const extra = (cards ?? []).filter((c) => c.status !== "canceled").length - shown.length;
  const activated = activation?.status === "active";

  return (
    <HomeCard className="rise flex flex-col p-5" style={{ "--i": 3 } as React.CSSProperties}>
      <ModuleHeader
        title={t("title")}
        action={{ label: t("newCard"), icon: <Plus />, href: "/cards?new=1" }}
        menu={[
          { label: t("viewAll"), href: "/balance" },
          { label: t("newCard"), href: "/cards?new=1" },
        ]}
      />
      <div className="mt-3 flex flex-col">
        {!data ? (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="my-1.5 h-5 w-full" />)
        ) : (
          <>
            <Link href="/balance" className={rowLink}>
              <span className="truncate text-fg">{t("balance")}</span>
              <Money value={data.available + data.pending} className="hero-num shrink-0 text-fg" />
            </Link>
            {shown.map((c) => (
              <Link key={c.id} href={`/cards?card=${c.id}`} className={rowLink}>
                <span className="min-w-0 truncate text-fg">
                  {c.name} <span className="num text-fg-tertiary">•• {c.last4}</span>
                </span>
                <Money value={c.spent} className="hero-num shrink-0 text-fg" />
              </Link>
            ))}
            {payout && (
              <Link href="/settings/payouts" className={rowLink}>
                <span className="min-w-0 truncate text-fg">{t("payoutAccount")}</span>
                <span className="shrink-0 text-fg-muted">
                  {payout.bank} <span className="num">•• {payout.last4}</span>
                </span>
              </Link>
            )}
            {activation && !activated && mode === "test" && (
              <div className="-mx-2 flex items-center justify-between gap-3 px-2 py-1.5 text-[14px]">
                <span className="truncate text-fg">{t("notActivated")}</span>
                <button type="button" onClick={() => openActivation()} className="shrink-0 text-accent hover:underline">
                  {activation.status === "in_review" ? t("inReview") : t("activate")}
                </button>
              </div>
            )}
          </>
        )}
      </div>
      <Link href="/balance" className="mt-auto flex items-center gap-2 pt-3 text-[14px] text-fg-secondary hover:text-fg">
        {extra > 0 && <span className="num rounded-full bg-soft px-1.5 text-[11px] text-fg-muted">+{extra}</span>}
        {t("viewAll")}
      </Link>
    </HomeCard>
  );
}

// ── Modules (Mercury: Credit Card · Bill Pay · Invoicing) ───────────────────────

function CardsModule() {
  const t = useTranslations("home.modules.cards");
  const locale = useLocale();
  const format = useFormatter();
  const { mode } = useMode();
  const { data: cards } = useQuery({ queryKey: ["cards", mode], queryFn: () => listCards(mode) });
  const active = (cards ?? []).filter((c) => c.status !== "canceled");
  const spent = active.reduce((s, c) => s + c.spent, 0);
  const limit = active.reduce((s, c) => s + c.limit, 0);
  const pct = limit ? Math.min(100, (spent / limit) * 100) : 0;
  const reset = new Date();
  reset.setMonth(reset.getMonth() + 1, 1);

  return (
    <HomeCard className="rise flex min-h-[184px] flex-col gap-3 p-5" style={{ "--i": 4 } as React.CSSProperties}>
      <ModuleHeader
        title={t("title")}
        action={{ label: t("create"), icon: <WalletCards />, href: "/cards?new=1" }}
        menu={[
          { label: t("viewAll"), href: "/cards" },
          { label: t("create"), href: "/cards?new=1" },
        ]}
      >
        {cards ? <Money value={spent} className={cn(big, "mt-0.5 block")} /> : <Skeleton className="mt-1 h-7 w-32" />}
      </ModuleHeader>
      {cards && active.length > 0 ? (
        <div>
          <div className="h-1.5 overflow-hidden rounded-full bg-soft">
            <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 text-[12px] text-fg-muted">
            <span className="inline-flex items-center gap-1.5">
              {t("spent")} <span className="size-1.5 rounded-full bg-accent" />
            </span>
            <span className="num truncate">{t("available", { amount: compact(Math.max(0, limit - spent), locale) })}</span>
          </div>
        </div>
      ) : cards ? (
        <p className={label}>{t("empty")}</p>
      ) : null}
      <ModuleFooter>
        <Stat
          k={t("resets")}
          v={format.dateTime(reset, { day: "numeric", month: "short" })}
        />
        <Link href="/cards" className="inline-flex h-8 shrink-0 items-center rounded-full bg-soft px-3.5 text-[13px] font-medium text-fg hover:bg-soft-hover">
          {t("view")}
        </Link>
      </ModuleFooter>
    </HomeCard>
  );
}

function PayoutsModule({ data }: { data?: Overview }) {
  const t = useTranslations("home.modules.payouts");
  const locale = useLocale();
  const format = useFormatter();
  const { mode } = useMode();
  const { data: settings } = useQuery({ queryKey: ["settings", "payouts"], queryFn: getPayoutSettings });
  const { data: txns } = useQuery({ queryKey: ["transactions", mode], queryFn: () => listTransactions(mode) });
  const last = txns?.find((x) => x.type === "payout" && x.status === "completed");
  const day = (iso: string) => format.dateTime(new Date(iso), { weekday: "short", day: "numeric", month: "short" });

  return (
    <HomeCard className="rise flex min-h-[184px] flex-col gap-3 p-5" style={{ "--i": 5 } as React.CSSProperties}>
      <ModuleHeader
        title={t("title")}
        action={{ label: t("settings"), icon: <Settings />, href: "/settings/payouts" }}
        menu={[
          { label: t("viewAll"), href: "/balance/payouts" },
          { label: t("settings"), href: "/settings/payouts" },
        ]}
      />
      <div className="grid grid-cols-3 gap-3">
        <Stat k={t("next")} v={data?.nextPayout ? <span className="num">{compact(data.nextPayout.amount, locale)}</span> : "–"} />
        <Stat k={t("arrives")} v={data?.nextPayout ? day(data.nextPayout.date) : "–"} />
        <Stat k={t("schedule")} v={settings ? t(settings.schedule as "weekly") : "–"} />
      </div>
      <ModuleFooter>
        <Stat
          k={t("last")}
          v={last ? <><span>{format.dateTime(new Date(last.at), { day: "numeric", month: "short" })}</span> · <span className="num">{compact(Math.abs(last.amount), locale)}</span></> : t("none")}
        />
        <ViewLink href="/balance/payouts">{t("view")}</ViewLink>
      </ModuleFooter>
    </HomeCard>
  );
}

function InvoicingModule() {
  const t = useTranslations("home.modules.invoicing");
  const locale = useLocale();
  const { mode } = useMode();
  const { data: invoices } = useQuery({ queryKey: ["invoices", mode], queryFn: () => listInvoices(mode) });
  const now = Date.now();
  const group = (s: string) => (invoices ?? []).filter((i) => statusOf(i, now) === s);
  const sum = (l: { total: number }[]) => l.reduce((a, b) => a + b.total, 0);
  const overdue = group("overdue");
  const paid = group("paid");
  const open = group("open");
  const pair = (l: { total: number }[]) => (
    <span className="num">
      {l.length} · {compact(sum(l), locale)}
    </span>
  );

  return (
    <HomeCard className="rise flex min-h-[184px] flex-col gap-3 p-5" style={{ "--i": 6 } as React.CSSProperties}>
      <ModuleHeader
        title={t("title")}
        action={{ label: t("create"), icon: <Plus />, href: "/invoices/new" }}
        menu={[
          { label: t("viewAll"), href: "/invoices" },
          { label: t("create"), href: "/invoices/new" },
        ]}
      />
      <div className="grid grid-cols-2 gap-3">
        <Stat k={t("overdue")} v={invoices ? <span className={overdue.length ? "text-danger" : undefined}>{pair(overdue)}</span> : "–"} />
        <Stat k={t("paid")} v={invoices ? pair(paid) : "–"} />
      </div>
      <ModuleFooter>
        <Stat
          k={t("open")}
          v={invoices ? <><span>{t("items", { count: open.length })}</span> · <span className="num">{compact(sum(open), locale)}</span></> : "–"}
        />
        <ViewLink href="/invoices">{t("view")}</ViewLink>
      </ModuleFooter>
    </HomeCard>
  );
}

// ── Money movement ──────────────────────────────────────────────────────────────

const monthKey = (d: Date) => d.getFullYear() * 12 + d.getMonth();
/** Money in: card payments. Money out: fees, refunds, disputes, card spend (not payouts to your own bank). */
const isIn = (x: Transaction) => x.type === "payment";
const isOut = (x: Transaction) => x.type !== "payment" && x.type !== "payout" && x.amount < 0;

function MoneyMovement() {
  const t = useTranslations("home.mm");
  const th = useTranslations("home");
  const format = useFormatter();
  const { mode } = useMode();
  const { data: txns, isLoading } = useQuery({ queryKey: ["transactions", mode], queryFn: () => listTransactions(mode) });
  const nowKey = monthKey(new Date());
  const [key, setKey] = React.useState(nowKey);
  const firstKey = React.useMemo(
    () => (txns?.length ? Math.min(...txns.map((x) => monthKey(new Date(x.at)))) : nowKey),
    [txns, nowKey],
  );

  const byMonth = React.useMemo(() => {
    const m = new Map<number, Transaction[]>();
    for (const x of txns ?? []) {
      const k = monthKey(new Date(x.at));
      m.set(k, [...(m.get(k) ?? []), x]);
    }
    return m;
  }, [txns]);

  const month = new Date(Math.floor(key / 12), key % 12, 1);
  const list = byMonth.get(key) ?? [];

  return (
    <section className="rise flex flex-col gap-4" style={{ "--i": 7 } as React.CSSProperties}>
      <div className="flex items-center gap-4">
        <h2 className="text-[18px] tracking-[-0.01em]">{th("movement")}</h2>
        <div className="flex items-center gap-1 text-[13px] text-fg">
          <button
            type="button"
            aria-label={t("prev")}
            disabled={key <= firstKey}
            onClick={() => setKey((k) => k - 1)}
            className="grid size-7 place-items-center rounded-full text-fg-muted hover:bg-soft hover:text-fg disabled:pointer-events-none disabled:opacity-35"
          >
            <ChevronLeft className="size-4 rtl:rotate-180" />
          </button>
          <span className="min-w-[72px] px-1 text-center">{format.dateTime(month, { month: "short", year: "numeric" })}</span>
          <button
            type="button"
            aria-label={t("next")}
            disabled={key >= nowKey}
            onClick={() => setKey((k) => k + 1)}
            className="grid size-7 place-items-center rounded-full text-fg-muted hover:bg-soft hover:text-fg disabled:pointer-events-none disabled:opacity-35"
          >
            <ChevronRight className="size-4 rtl:rotate-180" />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 [&>*]:min-w-0">
        <FlowCard kind="in" list={list} byMonth={byMonth} monthKey={key} loading={isLoading} />
        <FlowCard kind="out" list={list} byMonth={byMonth} monthKey={key} loading={isLoading} />
      </div>
    </section>
  );
}

function FlowCard({
  kind,
  list,
  byMonth,
  monthKey: key,
  loading,
}: {
  kind: "in" | "out";
  list: Transaction[];
  byMonth: Map<number, Transaction[]>;
  monthKey: number;
  loading: boolean;
}) {
  const t = useTranslations("home.mm");
  const locale = useLocale();
  const pick = kind === "in" ? isIn : isOut;
  const rows = list.filter(pick);
  const total = rows.reduce((s, x) => s + x.amount, 0);
  const tt = useTranslations("transactions");
  const who = (x: Transaction) => (x.type === "fee" ? tt("type.fee") : x.counterparty);
  const top = [...rows.reduce((m, x) => m.set(who(x), (m.get(who(x)) ?? 0) + x.amount), new Map<string, number>())]
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 4);
  const prev = [3, 2, 1].map((n) => (byMonth.get(key - n) ?? []).filter(pick).reduce((s, x) => s + x.amount, 0));
  const avg = prev.reduce((a, b) => a + b, 0) / 3;
  const peak = Math.max(1, ...prev.map(Math.abs));

  return (
    <HomeCard className="flex flex-col">
      <div className="px-5 pb-4 pt-5">
        <p className={cn(label, "flex items-center gap-1.5")}>
          {t(kind)}
          {kind === "out" && (
            <Tooltip content={t("outHint")} side="top">
              <button type="button" aria-label={t("outHint")} className="text-fg-subtle hover:text-fg-muted">
                <Info className="size-3.5" />
              </button>
            </Tooltip>
          )}
        </p>
        {loading ? (
          <Skeleton className="mt-1 h-7 w-36" />
        ) : (
          <Money value={total} className={cn(big, "mt-0.5 block", kind === "in" && total > 0 && "text-success")} />
        )}
      </div>
      <div className="border-t border-border px-5 py-4">
        <p className={cn(label, "mb-1")}>{t(kind === "in" ? "topSources" : "topSpend")}</p>
        {loading ? (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="my-1.5 h-5 w-full" />)
        ) : top.length ? (
          <ul className="flex flex-col">
            {top.map(([who, v]) => (
              <li key={who} className="flex items-center justify-between gap-3 py-1.5 text-[14px]">
                <span dir="auto" className="min-w-0 truncate text-fg">{who}</span>
                <Money value={v} className="hero-num shrink-0 text-fg" />
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-1.5 text-[14px] text-fg-muted">{t("none")}</p>
        )}
        <Link
          href={kind === "in" ? "/transactions?type=payment" : "/transactions"}
          className="mt-1 inline-flex items-center gap-2 py-1 text-[14px] text-fg-secondary hover:text-fg"
        >
          <ArrowUpRight className="size-3.5 rtl:-scale-x-100" />
          {t("viewAll")}
        </Link>
      </div>
      <div className="mt-auto flex items-end justify-between gap-3 border-t border-border px-5 py-4">
        <div>
          <p className={label}>{t("avg")}</p>
          <p className="num mt-0.5 text-[14px] text-fg">
            {avg < 0 ? "−" : ""}
            {compact(Math.abs(avg), locale)}
          </p>
        </div>
        <div className="flex h-8 items-end gap-1" aria-hidden>
          {prev.map((v, i) => (
            <span
              key={i}
              className={cn("w-6 rounded-t-[3px]", kind === "in" ? "bg-accent/25" : "bg-fg-subtle/30")}
              style={{ height: `${Math.max(6, (Math.abs(v) / peak) * 100)}%` }}
            />
          ))}
        </div>
      </div>
    </HomeCard>
  );
}

// ── Transactions ────────────────────────────────────────────────────────────────

const TYPE_ICON: Record<TxnType, React.ElementType> = {
  payment: ArrowDownLeft,
  fee: Receipt,
  refund: RotateCcw,
  dispute: ShieldAlert,
  payout: Landmark,
  card: CreditCard,
};

function TransactionsSection() {
  const t = useTranslations("home.txns");
  const tt = useTranslations("transactions");
  const format = useFormatter();
  const router = useRouter();
  const { mode } = useMode();
  const [tab, setTab] = React.useState<"recent" | "in" | "out">("recent");
  const { data: txns, isLoading } = useQuery({ queryKey: ["transactions", mode], queryFn: () => listTransactions(mode) });
  const rows = (txns ?? [])
    .filter((x) => (tab === "in" ? x.amount > 0 : tab === "out" ? x.amount < 0 : true))
    .slice(0, 10);
  const th = "h-9 px-3 text-start text-[13px] font-normal text-fg-tertiary";

  return (
    <section className="rise flex flex-col gap-3" style={{ "--i": 8 } as React.CSSProperties}>
      <div className="flex items-center gap-4">
        <h2 className="text-[18px] tracking-[-0.01em]">{t("title")}</h2>
        <ViewLink href="/transactions">{t("viewAll")}</ViewLink>
      </div>
      <div className="flex flex-wrap gap-1.5" role="tablist">
        {(["recent", "in", "out"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              "h-8 rounded-full px-3.5 text-[13px] transition-colors",
              tab === k ? "bg-soft text-fg" : "text-fg-muted hover:bg-soft hover:text-fg",
            )}
          >
            {t(k)}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-[14px]">
          <thead>
            <tr className="border-b border-border">
              <th className={cn(th, "ps-0")}>{tt("col.date")}</th>
              <th className={th}>{tt("col.party")}</th>
              <th className={cn(th, "text-end")}>{tt("col.amount")}</th>
              <th className={cn(th, "hidden pe-0 md:table-cell")}>{tt("col.type")}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading
              ? Array.from({ length: 5 }, (_, i) => (
                  <tr key={i} className="border-b border-border">
                    <td colSpan={4} className="py-3">
                      <Skeleton className="h-5 w-full" />
                    </td>
                  </tr>
                ))
              : rows.map((x) => {
                  const Icon = TYPE_ICON[x.type];
                  return (
                    <tr
                      key={x.id}
                      onClick={() => router.push(`/transactions?txn=${x.id}`)}
                      className="cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-bg-subtle"
                    >
                      <td className="h-12 whitespace-nowrap ps-0 pe-3 text-fg">
                        {format.dateTime(new Date(x.at), { month: "short", day: "numeric" })}
                      </td>
                      <td className="px-3">
                        <span className="flex min-w-0 items-center gap-2">
                          <span dir="auto" className="truncate text-fg">{x.counterparty}</span>
                          {x.status !== "completed" && (
                            <span className="shrink-0 rounded-md bg-soft px-1.5 py-0.5 text-[11px] text-fg-muted">
                              {x.status === "in_transit" ? tt("status.in_transit") : t("pending")}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 text-end">
                        <Money value={x.amount} className={cn("hero-num", x.amount > 0 ? "text-success" : "text-fg")} />
                      </td>
                      <td className="hidden whitespace-nowrap pe-0 ps-3 text-fg-muted md:table-cell">
                        <span className="inline-flex items-center gap-1.5">
                          <Icon className="size-3.5" />
                          {tt(`type.${x.type}`)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
            {!isLoading && rows.length === 0 && (
              <tr>
                <td colSpan={4} className="py-8 text-center text-fg-muted">
                  {t("empty")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
