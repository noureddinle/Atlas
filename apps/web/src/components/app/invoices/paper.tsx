"use client";

// What the customer receives: the invoice document, the pay page and the email.
// Used by the live preview in the editor and by "View invoice" in the detail panel.
import { CreditCard, Lock } from "@/components/ui/icons";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import type { InvoiceCustomer, InvoiceLine } from "@/mock/types";
import { totals } from "@/mock/invoices";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Money } from "../bits";

export interface InvoiceDoc {
  number: string;
  customer?: InvoiceCustomer | null;
  lines: InvoiceLine[];
  vatRate: number;
  issueDate: string;
  dueDate: string;
  memo?: string;
}

function Skel({ w = "w-24" }: { w?: string }) {
  return <span className={cn("inline-block h-2 rounded-full bg-bg-muted align-middle", w)} />;
}

function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("grid size-9 place-items-center rounded-lg bg-fg text-[11px] font-semibold tracking-wide text-bg", className)}>AZ</span>
  );
}

export function InvoicePaper({ doc, className }: { doc: InvoiceDoc; className?: string }) {
  const t = useTranslations("invoices.preview");
  const b = useTranslations("business");
  const format = useFormatter();
  const lines = doc.lines.filter((l) => l.description || l.unitPrice);
  const { subtotal, vat, total } = totals(lines, doc.vatRate);
  const date = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "short", year: "numeric" });
  const head = "border-b border-[#eeeff3] pb-1.5 text-[10px] font-medium uppercase tracking-[0.06em] text-fg-subtle";

  return (
    <div className={cn("rounded-md bg-white p-8 text-[11px] leading-relaxed text-[#1e1e2a] shadow-[0_1px_3px_rgb(30_30_42/0.08),0_12px_32px_-12px_rgb(30_30_42/0.18)] dark:bg-[#fbfbfc]", className)}>
      <div className="flex items-start justify-between">
        <h2 className="text-[28px] font-[var(--font-weight-display)] leading-none tracking-[-0.02em]">{t("title")}</h2>
        <Logo />
      </div>

      <div className="mt-8 grid grid-cols-3 gap-5">
        <div>
          <p className={head}>{t("from")}</p>
          <p className="mt-2 font-medium">{b("name")}</p>
          <p className="text-[#535461]">{b("email")}</p>
          <p className="text-[#535461]">{b("address")}</p>
          <p className="mt-1 text-[#535461]">
            {t("ice")} <span className="num">{b("ice")}</span>
          </p>
        </div>
        <div>
          <p className={head}>{t("billTo")}</p>
          {doc.customer ? (
            <>
              <p className="mt-2 font-medium">{doc.customer.name}</p>
              <p className="break-all text-[#535461]">{doc.customer.email}</p>
              <p className="text-[#535461]">{doc.customer.city}</p>
              {doc.customer.ice && (
                <p className="mt-1 text-[#535461]">
                  {t("ice")} <span className="num">{doc.customer.ice}</span>
                </p>
              )}
            </>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              <Skel w="w-24" />
              <Skel w="w-32" />
              <Skel w="w-20" />
            </div>
          )}
        </div>
        <div>
          <p className={head}>{t("details")}</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
            <dt className="text-[#70707d]">{t("number")}</dt>
            <dd className="num text-end">{doc.number}</dd>
            <dt className="text-[#70707d]">{t("issued")}</dt>
            <dd className="num text-end">{date(doc.issueDate)}</dd>
            <dt className="text-[#70707d]">{t("due")}</dt>
            <dd className="num text-end">{date(doc.dueDate)}</dd>
          </dl>
        </div>
      </div>

      <table className="mt-8 w-full border-collapse">
        <thead>
          <tr className="text-[10px] uppercase tracking-[0.06em] text-[#70707d]">
            <th className="border-b border-[#eeeff3] pb-1.5 text-start font-medium">{t("item")}</th>
            <th className="w-12 border-b border-[#eeeff3] pb-1.5 text-end font-medium">{t("qty")}</th>
            <th className="w-24 border-b border-[#eeeff3] pb-1.5 text-end font-medium">{t("unit")}</th>
            <th className="w-24 border-b border-[#eeeff3] pb-1.5 text-end font-medium">{t("amount")}</th>
          </tr>
        </thead>
        <tbody>
          {lines.length === 0 ? (
            <tr>
              <td className="border-b border-[#eeeff3] py-2.5">
                <Skel w="w-32" />
              </td>
              <td className="border-b border-[#eeeff3] py-2.5 text-end">1</td>
              <td className="border-b border-[#eeeff3] py-2.5 text-end">
                <Skel w="w-12" />
              </td>
              <td className="border-b border-[#eeeff3] py-2.5 text-end">
                <Skel w="w-14" />
              </td>
            </tr>
          ) : (
            lines.map((l, i) => (
              <tr key={i}>
                <td className="border-b border-[#eeeff3] py-2.5 pe-3">{l.description || <Skel w="w-32" />}</td>
                <td className="num border-b border-[#eeeff3] py-2.5 text-end">{l.quantity}</td>
                <td className="border-b border-[#eeeff3] py-2.5 text-end">
                  <Money value={l.unitPrice} />
                </td>
                <td className="border-b border-[#eeeff3] py-2.5 text-end">
                  <Money value={Math.round(l.quantity * l.unitPrice)} />
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <div className="mt-3 ms-auto w-[55%] min-w-[200px]">
        <div className="flex justify-between py-1 text-[#535461]">
          <span>{t("subtotal")}</span>
          <Money value={subtotal} />
        </div>
        {doc.vatRate > 0 && (
          <div className="flex justify-between py-1 text-[#535461]">
            <span>{t("vat", { rate: doc.vatRate })}</span>
            <Money value={vat} />
          </div>
        )}
        <div className="mt-1 flex justify-between border-t border-[#1e1e2a] pt-2 text-[14px] font-medium">
          <span>{t("total")}</span>
          <Money value={total} />
        </div>
      </div>

      <div className="mt-10 grid grid-cols-2 gap-6 border-t border-[#eeeff3] pt-4 text-[#535461]">
        <p>{t("payVia")}</p>
        <p className="whitespace-pre-line">{doc.memo}</p>
      </div>
    </div>
  );
}

/** The page the customer lands on from the payment link. */
export function PayerPreview({ doc }: { doc: InvoiceDoc }) {
  const t = useTranslations("invoices.preview");
  const b = useTranslations("business");
  const format = useFormatter();
  const locale = useLocale();
  const { total } = totals(doc.lines, doc.vatRate);
  return (
    <div className="overflow-hidden rounded-xl bg-white text-[#1e1e2a] shadow-[0_1px_3px_rgb(30_30_42/0.08),0_12px_32px_-12px_rgb(30_30_42/0.18)] dark:bg-[#fbfbfc]">
      <div className="flex items-center gap-2 border-b border-[#eeeff3] bg-[#fbfcfd] px-4 py-2 text-[11px] text-[#70707d]">
        <Lock className="size-3" />
        <span dir="ltr">pay.mizan.ma/test/{doc.number.toLowerCase()}</span>
      </div>
      <div className="grid gap-8 p-8 md:grid-cols-2">
        <div>
          <span className="grid size-10 place-items-center rounded-lg bg-[#1e1e2a] text-xs font-semibold text-white">AZ</span>
          <p className="mt-4 text-sm text-[#535461]">{t("payerSent", { business: b("name") })}</p>
          <p className="mt-1 text-[30px] font-[var(--font-weight-display)] tracking-[-0.02em]">
            <Money value={total} />
          </p>
          <p className="text-sm text-[#535461]">{t("payerDue", { date: format.dateTime(new Date(doc.dueDate), { day: "numeric", month: "long" }) })}</p>
          <div className="mt-6 flex flex-col gap-1.5 border-t border-[#eeeff3] pt-4 text-[13px]">
            {doc.lines.filter((l) => l.description).slice(0, 3).map((l, i) => (
              <div key={i} className="flex justify-between gap-3">
                <span className="truncate text-[#535461]">
                  {l.quantity} × {l.description}
                </span>
                <Money value={Math.round(l.quantity * l.unitPrice)} />
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-3 rounded-xl border border-[#eeeff3] p-5">
          <label className="text-[12px] text-[#535461]">{t("payerCard")}</label>
          <div className="flex h-10 items-center gap-2 rounded-lg border border-[#e1e2e9] px-3 text-[13px] text-[#a0a0aa]" dir="ltr">
            <CreditCard className="size-4" />
            1234 1234 1234 1234
          </div>
          <div className="grid grid-cols-2 gap-2" dir="ltr">
            <div className="flex h-10 items-center rounded-lg border border-[#e1e2e9] px-3 text-[13px] text-[#a0a0aa]">MM / YY</div>
            <div className="flex h-10 items-center rounded-lg border border-[#e1e2e9] px-3 text-[13px] text-[#a0a0aa]">CVC</div>
          </div>
          <div className="mt-1 flex h-10 items-center justify-center rounded-full bg-[#1f5c34] text-[14px] text-white">
            {t("payerPay", { amount: formatMoney(total, locale) })}
          </div>
          <p className="flex items-center justify-center gap-1.5 text-[11px] text-[#70707d]">
            <Lock className="size-3" />
            {t("payerSecured")}
          </p>
        </div>
      </div>
    </div>
  );
}

/** The email the customer receives. */
export function EmailPreview({ doc }: { doc: InvoiceDoc }) {
  const t = useTranslations("invoices.preview");
  const b = useTranslations("business");
  const format = useFormatter();
  const locale = useLocale();
  const { total } = totals(doc.lines, doc.vatRate);
  const name = doc.customer?.name ?? "…";
  return (
    <div className="overflow-hidden rounded-xl bg-white text-[#1e1e2a] shadow-[0_1px_3px_rgb(30_30_42/0.08),0_12px_32px_-12px_rgb(30_30_42/0.18)] dark:bg-[#fbfbfc]">
      <div className="border-b border-[#eeeff3] px-6 py-4 text-[13px]">
        <p className="text-[#70707d]">
          {b("name")} &lt;<span dir="ltr">invoices@mizan.ma</span>&gt;
        </p>
        <p className="mt-0.5 font-medium">{t("emailSubject", { number: doc.number, business: b("name") })}</p>
      </div>
      <div className="flex flex-col items-center px-8 py-10 text-center">
        <span className="grid size-11 place-items-center rounded-xl bg-[#1e1e2a] text-xs font-semibold text-white">AZ</span>
        <p className="mt-6 text-[15px]">{t("emailHi", { name })}</p>
        <p className="mt-2 max-w-sm text-[14px] leading-relaxed text-[#535461]">
          {t("emailBody", {
            business: b("name"),
            number: doc.number,
            amount: formatMoney(total, locale),
            date: format.dateTime(new Date(doc.dueDate), { day: "numeric", month: "long" }),
          })}
        </p>
        <span className="mt-6 inline-flex h-10 items-center rounded-full bg-[#1f5c34] px-6 text-[14px] text-white">{t("emailCta")}</span>
        <p className="mt-10 text-[11px] text-[#a0a0aa]">{t("emailFooter", { business: b("name") })}</p>
      </div>
    </div>
  );
}
