"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Check, ChevronDown, ChevronUp, Copy, Ellipsis, FileText, Send, X } from "@/components/ui/icons";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogContent } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Tooltip } from "@/components/ui/menu";
import { Kbd, Skeleton, Switch } from "@/components/ui/primitives";
import {
  getInvoice,
  markInvoicePaid,
  remindInvoice,
  sendDraft,
  setInvoiceNote,
  setInvoiceReminders,
  voidInvoice,
} from "@/mock/invoices";
import type { Invoice } from "@/mock/types";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Money } from "../bits";
import { useMode } from "../providers";
import { InvoicePaper } from "./paper";
import { InvoiceStatusTag } from "./status";
import { copyText } from "@/lib/clipboard";

export const invoiceUrl = (slug: string) => `pay.mizan.ma/test/${slug}`;

export function InvoicePanel({
  id,
  fallback,
  onClose,
  onPrev,
  onNext,
}: {
  id: string;
  fallback?: Invoice;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const t = useTranslations();
  const { mode } = useMode();
  const { data: inv, isLoading } = useQuery({
    queryKey: ["invoice", mode, id],
    queryFn: () => getInvoice(mode, id),
    placeholderData: fallback,
  });

  return (
    <aside
      className="fixed inset-0 z-40 flex w-full flex-col bg-bg animate-slide-in lg:static lg:z-auto lg:w-[420px] lg:shrink-0 lg:overflow-hidden lg:border-s lg:border-border lg:bg-bg"
      aria-label={inv?.number ?? id}
    >
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-border px-4">
        <span className="min-w-0 flex-1 truncate text-[13px] text-fg-muted">
          {inv ? t("invoices.panel.to", { name: inv.customer.name }) : "…"}
        </span>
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
        {isLoading && !inv ? (
          <div className="flex flex-col gap-3 p-6">
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-8 w-40" />
            <Skeleton className="mt-6 h-24 w-full" />
          </div>
        ) : inv ? (
          <Body inv={inv} />
        ) : null}
      </div>
    </aside>
  );
}

function Body({ inv }: { inv: Invoice }) {
  const t = useTranslations("invoices.panel");
  const tc = useTranslations("common");
  const tu = useTranslations("user");
  const format = useFormatter();
  const locale = useLocale();
  const { mode } = useMode();
  const qc = useQueryClient();
  const [confirm, setConfirm] = React.useState<null | "paid" | "void">(null);
  const [docOpen, setDocOpen] = React.useState(false);
  const [note, setNote] = React.useState(inv.note ?? "");
  React.useEffect(() => setNote(inv.note ?? ""), [inv.id, inv.note]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["invoices"] });
    qc.invalidateQueries({ queryKey: ["invoice"] });
  };
  const remind = useMutation({
    mutationFn: () => remindInvoice(mode, inv.id),
    onSuccess: () => {
      refresh();
      toast.success(t("reminded", { email: inv.customer.email }));
    },
  });
  const paid = useMutation({
    mutationFn: () => markInvoicePaid(mode, inv.id),
    onSuccess: () => {
      setConfirm(null);
      refresh();
      toast.success(t("paidToast"), { description: `${inv.number} · ${formatMoney(inv.total, locale)}` });
    },
  });
  const voided = useMutation({
    mutationFn: () => voidInvoice(mode, inv.id),
    onSuccess: () => {
      setConfirm(null);
      refresh();
      toast(t("voided"), { description: inv.number });
    },
  });
  const send = useMutation({
    mutationFn: () => sendDraft(mode, inv.id),
    onSuccess: () => {
      refresh();
      toast.success(t("sentToast", { email: inv.customer.email }));
    },
  });
  const reminders = useMutation({
    mutationFn: (on: boolean) => setInvoiceReminders(mode, inv.id, on),
    onSuccess: refresh,
  });
  const saveNote = useMutation({
    mutationFn: (v: string) => setInvoiceNote(mode, inv.id, v),
    onSuccess: () => {
      refresh();
      toast(t("noteSaved"));
    },
  });

  const unpaid = inv.status === "open" || inv.status === "overdue" || inv.status === "scheduled";
  const closed = inv.status === "paid" || inv.status === "void";
  const date = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "short", year: "numeric" });
  const copyLink = () => {
    void copyText(`https://${invoiceUrl(inv.slug)}`);
    toast(t("linkCopied"), { description: invoiceUrl(inv.slug) });
  };

  return (
    <div className="flex flex-col">
      <div className="px-6 pb-6 pt-6">
        <InvoiceStatusTag status={inv.status} />
        <p className={cn("mt-3 text-[24px] font-medium leading-tight tracking-[-0.02em]", inv.status === "void" && "text-fg-subtle line-through")}>
          <Money value={inv.total} />
        </p>
        <p className="mt-1 text-[13px] text-fg-muted">
          {inv.number} · {inv.customer.email}
        </p>

        <div className="mt-5 flex flex-wrap gap-2">
          {inv.status === "draft" && (
            <Button variant="primary" className="h-7 rounded-md px-2.5" disabled={send.isPending} onClick={() => send.mutate()}>
              <Send />
              {t("send")}
            </Button>
          )}
          {unpaid && (
            <>
              <Button variant="soft" className="h-7 rounded-md px-2.5" disabled={remind.isPending} onClick={() => remind.mutate()}>
                <BellRing />
                {t("remind")}
              </Button>
              <Button variant="soft" className="h-7 rounded-md px-2.5" onClick={() => setConfirm("paid")}>
                <Check />
                {t("markPaid")}
              </Button>
            </>
          )}
          <Button variant="soft" className="h-7 rounded-md px-2.5" onClick={() => setDocOpen(true)}>
            <FileText />
            {t("view")}
          </Button>
          {!closed && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="soft" size="icon" className="size-9 rounded-full" aria-label={t("more")}>
                  <Ellipsis />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={copyLink}>
                  <Copy />
                  {t("copyLink")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem danger onSelect={() => setConfirm("void")}>
                  <X />
                  {t("void")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <Section title={t("activity")}>
        <ol className="flex flex-col">
          {inv.events.map((e, i) => {
            const last = i === inv.events.length - 1;
            return (
              <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
                {!last && <span className="absolute start-[4px] top-3.5 h-full border-s border-border-strong" />}
                <span
                  className={cn(
                    "relative mt-1.5 size-[9px] shrink-0 rounded-full",
                    e.type === "paid" ? "bg-success" : e.type === "voided" ? "bg-fg-subtle" : last ? "bg-accent" : "bg-border-strong",
                  )}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] text-fg">{t(`event.${e.type}`, { email: inv.customer.email })}</p>
                  <p className="text-[11px] uppercase tracking-[0.04em] text-fg-subtle">
                    {format.dateTime(new Date(e.at), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    {e.type !== "viewed" && (
                      <>
                        {" · "}
                        {e.auto ? t("auto") : t("byYou", { name: tu("name") })}
                      </>
                    )}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </Section>

      <Section title={t("details")}>
        <dl className="flex flex-col gap-2.5 text-[13px]">
          <Row label={<Trans k="col.due" />}>
            <span className={cn(inv.status === "overdue" && "text-warning")}>{date(inv.dueDate)}</span>
          </Row>
          <Row label={<Trans k="col.date" />}>{date(inv.issueDate)}</Row>
          <Row label={<Trans k="col.number" />}>
            <span className="num">{inv.number}</span>
          </Row>
          <Row label={t("reminders")}>
            <Switch
              checked={inv.reminders}
              disabled={closed || inv.status === "draft"}
              onCheckedChange={(on) => reminders.mutate(on)}
              aria-label={t("reminders")}
            />
          </Row>
          <Row label={t("recurring")}>{inv.recurring ? t("monthly") : t("no")}</Row>
          <Row label={t("paymentLink")}>
            <button onClick={copyLink} className="flex min-w-0 items-center gap-1.5 text-accent hover:underline">
              <span className="truncate font-mono text-xs" dir="ltr">
                {invoiceUrl(inv.slug)}
              </span>
              <Copy className="size-3 shrink-0" />
            </button>
          </Row>
        </dl>
      </Section>

      <Section title={t("items")}>
        <ul className="flex flex-col gap-2 text-[13px]">
          {inv.lines.map((l, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span className="min-w-0 truncate text-fg-muted">
                <span className="num">{l.quantity}</span> × {l.description}
              </span>
              <Money value={Math.round(l.quantity * l.unitPrice)} />
            </li>
          ))}
          {inv.vatRate > 0 && (
            <li className="flex justify-between gap-3 text-fg-muted">
              <span>TVA {inv.vatRate}%</span>
              <Money value={inv.vat} />
            </li>
          )}
          <li className="mt-1 flex justify-between gap-3 border-t border-border pt-2">
            <span>
              <Trans k="preview.total" />
            </span>
            <Money value={inv.total} />
          </li>
        </ul>
      </Section>

      <Section title={t("note")} last>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note !== (inv.note ?? "") && saveNote.mutate(note)}
          placeholder={t("notePlaceholder")}
          rows={3}
          className="w-full resize-none rounded-lg border border-border-strong bg-bg-subtle px-3 py-2 text-[13px] outline-none placeholder:text-fg-subtle focus:bg-bg"
        />
      </Section>

      <ConfirmDialog
        open={confirm === "paid"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t("markPaidTitle", { number: inv.number })}
        description={t("markPaidBody", { name: inv.customer.name })}
        confirm={t("markPaid")}
        cancel={tc("cancel")}
        pending={paid.isPending}
        onConfirm={() => paid.mutate()}
      />
      <ConfirmDialog
        open={confirm === "void"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t("voidTitle", { number: inv.number })}
        description={t("voidBody", { name: inv.customer.name })}
        confirm={t("void")}
        cancel={tc("cancel")}
        danger
        pending={voided.isPending}
        onConfirm={() => voided.mutate()}
      />
      <Dialog open={docOpen} onOpenChange={setDocOpen}>
        <DialogContent className="top-[5vh] max-h-[90vh] max-w-[760px] overflow-y-auto bg-bg-muted p-6">
          <InvoicePaper doc={inv} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Trans({ k }: { k: string }) {
  const t = useTranslations("invoices");
  return <>{t(k)}</>;
}

function Section({ title, children, last }: { title: string; children: React.ReactNode; last?: boolean }) {
  return (
    <section className={cn("border-t border-border px-6 py-5", last && "pb-10")}>
      <h3 className="mb-3 text-[13px] text-fg-muted">{title}</h3>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_minmax(0,1fr)] items-center gap-3">
      <dt className="text-fg-muted">{label}</dt>
      <dd className="flex min-w-0 justify-end text-end text-fg">{children}</dd>
    </div>
  );
}
