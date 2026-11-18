"use client";

// Hosted checkout: what a customer sees when they open a payment link.
// Order summary on one side, express wallets and the card form on the other.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  CreditCard,
  Loader2,
  Lock,
  Minus,
  Plus,
  Printer,
  ShieldCheck,
  X,
} from "@/components/ui/icons";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { createPortal } from "react-dom";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import {
  getCheckout,
  payCheckout,
  type CheckoutSession,
} from "@/mock/checkout";
import {
  lookupSavedCards,
  markSavedCardUsed,
  maskEmail,
  saveCustomerCard,
  sendSavedCardCode,
  verifySavedCardCode,
  type SavedCard,
} from "@/mock/customers";
import { Checkbox } from "@/components/ui/primitives";
import { Otp, type OtpHandle } from "../auth/auth-flow";
import type { CardBrand, Payment } from "@/mock/types";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { CardBrandMark, Money } from "../app/bits";
import { ProductImage } from "../app/products/product-image";
import { ApplePayButton, GooglePayButton } from "./wallet-buttons";
import {
  detectBrand,
  digits,
  expiryError,
  formatExpiry,
  formatNumber,
  luhn,
  TEST_CARDS,
} from "./card";
import { Form } from "@/components/ui/form";
import { copyText } from "@/lib/clipboard";

const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  fr: "Français",
  ar: "العربية",
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Wallet = "apple_pay" | "google_pay";

