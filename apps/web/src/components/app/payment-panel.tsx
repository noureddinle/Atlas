"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, CircleAlert, RotateCcw, X } from "@/components/ui/icons";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Tooltip } from "@/components/ui/menu";
import { Kbd, Skeleton } from "@/components/ui/primitives";
import { getPayment, refundPayment } from "@/mock/api";
import type { Payment, PaymentEventType } from "@/mock/types";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { CardBrandMark, CopyButton, Money, StatusBadge } from "./bits";
import { useMode } from "./providers";

export function PaymentPanel({
  id,
  fallback,
  onClose,
  onPrev,
  onNext,
}: {
  id: string;
  fallback?: Payment;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const t = useTranslations();
  const { mode } = useMode();
  const { data: p, isLoading } = useQuery({
    queryKey: ["payment", mode, id],
    queryFn: () => getPayment(mode, id),
    placeholderData: fallback,
  });

  return (
    <aside
      className={cn(
        "flex w-full flex-col bg-bg animate-slide-in",
        "fixed inset-0 z-40 lg:static lg:z-auto lg:w-[420px] lg:shrink-0 lg:overflow-hidden lg:border-s lg:border-border lg:bg-bg",
      )}
      aria-label={p?.id ?? id}
    >
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border px-3">
        <span className="min-w-0 truncate font-mono text-xs text-fg-muted" dir="ltr">
          {id}
        </span>
        <CopyButton value={id} />
        <div className="ms-auto flex items-center gap-0.5">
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
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {isLoading && !p ? (
          <div className="flex flex-col gap-3 p-5">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-4 w-56" />
            <Skeleton className="mt-6 h-24 w-full" />
          </div>
        ) : !p ? (
          <p className="p-5 text-[13px] text-fg-muted">{t("payments.detail.notFound")}</p>
        ) : (
          <PaymentBody p={p} />
        )}
      </div>
    </aside>
  );
}

function PaymentBody({ p }: { p: Payment }) {
  const t = useTranslations();
  const td = useTranslations("payments.detail");
  const format = useFormatter();
  const locale = useLocale();
  const { mode } = useMode();
  const qc = useQueryClient();
  const [confirm, setConfirm] = React.useState(false);

  const refund = useMutation({
    mutationFn: () => refundPayment(mode, p.id),
    onSuccess: () => {
      setConfirm(false);
      qc.invalidateQueries({ queryKey: ["payments"] });
      qc.invalidateQueries({ queryKey: ["payment"] });
      qc.invalidateQueries({ queryKey: ["overview"] });
      toast.success(td("refunded"), { description: formatMoney(p.amount, locale) });
    },
  });

  const dt = (iso: string, withSeconds = false) =>
    format.dateTime(new Date(iso), {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      ...(withSeconds ? { second: "2-digit" } : {}),
    });

  return (
    <div className="flex flex-col">
      <div className="px-5 pb-5 pt-5">
        <div className="flex items-center gap-2.5">
          <span className="hero-num text-[24px] font-normal tracking-[-0.025em]">
            <Money value={p.amount} size="xl" />
          </span>
          <StatusBadge status={p.status} />
        </div>
        <p className="mt-1 text-[13px] text-fg-muted">
          {p.description} · {p.customer.name}
        </p>

        {p.failureCode && (
          <div className="mt-3 flex items-center gap-2 rounded-sm bg-danger-soft px-3 py-2 text-[13px] text-danger">
            <CircleAlert className="size-4 shrink-0" />
            {t(`failure.${p.failureCode}`)}
          </div>
        )}

        {p.status === "succeeded" && (
          <div className="mt-4 flex gap-2">
            <Button size="sm" onClick={() => setConfirm(true)}>
              <RotateCcw />
              {td("refund")}
            </Button>
          </div>
        )}
      </div>

      <Section title={td("timeline")}>
        <ol className="relative flex flex-col">
          {p.events.map((e, i) => {
            const last = i === p.events.length - 1;
            return (
              <li key={i} className="relative flex gap-3 pb-3 last:pb-0">
                {!last && <span className="absolute start-[4.5px] top-3 h-full border-s border-border" />}
                <span
                  className={cn(
                    "relative mt-1.5 size-2.5 shrink-0 rounded-full border-2 border-bg ring-1",
                    dotTone(e.type, last),
                  )}
                />
                <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
                  <span className="text-[13px] text-fg">{td(`event.${e.type}`)}</span>
                  <span className="num shrink-0 text-xs text-fg-subtle">{dt(e.at, i < 4)}</span>
                </div>
              </li>
            );
          })}
        </ol>
      </Section>

      <Section title={td("breakdown")}>
        <dl className="flex flex-col gap-1.5 text-[13px]">
          <Row label={td("amount")}>
            <Money value={p.amount} />
          </Row>
          <Row label={td("fee")}>
            <span className="text-fg-muted">
              −<Money value={p.fee} muted />
            </span>
          </Row>
          {p.refunded > 0 && (
            <Row label={td("refundedAmount")}>
              <span className="text-fg-muted">
                −<Money value={p.refunded} muted />
              </span>
            </Row>
          )}
          <div className="my-1 border-t border-border" />
          <Row label={<span className="font-medium text-fg">{td("net")}</span>}>
            <Money value={Math.max(0, p.net - p.refunded)} className="font-medium" />
          </Row>
        </dl>
      </Section>

      <Section title={td("method")}>
        <div className="flex items-center gap-2 text-[13px]">
          <CardBrandMark brand={p.card.brand} />
          <span dir="ltr" className="num">
            •••• {p.card.last4}
          </span>
          <span className="text-fg-subtle">· {td("issuer")}</span>
        </div>
      </Section>

      <Section title={td("customer")}>
        <dl className="flex flex-col gap-1.5 text-[13px]">
          <Row label={td("name")}>{p.customer.name}</Row>
          <Row label={td("email")}>
            <span className="truncate" dir="ltr">
              {p.customer.email}
            </span>
          </Row>
          <Row label={td("phone")}>
            <span className="num" dir="ltr">
              {p.customer.phone}
            </span>
          </Row>
        </dl>
      </Section>

      <Section title={td("details")} last>
        <dl className="flex flex-col gap-1.5 text-[13px]">
          <Row label={td("channel")}>{t(`channel.${p.channel}`)}</Row>
          <Row label={td("created")}>
            <span className="num">{dt(p.createdAt)}</span>
          </Row>
          <Row label="ID">
            <span className="flex items-center gap-1">
              <span className="truncate font-mono text-xs" dir="ltr">
                {p.id}
              </span>
              <CopyButton value={p.id} />
            </span>
          </Row>
        </dl>
      </Section>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={td("refundTitle", { amount: formatMoney(p.amount, locale) })}
        description={td("refundBody", { name: p.customer.name })}
        confirm={td("refundConfirm")}
        cancel={t("common.cancel")}
        danger
        pending={refund.isPending}
        onConfirm={() => refund.mutate()}
      />
    </div>
  );
}

function dotTone(type: PaymentEventType, last: boolean) {
  if (type === "failed") return "bg-danger ring-danger";
  if (type === "disputed") return "bg-warning ring-warning";
  if (type === "refunded") return "bg-info ring-info";
  if (last) return "bg-accent ring-accent";
  return "bg-border-strong ring-border-strong";
}

function Section({ title, children, last }: { title: string; children: React.ReactNode; last?: boolean }) {
  return (
    <section className={cn("border-t border-border px-5 py-4", last && "pb-8")}>
      <h3 className="mb-3 text-xs font-medium text-fg-muted">{title}</h3>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] items-center gap-3">
      <dt className="text-fg-muted">{label}</dt>
      <dd className="flex min-w-0 justify-end text-end text-fg">{children}</dd>
    </div>
  );
}
