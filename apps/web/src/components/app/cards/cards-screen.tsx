"use client";

// Cards: virtual cards the team spends with (ads, software, supplies), paid from the Mizan balance.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CreditCard,
  Ellipsis,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Snowflake,
  X,
} from "@/components/ui/icons";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { parseAsString, useQueryState } from "nuqs";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  ConfirmDialog,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Form } from "@/components/ui/form";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Tooltip,
} from "@/components/ui/menu";
import { Input, Kbd, Skeleton } from "@/components/ui/primitives";
import { getOverview } from "@/mock/api";
import {
  createCard,
  getCard,
  listCards,
  listCardSpends,
  renameCard,
  setCardLimit,
  setCardStatus,
  CARD_FINISHES,
  type CardFinish,
  type CardSpend,
} from "@/mock/cards";
import { listMembers } from "@/mock/settings";
import { formatMoney } from "@/lib/money";
import { cn, isTyping } from "@/lib/utils";
import {
  CopyButton,
  EmptyState,
  Money,
  PageHeader,
  SwitchToTestButton,
} from "../bits";
import { useMode } from "../providers";
import { SelectMenu } from "../settings/kit";
import { CardFace, FINISHES } from "./card-face";

const parseMad = (v: string) =>
  Math.round(Number(v.replace(/[\s  ]/g, "").replace(",", ".")) * 100);

export function CardsScreen() {
  const t = useTranslations("cards");
  const { mode } = useMode();
  const [selected, setSelected] = useQueryState("card", parseAsString);
  const [creating, setCreating] = React.useState(false);
  // "/cards?new=1" (Home's "New card") opens the create dialog straight away
  const [askNew, setAskNew] = useQueryState("new", parseAsString);
  React.useEffect(() => {
    if (!askNew) return;
    if (mode === "test") setCreating(true);
    void setAskNew(null);
  }, [askNew, mode, setAskNew]);
  const { data: cards, isLoading } = useQuery({
    queryKey: ["cards", mode],
    queryFn: () => listCards(mode),
  });
  const { data: overview } = useQuery({
    queryKey: ["overview", mode],
    queryFn: () => getOverview(mode),
  });

  const live = cards?.filter((c) => c.status !== "canceled") ?? [];
  const spent = live.reduce((n, c) => n + c.spent, 0);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e)) return;
      if (
        document.querySelector("[role=dialog],[role=alertdialog],[role=menu]")
      )
        return;
      if (e.key === "n" && mode === "test") {
        e.preventDefault();
        setCreating(true);
      } else if (e.key === "Escape" && selected) void setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, selected, setSelected]);

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <PageHeader
          title={t("title")}
          actions={
            mode === "test" && (
              <Tooltip content={t("new")} shortcut={<Kbd>N</Kbd>}>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setCreating(true)}
                >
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
                  ["spent", <Money key="s" animate value={spent} />],
                  [
                    "available",
                    overview ? (
                      <Money key="a" value={overview.available} />
                    ) : null,
                  ],
                  [
                    "active",
                    <span key="c" className="num">
                      {live.filter((c) => c.status === "active").length}
                    </span>,
                  ],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[12px] font-medium text-fg-muted">
                    {t(`stats.${k}`)}
                  </dt>
                  <dd className="mt-0.5 hero-num text-[20px] font-normal tracking-[-0.02em]">
                    {isLoading || !v ? (
                      <Skeleton className="mt-1 h-6 w-20" />
                    ) : (
                      v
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
            icon={CreditCard}
            title={t("emptyLive")}
            body={t("emptyLiveBody")}
            action={<SwitchToTestButton />}
          />
        ) : (
          <div className="@container flex flex-col gap-8 px-4 pb-10 md:px-6">
            <p className="-mt-1 max-w-[70ch] text-[13px] text-fg-muted">
              {t("intro")}
            </p>

            <ul className="grid grid-cols-1 gap-5 @xl:grid-cols-2 @4xl:grid-cols-3">
              {isLoading
                ? Array.from({ length: 3 }, (_, i) => (
                    <li key={i}>
                      <Skeleton className="aspect-[1.586] w-full rounded-[14px]" />
                    </li>
                  ))
                : (cards ?? []).map((c, i) => (
                    <li
                      key={c.id}
                      className="rise"
                      style={{ "--i": i } as React.CSSProperties}
                    >
                      <button
                        type="button"
                        onClick={() => void setSelected(c.id)}
                        aria-pressed={selected === c.id}
                        className={cn(
                          "group w-full rounded-[18px] p-1 text-start outline-none transition-colors focus-visible:bg-bg-hover",
                          selected === c.id && "bg-bg-hover",
                        )}
                      >
                        <CardFace
                          card={c}
                          className="transition-transform duration-300 group-hover:-translate-y-0.5"
                        />
                        <div className="px-1.5 pb-1 pt-3">
                          <div className="flex items-baseline justify-between gap-3 text-[13px]">
                            <span dir="auto" className="truncate font-medium">
                              {c.name}
                            </span>
                            <span className="shrink-0 text-fg-muted">
                              {c.holder}
                            </span>
                          </div>
                          <LimitBar
                            spent={c.spent}
                            limit={c.limit}
                            muted={c.status !== "active"}
                          />
                        </div>
                      </button>
                    </li>
                  ))}
            </ul>

          </div>
        )}
      </div>

      {selected && mode === "test" && (
        <CardPanel id={selected} onClose={() => void setSelected(null)} />
      )}
      <NewCardDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(id) => void setSelected(id)}
      />
    </div>
  );
}

