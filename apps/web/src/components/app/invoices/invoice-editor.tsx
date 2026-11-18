"use client";

// Full-screen "New invoice" flow (Mercury-style): the form on the left, a live preview of
// what the customer receives on the right (invoice, pay page, email).
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, ChevronRight, Package, Plus, Search, Trash2, X } from "@/components/ui/icons";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/menu";
import { Input, Label, Switch } from "@/components/ui/primitives";
import { useRouter } from "@/i18n/navigation";
import { createInvoice, INVOICE_CUSTOMERS, nextInvoiceNumber, totals } from "@/mock/invoices";
import type { InvoiceCustomer, InvoiceLine } from "@/mock/types";
import { cn } from "@/lib/utils";
import { Money } from "../bits";
import { getTaxes } from "@/mock/settings";
import { ProductPicker } from "../products/product-picker";
import { useMode } from "../providers";
import { EmailPreview, type InvoiceDoc, InvoicePaper, PayerPreview } from "./paper";

const TERMS = ["0", "15", "30", "60"] as const;

const toMinor = (s: string) => Math.round(Number(s.replace(/\s/g, "").replace(",", ".")) * 100);

const schema = z
  .object({
    customerId: z.string().min(1),
    lines: z
      .array(z.object({ description: z.string(), quantity: z.number().int().min(1).max(9999), unitPrice: z.string() }))
      .min(1),
    vat: z.boolean(),
    memo: z.string(),
    issueDate: z.string().min(10),
    terms: z.enum(TERMS),
    reminders: z.boolean(),
    recurring: z.boolean(),
  })
  .superRefine((v, ctx) => {
    v.lines.forEach((l, i) => {
      const p = toMinor(l.unitPrice);
      if (!l.description.trim() || !Number.isFinite(p) || p <= 0) ctx.addIssue({ code: "custom", path: ["lines", i], message: "line" });
    });
  });

