"use client";

// Sign in and sign up, Linear style: one quiet column, email first, then a 6-digit code.
// New accounts add their name and business name. Steps slide and fade into each other and
// the column eases to each step's height.
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ExternalLink, Loader2 } from "@/components/ui/icons";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Form } from "@/components/ui/form";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import {
  CODE_LENGTH,
  completeSignup,
  sendCode,
  verifyCode,
  type VerifyError,
} from "@/mock/auth";
import { EMAIL } from "@/lib/morocco";
import { cn } from "@/lib/utils";
import { Stage } from "../ui/stage";

type Mode = "signin" | "signup";
type Step = "email" | "code" | "profile" | "done";
const ORDER: Step[] = ["email", "code", "profile", "done"];

const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  fr: "Français",
  ar: "العربية",
};

const input =
  "h-11 w-full min-w-0 rounded-lg border border-border-input bg-input hover:border-border-input-hover px-3.5 text-[14px] text-fg outline-none transition-[border-color,box-shadow] placeholder:text-fg-subtle focus-visible:border-focus aria-invalid:border-danger disabled:opacity-60";

export function MizanMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <path
        d="M9 21V11.5l7 6 7-6V21"
        fill="none"
        stroke="#fff"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ── Flow ────────────────────────────────────────────────────────────────────

export function AuthFlow({ mode }: { mode: Mode }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const qc = useQueryClient();
  const [step, setStep] = React.useState<Step>("email");
  const [dir, setDir] = React.useState(1);
  const [email, setEmail] = React.useState("");
  const [sent, setSent] = React.useState<{
    resendAt: number;
    testCode: string;
  } | null>(null);
  const [welcome, setWelcome] = React.useState<{
    isNew: boolean;
    name: string;
  }>({ isNew: false, name: "" });

  const go = (next: Step) => {
    setDir(ORDER.indexOf(next) >= ORDER.indexOf(step) ? 1 : -1);
    setStep(next);
  };

  // Everything the dashboard shows is per account: start fresh after signing in
  const finish = React.useCallback(() => {
    qc.clear();
    router.push("/dashboard");
  }, [qc, router]);

  React.useEffect(() => {
    if (step !== "done") return;
    const id = setTimeout(finish, 1400);
    return () => clearTimeout(id);
  }, [step, finish]);

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-fg">
      <header className="flex h-14 items-center justify-end px-5">
        <LanguageSelect />
      </header>

      <main className="flex flex-1 flex-col items-center px-6 pb-16 pt-[9vh] md:pt-[14vh]">
        <div className="w-full max-w-[340px]">
          <MizanMark className="mx-auto mb-7 size-10" />
          <Stage stepKey={step} dir={dir}>
            {step === "email" && (
              <EmailStep
                mode={mode}
                initial={email}
                onSent={(e, s) => {
                  setEmail(e);
                  setSent(s);
                  go("code");
                }}
              />
            )}
            {step === "code" && sent && (
              <CodeStep
                email={email}
                sent={sent}
                onResent={setSent}
                onBack={() => go("email")}
                onVerified={(isNew) => {
                  if (isNew) go("profile");
                  else {
                    setWelcome({ isNew: false, name: "" });
                    go("done");
                  }
                }}
              />
            )}
            {step === "profile" && (
              <ProfileStep
                email={email}
                onDone={(name) => {
                  setWelcome({ isNew: true, name });
                  go("done");
                }}
              />
            )}
            {step === "done" && (
              <DoneStep
                isNew={welcome.isNew}
                name={welcome.name}
                onSkip={finish}
              />
            )}
          </Stage>
        </div>
      </main>

      <footer className="flex h-16 items-center justify-center px-6 text-[13px] text-fg-muted">
        {(step === "email" || step === "code") && (
          <p>
            {mode === "signin" ? t("noAccount") : t("haveAccount")}{" "}
            <Link
              href={mode === "signin" ? "/signup" : "/login"}
              className="font-medium text-fg hover:underline"
            >
              {mode === "signin" ? t("signUp") : t("logIn")}
            </Link>
          </p>
        )}
      </footer>
    </div>
  );
}

function LanguageSelect() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  return (
    <select
      aria-label={t("language")}
      value={locale}
      onChange={(e) =>
        router.replace(pathname, { locale: e.target.value as Locale })
      }
      className="cursor-pointer rounded-md bg-transparent px-1 py-1 text-[12px] text-fg-muted outline-none transition-colors hover:text-fg"
    >
      {routing.locales.map((l) => (
        <option key={l} value={l}>
          {LOCALE_NAMES[l]}
        </option>
      ))}
    </select>
  );
}

// ── Pieces ──────────────────────────────────────────────────────────────────

