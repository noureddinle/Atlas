"use client";

// Customers: everyone who paid, grouped by email, with their payments and the cards they saved.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Search, Users, X } from "@/components/ui/icons";
import { useFormatter, useTranslations } from "next-intl";
import { parseAsString, useQueryState } from "nuqs";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input, Kbd, Skeleton } from "@/components/ui/primitives";
import { Link } from "@/i18n/navigation";
import {
  getCustomer,
  listCustomers,
  removeSavedCard,
  type CustomerSummary,
  type SavedCard,
} from "@/mock/customers";
import { cn, isTyping } from "@/lib/utils";
import {
  CardBrandMark,
  CopyButton,
  EmptyState,
  Money,
  PageHeader,
  StatusBadge,
  SwitchToTestButton,
} from "../bits";
import { useMode } from "../providers";

export function CustomersScreen() {
  const t = useTranslations("customers");
  const format = useFormatter();
  const { mode } = useMode();
  const [q, setQ] = useQueryState("q", parseAsString.withDefault(""));
  const [selected, setSelected] = useQueryState("customer", parseAsString);
  const { data, isLoading } = useQuery({
    queryKey: ["customers", mode],
    queryFn: () => listCustomers(mode),
  });

  const rows = React.useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data ?? []).filter(
      (c) =>
        !s ||
        c.name.toLowerCase().includes(s) ||
        c.email.toLowerCase().includes(s) ||
        c.phone.replace(/\s/g, "").includes(s.replace(/\s/g, "")),
    );
  }, [data, q]);
  const withCards = (data ?? []).filter((c) => c.savedCards.length).length;
  const repeat = (data ?? []).filter((c) => c.payments > 1).length;

  // J/K to move, Enter to open, / to search
  const [cursor, setCursor] = React.useState(-1);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e)) return;
      if (
        document.querySelector("[role=dialog],[role=alertdialog],[role=menu]")
      )
        return;
      const move = (d: number) => {
        e.preventDefault();
        setCursor((c) => {
          const n = Math.min(rows.length - 1, Math.max(0, c + d));
          document
            .querySelector(`[data-cus="${n}"]`)
            ?.scrollIntoView({ block: "nearest" });
          return n;
        });
      };
      if (e.key === "j" || e.key === "ArrowDown") move(1);
      else if (e.key === "k" || e.key === "ArrowUp") move(-1);
      else if (e.key === "Enter" && rows[cursor])
        void setSelected(rows[cursor].id);
      else if (e.key === "Escape" && selected) void setSelected(null);
      else if (e.key === "/")
        (e.preventDefault(), document.getElementById("cus-search")?.focus());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rows, cursor, selected, setSelected]);

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <PageHeader title={t("title")}>
          {mode === "test" ? (
            <dl className="rise flex flex-wrap gap-x-10 gap-y-3">
              {(
                [
                  ["total", data?.length ?? 0],
                  ["repeat", repeat],
                  ["withCards", withCards],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[12px] font-medium text-fg-muted">
                    {t(`stats.${k}`)}
                  </dt>
                  <dd className="num mt-0.5 hero-num text-[20px] font-normal tracking-[-0.02em]">
                    {isLoading ? (
                      <Skeleton className="mt-1 h-6 w-12" />
                    ) : (
                      format.number(v)
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-[13px] text-fg-muted">{t("intro")}</p>
          )}
        </PageHeader>

        {mode === "live" && !isLoading ? (
          <EmptyState
            icon={Users}
            title={t("emptyLive")}
            body={t("emptyLiveBody")}
            action={<SwitchToTestButton />}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 px-4 pb-4 md:px-6">
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-fg-subtle" />
                <Input
                  id="cus-search"
                  value={q}
                  onChange={(e) => void setQ(e.target.value || null)}
                  placeholder={t("search")}
                  className="h-8 ps-8 pe-8"
                />
                <Kbd className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2">
                  /
                </Kbd>
              </div>
            </div>
            <div className="px-4 pb-10 md:px-6">
              <div className="table-card mx-0! mb-0! overflow-hidden">
                <table className="w-full text-[13px]">
                  <thead className="text-[12px] text-fg-muted">
                    <tr className="[&>th]:h-9 [&>th]:whitespace-nowrap [&>th]:border-b [&>th]:border-border [&>th]:px-3 [&>th]:text-start [&>th]:font-medium">
                      <th className="ps-4">{t("col.customer")}</th>
                      <th className="hidden text-end! sm:table-cell">
                        {t("col.payments")}
                      </th>
                      <th className="text-end!">{t("col.spent")}</th>
                      <th className="hidden md:table-cell">{t("col.cards")}</th>
                      <th className="hidden pe-4 lg:table-cell">
                        {t("col.last")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {isLoading
                      ? Array.from({ length: 6 }, (_, i) => (
                          <tr
                            key={i}
                            className="border-b border-border last:border-0"
                          >
                            <td colSpan={5} className="h-12 px-4">
                              <Skeleton className="h-5 w-1/2" />
                            </td>
                          </tr>
                        ))
                      : rows.map((c, i) => (
                          <tr
                            key={c.id}
                            data-cus={i}
                            onClick={() => void setSelected(c.id)}
                            className={cn(
                              "cursor-pointer border-b border-border last:border-0 hover:bg-bg-subtle",
                              (selected === c.id || cursor === i) &&
                                "bg-bg-subtle",
                            )}
                          >
                            <td className="h-12 px-3 ps-4">
                              <button
                                type="button"
                                dir="auto"
                                className="block max-w-full truncate text-start text-fg outline-none focus-visible:underline"
                                onClick={() => void setSelected(c.id)}
                              >
                                {c.name}
                              </button>
                            </td>
                            <td className="num hidden px-3 text-end sm:table-cell">
                              {c.payments}
                            </td>
                            <td className="whitespace-nowrap px-3 text-end">
                              <Money value={c.spent} />
                            </td>
                            <td className="hidden whitespace-nowrap px-3 md:table-cell">
                              <SavedChips cards={c.savedCards} />
                            </td>
                            <td className="hidden whitespace-nowrap px-3 pe-4 text-fg-muted lg:table-cell">
                              {format.relativeTime(
                                new Date(c.lastAt),
                                new Date(),
                              )}
                            </td>
                          </tr>
                        ))}
                  </tbody>
                </table>
                {!isLoading && !rows.length && (
                  <p className="py-10 text-center text-[13px] text-fg-muted">
                    {t("noMatch")}
                  </p>
                )}
              </div>
            </div>
          </>
        )}
      </div>
      {selected && mode === "test" && (
        <CustomerPanel
          id={selected}
          fallback={data?.find((c) => c.id === selected)}
          onClose={() => void setSelected(null)}
        />
      )}
    </div>
  );
}

function SavedChips({ cards }: { cards: SavedCard[] }) {
  if (!cards.length) return <span className="text-fg-subtle">—</span>;
  return (
    <span dir="ltr" className="flex items-center gap-3">
      {cards.slice(0, 2).map((c) => (
        <span key={c.id} className="flex items-center gap-1.5 text-fg-secondary">
          <CardBrandMark brand={c.brand} />
          <span className="num text-[13px]">{c.last4}</span>
        </span>
      ))}
      {cards.length > 2 && (
        <span className="text-[12px] text-fg-muted">+{cards.length - 2}</span>
      )}
    </span>
  );
}

function CustomerPanel({
  id,
  fallback,
  onClose,
}: {
  id: string;
  fallback?: CustomerSummary;
  onClose: () => void;
}) {
  const t = useTranslations("customers");
  const format = useFormatter();
  const { mode } = useMode();
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["customer", mode, id],
    queryFn: () => getCustomer(mode, id),
  });
  const c = data ?? fallback;
  const [removing, setRemoving] = React.useState<SavedCard | null>(null);
  const remove = useMutation({
    mutationFn: (card: SavedCard) => removeSavedCard(c!.email, card.id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["customers"] });
      void qc.invalidateQueries({ queryKey: ["customer", mode, id] });
      setRemoving(null);
      toast(t("removed"));
    },
  });

  return (
    <aside
      aria-label={c?.name ?? id}
      className="animate-slide-in fixed inset-0 z-40 flex w-full flex-col bg-bg lg:static lg:z-auto lg:w-[420px] lg:shrink-0 lg:overflow-hidden lg:border-s lg:border-border lg:bg-bg"
    >
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border px-3">
        <span className="num min-w-0 truncate text-xs text-fg-muted" dir="ltr">
          {id}
        </span>
        <CopyButton value={id} />
        <Button
          variant="ghost"
          size="icon-sm"
          className="ms-auto"
          onClick={onClose}
          aria-label={t("close")}
        >
          <X />
        </Button>
      </div>
      {!c ? (
        <div className="p-5">
          <Skeleton className="h-10 w-2/3" />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="flex items-center gap-3 p-5">
            <div className="min-w-0">
              <h2 className="truncate text-[16px] font-medium">{c.name}</h2>
              <p
                dir="ltr"
                className="truncate text-start text-[13px] text-fg-muted"
              >
                {c.email}
              </p>
            </div>
          </div>

          <dl className="mx-5 grid grid-cols-3 divide-x divide-border rounded-xl border border-border text-center rtl:divide-x-reverse">
            {(
              [
                ["spent", <Money key="s" value={c.spent} />],
                [
                  "payments",
                  <span key="p" className="num">
                    {c.payments}
                  </span>,
                ],
                [
                  "since",
                  format.dateTime(new Date(c.firstAt), {
                    month: "short",
                    year: "numeric",
                  }),
                ],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="px-2 py-3">
                <dt className="text-[12px] text-fg-muted">{t(`panel.${k}`)}</dt>
                <dd className="mt-0.5 truncate text-[14px] font-medium">{v}</dd>
              </div>
            ))}
          </dl>

          {c.phone && (
            <div className="mx-5 mt-4 flex items-center justify-between text-[13px]">
              <span className="text-fg-muted">{t("panel.phone")}</span>
              <span dir="ltr" className="num">
                {c.phone}
              </span>
            </div>
          )}

          <section className="mt-5 border-t border-border p-5">
            <h3 className="text-[13px] font-medium">{t("panel.cards")}</h3>
            <p className="mt-1 text-[12px] leading-relaxed text-fg-subtle">
              {t("panel.cardsHint")}
            </p>
            {c.savedCards.length ? (
              <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
                {c.savedCards.map((card) => (
                  <li
                    key={card.id}
                    className="flex items-center gap-3 px-3.5 py-3 text-[13px]"
                  >
                    <CardBrandMark brand={card.brand} />
                    <div className="min-w-0 flex-1">
                      <div dir="ltr" className="num text-start">
                        •••• {card.last4}
                        <span className="ms-2 text-fg-muted">
                          {String(card.expMonth).padStart(2, "0")}/
                          {String(card.expYear).slice(-2)}
                        </span>
                      </div>
                      <div className="text-[12px] text-fg-muted">
                        {card.lastUsedAt
                          ? t("panel.lastUsed", {
                              when: format.relativeTime(
                                new Date(card.lastUsedAt),
                                new Date(),
                              ),
                            })
                          : t("panel.added", {
                              when: format.dateTime(new Date(card.addedAt), {
                                dateStyle: "medium",
                              }),
                            })}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setRemoving(card)}
                    >
                      {t("panel.remove")}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 flex items-center gap-2 rounded-xl border border-border px-3.5 py-3 text-[13px] text-fg-muted">
                <CreditCard className="size-4" />
                {t("panel.noCards")}
              </p>
            )}
          </section>

          <section className="border-t border-border p-5">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-[13px] font-medium">{t("panel.payments")}</h3>
              <Link
                href={`/payments?q=${encodeURIComponent(c.email)}&range=all`}
                className="text-[12px] font-medium text-fg-muted hover:text-fg"
              >
                {t("panel.viewAll")}
              </Link>
            </div>
            {!data ? (
              <Skeleton className="h-24 w-full" />
            ) : (
              <ul className="flex flex-col">
                {data.history.slice(0, 8).map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center gap-3 border-b border-border py-2.5 text-[13px] last:border-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate">{p.description}</div>
                      <div className="text-[12px] text-fg-muted">
                        {format.dateTime(new Date(p.createdAt), {
                          dateStyle: "medium",
                        })}
                      </div>
                    </div>
                    <StatusBadge status={p.status} />
                    <span className="w-24 text-end">
                      <Money value={p.amount} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={t("panel.removeTitle")}
        description={t("panel.removeBody", { last4: removing?.last4 ?? "" })}
        confirm={t("panel.remove")}
        cancel={t("panel.keep")}
        danger
        pending={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </aside>
  );
}
