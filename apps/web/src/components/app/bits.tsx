// Small app-level pieces shared by screens: Money, StatusBadge, CardBrand, PageHeader, EmptyState, CopyButton.
"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Check,
  CircleCheck,
  CircleDashed,
  CircleX,
  Copy,
  RotateCcw,
  ShieldAlert,
} from "@/components/ui/icons";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Mastercard as MastercardLogo, Visa as VisaLogo } from "react-svg-credit-card-payment-icons/icons/logo";
import { getActivation } from "@/mock/onboarding";
import type { CardBrand, PaymentStatus } from "@/mock/types";
import { formatMoney, moneyParts } from "@/lib/money";
import { cn } from "@/lib/utils";
import {
  Illustration,
  type IllustrationName,
} from "@/components/illustrations/scenes";
import { FlaskConical } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { useMode } from "./providers";
import { copyText } from "@/lib/clipboard";
import { AnimatedMoney } from "@/components/ui/skiper/animated-number";

/** Current time, refreshed every `ms` so relative times ("2 min ago") stay true. */
export function useNow(ms = 30000) {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** True for things that happened in the last few seconds: used to flash new rows. */
export const isFresh = (iso: string, now: number = Date.now()) =>
  now - Date.parse(iso) < 20000;

/** Mercury-style amount: cents set smaller and raised, e.g. MAD 12,505⁸⁷. */
export function Money({
  value,
  className,
  muted,
  signed,
  plus,
  animate,
}: {
  value: number;
  className?: string;
  muted?: boolean;
  /** prefix a minus sign (refunds, fees) */
  signed?: boolean;
  /** prefix a plus sign (money in) */
  plus?: boolean;
  /** roll the digits when the value changes */
  animate?: boolean;
  size?: "md" | "lg" | "xl";
}) {
  const locale = useLocale();
  const { main, cents, suffix, currency, currencyFirst, sign } = moneyParts(value, locale);
  // Rolling digits for live figures: Skiper UI · skiper37 (Number Flow)
  if (animate)
    return (
      <bdi
        className={cn("num whitespace-nowrap", muted && "text-fg-muted", className)}
        aria-label={(signed ? "−" : plus ? "+" : "") + formatMoney(value, locale)}
      >
        {signed ? "−" : plus ? "+" : null}
        <AnimatedMoney minor={value} locale={locale} />
      </bdi>
    );
  // Plain in lists ("MAD 1,250.75"); inside a .hero-num figure, currency and cents step back
  const cur = <span className="money-cur">{currency}</span>;
  return (
    <bdi
      className={cn(
        "num whitespace-nowrap",
        muted && "text-fg-muted",
        className,
      )}
      aria-label={(signed ? "−" : plus ? "+" : "") + formatMoney(value, locale)}
    >
      {signed ? "−" : plus ? "+" : null}
      {sign}
      {currencyFirst && cur}
      {main}
      <span className="money-cents">{cents}</span>
      {suffix}
      {!currencyFirst && cur}
    </bdi>
  );
}

export function Avatar({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid size-6 shrink-0 place-items-center rounded-full bg-avatar text-[9px] font-semibold tracking-[0.02em] text-avatar-fg",
        className,
      )}
    >
      {initials}
    </span>
  );
}

const STATUS: Record<
  PaymentStatus,
  { color: string; icon: React.ElementType }
> = {
  succeeded: { color: "text-success", icon: CircleCheck },
  pending: { color: "text-fg-subtle", icon: CircleDashed },
  failed: { color: "text-danger", icon: CircleX },
  refunded: { color: "text-info", icon: RotateCcw },
  disputed: { color: "text-warning", icon: ShieldAlert },
};

/** Linear-style status: a coloured icon and plain text, no filled pill. */
export function StatusBadge({ status }: { status: PaymentStatus }) {
  const t = useTranslations("status");
  const { color, icon: Icon } = STATUS[status];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-fg-secondary">
      <Icon className={cn("size-3.5 shrink-0", color)} strokeWidth={2.2} />
      {t(status)}
    </span>
  );
}

/**
 * Card network badge: the official full-colour logo on a small white card with a hairline,
 * the way checkouts show accepted cards. Logos from react-svg-credit-card-payment-icons (MIT).
 * CMI has no official mark in any icon set, so it gets the same badge with its name.
 */