function Heading({
  title,
  body,
}: {
  title: React.ReactNode;
  body?: React.ReactNode;
}) {
  return (
    <div className="mb-7 text-center">
      <h1 className="text-[20px] font-medium tracking-[-0.015em]">{title}</h1>
      {body && (
        <p className="mt-2 text-[14px] leading-relaxed text-fg-muted">{body}</p>
      )}
    </div>
  );
}

function Submit({
  busy,
  children,
  disabled,
}: {
  busy: boolean;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="submit"
      disabled={busy || disabled}
      aria-busy={busy || undefined}
      className="relative flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent text-[14px] font-medium text-accent-fg transition-[background-color,transform,opacity] hover:bg-accent-hover active:scale-[0.99] disabled:cursor-default disabled:opacity-60 aria-busy:opacity-100"
    >
      {busy && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

function ErrorText({
  children,
  id,
}: {
  children?: React.ReactNode;
  id?: string;
}) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="auth-in text-[13px] text-danger">
      {children}
    </p>
  );
}

// ── 1. Email ────────────────────────────────────────────────────────────────

function EmailStep({
  mode,
  initial,
  onSent,
}: {
  mode: Mode;
  initial: string;
  onSent: (email: string, sent: { resendAt: number; testCode: string }) => void;
}) {
  const t = useTranslations("auth");
  const [value, setValue] = React.useState(initial);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const submit = async () => {
    const v = value.trim();
    if (!EMAIL.test(v)) {
      setError(t(v ? "errors.email" : "errors.emailRequired"));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const r = await sendCode(v);
      onSent(r.email, { resendAt: r.resendAt, testCode: r.testCode });
    } catch {
      setError(t("errors.network"));
      setBusy(false);
    }
  };

  return (
    <>
      <Heading
        title={mode === "signin" ? t("signinTitle") : t("signupTitle")}
        body={mode === "signup" ? t("signupBody") : undefined}
      />
      <Form
        onSubmit={() => void submit()}
        noValidate
        className="flex flex-col gap-3"
      >
        <label htmlFor="auth-email" className="sr-only">
          {t("email")}
        </label>
        <input
          id="auth-email"
          type="email"
          dir="ltr"
          inputMode="email"
          autoComplete="email"
          autoFocus
          disabled={busy}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError(null);
          }}
          placeholder={t("emailPlaceholder")}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? "auth-email-error" : undefined}
          className={cn(input, "rtl:text-right")}
        />
        <ErrorText id="auth-email-error">{error}</ErrorText>
        <Submit busy={busy}>{t("continue")}</Submit>
      </Form>
      {mode === "signup" && (
        <p className="mt-5 text-center text-[12px] leading-relaxed text-fg-subtle">
          {t("legal")}
        </p>
      )}
    </>
  );
}

// ── 2. Code ─────────────────────────────────────────────────────────────────

const INBOXES: { match: RegExp; name: string; url: string }[] = [
  {
    match: /@(gmail|googlemail)\.com$/,
    name: "Gmail",
    url: "https://mail.google.com/mail/u/0/#search/from%3Amizan",
  },
  {
    match: /@(outlook|hotmail|live|msn)\.[a-z.]+$/,
    name: "Outlook",
    url: "https://outlook.live.com/mail/0/",
  },
  {
    match: /@(yahoo|ymail)\.[a-z.]+$/,
    name: "Yahoo Mail",
    url: "https://mail.yahoo.com/",
  },
];