export function CheckoutPage() {
  const t = useTranslations("checkout");
  const pathname = usePathname();
  const slug = decodeURIComponent(
    pathname.split("/").filter(Boolean).pop() ?? "",
  );
  const { data: session, isLoading } = useQuery({
    queryKey: ["checkout", slug],
    queryFn: () => getCheckout(slug),
  });
  const [paid, setPaid] = React.useState<{
    payment: Payment;
    email: string;
  } | null>(null);

  if (isLoading) return <Frame>{null}</Frame>;
  if (!session || !session.active) {
    return (
      <Frame>
        <div className="grid min-h-dvh place-items-center px-6 text-center">
          <div className="max-w-sm">
            <div className="mx-auto grid size-12 place-items-center rounded-full border border-border text-fg-muted">
              <AlertCircle className="size-5" />
            </div>
            <h1 className="mt-4 text-[18px] font-medium">
              {session ? t("inactiveTitle") : t("notFoundTitle")}
            </h1>
            <p className="mt-1.5 text-[13px] text-fg-muted">
              {session
                ? t("inactiveBody", { business: session.business.name })
                : t("notFoundBody")}
            </p>
            <BackToDashboard className="mt-6" />
          </div>
        </div>
      </Frame>
    );
  }

  return (
    <Frame>
      <Checkout session={session} paid={paid} onPaid={setPaid} />
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-bg text-fg">{children}</div>;
}

/** The preview runs inside the dashboard, so test mode offers a way back. */
function BackToDashboard({ className }: { className?: string }) {
  const t = useTranslations("checkout");
  return (
    <Link
      href="/payment-links"
      className={cn(
        "inline-flex items-center gap-1.5 text-[12px] text-fg-muted hover:text-fg",
        className,
      )}
    >
      <ArrowLeft className="size-3.5 rtl:rotate-180" />
      {t("backToDashboard")}
    </Link>
  );
}

function Checkout({
  session: s,
  paid,
  onPaid,
}: {
  session: CheckoutSession;
  paid: { payment: Payment; email: string } | null;
  onPaid: (p: { payment: Payment; email: string }) => void;
}) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const [qty, setQty] = React.useState(1);
  const [custom, setCustom] = React.useState("");
  const customAmount =
    Math.round(Number(custom.replace(/\s/g, "").replace(",", ".")) * 100) || 0;
  const total = s.unitAmount != null ? s.unitAmount * qty : customAmount;
  const vat = s.tax
    ? Math.round(total - total / (1 + s.tax.percentage / 100))
    : 0;
  const [summaryOpen, setSummaryOpen] = React.useState(false);

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      {/* Summary */}
      <aside className="relative bg-bg-subtle md:min-h-dvh md:w-1/2 md:border-e md:border-border">
        <div className="mx-auto flex w-full max-w-[460px] flex-col px-6 pb-6 pt-6 md:me-0 md:ms-auto md:min-h-dvh md:px-12 md:pb-10 md:pt-14">
          {/* Back, then the business: nothing else */}
          <div className="flex items-center gap-3">
            <Link
              href="/payment-links"
              aria-label={t("back")}
              className="-ms-1.5 grid size-7 place-items-center rounded-full text-fg-subtle transition-colors hover:bg-bg-hover hover:text-fg"
            >
              <ArrowLeft className="size-4 rtl:rotate-180" />
            </Link>
            <span
              className="grid size-7 shrink-0 place-items-center rounded-full text-[10px] font-semibold text-white"
              style={{ background: s.business.color }}
            >
              {s.business.initials}
            </span>
            <span className="truncate text-[14px] font-medium">
              {s.business.name}
            </span>
          </div>

          {/* Phones: a compact bar that opens the details */}
          <button
            type="button"
            onClick={() => setSummaryOpen((o) => !o)}
            aria-expanded={summaryOpen}
            className="mt-5 flex w-full items-center justify-between gap-3 text-start md:hidden"
          >
            <span className="min-w-0">
              <span
                dir="auto"
                className="block truncate text-start text-[13px] text-fg-muted"
              >
                {s.title}
              </span>
              <span className="block text-[24px] font-medium tracking-[-0.02em]">
                <Money
                  value={total}
                  className={cn(!total && "text-fg-subtle")}
                />
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-[12px] text-fg-muted">
              {t("details")}
              <ChevronDown
                className={cn(
                  "size-3.5 transition-transform",
                  summaryOpen && "rotate-180",
                )}
              />
            </span>
          </button>

          <div
            className={cn(
              "md:mt-12 md:block",
              summaryOpen ? "mt-4 block" : "hidden",
            )}
          >
            <p
              dir="auto"
              className="hidden text-start text-[15px] text-fg-muted md:block"
            >
              {s.title}
            </p>
            <p className="mt-1 hidden text-[40px] font-medium leading-tight tracking-[-0.03em] md:block">
              <Money value={total} className={cn(!total && "text-fg-subtle")} />
            </p>
            {s.tax && total > 0 && (
              <p className="text-[12px] text-fg-subtle md:mt-1">
                {t("vatIncludedAmount", {
                  name: s.tax.name,
                  rate: s.tax.percentage,
                  amount: formatMoney(vat, locale),
                })}
              </p>
            )}

            {s.allowQuantity && !paid && (
              <div className="mt-6 flex items-center gap-3 text-[13px] text-fg-muted">
                {t("quantity")}
                <Quantity value={qty} onChange={setQty} />
                {qty > 1 && s.unitAmount != null && (
                  <span className="text-[12px] text-fg-subtle">
                    {t("each", { price: formatMoney(s.unitAmount, locale) })}
                  </span>
                )}
              </div>
            )}

            {s.unitAmount == null && !paid && (
              <div className="mt-6">
                <label htmlFor="co-amount" className="sr-only">
                  {t("amountLabel")}
                </label>
                <div className="relative">
                  <input
                    id="co-amount"
                    inputMode="decimal"
                    autoComplete="off"
                    value={custom}
                    onChange={(e) =>
                      setCustom(e.target.value.replace(/[^\d.,\s]/g, ""))
                    }
                    placeholder={t("amountLabel")}
                    className="num h-12 w-full rounded-xl border border-border-input bg-input hover:border-border-input-hover ps-4 pe-14 text-[16px] outline-none transition-shadow placeholder:text-fg-subtle focus:border-focus"
                  />
                  <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-[13px] text-fg-muted">
                    MAD
                  </span>
                </div>
              </div>
            )}

            {s.images.length > 0 && (
              <Gallery images={s.images} title={s.title} />
            )}
            {s.description && (
              <p className="mt-6 max-w-[40ch] text-[13px] leading-relaxed text-fg-muted">
                {s.description}
              </p>
            )}
          </div>

          <Footer className="mt-auto hidden pt-10 md:flex" />
        </div>
      </aside>

      {/* Payment */}
      <main className="flex-1 md:min-h-dvh">
        <div className="mx-auto w-full max-w-[460px] px-6 pb-10 pt-8 md:ms-0 md:px-12 md:pt-[124px]">
          {paid ? (
            <Success session={s} payment={paid.payment} email={paid.email} />
          ) : (
            <PayForm session={s} total={total} onPaid={onPaid} />
          )}
          <Footer className="mt-10 flex md:hidden" />
        </div>
      </main>
    </div>
  );
}