type Values = z.infer<typeof schema>;

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const addDays = (ymd: string, days: number) => {
  const d = new Date(`${ymd}T09:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString();
};

export function InvoiceEditor() {
  const t = useTranslations("invoices.editor");
  const tp = useTranslations("invoices.preview");
  const router = useRouter();
  const { mode } = useMode();
  const qc = useQueryClient();
  const [step, setStep] = React.useState<1 | 2>(1);
  const [tab, setTab] = React.useState<"invoice" | "payer" | "email">("invoice");
  const [customers, setCustomers] = React.useState<InvoiceCustomer[]>(() => [...INVOICE_CUSTOMERS]);
  const [number] = React.useState(() => nextInvoiceNumber());

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      customerId: "",
      lines: [{ description: "", quantity: 1, unitPrice: "" }],
      vat: true,
      memo: "",
      issueDate: todayISO(),
      terms: "30",
      reminders: true,
      recurring: false,
    },
  });
  const { control, register, handleSubmit, trigger, formState, getValues } = form;
  const { fields, append, remove, update } = useFieldArray({ control, name: "lines" });
  const tProducts = useTranslations("products");
  const { data: taxes } = useQuery({ queryKey: ["settings", "taxes"], queryFn: getTaxes });
  const v = useWatch({ control }) as Values;

  const customer = customers.find((c) => c.id === v.customerId) ?? null;
  const lines: InvoiceLine[] = (v.lines ?? []).map((l) => ({
    description: l.description ?? "",
    quantity: Number(l.quantity) || 0,
    unitPrice: Number.isFinite(toMinor(l.unitPrice ?? "")) ? toMinor(l.unitPrice ?? "") : 0,
  }));
  const vatRate = v.vat ? 20 : 0;
  const sums = totals(lines, vatRate);
  const issueISO = new Date(`${v.issueDate || todayISO()}T09:00:00`).toISOString();
  const dueISO = addDays(v.issueDate || todayISO(), Number(v.terms ?? 30));
  const doc: InvoiceDoc = { number, customer, lines, vatRate, issueDate: issueISO, dueDate: dueISO, memo: v.memo };

  const close = () => router.push("/invoices");
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[role=dialog],[role=menu],[data-radix-popper-content-wrapper]")) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = useMutation({
    mutationFn: ({ values, draft }: { values: Values; draft: boolean }) =>
      createInvoice(mode, {
        customer: customers.find((c) => c.id === values.customerId)!,
        lines: values.lines.map((l) => ({ description: l.description.trim(), quantity: l.quantity, unitPrice: toMinor(l.unitPrice) })),
        vatRate: values.vat ? 20 : 0,
        issueDate: new Date(`${values.issueDate}T09:00:00`).toISOString(),
        dueDate: addDays(values.issueDate, Number(values.terms)),
        recurring: values.recurring,
        reminders: values.reminders,
        memo: values.memo.trim() || undefined,
        draft,
      }),
    onSuccess: (inv, { draft }) => {
      qc.invalidateQueries({ queryKey: ["invoices"] });
      toast.success(draft ? t("drafted", { number: inv.number }) : t("sent", { number: inv.number, email: inv.customer.email }));
      router.push(`/invoices?invoice=${inv.id}`);
    },
  });

  // After a failed "Next", re-check as the user fixes things so stale errors disappear
  const [attempted, setAttempted] = React.useState(false);
  const watched = JSON.stringify([v.customerId, v.lines]);
  React.useEffect(() => {
    if (attempted) void trigger(["customerId", "lines"]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watched, attempted]);

  const next = async () => {
    setAttempted(true);
    if (await trigger(["customerId", "lines"])) setStep(2);
  };

  const lineErrors = formState.errors.lines;

  return (
    <div className="fixed inset-0 z-50 flex bg-bg animate-[fade_0.15s_ease-out]" role="dialog" aria-modal="true" aria-label={t("setup")}>
      {/* Form */}
      <div className="flex min-w-0 flex-1 flex-col lg:max-w-[600px] lg:border-e lg:border-border">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[460px] px-5 py-10 md:py-14">
            <p className="text-[13px] text-fg-subtle">{t("step", { n: step })}</p>
            <h1 className="mt-1 text-[20px] font-medium tracking-[-0.015em]">{step === 1 ? t("setup") : t("terms")}</h1>

            {step === 1 ? (
              <div className="mt-8 flex flex-col gap-6">
                {/* Customer */}
                <div className="flex flex-col gap-1.5">
                  <Label className="text-[13px] font-normal text-fg-muted">{t("customer")}</Label>
                  <Controller
                    control={control}
                    name="customerId"
                    render={({ field }) => (
                      <CustomerPicker
                        customers={customers}
                        value={customer}
                        onChange={(c) => field.onChange(c.id)}
                        onCreate={(c) => {
                          setCustomers((list) => [c, ...list]);
                          INVOICE_CUSTOMERS.unshift(c);
                          field.onChange(c.id);
                        }}
                        invalid={!!formState.errors.customerId}
                      />
                    )}
                  />
                  {formState.errors.customerId && <p className="text-xs text-danger">{t("errCustomer")}</p>}
                </div>

                {/* Items */}
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-[minmax(0,1fr)_60px_132px_28px] gap-2 text-[13px] text-fg-muted">
                    <span>{t("item")}</span>
                    <span>{t("qty")}</span>
                    <span>{t("unitPrice")}</span>
                    <span />
                  </div>
                  {fields.map((f, i) => (
                    <div key={f.id}>
                      <div className="grid grid-cols-[minmax(0,1fr)_60px_132px_28px] items-center gap-2">
                        <Input
                          placeholder={tp("placeholderItem")}
                          aria-invalid={!!lineErrors?.[i]}
                          className="h-10 rounded-lg border-border-strong bg-bg-subtle focus-visible:bg-bg"
                          {...register(`lines.${i}.description`)}
                        />
                        <Input
                          type="number"
                          min={1}
                          inputMode="numeric"
                          className="num h-10 rounded-lg border-border-strong bg-bg-subtle text-end focus-visible:bg-bg"
                          {...register(`lines.${i}.quantity`, { valueAsNumber: true })}
                        />
                        <div className="relative">
                          <Input
                            inputMode="decimal"
                            placeholder="0,00"
                            aria-invalid={!!lineErrors?.[i]}
                            className="num h-10 rounded-lg border-border-strong bg-bg-subtle pe-11 text-end focus-visible:bg-bg"
                            {...register(`lines.${i}.unitPrice`)}
                          />
                          <span className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-[11px] text-fg-subtle">MAD</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => fields.length > 1 && remove(i)}
                          disabled={fields.length === 1}
                          className="grid size-7 place-items-center rounded-md text-fg-subtle hover:bg-bg-hover hover:text-fg disabled:opacity-30"
                          aria-label={t("remove")}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                      {lineErrors?.[i] && <p className="mt-1 text-xs text-danger">{t("errLine")}</p>}
                    </div>
                  ))}
                  <div className="mt-1 flex flex-wrap items-center gap-4">
                    <Button
                      type="button"
                      variant="soft"
                      className="h-7 rounded-md px-2.5"
                      onClick={() => append({ description: "", quantity: 1, unitPrice: "" })}
                    >
                      <Plus />
                      {t("addLine")}
                    </Button>
                    <ProductPicker
                      fixedOnly
                      onPick={(p) => {
                        // Invoice prices are before VAT: take VAT out when catalogue prices include it
                        const rate = taxes?.rates.find((r) => r.id === p.taxRateId)?.percentage ?? 0;
                        const net = taxes?.pricesIncludeTax ? Math.round(((p.amount ?? 0) * 100) / (100 + rate)) : (p.amount ?? 0);
                        const unitPrice = (net / 100).toFixed(2).replace(".", ",");
                        const empty = getValues("lines").findIndex((l) => !l.description.trim() && !l.unitPrice.trim());
                        if (empty >= 0) update(empty, { description: p.name, quantity: 1, unitPrice });
                        else append({ description: p.name, quantity: 1, unitPrice });
                      }}
                      trigger={
                        <Button type="button" variant="ghost" className="h-7 rounded-md px-2.5">
                          <Package />
                          {tProducts("fromCatalogue")}
                        </Button>
                      }
                    />
                    <Controller
                      control={control}
                      name="vat"
                      render={({ field }) => (
                        <label className="flex cursor-pointer items-center gap-2 text-[13px]">
                          <Switch checked={field.value} onCheckedChange={field.onChange} />
                          {t("vat")}
                        </label>
                      )}
                    />
                  </div>
                </div>

                {/* Totals */}
                <div className="flex flex-col gap-1.5 border-t border-border pt-4 text-[13px]">
                  <div className="flex justify-between text-fg-muted">
                    <span>{t("subtotal")}</span>
                    <Money value={sums.subtotal} />
                  </div>
                  {vatRate > 0 && (
                    <div className="flex justify-between text-fg-muted">
                      <span>{t("vatLine", { rate: vatRate })}</span>
                      <Money value={sums.vat} />
                    </div>
                  )}
                  <div className="mt-1 flex justify-between text-[18px]">
                    <span>{t("total")}</span>
                    <Money value={sums.total} />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="memo" className="text-[13px] font-normal text-fg-muted">
                    {t("memo")}
                  </Label>
                  <textarea
                    id="memo"
                    rows={3}
                    placeholder={t("memoPlaceholder")}
                    className="resize-none rounded-lg border border-border-strong bg-bg-subtle px-3 py-2 text-[13px] outline-none placeholder:text-fg-subtle focus:bg-bg"
                    {...register("memo")}
                  />
                </div>
              </div>
            ) : (
              <div className="mt-8 flex flex-col gap-6">
                <div className="grid grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <Label className="text-[13px] font-normal text-fg-muted">{t("number")}</Label>
                    <Input value={number} readOnly className="num h-10 rounded-lg border-border-strong bg-bg-muted text-fg-muted" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="issue" className="text-[13px] font-normal text-fg-muted">
                      {t("invoiceDate")}
                    </Label>
                    <Input id="issue" type="date" className="num h-10 rounded-lg border-border-strong bg-bg-subtle" {...register("issueDate")} />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label className="text-[13px] font-normal text-fg-muted">{t("dueDate")}</Label>
                  <Controller
                    control={control}
                    name="terms"
                    render={({ field }) => (
                      <div role="radiogroup" className="grid grid-cols-4 gap-0.5 rounded-[10px] bg-bg-muted p-0.5">
                        {TERMS.map((d) => (
                          <button
                            key={d}
                            type="button"
                            role="radio"
                            aria-checked={field.value === d}
                            onClick={() => field.onChange(d)}
                            className={cn(
                              "h-8 rounded-lg border text-[13px] transition-colors",
                              field.value === d ? "border-border-strong bg-bg text-fg" : "border-transparent text-fg-muted hover:text-fg",
                            )}
                          >
                            {d === "0" ? t("onReceipt") : t("net", { days: d })}
                          </button>
                        ))}
                      </div>
                    )}
                  />
                  <DueHint iso={dueISO} />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label className="text-[13px] font-normal text-fg-muted">{t("sendTo")}</Label>
                  <div className="flex items-center gap-3 rounded-xl border border-border px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13px]">{customer?.name}</p>
                      <p className="truncate text-[13px] text-fg-subtle">{customer?.email}</p>
                    </div>
                  </div>
                </div>

                <Toggle control={control} name="reminders" title={t("reminders")} hint={t("remindersHint")} />
                <Toggle control={control} name="recurring" title={t("recurring")} hint={t("recurringHint")} />
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-center gap-2 border-t border-border px-5 py-4">
          <Button
            type="button"
            variant="soft"
            className="h-7 rounded-md px-2.5"
            onClick={() => (step === 1 ? close() : setStep(1))}
          >
            <ChevronLeft className="rtl:rotate-180" />
            {step === 1 ? t("close") : t("back")}
          </Button>
          {step === 1 ? (
            <Button type="button" variant="primary" className="h-7 rounded-md px-2.5" onClick={next}>
              {t("next")}
              <ChevronRight className="rtl:rotate-180" />
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="soft"
                className="h-7 rounded-md px-2.5"
                disabled={save.isPending}
                onClick={handleSubmit((values) => save.mutate({ values, draft: true }))}
              >
                {t("saveDraft")}
              </Button>
              <Button
                type="button"
                variant="primary"
                className="h-7 rounded-md px-2.5"
                disabled={save.isPending}
                onClick={handleSubmit((values) => save.mutate({ values, draft: false }))}
              >
                {t("send")}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Preview */}
      <div className="relative hidden min-w-0 flex-1 flex-col bg-panel lg:flex">
        <div className="flex h-16 shrink-0 items-center gap-1 px-8">
          {(["invoice", "payer", "email"] as const).map((k) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={cn(
                "relative h-9 px-3 text-[13px] transition-colors",
                tab === k ? "text-fg after:absolute after:inset-x-3 after:-bottom-px after:h-[2px] after:rounded-full after:bg-accent" : "text-fg-muted hover:text-fg",
              )}
            >
              {tp(k)}
            </button>
          ))}
          <button
            onClick={close}
            className="ms-auto grid size-9 place-items-center rounded-full text-fg-muted hover:bg-bg-hover hover:text-fg"
            aria-label={t("close")}
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-8 pb-10">
          <div className="mx-auto max-w-[640px]">
            {tab === "invoice" && <InvoicePaper doc={doc} />}
            {tab === "payer" && <PayerPreview doc={doc} />}
            {tab === "email" && <EmailPreview doc={doc} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function DueHint({ iso }: { iso: string }) {
  const format = useFormatter();
  return <p className="text-[13px] text-fg-subtle">{format.dateTime(new Date(iso), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>;
}

function Toggle({
  control,
  name,
  title,
  hint,
}: {
  control: ReturnType<typeof useForm<Values>>["control"];
  name: "reminders" | "recurring";
  title: string;
  hint: string;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <label className="flex cursor-pointer items-start gap-4 rounded-xl border border-border p-4">
          <div className="flex-1">
            <p className="text-[13px]">{title}</p>
            <p className="mt-0.5 text-[13px] text-fg-muted">{hint}</p>
          </div>
          <Switch checked={field.value} onCheckedChange={field.onChange} className="mt-0.5" />
        </label>
      )}
    />
  );
}

function CustomerPicker({
  customers,
  value,
  onChange,
  onCreate,
  invalid,
}: {
  customers: InvoiceCustomer[];
  value: InvoiceCustomer | null;
  onChange: (c: InvoiceCustomer) => void;
  onCreate: (c: InvoiceCustomer) => void;
  invalid?: boolean;
}) {
  const t = useTranslations("invoices.editor");
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [draft, setDraft] = React.useState({ name: "", email: "", city: "" });
  const [errors, setErrors] = React.useState<{ name?: boolean; email?: boolean }>({});
  const list = customers.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()) || c.email.includes(q.toLowerCase()));

  const create = () => {
    const e = { name: draft.name.trim().length < 2, email: !/^\S+@\S+\.\S+$/.test(draft.email.trim()) };
    setErrors(e);
    if (e.name || e.email) return;
    onCreate({ id: `icus_${Date.now().toString(36)}`, name: draft.name.trim(), email: draft.email.trim(), city: draft.city.trim() });
    setDraft({ name: "", email: "", city: "" });
    setAdding(false);
    setOpen(false);
  };

  if (value && !open) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-border px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px]">{value.name}</p>
          <p className="truncate text-[13px] text-fg-subtle">{value.email}</p>
        </div>
        <button type="button" className="text-[13px] text-accent hover:underline" onClick={() => setOpen(true)}>
          {t("edit")}
        </button>
      </div>
    );
  }

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setAdding(false);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-invalid={invalid}
          className={cn(
            "flex h-10 w-full items-center justify-between rounded-lg border border-border-strong bg-bg-subtle px-3 text-[13px] text-fg-subtle",
            invalid && "border-danger",
          )}
        >
          {value ? <span className="text-fg">{value.name}</span> : t("selectCustomer")}
          <ChevronDown className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[300px] p-1">
        {adding ? (
          <div className="flex flex-col gap-3 p-3">
            <p className="text-[13px] font-medium">{t("addCustomer")}</p>
            <div className="flex flex-col gap-1">
              <Label className="font-normal text-fg-muted">{t("customerName")}</Label>
              <Input autoFocus value={draft.name} aria-invalid={errors.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              {errors.name && <p className="text-xs text-danger">{t("errName")}</p>}
            </div>
            <div className="flex flex-col gap-1">
              <Label className="font-normal text-fg-muted">{t("customerEmail")}</Label>
              <Input type="email" value={draft.email} aria-invalid={errors.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
              {errors.email && <p className="text-xs text-danger">{t("errEmail")}</p>}
            </div>
            <div className="flex flex-col gap-1">
              <Label className="font-normal text-fg-muted">{t("customerCity")}</Label>
              <Input value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" className="h-8 rounded-full" onClick={() => setAdding(false)}>
                {t("back")}
              </Button>
              <Button type="button" variant="primary" className="h-7 rounded-md px-2.5" onClick={create}>
                {t("addCustomerSave")}
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="relative p-1">
              <Search className="pointer-events-none absolute start-3.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-subtle" />
              <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchCustomer")} className="h-9 ps-8" />
            </div>
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="flex h-9 w-full items-center gap-2 rounded-md px-2.5 text-[13px] text-accent hover:bg-bg-hover"
            >
              <Plus className="size-4" />
              {t("addCustomer")}
            </button>
            <div className="max-h-64 overflow-y-auto">
              {list.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => {
                    onChange(c);
                    setOpen(false);
                    setQ("");
                  }}
                  className="flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-start hover:bg-bg-hover"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[13px]">{c.name}</span>
                    <span className="block truncate text-[12px] text-fg-subtle">{c.email}</span>
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
