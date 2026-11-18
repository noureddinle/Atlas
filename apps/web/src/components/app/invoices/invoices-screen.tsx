"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronDown, CircleDot, Download, Plus, Repeat, Search, Settings2, X } from "@/components/ui/icons";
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
import { Card, Input, Kbd, Skeleton } from "@/components/ui/primitives";
import { useRouter } from "@/i18n/navigation";
import { invoiceStats, listInvoices } from "@/mock/invoices";
import type { InvoiceStatus } from "@/mock/types";
import { cn, isTyping } from "@/lib/utils";
import { EmptyState, Money, PageHeader, SwitchToTestButton } from "../bits";
import { useMode } from "../providers";
import { InvoicePanel } from "./invoice-panel";
import { InvoiceStatusTag } from "./status";

const STATUSES = ["overdue", "open", "scheduled", "draft", "paid", "void"] as const satisfies readonly InvoiceStatus[];
const TYPES = ["one", "recurring"] as const;
const filterBtn = "h-8 rounded-full bg-transparent px-2.5 text-[13px] font-normal text-fg-secondary hover:bg-soft [&_svg]:text-fg-muted";

export function InvoicesScreen() {
  const t = useTranslations();
  const ti = useTranslations("invoices");
  const format = useFormatter();
  const router = useRouter();
  const { mode } = useMode();

  const [status, setStatus] = useQueryState("status", parseAsStringLiteral(STATUSES));
  const [type, setType] = useQueryState("type", parseAsStringLiteral(TYPES));
  const [q, setQ] = useQueryState("q", parseAsString.withDefault(""));
  const [selected, setSelected] = useQueryState("invoice");

  const { data, isLoading } = useQuery({ queryKey: ["invoices", mode], queryFn: () => listInvoices(mode) });
  const stats = React.useMemo(() => invoiceStats(data ?? []), [data]);
  const counts = React.useMemo(() => {
    const c: Record<string, number> = { all: data?.length ?? 0 };
    for (const i of data ?? []) c[i.status] = (c[i.status] ?? 0) + 1;
    return c;
  }, [data]);

  const rows = React.useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data ?? []).filter(
      (i) =>
        (!status || i.status === status) &&
        (!type || (type === "recurring") === i.recurring) &&
        (!s || i.customer.name.toLowerCase().includes(s) || i.number.toLowerCase().includes(s) || i.customer.email.includes(s)),
    );
  }, [data, status, type, q]);

  // J/K to move, Enter to open, Esc to close, / to search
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
        document.querySelector(`[data-row="${n}"]`)?.scrollIntoView({ block: "nearest" });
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
      else if (e.key === "/") (e.preventDefault(), document.getElementById("invoice-search")?.focus());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move, rows, cursor, selected, setSelected]);

  const newButton = (
    <Button variant="primary" className="h-7 rounded-md px-2.5" onClick={() => router.push("/invoices/new")}>
      <Plus />
      {ti("new")}
    </Button>
  );

  const filtersActive = !!status || !!type || !!q;
  const now = new Date();

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <PageHeader
          title={ti("title")}
          crumbs={t("nav.products")}
          actions={
            <>
              <Tooltip content={t("common.comingSoon")}>
                <span>
                  <Button variant="ghost" className="h-7 rounded-md px-2.5" disabled>
                    <Settings2 />
                    <span className="hidden sm:inline">{ti("settings")}</span>
                  </Button>
                </span>
              </Tooltip>
              {mode === "test" && newButton}
            </>
          }
        />

        {mode === "live" && !isLoading ? (
          <EmptyState illustration="paper" title={ti("empty")} body={ti("emptyLiveBody")} action={<SwitchToTestButton />} />
        ) : (
          <>
            {/* Totals */}
            <div className="grid grid-cols-1 gap-4 px-4 pb-6 sm:grid-cols-3 md:px-6 [&>*]:min-w-0">
              {(
                [
                  ["open", null, stats.open, "text-fg"],
                  ["overdue", "overdue", stats.overdue, "text-fg"],
                  ["paid", "paid", stats.paid, "text-fg"],
                ] as const
              ).map(([k, filter, v, tone], idx) => (
                <button
                  key={k}
                  style={{ "--i": idx } as React.CSSProperties}
                  onClick={() => setStatus(filter === status ? null : filter)}
                  className="rise text-start"
                  aria-pressed={!!filter && status === filter}
                >
                  <Card
                    className={cn(
                      "p-6 transition-colors hover:border-border-strong",
                      filter && status === filter && "border-fg-subtle",
                    )}
                  >
                    {isLoading ? (
                      <Skeleton className="h-8 w-32" />
                    ) : (
                      <p className={cn("text-[22px] font-medium leading-tight tracking-[-0.02em]", tone)}>
                        <Money animate value={v.amount} />
                      </p>
                    )}
                    <p className="mt-1 text-[13px] font-medium text-fg">{ti(`stats.${k}`)}</p>
                    <p className="text-[13px] text-fg-muted">
                      {ti("stats.count", { count: v.count })}
                      {k === "paid" && ` · ${ti("stats.paidHint")}`}
                    </p>
                  </Card>
                </button>
              ))}
            </div>

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2 px-4 pb-4 md:px-6">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-fg-subtle" />
                <Input
                  id="invoice-search"
                  value={q}
                  onChange={(e) => setQ(e.target.value || null)}
                  placeholder={ti("filter.search")}
                  className="h-7 rounded-full border-border bg-bg ps-8 text-[12px] focus-visible:bg-bg"
                />
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="secondary" className={cn(filterBtn, status && "bg-bg-hover")}>
                    <CircleDot />
                    {status ? ti(`status.${status}`) : ti("filter.status")}
                    <ChevronDown className="text-fg-subtle" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-52">
                  <DropdownMenuRadioGroup value={status ?? "all"} onValueChange={(v) => setStatus(v === "all" ? null : (v as InvoiceStatus))}>
                    {(["all", ...STATUSES] as const).map((s) => (
                      <DropdownMenuRadioItem key={s} value={s}>
                        <span className="flex-1">{s === "all" ? t("common.all") : ti(`status.${s}`)}</span>
                        <span className="num text-xs text-fg-subtle">{counts[s] ?? 0}</span>
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="secondary" className={cn(filterBtn, type && "bg-bg-hover")}>
                    <Repeat />
                    {type ? ti(type === "one" ? "filter.oneTime" : "filter.recurring") : ti("filter.type")}
                    <ChevronDown className="text-fg-subtle" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuRadioGroup value={type ?? "all"} onValueChange={(v) => setType(v === "all" ? null : (v as (typeof TYPES)[number]))}>
                    <DropdownMenuRadioItem value="all">{t("common.all")}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="one">{ti("filter.oneTime")}</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="recurring">{ti("filter.recurring")}</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              {filtersActive && (
                <Button
                  variant="ghost"
                  className="h-7 rounded-full text-[12px]"
                  onClick={() => {
                    setStatus(null);
                    setType(null);
                    setQ(null);
                  }}
                >
                  <X />
                  {t("common.clear")}
                </Button>
              )}
              <Tooltip content={t("common.comingSoon")}>
                <span className="ms-auto">
                  <Button variant="ghost" className="h-7 rounded-full text-[12px]" disabled>
                    <Download />
                    {ti("filter.export")}
                  </Button>
                </span>
              </Tooltip>
            </div>

            {/* Table */}
            <div className="table-card">
              <table data-panel={!!selected} className="group/t w-full table-fixed border-separate border-spacing-0 text-[13px]">
                <thead className="sticky top-0 z-10 bg-bg">
                  <tr className="text-[13px] text-fg-muted">
                    <Th className="w-[96px] ps-4 md:w-[150px] md:ps-6">{ti("col.due")}</Th>
                    <Th className="hidden w-[110px] sm:table-cell">{ti("col.status")}</Th>
                    <Th>{ti("col.customer")}</Th>
                    <Th className="w-[124px] text-end md:w-[140px]">{ti("col.amount")}</Th>
                    <Th className="hidden w-[120px] ps-6 md:table-cell group-data-[panel=true]/t:!hidden">{ti("col.number")}</Th>
                    <Th className="hidden w-[120px] lg:table-cell group-data-[panel=true]/t:!hidden">{ti("col.date")}</Th>
                    <Th className="hidden w-[120px] pe-8 xl:table-cell group-data-[panel=true]/t:!hidden">{ti("col.type")}</Th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading
                    ? Array.from({ length: 8 }).map((_, i) => (
                        <tr key={i}>
                          <td colSpan={7} className="h-14 border-b border-border px-4 md:px-6">
                            <Skeleton className="h-4 w-full" />
                          </td>
                        </tr>
                      ))
                    : rows.map((inv, i) => {
                        const sel = inv.id === selected;
                        return (
                          <tr
                            key={inv.id}
                            data-row={i}
                            onClick={() => {
                              setCursor(i);
                              setSelected(inv.id);
                            }}
                            className={cn("cursor-default", sel ? "bg-bg-hover" : i === cursor ? "bg-bg-muted" : "hover:bg-bg-subtle")}
                          >
                            <Td className="ps-4 md:ps-6">
                              <span className="block text-fg">{format.dateTime(new Date(inv.dueDate), { day: "numeric", month: "short" })}</span>
                              <span className="mt-0.5 block sm:hidden">
                                <InvoiceStatusTag status={inv.status} />
                              </span>
                              <span className="hidden text-[12px] text-fg-muted sm:block">
                                {inv.status === "paid" || inv.status === "void" ? "—" : format.relativeTime(new Date(inv.dueDate), now)}
                              </span>
                            </Td>
                            <Td className="hidden sm:table-cell">
                              <InvoiceStatusTag status={inv.status} />
                            </Td>
                            <Td>
                              <span className="block truncate text-fg">{inv.customer.name}</span>
                              <span className="block truncate text-[12px] text-fg-muted">{inv.customer.email}</span>
                            </Td>
                            <Td className="text-end">
                              <Money value={inv.total} className={cn("text-[13px] font-medium", inv.status === "void" && "text-fg-subtle line-through")} />
                            </Td>
                            <Td className="hidden ps-6 md:table-cell group-data-[panel=true]/t:!hidden">
                              <span className="num text-fg-secondary">{inv.number}</span>
                            </Td>
                            <Td className="hidden lg:table-cell group-data-[panel=true]/t:!hidden">
                              <span className="text-fg">{format.dateTime(new Date(inv.issueDate), { day: "numeric", month: "short" })}</span>
                            </Td>
                            <Td className="hidden pe-8 xl:table-cell group-data-[panel=true]/t:!hidden">
                              <span className="flex items-center gap-1.5 text-fg">
                                {inv.recurring && <Repeat className="size-3.5 text-fg-subtle" />}
                                {inv.recurring ? ti("filter.recurring") : ti("filter.oneTime")}
                              </span>
                            </Td>
                          </tr>
                        );
                      })}
                </tbody>
              </table>
            </div>
            {!isLoading && rows.length === 0 && (
              <EmptyState
                illustration={data?.length ? "search" : "paper"}
                title={data?.length ? ti("noMatch") : ti("empty")}
                body={data?.length ? undefined : ti("emptyBody")}
                action={data?.length ? undefined : newButton}
                className="py-12"
              />
            )}
            {!isLoading && rows.length > 0 && (
              <p className="flex items-center gap-1 px-4 py-4 text-xs text-fg-subtle md:px-6">
                <Kbd>J</Kbd>
                <Kbd>K</Kbd>
                {t.rich("payments.keyboard", { enter: (c) => <Kbd>{c}</Kbd> })}
              </p>
            )}
          </>
        )}
      </div>

      {selected && (
        <InvoicePanel
          id={selected}
          fallback={data?.find((i) => i.id === selected)}
          onClose={() => setSelected(null)}
          onPrev={() => move(-1)}
          onNext={() => move(1)}
        />
      )}
    </div>
  );
}

function Th({ className, children }: { className?: string; children?: React.ReactNode }) {
  return <th className={cn("h-10 border-y border-border px-3 text-start font-normal", className)}>{children}</th>;
}
function Td({ className, children }: { className?: string; children?: React.ReactNode }) {
  return <td className={cn("h-14 overflow-hidden border-b border-border px-3", className)}>{children}</td>;
}