function CodeStep({
  email,
  sent,
  onResent,
  onBack,
  onVerified,
}: {
  email: string;
  sent: { resendAt: number; testCode: string };
  onResent: (s: { resendAt: number; testCode: string }) => void;
  onBack: () => void;
  onVerified: (isNew: boolean) => void;
}) {
  const t = useTranslations("auth");
  const [code, setCode] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<{
    kind: VerifyError;
    left: number;
  } | null>(null);
  const [shake, setShake] = React.useState(0);
  const [resending, setResending] = React.useState(false);
  const [resentNote, setResentNote] = React.useState(false);
  const [now, setNow] = React.useState(() => Date.now());
  const otp = React.useRef<OtpHandle>(null);

  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const wait = Math.max(0, Math.ceil((sent.resendAt - now) / 1000));
  const inbox = INBOXES.find((i) => i.match.test(email));
  const blocked = error?.kind === "expired" || error?.kind === "tooMany";

  const verify = async (value: string) => {
    if (value.length !== CODE_LENGTH || busy || blocked) return;
    setBusy(true);
    setError(null);
    const r = await verifyCode(email, value);
    if (r.ok) {
      onVerified(r.isNew);
      return;
    }
    setBusy(false);
    setError({ kind: r.error, left: r.attemptsLeft });
    setShake((n) => n + 1);
    setCode("");
    requestAnimationFrame(() => otp.current?.focus());
  };

  const resend = async () => {
    setResending(true);
    const r = await sendCode(email);
    onResent({ resendAt: r.resendAt, testCode: r.testCode });
    setResending(false);
    setError(null);
    setCode("");
    setResentNote(true);
    setTimeout(() => setResentNote(false), 2500);
    otp.current?.focus();
  };

  const errorText =
    error?.kind === "wrong"
      ? t("errors.wrongCode", { count: error.left })
      : error?.kind === "expired"
        ? t("errors.expired")
        : error?.kind === "tooMany"
          ? t("errors.tooMany")
          : null;

  return (
    <>
      <Heading
        title={t("checkTitle")}
        body={t.rich("checkBody", {
          address: email,
          b: (chunks) => (
            <bdi dir="ltr" className="font-medium text-fg">
              {chunks}
            </bdi>
          ),
        })}
      />
      <Form
        onSubmit={() => void verify(code)}
        noValidate
        className="flex flex-col gap-4"
      >
        <div key={shake} className={cn(shake > 0 && "shake")}>
          <Otp
            ref={otp}
            value={code}
            disabled={busy || blocked}
            invalid={!!error}
            onChange={(v) => {
              setCode(v);
              if (error?.kind === "wrong") setError(null);
            }}
            onComplete={(v) => void verify(v)}
          />
        </div>
        <div className="min-h-5 text-center" aria-live="polite">
          {busy ? (
            <p className="auth-in inline-flex items-center gap-2 text-[13px] text-fg-muted">
              <Loader2 className="size-3.5 animate-spin" />
              {t("verifying")}
            </p>
          ) : errorText ? (
            <ErrorText>{errorText}</ErrorText>
          ) : resentNote ? (
            <p className="auth-in inline-flex items-center gap-1.5 text-[13px] text-success">
              <Check className="size-3.5" />
              {t("resent")}
            </p>
          ) : null}
        </div>
        {inbox && (
          <a
            href={inbox.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg text-[14px] font-medium transition-colors hover:bg-soft"
          >
            {t("openInbox", { name: inbox.name })}
            <ExternalLink className="size-3.5 text-fg-muted" />
          </a>
        )}
        {/* Enter submits too (the code also submits itself once complete) */}
        <button type="submit" className="sr-only" tabIndex={-1}>
          {t("verify")}
        </button>
      </Form>

      <div className="mt-6 flex flex-col items-center gap-2 text-[13px]">
        <p className="text-fg-muted">
          {t("noCode")}{" "}
          {wait > 0 && !blocked ? (
            <span className="num text-fg-subtle">
              {t("resendIn", { seconds: wait })}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void resend()}
              disabled={resending}
              className="font-medium text-fg hover:underline disabled:opacity-60"
            >
              {resending ? t("sending") : t("resend")}
            </button>
          )}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-fg-muted transition-colors hover:text-fg"
        >
          <ArrowLeft className="size-3.5 rtl:rotate-180" />
          {t("differentEmail")}
        </button>
      </div>

      <p className="mt-8 text-center text-[12px] text-fg-subtle">
        {t("testCode")}{" "}
        <button
          type="button"
          disabled={busy || blocked}
          onClick={() => {
            setCode(sent.testCode);
            void verify(sent.testCode);
          }}
          className="num font-medium tracking-wider text-fg-muted underline decoration-border-strong underline-offset-4 hover:text-fg"
        >
          {sent.testCode}
        </button>
      </p>
    </>
  );
}

export type OtpHandle = { focus: () => void };

/** Six boxes that behave like one field: type, paste, autofill, backspace and arrows all work. */
export const Otp = React.forwardRef<
  OtpHandle,
  {
    value: string;
    onChange: (v: string) => void;
    onComplete: (v: string) => void;
    disabled?: boolean;
    invalid?: boolean;
  }