function Gallery({ images, title }: { images: string[]; title: string }) {
  const [i, setI] = React.useState(0);
  return (
    <div className="mt-6">
      <ProductImage
        src={images[i]}
        alt={title}
        className="aspect-[4/3] w-full rounded-2xl"
      />
      {images.length > 1 && (
        <div className="mt-2.5 flex gap-2">
          {images.map((src, j) => (
            <button
              key={j}
              type="button"
              onClick={() => setI(j)}
              aria-label={`${j + 1}`}
              className={cn(
                "rounded-lg ring-offset-2 ring-offset-bg-subtle transition-shadow",
                i === j && "ring-2 ring-fg/30",
              )}
            >
              <ProductImage src={src} className="size-12 rounded-lg" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Quantity({
  value,
  onChange,
}: {
  value: number;
  onChange: (n: number) => void;
}) {
  const t = useTranslations("checkout");
  const btn =
    "grid size-7 place-items-center rounded-md text-fg-muted hover:bg-bg-hover hover:text-fg disabled:opacity-30";
  return (
    <span
      className="inline-flex items-center rounded-lg border border-border bg-bg"
      role="group"
      aria-label={t("quantity")}
    >
      <button
        type="button"
        className={btn}
        onClick={() => onChange(value - 1)}
        disabled={value <= 1}
        aria-label={t("less")}
      >
        <Minus className="size-3" />
      </button>
      <span className="num w-6 text-center text-[13px]" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        className={btn}
        onClick={() => onChange(value + 1)}
        disabled={value >= 10}
        aria-label={t("more")}
      >
        <Plus className="size-3" />
      </button>
    </span>
  );
}

function Footer({ className }: { className?: string }) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  return (
    <div
      className={cn(
        "flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-fg-subtle",
        className,
      )}
    >
      <span>{t("terms")}</span>
      <span>{t("privacy")}</span>
      <select
        aria-label={t("language")}
        value={locale}
        onChange={(e) =>
          router.replace(pathname, { locale: e.target.value as Locale })
        }
        className="ms-auto cursor-pointer rounded-md bg-transparent py-1 text-[12px] text-fg-muted outline-none hover:text-fg"
      >
        {routing.locales.map((l) => (
          <option key={l} value={l}>
            {LOCALE_NAMES[l]}
          </option>
        ))}
      </select>
    </div>
  );
}

// ── Payment form ────────────────────────────────────────────────────────────

type Errors = Partial<
  Record<"email" | "number" | "expiry" | "cvc" | "name" | "amount", string>
>;

function PayForm({
  session: s,
  total,
  onPaid,
}: {
  session: CheckoutSession;
  total: number;
  onPaid: (p: { payment: Payment; email: string }) => void;
}) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const qc = useQueryClient();
  const [email, setEmail] = React.useState("");
  const [number, setNumber] = React.useState("");
  const [expiry, setExpiry] = React.useState("");
  const [cvc, setCvc] = React.useState("");
  const [name, setName] = React.useState("");
  const [errors, setErrors] = React.useState<Errors>({});
  const [touched, setTouched] = React.useState<Record<string, boolean>>({});
  const [stage, setStage] = React.useState<"idle" | "processing" | "3ds">(
    "idle",
  );
  const [failure, setFailure] = React.useState<string | null>(null);
  const [wallet, setWallet] = React.useState<Wallet | null>(null);
  const [saveCard, setSaveCard] = React.useState(false);
  const [saved, setSaved] = React.useState<SavedState>(SAVED_IDLE);
  const savedCard =
    saved.step === "ready"
      ? (saved.cards.find((c) => c.id === saved.selected) ?? null)
      : null;
  const openApple = React.useCallback(() => setWallet("apple_pay"), []);
  const openGoogle = React.useCallback(() => setWallet("google_pay"), []);
  const brand = detectBrand(number);
  const brandAllowed = !brand || s.methods.cards.includes(brand);

  // Returning customers: offer their saved card once they confirm a code sent to their email
  const lookup = async (value: string) => {
    const v = value.trim();
    if (
      !s.methods.saveCards ||
      !EMAIL.test(v) ||
      saved.email === v.toLowerCase()
    )
      return;
    setSaved({ ...SAVED_IDLE, email: v.toLowerCase() });
    const count = await lookupSavedCards(v);
    setSaved((x) =>
      x.email === v.toLowerCase()
        ? { ...x, step: count ? "offer" : "none" }
        : x,
    );
  };
  const startSaved = async () => {
    setSaved((x) => ({ ...x, step: "sending", error: null }));
    setTouched((x) => ({ email: x.email }));
    const r = await sendSavedCardCode(email);
    setSaved((x) => ({ ...x, step: "code", testCode: r.testCode }));
  };
  const verifySaved = async (code: string) => {
    setSaved((x) => ({ ...x, step: "verifying", error: null }));
    const r = await verifySavedCardCode(email, code);
    if (r.ok) {
      setSaved((x) => ({
        ...x,
        step: "ready",
        cards: r.cards,
        selected: r.cards[0]?.id ?? null,
      }));
      setTouched({});
    } else {
      setSaved((x) => ({
        ...x,
        step: r.left ? "code" : "offer",
        error: r.left ? "wrong" : "expired",
        left: r.left,
      }));
    }
  };

  const validate = React.useCallback((): Errors => {
    const e: Errors = {};
    if (!total) e.amount = t("errors.amount");
    if (!EMAIL.test(email.trim())) e.email = t("errors.email");
    if (savedCard) return e;
    if (digits(number).length < 13 || !luhn(number))
      e.number = t("errors.number");
    else if (!brandAllowed) e.number = t("errors.brand");
    const ex = expiryError(expiry);
    if (ex)
      e.expiry = ex === "past" ? t("errors.expiryPast") : t("errors.expiry");
    if (!/^\d{3,4}$/.test(cvc)) e.cvc = t("errors.cvc");
    if (name.trim().length < 2) e.name = t("errors.name");
    return e;
  }, [total, email, number, expiry, cvc, name, brandAllowed, savedCard, t]);

  // Show errors for fields the customer has left, and all of them after a submit attempt
  React.useEffect(() => {
    const all = validate();
    setErrors(
      Object.fromEntries(
        Object.entries(all).filter(([k]) => touched[k] || touched._submit),
      ) as Errors,
    );
  }, [validate, touched]);

  const finish = async (opts: {
    wallet?: Wallet;
    declined?: boolean;
    brand: CardBrand;
    last4: string;
    email: string;
    name: string;
  }) => {
    const payment = await payCheckout(s, { amount: total, ...opts });
    qc.invalidateQueries();
    if (payment.status === "failed") {
      setStage("idle");
      setFailure(t("errors.declined"));
      return;
    }
    if (savedCard) await markSavedCardUsed(opts.email, savedCard.id);
    else if (saveCard && !opts.wallet) {
      const [mm, yy] = digits(expiry)
        .match(/^(\d{2})(\d{2})$/)
        ?.slice(1) ?? ["1", "30"];
      await saveCustomerCard(opts.email, {
        brand: opts.brand,
        last4: opts.last4,
        expMonth: Number(mm),
        expYear: 2000 + Number(yy),
        holder: opts.name,
      });
    }
    onPaid({ payment, email: opts.email });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFailure(null);
    setTouched((x) => ({ ...x, _submit: true }));
    const all = validate();
    if (Object.keys(all).length) {
      document.getElementById(`co-${Object.keys(all)[0]}`)?.focus();
      return;
    }
    setStage("processing");
    await sleep(900);
    // Moroccan card payments go through 3-D Secure: the bank asks for a one-time code
    setStage("3ds");
  };

  const busy = stage !== "idle";
  const field =
    "h-11 w-full bg-bg px-3.5 text-[14px] outline-none placeholder:text-fg-subtle disabled:opacity-60 transition-[box-shadow,border-color]";
  const invalid =
    "relative z-10 border-danger! shadow-[0_0_0_3px_var(--danger-soft)]";

  return (
    <div className="rise">
      {(s.methods.applePay || s.methods.googlePay) && (
        <>
          <div className="flex flex-col gap-2.5">
            {s.methods.applePay && (
              <ApplePayButton disabled={busy || !total} onClick={openApple} />
            )}
            {s.methods.googlePay && (
              <GooglePayButton disabled={busy || !total} onClick={openGoogle} />
            )}
          </div>
          <div className="my-6 flex items-center gap-3 text-[12px] text-fg-subtle">
            <span className="h-px flex-1 bg-border" />
            {t("orCard")}
            <span className="h-px flex-1 bg-border" />
          </div>
        </>
      )}

      <Form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <div>
          <label
            htmlFor="co-email"
            className="mb-1.5 block text-[13px] font-medium"
          >
            {t("email")}
          </label>
          <input
            id="co-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            dir="ltr"
            disabled={busy}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (
                saved.email &&
                e.target.value.trim().toLowerCase() !== saved.email
              )
                setSaved(SAVED_IDLE);
            }}
            onBlur={() => {
              setTouched((x) => ({ ...x, email: true }));
              void lookup(email);
            }}
            placeholder="you@example.ma"
            aria-invalid={!!errors.email || undefined}
            className={cn(
              field,
              "rounded-xl border border-border-input focus:border-focus",
              errors.email && invalid,
            )}
          />
          <FieldError msg={errors.email} />
        </div>

        <SavedCardPrompt
          email={email}
          business={s.business.name}
          state={saved}
          onUse={() => void startSaved()}
          onVerify={(code) => void verifySaved(code)}
          onCancel={() =>
            setSaved((x) => ({ ...x, step: "offer", error: null }))
          }
        />

        {saved.step === "code" ||
        saved.step === "verifying" ? null : saved.step === "ready" &&
          savedCard ? (
          <SavedCardPicker
            cards={saved.cards}
            value={savedCard.id}
            onChange={(id) => setSaved((x) => ({ ...x, selected: id }))}
            onNewCard={() => setSaved((x) => ({ ...x, selected: null }))}
            disabled={busy}
          />
        ) : (
          <>
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="co-number" className="text-[13px] font-medium">
                  {t("card")}
                </label>
                <span
                  dir="ltr"
                  aria-label={t("accepted")}
                  className="flex items-center gap-1"
                >
                  <CardBrandMark brand="visa" />
                  <CardBrandMark brand="mastercard" />
                  <CardBrandMark brand="cmi" />
                </span>
              </div>
              {/* Card numbers read left to right in every language */}
              <div
                dir="ltr"
                className="rounded-xl border border-border-input bg-input hover:border-border-input-hover focus-within:border-focus"
              >
                <div className="relative">
                  <input
                    id="co-number"
                    inputMode="numeric"
                    autoComplete="cc-number"
                    dir="ltr"
                    disabled={busy}
                    value={number}
                    onChange={(e) => setNumber(formatNumber(e.target.value))}
                    onBlur={() => setTouched((x) => ({ ...x, number: true }))}
                    placeholder="1234 1234 1234 1234"
                    aria-invalid={!!errors.number || undefined}
                    aria-label={t("cardNumber")}
                    className={cn(
                      field,
                      "num rounded-t-xl border-b border-border pr-12 tracking-wide",
                      errors.number && "text-danger",
                    )}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-fg-subtle">
                    {brand ? (
                      <CardBrandMark brand={brand} />
                    ) : (
                      <CreditCard className="size-4" />
                    )}
                  </span>
                </div>
                <div className="grid grid-cols-2">
                  <input
                    id="co-expiry"
                    inputMode="numeric"
                    autoComplete="cc-exp"
                    dir="ltr"
                    disabled={busy}
                    value={expiry}
                    onChange={(e) =>
                      setExpiry(formatExpiry(e.target.value, expiry))
                    }
                    onBlur={() => setTouched((x) => ({ ...x, expiry: true }))}
                    placeholder={t("expiryPlaceholder")}
                    aria-invalid={!!errors.expiry || undefined}
                    aria-label={t("expiry")}
                    className={cn(
                      field,
                      "num rounded-bl-xl border-r border-border",
                      errors.expiry && "text-danger",
                    )}
                  />
                  <input
                    id="co-cvc"
                    inputMode="numeric"
                    autoComplete="cc-csc"
                    dir="ltr"
                    disabled={busy}
                    value={cvc}
                    onChange={(e) => setCvc(digits(e.target.value).slice(0, 4))}
                    onBlur={() => setTouched((x) => ({ ...x, cvc: true }))}
                    placeholder="CVC"
                    aria-invalid={!!errors.cvc || undefined}
                    aria-label="CVC"
                    className={cn(
                      field,
                      "num rounded-br-xl",
                      errors.cvc && "text-danger",
                    )}
                  />
                </div>
              </div>
              <FieldError msg={errors.number ?? errors.expiry ?? errors.cvc} />
            </div>

            <div>
              <label
                htmlFor="co-name"
                className="mb-1.5 block text-[13px] font-medium"
              >
                {t("name")}
              </label>
              <input
                id="co-name"
                autoComplete="cc-name"
                disabled={busy}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => setTouched((x) => ({ ...x, name: true }))}
                placeholder={t("namePlaceholder")}
                aria-invalid={!!errors.name || undefined}
                className={cn(
                  field,
                  "rounded-xl border border-border-input focus:border-focus",
                  errors.name && invalid,
                )}
              />
              <FieldError msg={errors.name} />
            </div>

            {s.methods.saveCards && (
              <label className="-mt-1 flex cursor-pointer items-start gap-2.5 text-[13px] leading-relaxed text-fg-secondary">
                <Checkbox
                  checked={saveCard}
                  onCheckedChange={(c) => setSaveCard(c === true)}
                  disabled={busy}
                  className="mt-0.5"
                />
                <span>
                  {t("saved.saveThis", { business: s.business.name })}
                </span>
              </label>
            )}
          </>
        )}

        {(failure || errors.amount) && (
          <div
            role="alert"
            className="rise flex items-start gap-2.5 rounded-xl bg-danger-soft px-3.5 py-3 text-[13px] text-danger"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {failure ?? errors.amount}
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="relative mt-1 flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl text-[15px] font-medium text-white shadow-[0_1px_2px_rgb(0_0_0/0.12),inset_0_1px_0_rgb(255_255_255/0.12)] transition-[filter,transform] hover:brightness-110 active:scale-[0.995] disabled:cursor-default disabled:brightness-100"
          style={{ background: s.business.color }}
        >
          {stage === "idle" ? (
            <>
              <Lock className="size-4 opacity-80" />
              {total
                ? t("pay", { amount: formatMoney(total, locale) })
                : t("payNoAmount")}
            </>
          ) : (
            <>
              <Loader2 className="size-4 animate-spin" />
              {t("processing")}
            </>
          )}
        </button>

        <p className="flex items-center justify-center gap-1.5 text-[12px] text-fg-muted">
          <ShieldCheck className="size-3.5" />
          {t("secure3ds")}
        </p>

        {!savedCard && (
          <TestCards
            onPick={(n) => {
              setNumber(n);
              setExpiry("12 / 30");
              setCvc("123");
              setFailure(null);
              setTouched({});
            }}
          />
        )}
      </Form>

      {stage === "3ds" && (
        <ThreeDS
          session={s}
          total={total}
          last4={savedCard?.last4 ?? digits(number).slice(-4)}
          onCancel={() => {
            setStage("idle");
            setFailure(t("errors.cancelled"));
          }}
          onConfirm={async () => {
            await finish(
              savedCard
                ? {
                    brand: savedCard.brand,
                    last4: savedCard.last4,
                    email: email.trim(),
                    name: savedCard.holder,
                  }
                : {
                    brand: brand ?? "cmi",
                    last4: digits(number).slice(-4),
                    email: email.trim(),
                    name: name.trim(),
                    declined: digits(number) === digits(TEST_CARDS.decline),
                  },
            );
          }}
        />
      )}

      {wallet && (
        <WalletSheet
          kind={wallet}
          session={s}
          total={total}
          onCancel={() => setWallet(null)}
          onConfirm={async () => {
            await finish({
              wallet,
              brand: "visa",
              last4: "4242",
              email: email.trim() || "client@example.ma",
              name: name.trim() || t("walletCustomer"),
            });
            setWallet(null);
          }}
        />
      )}
    </div>
  );
}

function FieldError({ msg }: { msg?: string }) {
  return msg ? (
    <p
      role="alert"
      className="mt-1.5 flex items-center gap-1 text-[12px] text-danger"
    >
      <AlertCircle className="size-3.5" />
      {msg}
    </p>
  ) : null;
}

// ── Saved cards (returning customers) ───────────────────────────────────────

type SavedState = {
  email: string;
  step: "idle" | "none" | "offer" | "sending" | "code" | "verifying" | "ready";
  testCode: string;
  cards: SavedCard[];
  selected: string | null;
  error: "wrong" | "expired" | null;
  left: number;
};
const SAVED_IDLE: SavedState = {
  email: "",
  step: "idle",
  testCode: "",
  cards: [],
  selected: null,
  error: null,
  left: 0,
};

function SavedCardPrompt({
  email,
  business,
  state,
  onUse,
  onVerify,
  onCancel,
}: {
  email: string;
  business: string;
  state: SavedState;
  onUse: () => void;
  onVerify: (code: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("checkout.saved");
  const [code, setCode] = React.useState("");
  const otp = React.useRef<OtpHandle>(null);
  const [shake, setShake] = React.useState(0);
  React.useEffect(() => {
    if (state.error === "wrong") {
      setCode("");
      setShake((n) => n + 1);
      requestAnimationFrame(() => otp.current?.focus());
    }
  }, [state.error, state.left]);

  if (state.step === "offer" || state.step === "sending") {
    return (
      <div className="rise -mt-1 flex items-center gap-3 rounded-xl border border-border bg-bg-subtle px-3.5 py-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-bg text-fg-muted shadow-[0_0_0_1px_var(--border)]">
          <CreditCard className="size-4" />
        </span>
        <div className="min-w-0 flex-1 text-[13px]">
          <p className="font-medium">{t("welcome")}</p>
          <p className="text-fg-muted">
            {state.error === "expired"
              ? t("expired")
              : t("offer", { business })}
          </p>
        </div>
        <button
          type="button"
          onClick={onUse}
          disabled={state.step === "sending"}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-bg px-3 text-[13px] font-medium transition-colors hover:bg-bg-hover disabled:opacity-60"
        >
          {state.step === "sending" && (
            <Loader2 className="size-3.5 animate-spin" />
          )}
          {t("use")}
        </button>
      </div>
    );
  }
  if (state.step === "code" || state.step === "verifying") {
    return (
      <div className="rise -mt-1 rounded-xl border border-border bg-bg-subtle px-4 py-4">
        <p className="text-center text-[13px] text-fg-muted">
          {t.rich("codeSent", {
            email: maskEmail(email),
            b: (c) => (
              <bdi dir="ltr" className="font-medium text-fg">
                {c}
              </bdi>
            ),
          })}
        </p>
        <div key={shake} className={cn("mt-3", shake > 0 && "shake")}>
          <Otp
            ref={otp}
            value={code}
            onChange={setCode}
            onComplete={onVerify}
            disabled={state.step === "verifying"}
            invalid={state.error === "wrong"}
          />
        </div>
        <div
          className="mt-2.5 min-h-5 text-center text-[12px]"
          aria-live="polite"
        >
          {state.step === "verifying" ? (
            <span className="inline-flex items-center gap-1.5 text-fg-muted">
              <Loader2 className="size-3 animate-spin" />
              {t("checking")}
            </span>
          ) : state.error === "wrong" ? (
            <span className="text-danger">
              {t("wrong", { count: state.left })}
            </span>
          ) : null}
        </div>
        <div className="mt-1 flex items-center justify-between text-[12px]">
          <button
            type="button"
            onClick={onCancel}
            className="text-fg-muted hover:text-fg"
          >
            {t("newCard")}
          </button>
          <span className="text-fg-subtle">
            {t("testCode")}{" "}
            <button
              type="button"
              onClick={() => {
                setCode(state.testCode);
                onVerify(state.testCode);
              }}
              className="num font-medium text-fg-muted underline decoration-border-strong underline-offset-4 hover:text-fg"
            >
              {state.testCode}
            </button>
          </span>
        </div>
      </div>
    );
  }
  return null;
}

function SavedCardPicker({
  cards,
  value,
  onChange,
  onNewCard,
  disabled,
}: {
  cards: SavedCard[];
  value: string;
  onChange: (id: string) => void;
  onNewCard: () => void;
  disabled?: boolean;
}) {
  const t = useTranslations("checkout.saved");
  return (
    <div className="rise">
      <p className="mb-1.5 text-[13px] font-medium">{t("yourCards")}</p>
      <div
        role="radiogroup"
        aria-label={t("yourCards")}
        className="overflow-hidden rounded-xl border border-border"
      >
        {cards.map((c, i) => {
          const on = c.id === value;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => onChange(c.id)}
              className={cn(
                "flex h-12 w-full items-center gap-3 px-3.5 text-start text-[14px] transition-colors",
                i > 0 && "border-t border-border",
                on ? "bg-bg-subtle" : "hover:bg-bg-subtle/60",
              )}
            >
              <span
                className={cn(
                  "grid size-4 shrink-0 place-items-center rounded-full border",
                  on ? "border-fg" : "border-border-strong",
                )}
              >
                {on && <span className="size-2 rounded-full bg-fg" />}
              </span>
              <CardBrandMark brand={c.brand} />
              <span dir="ltr" className="num flex-1">
                •••• {c.last4}
              </span>
              <span dir="ltr" className="num text-[12px] text-fg-muted">
                {String(c.expMonth).padStart(2, "0")}/
                {String(c.expYear).slice(-2)}
              </span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={onNewCard}
        disabled={disabled}
        className="mt-2 text-[13px] font-medium text-fg-muted hover:text-fg"
      >
        {t("newCard")}
      </button>
    </div>
  );
}

function TestCards({ onPick }: { onPick: (n: string) => void }) {
  const t = useTranslations("checkout");
  const link =
    "underline decoration-border-strong underline-offset-4 hover:text-fg-muted";
  return (
    <p className="text-center text-[12px] text-fg-subtle">
      {t("testCards")}{" "}
      <button
        type="button"
        className={link}
        onClick={() => onPick(TEST_CARDS.success)}
      >
        {t("succeeds")}
      </button>
      {" · "}
      <button
        type="button"
        className={link}
        onClick={() => onPick(TEST_CARDS.decline)}
      >
        {t("declines")}
      </button>
    </p>
  );
}

// ── Wallets ─────────────────────────────────────────────────────────────────
// The buttons are the official ones (wallet-buttons.tsx). In test mode, clicking opens a stand-in
// sheet; in production the click starts an ApplePaySession or Google's loadPaymentData().

function Sheet({
  children,
  onClose,
  label,
}: {
  children: React.ReactNode;
  onClose: () => void;
  label: string;
}) {
  React.useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  // Portal to <body>: animated parents would otherwise trap a fixed overlay inside them
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim p-0 animate-[fade_0.15s_ease-out] sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <div className="w-full max-w-[400px] rounded-t-2xl bg-bg shadow-pop animate-slide-in sm:rounded-2xl">
        {children}
      </div>
    </div>,
    document.body,
  );
}

function WalletSheet({
  kind,
  session: s,
  total,
  onCancel,
  onConfirm,
}: {
  kind: Wallet;
  session: CheckoutSession;
  total: number;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const t = useTranslations("checkout");
  const [busy, setBusy] = React.useState(false);
  const name = kind === "apple_pay" ? "Apple Pay" : "Google Pay";
  return (
    <Sheet onClose={onCancel} label={name}>
      <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
        <span className="text-[14px] font-semibold">{name}</span>
        <button
          onClick={onCancel}
          className="grid size-7 place-items-center rounded-full bg-bg-hover text-fg-muted"
          aria-label={t("cancel")}
        >
          <X className="size-3.5" />
        </button>
      </div>
      <dl className="flex flex-col divide-y divide-border px-5 text-[13px]">
        <div className="flex items-center justify-between py-3">
          <dt className="text-fg-muted">{t("sheetCard")}</dt>
          <dd className="flex items-center gap-2">
            <CardBrandMark brand="visa" /> •••• 4242
          </dd>
        </div>
        <div className="flex items-center justify-between py-3">
          <dt className="text-fg-muted">{t("sheetPayTo")}</dt>
          <dd>{s.business.name}</dd>
        </div>
        <div className="flex items-center justify-between py-3 text-[15px] font-medium">
          <dt>{t("totalDue")}</dt>
          <dd>
            <Money value={total} />
          </dd>
        </div>
      </dl>
      <div className="p-5 pt-2">
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await sleep(1100);
            await onConfirm();
          }}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-black text-[15px] font-medium text-white dark:bg-white dark:text-black"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : null}
          {busy
            ? t("processing")
            : t(kind === "apple_pay" ? "confirmApple" : "confirmGoogle")}
        </button>
        <p className="mt-3 text-center text-[11px] text-fg-subtle">
          {t("walletSimulated")}
        </p>
      </div>
    </Sheet>
  );
}

// ── 3-D Secure ──────────────────────────────────────────────────────────────

function ThreeDS({
  session: s,
  total,
  last4,
  onCancel,
  onConfirm,
}: {
  session: CheckoutSession;
  total: number;
  last4: string;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const t = useTranslations("checkout.threeDS");
  const format = useFormatter();
  const [code, setCode] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return setError(true);
    setBusy(true);
    await sleep(800);
    await onConfirm();
  };
  return (
    <Sheet onClose={busy ? () => {} : onCancel} label={t("title")}>
      <Form onSubmit={submit} className="p-6">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[12px] font-medium text-fg-muted">
            <ShieldCheck className="size-4 text-success" />
            {t("bank")}
          </span>
          <span className="text-[11px] text-fg-subtle">3-D Secure</span>
        </div>
        <h2 className="mt-5 text-[17px] font-medium">{t("title")}</h2>
        <p className="mt-1 text-[13px] text-fg-muted">
          {t("body", { last4: "67" })}
        </p>
        <dl className="mt-5 grid grid-cols-[100px_1fr] gap-y-1.5 rounded-xl bg-bg-subtle px-4 py-3 text-[12px]">
          <dt className="text-fg-muted">{t("merchant")}</dt>
          <dd>{s.business.name}</dd>
          <dt className="text-fg-muted">{t("amount")}</dt>
          <dd>
            <Money value={total} />
          </dd>
          <dt className="text-fg-muted">{t("date")}</dt>
          <dd>
            {format.dateTime(new Date(), {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </dd>
          <dt className="text-fg-muted">{t("card")}</dt>
          <dd dir="ltr" className="text-start">
            •••• {last4}
          </dd>
        </dl>
        <label htmlFor="co-otp" className="mt-5 block text-[13px] font-medium">
          {t("code")}
        </label>
        <input
          id="co-otp"
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          dir="ltr"
          value={code}
          disabled={busy}
          onChange={(e) => {
            setCode(digits(e.target.value).slice(0, 6));
            setError(false);
          }}
          placeholder="••••••"
          className={cn(
            "num mt-1.5 h-12 w-full rounded-xl border border-border-input bg-input hover:border-border-input-hover text-center text-[20px] tracking-[0.5em] outline-none focus:border-focus",
            error && "border-danger",
          )}
        />
        <p
          className={cn(
            "mt-1.5 text-[12px]",
            error ? "text-danger" : "text-fg-subtle",
          )}
        >
          {error ? t("codeError") : t("codeHint")}
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="h-11 rounded-xl border border-border text-[14px] hover:bg-bg-hover"
          >
            {t("cancel")}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="flex h-11 items-center justify-center gap-2 rounded-xl bg-fg text-[14px] font-medium text-bg"
          >
            {busy && <Loader2 className="size-4 animate-spin" />}
            {t("confirm")}
          </button>
        </div>
      </Form>
    </Sheet>
  );
}

// ── Success ─────────────────────────────────────────────────────────────────

function Success({
  session: s,
  payment: p,
  email,
}: {
  session: CheckoutSession;
  payment: Payment;
  email: string;
}) {
  const t = useTranslations("checkout.success");
  const format = useFormatter();
  const [copied, setCopied] = React.useState(false);
  return (
    <div className="rise flex flex-col items-center pt-4 text-center md:items-start md:text-start">
      <span
        className="success-pop grid size-14 place-items-center rounded-full text-white"
        style={{ background: s.business.color }}
      >
        <Check className="size-7" strokeWidth={2.6} />
      </span>
      <h1 className="mt-6 text-[24px] font-medium tracking-[-0.015em]">
        {t("title")}
      </h1>
      <p className="mt-1.5 text-[14px] text-fg-muted">
        {t("body", { business: s.business.name, email })}
      </p>

      <dl className="mt-8 w-full divide-y divide-border rounded-2xl border border-border text-[13px]">
        <Row label={t("amount")}>
          <Money value={p.amount} className="font-medium" />
        </Row>
        <Row label={t("date")}>
          {format.dateTime(new Date(p.createdAt), {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </Row>
        <Row label={t("method")}>
          <span className="flex items-center gap-2">
            {p.wallet
              ? (p.wallet === "apple_pay" ? "Apple Pay" : "Google Pay") + " · "
              : ""}
            <CardBrandMark brand={p.card.brand} />
            <span dir="ltr">•••• {p.card.last4}</span>
          </span>
        </Row>
        <Row label={t("reference")}>
          <button
            type="button"
            onClick={() => {
              void copyText(p.id);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="flex items-center gap-1.5 font-mono text-[12px] text-fg-secondary hover:text-fg"
            dir="ltr"
          >
            {p.id}
            {copied ? (
              <Check className="size-3 text-success" />
            ) : (
              <Copy className="size-3" />
            )}
          </button>
        </Row>
      </dl>

      <div className="mt-6 flex w-full flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={() => window.print()}
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border text-[14px] hover:bg-bg-hover"
        >
          <Printer className="size-4" />
          {t("receipt")}
        </button>
        <Link
          href={`/payments?payment=${p.id}&range=all`}
          className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border text-[14px] text-fg-secondary hover:bg-bg-hover"
        >
          {t("dashboard")}
        </Link>
      </div>
      <p className="mt-6 text-[12px] text-fg-subtle">
        {t("questions", { email: s.business.supportEmail })}
      </p>
    </div>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <dt className="text-fg-muted">{label}</dt>
      <dd className="min-w-0 truncate text-end">{children}</dd>
    </div>
  );
}