export function CardBrandMark({
  brand,
  className,
}: {
  brand: CardBrand;
  className?: string;
}) {
  const badge = cn(
    "inline-flex h-5 w-[31px] shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-white align-middle shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)]",
    className,
  );
  if (brand === "visa")
    return (
      <span className={badge} role="img" aria-label="Visa">
        <VisaLogo aria-hidden className="size-full" />
      </span>
    );
  if (brand === "mastercard")
    return (
      <span className={badge} role="img" aria-label="Mastercard">
        <MastercardLogo aria-hidden className="size-full" />
      </span>
    );
  return (
    <span className={badge} role="img" aria-label="CMI">
      <span aria-hidden className="text-[8.5px] font-bold tracking-[0.04em] text-[#1b1b22]">CMI</span>
    </span>
  );
}

/** Page title block (Mercury-style: large light title, actions on the right). The app bar lives in the shell. */
export function PageHeader({
  title,
  actions,
  children,
}: {
  title: React.ReactNode;
  crumbs?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  // Mercury-style: a large, quiet page title with its actions, figures underneath
  return (
    <header className="shrink-0 px-4 pb-5 pt-6 md:px-6 md:pt-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 flex-1 truncate text-[28px] font-[var(--font-weight-display)] leading-9 tracking-[-0.025em] text-fg">
          {title}
        </h1>
        {actions && (
          <div className="flex shrink-0 items-center gap-2">{actions}</div>
        )}
      </div>
      {children && <div className="mt-6">{children}</div>}
    </header>
  );
}

/** Rounded pill used for tabs and quick filters. */
export function Pill({
  active,
  children,
  count,
  ...props
}: React.ComponentProps<"button"> & { active?: boolean; count?: number }) {
  return (
    <button
      {...props}
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors",
        active
          ? "bg-bg-muted font-medium text-fg"
          : "text-fg-muted hover:bg-bg-subtle hover:text-fg",
        props.className,
      )}
    >
      {children}
      {count !== undefined && (
        <span className="num text-xs font-normal text-fg-subtle">{count}</span>
      )}
    </button>
  );
}

export function EmptyState({
  icon: Icon,
  illustration,
  title,
  body,
  action,
  className,
}: {
  icon?: React.ElementType;
  illustration?: IllustrationName;
  title: string;
  body?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center px-6 py-16 text-center",
        className,
      )}
    >
      {illustration ? (
        <Illustration name={illustration} className="mb-5 h-[120px] w-auto" />
      ) : (
        Icon && (
          <div className="mb-3 grid place-items-center text-fg-subtle">
            <Icon className="size-[18px]" />
          </div>
        )
      )}
      <p className="text-[13px] font-medium text-fg">{title}</p>
      {body && (
        <p className="mt-1 max-w-sm text-[13px] text-fg-muted">{body}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function CopyButton({
  value,
  label,
  className,
}: {
  value: string;
  label?: string;
  className?: string;
}) {
  const t = useTranslations("common");
  const [done, setDone] = React.useState(false);
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-xs px-1.5 text-xs text-fg-muted hover:bg-bg-hover hover:text-fg",
        className,
      )}
      onClick={(e) => {
        e.stopPropagation();
        setDone(true);
        void copyText(value);
        setTimeout(() => setDone(false), 1200);
      }}
      aria-label={label ?? t("copy")}
    >
      {done ? (
        <Check className="size-3 text-success" />
      ) : (
        <Copy className="size-3" />
      )}
      {label && <span>{done ? t("copied") : label}</span>}
    </button>
  );
}

/** One click back to sample data from any empty Live screen. */
export function SwitchToTestButton() {
  const t = useTranslations("mode");
  const { setMode } = useMode();
  return (
    <Button
      variant="primary"
      className="h-7 rounded-md px-2.5"
      onClick={() => setMode("test")}
    >
      <FlaskConical />
      {t("viewTest")}
    </Button>
  );
}

/** Slim notice under the app bar while in Live mode: explains why screens are empty. */
export function LiveNotice() {
  const t = useTranslations("mode");
  const { mode, setMode } = useMode();
  const { data: activation } = useQuery({
    queryKey: ["activation"],
    queryFn: getActivation,
    enabled: mode === "live",
  });
  if (mode !== "live") return null;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-bg-subtle px-4 py-2.5 text-[13px] md:px-6">
      <span className="size-1.5 shrink-0 rounded-full bg-accent" />
      <span className="text-fg">{t("liveTitle")}</span>
      <span className="text-fg-muted">
        {activation?.status === "active" ? t("liveBodyActive") : t("liveBody")}
      </span>
      <button
        onClick={() => setMode("test")}
        className="ms-auto inline-flex items-center gap-1.5 font-medium text-accent hover:underline"
      >
        <FlaskConical className="size-3.5" />
        {t("viewTest")}
      </button>
    </div>
  );
}