function LimitBar({
  spent,
  limit,
  muted,
}: {
  spent: number;
  limit: number;
  muted?: boolean;
}) {
  const t = useTranslations("cards");
  const locale = useLocale();
  const pct = Math.min(100, limit ? (spent / limit) * 100 : 0);
  return (
    <div className="mt-2">
      <div className="h-1 overflow-hidden rounded-full bg-bg-muted">
        <div
          className={cn(
            "grow-x h-full origin-left rounded-full rtl:origin-right",
            muted ? "bg-fg-subtle" : pct >= 90 ? "bg-warning" : "bg-accent",
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="num mt-1.5 text-[12px] text-fg-muted">
        {t("ofLimit", {
          spent: formatMoney(spent, locale, { cents: false }),
          limit: formatMoney(limit, locale, { cents: false }),
        })}
      </p>
    </div>
  );
}

/** A card's spending, newest first, as shown in its side panel. */
function SpendList({ spends }: { spends?: CardSpend[] }) {
  const t = useTranslations("cards");
  const format = useFormatter();
  if (!spends) return <Skeleton className="h-40 w-full rounded-xl" />;
  if (!spends.length)
    return (
      <p className="py-6 text-center text-[13px] text-fg-muted">
        {t("noSpend")}
      </p>
    );
  return (
    <ul className="text-[13px]">
      {spends.map((s) => {
        const declined = s.status === "declined";
        return (
          <li
            key={s.id}
            className="flex items-center gap-3 border-b border-border py-2.5 last:border-0"
          >
            <div className="min-w-0 flex-1">
              <div dir="auto" className="truncate text-start">
                {s.merchant}
              </div>
              <div
                className={cn(
                  "truncate text-[12px]",
                  declined ? "text-danger" : "text-fg-muted",
                )}
              >
                {declined
                  ? t(`declined.${s.declineReason ?? "limit"}`)
                  : `${t(`category.${s.category}`)} · ${format.dateTime(new Date(s.at), { dateStyle: "medium" })}`}
              </div>
            </div>
            <Money
              value={-s.amount}
              className={cn(
                "shrink-0 whitespace-nowrap",
                declined && "text-fg-subtle line-through",
              )}
            />
          </li>
        );
      })}
    </ul>
  );
}

// ── Card panel ──────────────────────────────────────────────────────────────

const REVEAL_SECONDS = 60;

function CardPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations("cards");
  const format = useFormatter();
  const locale = useLocale();
  const { mode } = useMode();
  const qc = useQueryClient();
  const { data: card } = useQuery({
    queryKey: ["card", mode, id],
    queryFn: () => getCard(mode, id),
  });
  const { data: spends } = useQuery({
    queryKey: ["card-spends", mode, id],
    queryFn: () => listCardSpends(mode, id),
  });
  const [revealUntil, setRevealUntil] = React.useState<number | null>(null);
  const [now, setNow] = React.useState(Date.now());
  const [editingLimit, setEditingLimit] = React.useState(false);
  const [limitInput, setLimitInput] = React.useState("");
  const [renaming, setRenaming] = React.useState(false);
  const [nameInput, setNameInput] = React.useState("");
  const [confirmCancel, setConfirmCancel] = React.useState(false);

  // Card details hide themselves after a minute
  React.useEffect(() => {
    if (!revealUntil) return;
    const tick = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= revealUntil) setRevealUntil(null);
    }, 500);
    return () => clearInterval(tick);
  }, [revealUntil]);
  React.useEffect(() => {
    setRevealUntil(null);
    setEditingLimit(false);
    setRenaming(false);
  }, [id]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["cards"] });
    void qc.invalidateQueries({ queryKey: ["card", mode, id] });
  };
  const status = useMutation({
    mutationFn: (s: "active" | "frozen" | "canceled") => setCardStatus(id, s),
    onSuccess: (_d, s) => {
      refresh();
      toast(t(`toast.${s}`));
      setConfirmCancel(false);
      if (s !== "active") setRevealUntil(null);
    },
  });
  const limit = useMutation({
    mutationFn: (v: number) => setCardLimit(id, v),
    onSuccess: () => {
      refresh();
      setEditingLimit(false);
      toast(t("toast.limit"));
    },
  });
  const rename = useMutation({
    mutationFn: (v: string) => renameCard(id, v),
    onSuccess: () => {
      refresh();
      void qc.invalidateQueries({ queryKey: ["card-spends"] });
      setRenaming(false);
    },
  });

  const revealed = !!revealUntil && card?.status === "active";
  const left = revealUntil
    ? Math.max(0, Math.ceil((revealUntil - now) / 1000))
    : 0;
  const limitValue = parseMad(limitInput);
  const limitOk = Number.isFinite(limitValue) && limitValue >= 10000;

  return (
    <aside
      aria-label={card?.name ?? id}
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

      {!card ? (
        <div className="flex flex-col gap-4 p-5">
          <Skeleton className="aspect-[1.586] w-full rounded-[14px]" />
          <Skeleton className="h-8 w-2/3" />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="p-5">
            <CardFace card={card} revealed={revealed} size="lg" interactive />

            {/* Actions */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {card.status !== "canceled" && (
                <>
                  <Button
                    size="sm"
                    disabled={card.status !== "active"}
                    onClick={() => {
                      const n = Date.now();
                      setNow(n);
                      setRevealUntil(
                        revealed ? null : n + REVEAL_SECONDS * 1000,
                      );
                    }}
                  >
                    {revealed ? <EyeOff /> : <Eye />}
                    {revealed ? t("hide") : t("show")}
                  </Button>
                  <Button
                    size="sm"
                    disabled={status.isPending}
                    onClick={() =>
                      status.mutate(
                        card.status === "frozen" ? "active" : "frozen",
                      )
                    }
                  >
                    <Snowflake />
                    {card.status === "frozen" ? t("unfreeze") : t("freeze")}
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={t("more")}
                      >
                        <Ellipsis />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onSelect={() => {
                          setNameInput(card.name);
                          setRenaming(true);
                        }}
                      >
                        <Pencil />
                        {t("rename")}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-danger"
                        onSelect={() => setConfirmCancel(true)}
                      >
                        <X />
                        {t("cancelCard")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              )}
              {revealed && (
                <span className="num ms-auto text-[12px] text-fg-subtle">
                  {t("hidesIn", { seconds: left })}
                </span>
              )}
            </div>

            {revealed && (
              <dl className="rise mt-4 divide-y divide-border rounded-xl border border-border text-[13px]">
                {(
                  [
                    [
                      "number",
                      card.number.replace(/(\d{4})(?=\d)/g, "$1 "),
                      card.number,
                    ],
                    [
                      "expiry",
                      `${String(card.expMonth).padStart(2, "0")}/${String(card.expYear).slice(-2)}`,
                      null,
                    ],
                    ["cvc", card.cvc, card.cvc],
                  ] as const
                ).map(([k, shown, copy]) => (
                  <div
                    key={k}
                    className="flex h-10 items-center justify-between gap-3 px-3.5"
                  >
                    <dt className="text-fg-muted">{t(`details.${k}`)}</dt>
                    <dd dir="ltr" className="num flex items-center gap-1.5">
                      {shown}
                      {copy && <CopyButton value={copy} />}
                    </dd>
                  </div>
                ))}
              </dl>
            )}

            {renaming && (
              <Form
                className="rise mt-4 flex gap-2"
                onSubmit={() => nameInput.trim() && rename.mutate(nameInput)}
              >
                <Input
                  autoFocus
                  dir="auto"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  aria-label={t("form.name")}
                />
                <Button
                  type="submit"
                  size="md"
                  variant="primary"
                  disabled={!nameInput.trim() || rename.isPending}
                >
                  {t("save")}
                </Button>
                <Button
                  type="button"
                  size="md"
                  variant="ghost"
                  onClick={() => setRenaming(false)}
                >
                  {t("cancel")}
                </Button>
              </Form>
            )}
          </div>

          {/* Spending limit */}
          <section className="border-t border-border p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-[13px] font-medium">{t("limitTitle")}</h3>
              {card.status !== "canceled" && !editingLimit && (
                <button
                  type="button"
                  onClick={() => {
                    setLimitInput(String(card.limit / 100));
                    setEditingLimit(true);
                  }}
                  className="text-[12px] font-medium text-fg-muted hover:text-fg"
                >
                  {t("edit")}
                </button>
              )}
            </div>
            {editingLimit ? (
              <Form
                className="rise mt-3 flex flex-col gap-2"
                onSubmit={() => limitOk && limit.mutate(limitValue)}
              >
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Input
                      autoFocus
                      dir="ltr"
                      inputMode="decimal"
                      value={limitInput}
                      onChange={(e) => setLimitInput(e.target.value)}
                      aria-label={t("form.limit")}
                      className="num pe-12 text-start"
                    />
                    <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[12px] text-fg-subtle">
                      MAD
                    </span>
                  </div>
                  <Button
                    type="submit"
                    size="md"
                    variant="primary"
                    disabled={!limitOk || limit.isPending}
                  >
                    {t("save")}
                  </Button>
                  <Button
                    type="button"
                    size="md"
                    variant="ghost"
                    onClick={() => setEditingLimit(false)}
                  >
                    {t("cancel")}
                  </Button>
                </div>
                <p
                  className={cn(
                    "text-[12px]",
                    limitInput && !limitOk ? "text-danger" : "text-fg-subtle",
                  )}
                >
                  {t("form.limitHint")}
                </p>
              </Form>
            ) : (
              <LimitBar
                spent={card.spent}
                limit={card.limit}
                muted={card.status !== "active"}
              />
            )}
          </section>

          <section className="border-t border-border p-5">
            <h3 className="mb-1 text-[13px] font-medium">{t("activity")}</h3>
            <SpendList spends={spends} />
          </section>

          <section className="border-t border-border p-5">
            <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-y-2.5 text-[13px]">
              <dt className="text-fg-muted">{t("details.holder")}</dt>
              <dd>{card.holder}</dd>
              <dt className="text-fg-muted">{t("details.type")}</dt>
              <dd>{t(`type.${card.type}`)} · Visa</dd>
              <dt className="text-fg-muted">{t("details.status")}</dt>
              <dd>{t(`status.${card.status}`)}</dd>
              <dt className="text-fg-muted">{t("details.created")}</dt>
              <dd>
                {format.dateTime(new Date(card.createdAt), {
                  dateStyle: "medium",
                })}
              </dd>
              <dt className="text-fg-muted">{t("details.spendsFrom")}</dt>
              <dd>{t("details.balance")}</dd>
            </dl>
          </section>

        </div>
      )}

      <ConfirmDialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title={t("cancelTitle", { name: card?.name ?? "" })}
        description={t("cancelBody", {
          limit: formatMoney(card?.limit ?? 0, locale, { cents: false }),
        })}
        confirm={t("cancelCard")}
        cancel={t("keep")}
        danger
        pending={status.isPending}
        onConfirm={() => status.mutate("canceled")}
      />
    </aside>
  );
}

// ── New card ────────────────────────────────────────────────────────────────

function NewCardDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreated: (id: string) => void;
}) {
  const t = useTranslations("cards");
  const qc = useQueryClient();
  const { data: members } = useQuery({
    queryKey: ["settings", "members"],
    queryFn: listMembers,
    enabled: open,
  });
  const people = (members ?? [])
    .filter((m) => m.status === "active" && m.name)
    .map((m) => m.name!);
  const [name, setName] = React.useState("");
  const [holder, setHolder] = React.useState("");
  const [limitInput, setLimitInput] = React.useState("2000");
  const [finish, setFinish] = React.useState<CardFinish>("graphite");
  const [tried, setTried] = React.useState(false);
  const limit = parseMad(limitInput);
  const errors = {
    name: !name.trim() ? t("form.required") : null,
    limit:
      !Number.isFinite(limit) || limit < 10000 ? t("form.limitHint") : null,
  };

  React.useEffect(() => {
    if (!open) return;
    setName("");
    setLimitInput("2000");
    setFinish("graphite");
    setTried(false);
  }, [open]);
  React.useEffect(() => {
    if (!holder && people[0]) setHolder(people[0]);
  }, [people, holder]);

  const create = useMutation({
    mutationFn: () =>
      createCard({ name, holder: holder || people[0] || "", limit, finish }),
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: ["cards"] });
      onOpenChange(false);
      toast.success(t("toast.created"), {
        description: `${c.name} · •••• ${c.last4}`,
      });
      onCreated(c.id);
    },
  });

  const preview = {
    name: name.trim() || t("form.namePlaceholder"),
    last4: "",
    number: "",
    expMonth: 1,
    expYear: 2030,
    cvc: "",
    status: "active" as const,
    type: "virtual" as const,
    holder,
    finish,
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[460px]">
        <Form
          noValidate
          onSubmit={() => {
            setTried(true);
            if (!errors.name && !errors.limit) create.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("new")}</DialogTitle>
            <DialogDescription>{t("form.description")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <div className="rounded-xl bg-bg-subtle px-10 pb-5 pt-6">
              <CardFace
                card={preview}
                className="mx-auto w-full max-w-[300px]"
              />
              <div
                role="radiogroup"
                aria-label={t("form.finish")}
                className="mt-5 flex items-center justify-center gap-3"
              >
                {CARD_FINISHES.map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={finish === k}
                    aria-label={t(`finish.${k}`)}
                    title={t(`finish.${k}`)}
                    onClick={() => setFinish(k)}
                    className={cn(
                      "size-6 rounded-full outline-none transition-[box-shadow,transform] hover:scale-105 focus-visible:scale-105",
                      finish === k
                        ? "shadow-[0_0_0_2px_var(--bg-subtle),0_0_0_3.5px_var(--fg)]"
                        : "shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]",
                    )}
                    style={{ background: FINISHES[k].base }}
                  />
                ))}
              </div>
              <p className="mt-2 text-center text-[12px] text-fg-muted">
                {t(`finish.${finish}`)}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="card-name" className="text-xs font-medium">
                {t("form.name")}
              </label>
              <Input
                id="card-name"
                autoFocus
                dir="auto"
                maxLength={28}
                placeholder={t("form.namePlaceholder")}
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={(tried && !!errors.name) || undefined}
              />
              {tried && errors.name && (
                <p className="text-[12px] text-danger">{errors.name}</p>
              )}
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium">{t("form.holder")}</span>
                {people.length ? (
                  <SelectMenu
                    label={t("form.holder")}
                    value={holder || people[0]}
                    onChange={setHolder}
                    options={people.map((p) => ({ value: p, label: p }))}
                    className="h-9 w-full"
                  />
                ) : (
                  <Skeleton className="h-9 w-full" />
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="card-limit" className="text-xs font-medium">
                  {t("form.limit")}
                </label>
                <div className="relative">
                  <Input
                    id="card-limit"
                    dir="ltr"
                    inputMode="decimal"
                    value={limitInput}
                    onChange={(e) => setLimitInput(e.target.value)}
                    aria-invalid={(tried && !!errors.limit) || undefined}
                    className="num pe-12 text-start"
                  />
                  <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[12px] text-fg-subtle">
                    MAD
                  </span>
                </div>
              </div>
            </div>
            <p
              className={cn(
                "-mt-2 text-[12px]",
                tried && errors.limit ? "text-danger" : "text-fg-subtle",
              )}
            >
              {t("form.limitHint")}
            </p>
            <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5 text-[13px]">
              <span className="text-fg-muted">{t("form.physical")}</span>
              <span className="text-[12px] text-fg-subtle">
                {t("soon")}
              </span>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={create.isPending}
            >
              {t("create")}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