>(function Otp({ value, onChange, onComplete, disabled, invalid }, ref) {
  const t = useTranslations("auth");
  const boxes = React.useRef<(HTMLInputElement | null)[]>([]);
  const focusAt = (i: number) => {
    const el = boxes.current[Math.max(0, Math.min(CODE_LENGTH - 1, i))];
    el?.focus();
    el?.select();
  };
  React.useImperativeHandle(
    ref,
    () => ({ focus: () => focusAt(Math.min(value.length, CODE_LENGTH - 1)) }),
    [value.length],
  );
  React.useEffect(() => {
    focusAt(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (next: string, focus: number) => {
    const v = next.replace(/\D/g, "").slice(0, CODE_LENGTH);
    onChange(v);
    focusAt(focus);
    if (v.length === CODE_LENGTH) onComplete(v);
  };

  return (
    <div
      dir="ltr"
      role="group"
      aria-label={t("codeLabel")}
      className="flex items-center justify-center gap-2"
    >
      {Array.from({ length: CODE_LENGTH }, (_, i) => (
        <React.Fragment key={i}>
          {i === CODE_LENGTH / 2 && (
            <span
              aria-hidden
              className="h-px w-2.5 shrink-0 bg-border-strong"
            />
          )}
          <input
            ref={(el) => {
              boxes.current[i] = el;
            }}
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            aria-label={t("digit", { n: i + 1 })}
            disabled={disabled}
            value={value[i] ?? ""}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              const typed = e.target.value.replace(/\D/g, "");
              if (!typed) return;
              // One digit, or several from paste/autofill: fill from this box onwards
              const next = (
                value.slice(0, i) +
                typed +
                value.slice(i + typed.length)
              ).slice(0, CODE_LENGTH);
              set(next, i + typed.length);
            }}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text").replace(/\D/g, "");
              if (!text) return;
              e.preventDefault();
              set(text, text.length);
            }}
            onKeyDown={(e) => {
              if (e.key === "Backspace") {
                e.preventDefault();
                if (value[i]) set(value.slice(0, i) + value.slice(i + 1), i);
                else if (i > 0)
                  set(value.slice(0, i - 1) + value.slice(i), i - 1);
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                focusAt(i - 1);
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                focusAt(i + 1);
              }
            }}
            className={cn(
              "num h-12 w-11 min-w-0 rounded-lg border bg-bg text-center text-[20px] font-medium caret-transparent outline-none transition-[border-color,box-shadow,background-color] disabled:opacity-60",
              "focus:border-fg",
              invalid
                ? "border-danger"
                : value[i]
                  ? "border-border-strong"
                  : "border-border",
            )}
          />
        </React.Fragment>
      ))}
    </div>
  );
});

// ── 3. New account details ──────────────────────────────────────────────────

function ProfileStep({
  email,
  onDone,
}: {
  email: string;
  onDone: (name: string) => void;
}) {
  const t = useTranslations("auth");
  const [name, setName] = React.useState("");
  const [business, setBusiness] = React.useState("");
  const [tried, setTried] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const nameError = tried && !name.trim() ? t("errors.required") : null;
  const businessError = tried && !business.trim() ? t("errors.required") : null;

  const submit = async () => {
    setTried(true);
    if (!name.trim() || !business.trim()) {
      document
        .getElementById(!name.trim() ? "auth-name" : "auth-business")
        ?.focus();
      return;
    }
    setBusy(true);
    await completeSignup(email, { name, business });
    onDone(name.trim().split(/\s+/)[0]);
  };

  return (
    <>
      <Heading title={t("profileTitle")} body={t("profileBody")} />
      <Form
        onSubmit={() => void submit()}
        noValidate
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor="auth-name" className="text-[13px] font-medium">
            {t("name")}
          </label>
          <input
            id="auth-name"
            dir="auto"
            autoComplete="name"
            autoFocus
            disabled={busy}
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={!!nameError || undefined}
            className={cn(input, "rtl:text-right")}
          />
          <ErrorText>{nameError}</ErrorText>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="auth-business" className="text-[13px] font-medium">
            {t("business")}
          </label>
          <input
            id="auth-business"
            dir="auto"
            autoComplete="organization"
            disabled={busy}
            value={business}
            onChange={(e) => setBusiness(e.target.value)}
            aria-invalid={!!businessError || undefined}
            className={cn(input, "rtl:text-right")}
          />
          {businessError ? (
            <ErrorText>{businessError}</ErrorText>
          ) : (
            <p className="text-[12px] text-fg-subtle">{t("businessHint")}</p>
          )}
        </div>
        <div className="mt-2">
          <Submit busy={busy}>{t("create")}</Submit>
        </div>
      </Form>
    </>
  );
}

// ── 4. Done ─────────────────────────────────────────────────────────────────

function DoneStep({
  isNew,
  name,
  onSkip,
}: {
  isNew: boolean;
  name: string;
  onSkip: () => void;
}) {
  const t = useTranslations("auth");
  return (
    <div className="flex flex-col items-center text-center">
      <span className="success-pop grid size-11 place-items-center rounded-full bg-accent text-accent-fg">
        <Check className="size-5" strokeWidth={2.5} />
      </span>
      <h1 className="mt-5 text-[20px] font-medium tracking-[-0.015em]">
        {isNew ? t("doneNew", { name }) : t("doneBack")}
      </h1>
      <p className="mt-2 inline-flex items-center gap-2 text-[14px] text-fg-muted">
        <Loader2 className="size-3.5 animate-spin" />
        {t("redirecting")}
      </p>
      <button
        type="button"
        onClick={onSkip}
        className="mt-6 text-[13px] font-medium text-fg hover:underline"
      >
        {t("goNow")}
      </button>
    </div>
  );
}
