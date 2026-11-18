"use client";

import { useQuery } from "@tanstack/react-query";
import { type ColumnDef, flexRender, getCoreRowModel, getPaginationRowModel, useReactTable } from "@tanstack/react-table";
import { Calendar, ChevronDown, CircleDot, ChevronLeft, ChevronRight, Download, ListFilter, Search, X } from "@/components/ui/icons";
import { useFormatter, useTranslations } from "next-intl";
import { parseAsArrayOf, parseAsInteger, parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Tooltip,
} from "@/components/ui/menu";
import { Input, Kbd, Skeleton } from "@/components/ui/primitives";
import { listPayments } from "@/mock/api";
import type { Channel, Payment, PaymentStatus } from "@/mock/types";
import { cn, isTyping } from "@/lib/utils";
import { CardBrandMark, EmptyState, isFresh, Money, PageHeader, SwitchToTestButton } from "./bits";
import { PaymentPanel } from "./payment-panel";
import { useMode } from "./providers";

const STATUSES = ["succeeded", "pending", "failed", "refunded", "disputed"] as const satisfies readonly PaymentStatus[];
const CHANNELS = ["link", "checkout", "api"] as const satisfies readonly Channel[];
const RANGES = ["today", "7d", "30d", "all"] as const;
const PAGE_SIZE = 25;
const filterBtn = "h-8 rounded-full bg-transparent px-2.5 text-[13px] font-normal text-fg-secondary hover:bg-soft [&_svg]:text-fg-muted";

