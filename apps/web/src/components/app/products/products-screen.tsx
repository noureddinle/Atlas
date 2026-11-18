"use client";

// Product catalogue: every product you sell, reused by payment links, checkout, invoices and the API.
import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "@/components/ui/icons";
import { useFormatter, useTranslations } from "next-intl";
import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/menu";
import { Input, Kbd, Skeleton } from "@/components/ui/primitives";
import { listProducts } from "@/mock/products";
import { getTaxes } from "@/mock/settings";
import { cn, isTyping } from "@/lib/utils";
import { EmptyState, Money, PageHeader, SwitchToTestButton } from "../bits";
import { useMode } from "../providers";
import { useShell } from "../shell";
import { ProductPanel } from "./product-panel";

const VIEWS = ["active", "archived", "all"] as const;

/** "TVA 20 %" for a tax rate id, from Settings › Taxes. */
export function useTaxLabel() {
  const format = useFormatter();
  const { data } = useQuery({ queryKey: ["settings", "taxes"], queryFn: getTaxes });
  return (id: string | null) => {
    const r = data?.rates.find((x) => x.id === id);
    return r ? `${r.name} ${format.number(r.percentage / 100, { style: "percent", maximumFractionDigits: 2 })}` : null;
  };
}

export function ProductsScreen() {
  const t = useTranslations("products");
  const format = useFormatter();
  const { mode } = useMode();
  const { openProduct } = useShell();
  const taxLabel = useTaxLabel();
  const [selected, setSelected] = useQueryState("product", parseAsString);
  const [newParam, setNewParam] = useQueryState("new", parseAsString);
  // ?new=1 (from Home or an old /products/new link) opens the create dialog once
  React.useEffect(() => {
    if (newParam && mode === "test") {
      void setNewParam(null);
      openProduct({ onCreated: (p) => void setSelected(p.id) });
    }
  }, [newParam, mode, openProduct, setNewParam, setSelected]);
  const create = () => openProduct({ onCreated: (p) => void setSelected(p.id) });
  const [q, setQ] = useQueryState("q", parseAsString.withDefault(""));
  const [view, setView] = useQueryState("view", parseAsStringLiteral(VIEWS).withDefault("active"));
  const { data, isLoading } = useQuery({ queryKey: ["products", mode], queryFn: () => listProducts(mode), placeholderData: (p) => p });

  const rows = React.useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data ?? []).filter(
      (p) =>
        (view === "all" || (view === "active" ? p.active : !p.active)) &&
        (!s || p.name.toLowerCase().includes(s) || p.sku.toLowerCase().includes(s) || p.id.toLowerCase().includes(s)),
    );
  }, [data, q, view]);
  const counts = { active: data?.filter((p) => p.active).length ?? 0, archived: data?.filter((p) => !p.active).length ?? 0, all: data?.length ?? 0 };

  // J/K to move, Enter to open, N for a new product
  const [cursor, setCursor] = React.useState(-1);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e)) return;
      if (document.querySelector("[role=dialog],[role=alertdialog],[role=menu]")) return;
      const move = (d: number) => {
        e.preventDefault();
        setCursor((c) => {
          const n = Math.min(rows.length - 1, Math.max(0, c + d));
          document.querySelector(`[data-prod="${n}"]`)?.scrollIntoView({ block: "nearest" });
          return n;
        });
      };
      if (e.key === "j" || e.key === "ArrowDown") move(1);
      else if (e.key === "k" || e.key === "ArrowUp") move(-1);
      else if (e.key === "Enter" && rows[cursor]) void setSelected(rows[cursor].id);
      else if (e.key === "Escape" && selected) void setSelected(null);
      else if (e.key === "n" && mode === "test") (e.preventDefault(), create());
      else if (e.key === "/") (e.preventDefault(), document.getElementById("prod-search")?.focus());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rows, cursor, mode, selected, setSelected]); // eslint-disable-line react-hooks/exhaustive-deps

  const totals = (data ?? []).reduce((a, p) => ({ sales: a.sales + p.sales, revenue: a.revenue + p.revenue }), { sales: 0, revenue: 0 });

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <PageHeader
          title={t("title")}
          actions={
            mode === "test" && (
              <Tooltip content={t("new")} shortcut={<Kbd>N</Kbd>}>
                <Button variant="primary" size="sm" onClick={create}>
                  <Plus />
                  {t("new")}
                </Button>
              </Tooltip>
            )
          }
        >
          {mode === "test" ? (
            <dl className="rise flex flex-wrap gap-x-10 gap-y-3">
              {(
                [
                  ["active", <span key="a" className="num">{counts.active}</span>],
                  ["sales", <span key="s" className="num">{format.number(totals.sales)}</span>],
                  ["revenue", <Money key="r" animate value={totals.revenue} />],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[12px] font-medium text-fg-muted">{t(`stats.${k}`)}</dt>
                  <dd className="mt-0.5 hero-num text-[20px] font-normal tracking-[-0.02em]">{isLoading ? <Skeleton className="mt-1 h-6 w-20" /> : v}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-[13px] text-fg-muted">{t("intro")}</p>
          )}
        </PageHeader>

        {mode === "live" && !isLoading ? (
          <EmptyState illustration="stack" title={t("emptyLive")} body={t("emptyLiveBody")} action={<SwitchToTestButton />} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 px-4 pb-4 md:px-6">
              <div role="tablist" aria-label={t("views")} className="flex flex-wrap items-center gap-1.5">
                {VIEWS.map((v) => (
                  <button
                    key={v}
                    role="tab"
                    aria-selected={view === v}
                    onClick={() => setView(v === "active" ? null : v)}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] transition-colors",
                      view === v ? "bg-soft text-fg" : "text-fg-muted hover:bg-soft hover:text-fg",
                    )}
                  >
                    {t(`view.${v}`)}
                    <span className="num text-fg-subtle">{counts[v]}</span>
                  </button>
                ))}
              </div>
              <div className="relative ms-auto w-full sm:w-72">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-fg-subtle" />
                <Input
                  id="prod-search"
                  value={q}
                  onChange={(e) => void setQ(e.target.value || null)}
                  placeholder={t("search")}
                  className="h-8 ps-8 pe-8"
                />
                <Kbd className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2">/</Kbd>
              </div>
            </div>

            <div className="table-card">
              <table data-panel={!!selected} className="group/t w-full table-fixed border-separate border-spacing-0 text-[13px]">
                <thead className="sticky top-0 z-10 bg-bg">
                  <tr>
                    <th className="h-10 border-b border-border px-3 text-start font-normal">{t("col.product")}</th>
                    <th className="h-10 w-[150px] border-b border-border px-3 text-end font-normal">{t("col.price")}</th>
                    <th className="hidden h-10 w-[110px] border-b border-border px-3 text-start font-normal lg:table-cell group-data-[panel=true]/t:!hidden">
                      {t("col.tax")}
                    </th>
                    <th className="hidden h-10 w-[90px] border-b border-border px-3 text-end font-normal md:table-cell group-data-[panel=true]/t:!hidden">
                      {t("col.sales")}
                    </th>
                    <th className="hidden h-10 w-[150px] border-b border-border px-3 text-end font-normal sm:table-cell">{t("col.revenue")}</th>
                    <th className="hidden h-10 w-[120px] border-b border-border px-3 text-end font-normal xl:table-cell group-data-[panel=true]/t:!hidden">
                      {t("col.updated")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading && !data
                    ? Array.from({ length: 6 }).map((_, i) => (
                        <tr key={i}>
                          <td colSpan={6} className="h-[60px] border-b border-border px-3">
                            <Skeleton className="h-4 w-full" />
                          </td>
                        </tr>
                      ))
                    : rows.map((p, i) => (
                        <tr
                          key={p.id}
                          data-prod={i}
                          onClick={() => void setSelected(p.id)}
                          className={cn(
                            "cursor-pointer",
                            selected === p.id || i === cursor ? "bg-bg-subtle" : "hover:bg-bg-subtle",
                            !p.active && "text-fg-muted",
                          )}
                        >
                          <td className="h-[60px] border-b border-border px-3">
                            <span className="flex min-w-0 items-center gap-3">
                              <span className="min-w-0">
                                <span dir="auto" className={cn("block truncate text-start font-medium", p.active ? "text-fg" : "text-fg-muted")}>{p.name}</span>
                                <span className="block truncate text-[12px] text-fg-muted">
                                  {!p.active && <span className="me-1.5 rounded-full bg-soft px-1.5 py-px text-[11px]">{t("archived")}</span>}
                                  <span dir="ltr" className="font-mono text-[11px]">
                                    {p.sku || p.id}
                                  </span>
                                </span>
                              </span>
                            </span>
                          </td>
                          <td className="h-[60px] border-b border-border px-3 text-end">
                            {p.priceType === "custom" ? <span className="text-fg-muted">{t("customPrice")}</span> : <Money value={p.amount ?? 0} />}
                          </td>
                          <td className="hidden h-[60px] border-b border-border px-3 text-fg-secondary lg:table-cell group-data-[panel=true]/t:!hidden">
                            {taxLabel(p.taxRateId) ?? <span className="text-fg-subtle">{t("noTax")}</span>}
                          </td>
                          <td className="num hidden h-[60px] border-b border-border px-3 text-end text-fg-secondary md:table-cell group-data-[panel=true]/t:!hidden">
                            {p.sales}
                          </td>
                          <td className="hidden h-[60px] border-b border-border px-3 text-end sm:table-cell">
                            <Money value={p.revenue} />
                          </td>
                          <td className="hidden h-[60px] border-b border-border px-3 text-end text-fg-muted xl:table-cell group-data-[panel=true]/t:!hidden">
                            {format.relativeTime(new Date(p.updatedAt), new Date())}
                          </td>
                        </tr>
                      ))}
                </tbody>
              </table>
              {data && rows.length === 0 && (
                <EmptyState
                  illustration={q ? "search" : "stack"}
                  title={q ? t("noMatch") : view === "archived" ? t("noArchived") : t("empty")}
                  body={q || view === "archived" ? undefined : t("emptyBody")}
                  className="py-12"
                />
              )}
            </div>
            {rows.length > 0 && (
              <p className="flex items-center gap-1 px-4 pb-6 text-xs text-fg-subtle md:px-6">
                <Kbd>J</Kbd>
                <Kbd>K</Kbd>
                {t("hintMove")} · <Kbd>↵</Kbd> {t("hintOpen")} · <Kbd>N</Kbd> {t("hintNew")}
              </p>
            )}
          </>
        )}
      </div>
      {selected && mode === "test" && (
        <ProductPanel id={selected} fallback={data?.find((p) => p.id === selected)} onClose={() => void setSelected(null)} />
      )}
    </div>
  );
}