export function PaymentsScreen() {
  const t = useTranslations();
  const format = useFormatter();
  const { mode } = useMode();

  const [q, setQ] = useQueryState("q", parseAsString.withDefault(""));
  const [status, setStatus] = useQueryState("status", parseAsStringLiteral(STATUSES));
  const [channels, setChannels] = useQueryState("channel", parseAsArrayOf(parseAsStringLiteral(CHANNELS)).withDefault([]));
  const [range, setRange] = useQueryState("range", parseAsStringLiteral(RANGES).withDefault("30d"));
  const [page, setPage] = useQueryState("page", parseAsInteger.withDefault(1));
  const [selected, setSelected] = useQueryState("payment");

  // Debounce the search box before it hits the API
  const [search, setSearch] = React.useState(q);
  React.useEffect(() => setSearch(q), [q]);
  React.useEffect(() => {
    const id = setTimeout(() => {
      if (search !== q) {
        setQ(search || null);
        setPage(null);
      }
    }, 200);
    return () => clearTimeout(id);
  }, [search, q, setQ, setPage]);

  const { data, isLoading } = useQuery({
    queryKey: ["payments", mode, q, channels.join(","), range],
    queryFn: () => listPayments(mode, { q, channel: channels, range }),
    placeholderData: (prev) => prev,
  });

  const counts = React.useMemo(() => {
    const c: Record<string, number> = { all: data?.length ?? 0 };
    for (const p of data ?? []) c[p.status] = (c[p.status] ?? 0) + 1;
    return c;
  }, [data]);

  const rows = React.useMemo(() => (status ? (data ?? []).filter((p) => p.status === status) : (data ?? [])), [data, status]);

  const columns = React.useMemo<ColumnDef<Payment>[]>(
    () => [
      {
        id: "date",
        header: t("payments.col.date"),
        cell: ({ row }) => (
          <span className="num whitespace-nowrap text-fg">
            {format.dateTime(new Date(row.original.createdAt), { day: "numeric", month: "short" })}
            <span className="ms-1.5 hidden text-fg-muted md:inline">
              {format.dateTime(new Date(row.original.createdAt), { hour: "2-digit", minute: "2-digit" })}
            </span>
          </span>
        ),
        meta: { className: "w-[84px] md:w-[168px]" },
      },
      {
        id: "customer",
        header: t("payments.col.customer"),
        cell: ({ row }) => (
          <span className="block truncate text-fg">{row.original.customer.name}</span>
        ),
      },
      {
        id: "description",
        header: t("payments.col.description"),
        cell: ({ row }) => <span className="block truncate text-fg-secondary">{row.original.description}</span>,
        meta: { className: "hidden lg:table-cell group-data-[panel=true]/t:!hidden" },
      },
      {
        id: "method",
        header: t("payments.col.method"),
        cell: ({ row }) => (
          <span className="flex items-center gap-1.5 text-fg-secondary">
            <CardBrandMark brand={row.original.card.brand} />
            <span className="num" dir="ltr">•••• {row.original.card.last4}</span>
          </span>
        ),
        meta: { className: "hidden w-[140px] xl:table-cell group-data-[panel=true]/t:!hidden" },
      },
      {
        id: "amount",
        header: t("payments.col.amount"),
        cell: ({ row }) => (
          <Money
            value={row.original.amount}
            className={cn("text-[13px] font-medium", row.original.status === "failed" ? "text-fg-subtle line-through" : "text-fg")}
          />
        ),
        meta: { className: "w-[124px] text-end md:w-[140px]" },
      },
    ],
    [t, format],
  );

  const totals = React.useMemo(() => {
    const paid = (data ?? []).filter((p) => p.status === "succeeded" || p.status === "pending");
    return {
      gross: paid.reduce((n, p) => n + p.amount, 0),
      net: paid.reduce((n, p) => n + p.net, 0),
      refunded: (data ?? []).reduce((n, p) => n + p.refunded, 0),
    };
  }, [data]);

  const pagination = { pageIndex: Math.max(0, page - 1), pageSize: PAGE_SIZE };
  const table = useReactTable({
    data: rows,
    columns,
    state: { pagination },
    onPaginationChange: (u) => {
      const next = typeof u === "function" ? u(pagination) : u;
      setPage(next.pageIndex === 0 ? null : next.pageIndex + 1);
    },
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getRowId: (r) => r.id,
  });
  const pageRows = table.getRowModel().rows;

  // Keyboard: J/K (or arrows) move the cursor, Enter opens, Esc closes the panel.
  const [cursor, setCursor] = React.useState(-1);
  const rowRefs = React.useRef<(HTMLTableRowElement | null)[]>([]);
  React.useEffect(() => {
    if (selected) {
      const i = pageRows.findIndex((r) => r.id === selected);
      if (i >= 0) setCursor(i);
    }
  }, [selected, pageRows]);

  const move = React.useCallback(
    (delta: number) => {
      if (!pageRows.length) return;
      setCursor((c) => {
        const next = Math.min(pageRows.length - 1, Math.max(0, c + delta));
        rowRefs.current[next]?.scrollIntoView({ block: "nearest" });
        if (selected) setSelected(pageRows[next].id);
        return next;
      });
    },
    [pageRows, selected, setSelected],
  );

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e)) return;
      if (document.querySelector("[role=dialog],[role=alertdialog],[role=menu]")) return;
      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        move(1);
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        move(-1);
      } else if (e.key === "Enter" && cursor >= 0 && pageRows[cursor]) {
        e.preventDefault();
        setSelected(pageRows[cursor].id);
      } else if (e.key === "Escape" && selected) {
        setSelected(null);
      } else if (e.key === "/") {
        e.preventDefault();
        document.getElementById("payments-search")?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move, cursor, pageRows, selected, setSelected]);

  const filtersActive = !!q || !!status || channels.length > 0 || range !== "30d";
  const total = rows.length;
  const from = total ? pagination.pageIndex * PAGE_SIZE + 1 : 0;
  const to = Math.min(total, (pagination.pageIndex + 1) * PAGE_SIZE);

  return (
    <>
      <PageHeader
        title={t("payments.title")}
        actions={
          <Tooltip content={`${t("payments.export")} · ${t("common.comingSoon")}`}>
            <span>
              <Button variant="soft" disabled className="h-7 rounded-md px-2.5" aria-label={t("payments.export")}>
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
                ["gross", totals.gross, "text-fg", false],
                ["net", totals.net, "text-fg", false],
                ["refunded", totals.refunded, "text-fg", true],
              ] as const
            ).map(([k, v, cls, neg]) => (
              <div key={k}>
                <dt className="text-[12px] font-medium text-fg-muted">{t(`payments.stats.${k}`)}</dt>
                <dd className={cn("mt-0.5 hero-num text-[20px] font-normal tracking-[-0.02em]", cls)}>
                  {isLoading ? <Skeleton className="mt-1 h-6 w-28" /> : <Money animate value={v} signed={neg && v > 0} />}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </PageHeader>

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Filter bar */}
          <div className={cn("flex flex-wrap items-center gap-2 px-4 pb-4 md:px-6", mode === "live" && "hidden")}>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-fg-subtle" />
              <Input
                id="payments-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && (e.currentTarget as HTMLInputElement).blur()}
                placeholder={t("payments.search")}
                className="h-7 rounded-full border-border bg-bg ps-8 pe-7 text-[12px] focus-visible:bg-bg"
              />
              {!search && <Kbd className="absolute end-2.5 top-1/2 -translate-y-1/2">/</Kbd>}
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" className={cn(filterBtn, status && "bg-bg-hover")}>
                  <CircleDot />
                  {status ? t(`status.${status}`) : t("payments.col.status")}
                  <ChevronDown className="text-fg-subtle" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-52">
                <DropdownMenuRadioGroup
                  value={status ?? "all"}
                  onValueChange={(v) => {
                    setStatus(v === "all" ? null : (v as PaymentStatus));
                    setPage(null);
                  }}
                >
                  {(["all", ...STATUSES] as const).map((st) => (
                    <DropdownMenuRadioItem key={st} value={st}>
                      <span className="flex-1">{st === "all" ? t("common.all") : t(`status.${st}`)}</span>
                      <span className="num text-xs text-fg-subtle">{counts[st] ?? 0}</span>
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" className={cn(filterBtn, range !== "30d" && "bg-bg-hover")}>
                  <Calendar />
                  {t(`payments.range.${range}`)}
                  <ChevronDown className="text-fg-subtle" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuRadioGroup
                  value={range}
                  onValueChange={(v) => {
                    setRange(v === "30d" ? null : (v as (typeof RANGES)[number]));
                    setPage(null);
                  }}
                >
                  {RANGES.map((r) => (
                    <DropdownMenuRadioItem key={r} value={r}>
                      {t(`payments.range.${r}`)}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" className={cn(filterBtn, channels.length > 0 && "bg-bg-hover")}>
                  <ListFilter />
                  {t("payments.channel")}
                  {channels.length > 0 && (
                    <span className="rounded-xs bg-fg px-1 text-2xs text-bg">{channels.length}</span>
                  )}
                  <ChevronDown className="text-fg-subtle" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {CHANNELS.map((c) => (
                  <DropdownMenuCheckboxItem
                    key={c}
                    checked={channels.includes(c)}
                    onSelect={(e) => e.preventDefault()}
                    onCheckedChange={(on) => {
                      const next = on ? [...channels, c] : channels.filter((x) => x !== c);
                      setChannels(next.length ? next : null);
                      setPage(null);
                    }}
                  >
                    {t(`channel.${c}`)}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {filtersActive && (
              <Button
                variant="ghost"
                className="h-7 rounded-full text-[12px]"
                onClick={() => {
                  setSearch("");
                  setQ(null);
                  setChannels(null);
                  setRange(null);
                  setStatus(null);
                  setPage(null);
                }}
              >
                <X />
                {t("common.clear")}
              </Button>
            )}

            <span className={cn("ms-auto hidden items-center gap-1 text-xs text-fg-subtle", !selected && "xl:flex")}>
              <Kbd>J</Kbd>
              <Kbd>K</Kbd>
              {t.rich("payments.keyboard", { enter: (c) => <Kbd>{c}</Kbd> })}
            </span>
          </div>

          {/* Table */}
          <div className="min-h-0 flex-1 overflow-auto">
            {mode === "live" && !isLoading ? (
              <EmptyState illustration="cards" title={t("payments.emptyLive")} body={t("payments.emptyLiveBody")} action={<SwitchToTestButton />} />
            ) : (
              <div className="table-card">
                <table data-panel={!!selected} className="group/t w-full table-fixed border-separate border-spacing-0 text-[13px]">
                  <thead className="sticky top-0 z-10 bg-bg">
                    {table.getHeaderGroups().map((hg) => (
                      <tr key={hg.id}>
                        {hg.headers.map((h) => (
                          <th
                            key={h.id}
                            className={cn(
                              "h-10 border-y border-border px-3 text-start text-[13px] font-normal text-fg-muted first:ps-4 last:pe-4 md:first:ps-6 md:last:pe-6",
                              (h.column.columnDef.meta as { className?: string } | undefined)?.className,
                            )}
                          >
                            {flexRender(h.column.columnDef.header, h.getContext())}
                          </th>
                        ))}
                      </tr>
                    ))}
                  </thead>
                  <tbody>
                    {isLoading
                      ? Array.from({ length: 10 }).map((_, i) => (
                          <tr key={i}>
                            {columns.map((c, j) => (
                              <td
                                key={j}
                                className={cn(
                                  "h-12 border-b border-border px-3 first:ps-4 md:first:ps-6",
                                  (c.meta as { className?: string } | undefined)?.className,
                                )}
                              >
                                <Skeleton className="h-3.5 w-3/4" />
                              </td>
                            ))}
                          </tr>
                        ))
                      : pageRows.map((row, i) => {
                          const isSel = row.id === selected;
                          const isCur = i === cursor;
                          return (
                            <tr
                              key={row.id}
                              ref={(el) => {
                                rowRefs.current[i] = el;
                              }}
                              onClick={() => {
                                setCursor(i);
                                setSelected(row.id);
                              }}
                              aria-selected={isSel}
                              className={cn(
                                "group cursor-default",
                                isSel ? "bg-bg-hover" : isCur ? "bg-bg-muted" : "hover:bg-bg-subtle",
                                !isSel && !isCur && isFresh(row.original.createdAt) && "flash",
                              )}
                            >
                              {row.getVisibleCells().map((cell) => (
                                <td
                                  key={cell.id}
                                  className={cn(
                                    "relative h-12 overflow-hidden border-b border-border px-3 first:ps-4 last:pe-4 md:first:ps-6 md:last:pe-6",
                                    (cell.column.columnDef.meta as { className?: string } | undefined)?.className,
                                  )}
                                >
                                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                  </tbody>
                </table>
              </div>
            )}
            {!isLoading && mode === "test" && rows.length === 0 && (
              <EmptyState illustration="search" title={t("payments.empty")} className="py-12" />
            )}
          </div>

          {/* Pagination */}
          {mode === "test" && total > 0 && (
            <div className="flex h-11 shrink-0 items-center justify-between px-4 text-[13px] text-fg-muted md:px-6">
              <span className="num">{t("common.of", { from, to, total })}</span>
              <div className="flex gap-1">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("common.previous")}
                  disabled={!table.getCanPreviousPage()}
                  onClick={() => table.previousPage()}
                >
                  <ChevronLeft className="rtl:rotate-180" />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("common.next")}
                  disabled={!table.getCanNextPage()}
                  onClick={() => table.nextPage()}
                >
                  <ChevronRight className="rtl:rotate-180" />
                </Button>
              </div>
            </div>
          )}
        </div>

        {selected && (
          <PaymentPanel
            id={selected}
            fallback={data?.find((p) => p.id === selected)}
            onClose={() => setSelected(null)}
            onPrev={() => move(-1)}
            onNext={() => move(1)}
          />
        )}
      </div>
    </>
  );
}
