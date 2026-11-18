"use client";

// Share a payment link: copy it, send it through the apps customers use, or show its QR code.
// Brand marks come from Simple Icons (official logos, CC0); we never redraw them.
import {
  Check,
  Copy,
  Ellipsis,
  Mail,
  MessageSquareText,
  QrCode,
} from "@/components/ui/icons";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import {
  siFacebook,
  siMessenger,
  siTelegram,
  siWhatsapp,
  siX,
  type SimpleIcon,
} from "simple-icons";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { copyText } from "@/lib/clipboard";
import type { PaymentLink } from "@/mock/types";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { linkUrl } from "./create-link-dialog";
import { useMode } from "./providers";

const enc = encodeURIComponent;

type Target = {
  key: string;
  label: string;
  href?: string;
  onClick?: () => void;
  /** opens a new tab (web share pages) rather than an app handler (mailto:, sms:) */
  external?: boolean;
} & (
  | { brand: SimpleIcon; icon?: never }
  | { icon: React.ElementType; brand?: never }
);

function BrandGlyph({ icon }: { icon: SimpleIcon }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className="size-[22px]"
      fill="currentColor"
    >
      <path d={icon.path} />
    </svg>
  );
}

const useTouch = () => {
  const [touch, setTouch] = React.useState(false);
  React.useEffect(
    () => setTouch(window.matchMedia?.("(pointer: coarse)").matches ?? false),
    [],
  );
  return touch;
};

export function ShareDialog({
  link,
  onOpenChange,
  onShowQr,
}: {
  link: PaymentLink | null;
  onOpenChange: (open: boolean) => void;
  onShowQr: (link: PaymentLink) => void;
}) {
  const t = useTranslations("links.share");
  const locale = useLocale();
  const { mode } = useMode();
  const touch = useTouch();
  const [copied, setCopied] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [canNativeShare, setCanNativeShare] = React.useState(false);

  // Keep the last link while the dialog animates out
  const [shown, setShown] = React.useState<PaymentLink | null>(link);
  React.useEffect(() => {
    if (link) setShown(link);
  }, [link]);

  const url = shown ? `https://${linkUrl(shown.slug, mode)}` : "";
  const messageFor = React.useCallback(
    (l: PaymentLink) =>
      l.amount == null ? t("message", { title: l.title }) : t("messageAmount", { title: l.title, amount: formatMoney(l.amount, locale) }),
    [t, locale],
  );
  const defaultMessage = shown ? messageFor(shown) : "";

  React.useEffect(() => {
    if (!link) return;
    setMessage(messageFor(link));
    setCopied(false);
    setCanNativeShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, [link, messageFor]);

  const text = message.trim();
  const withUrl = text ? `${text}\n${url}` : url;

  const copy = async () => {
    if (await copyText(url)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  const targets: Target[] = [
    {
      key: "whatsapp",
      label: "WhatsApp",
      brand: siWhatsapp,
      href: `https://wa.me/?text=${enc(withUrl)}`,
      external: true,
    },
    // Messenger can only be opened from a phone with the app installed
    ...(touch
      ? [
          {
            key: "messenger",
            label: "Messenger",
            brand: siMessenger,
            href: `fb-messenger://share/?link=${enc(url)}`,
          } as Target,
        ]
      : []),
    {
      key: "telegram",
      label: "Telegram",
      brand: siTelegram,
      href: `https://t.me/share/url?url=${enc(url)}&text=${enc(text)}`,
      external: true,
    },
    {
      key: "facebook",
      label: "Facebook",
      brand: siFacebook,
      href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`,
      external: true,
    },
    {
      key: "x",
      label: "X",
      brand: siX,
      href: `https://x.com/intent/tweet?text=${enc(text)}&url=${enc(url)}`,
      external: true,
    },
    {
      key: "sms",
      label: t("sms"),
      icon: MessageSquareText,
      href: `sms:?&body=${enc(withUrl)}`,
    },
    {
      key: "email",
      label: t("email"),
      icon: Mail,
      href: `mailto:?subject=${enc(shown?.title ?? "")}&body=${enc(text ? `${text}\n\n${url}` : url)}`,
    },
    {
      key: "qr",
      label: t("qr"),
      icon: QrCode,
      onClick: () => shown && onShowQr(shown),
    },
    ...(canNativeShare
      ? [
          {
            key: "more",
            label: t("more"),
            icon: Ellipsis,
            onClick: () => {
              navigator
                .share({ title: shown?.title, text: text || undefined, url })
                .catch(() => {});
            },
          } as Target,
        ]
      : []),
  ];

  return (
    <Dialog open={!!link} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[440px]">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription className="truncate">
            {shown?.title}
            {shown &&
              ` · ${shown.amount == null ? t("anyAmount") : formatMoney(shown.amount, locale)}`}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-6">
          {/* The link itself */}
          <div className="flex items-center gap-2 rounded-lg border border-border-input bg-bg-subtle p-1 ps-3">
            <span
              dir="ltr"
              className="min-w-0 flex-1 truncate text-start font-mono text-[12px] text-fg-secondary"
            >
              {shown ? linkUrl(shown.slug, mode) : ""}
            </span>
            <button
              type="button"
              onClick={copy}
              className={cn(
                "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium transition-colors hover:bg-soft",
                copied && "text-success",
              )}
            >
              {copied ? (
                <Check className="size-3.5" />
              ) : (
                <Copy className="size-3.5" />
              )}
              {copied ? t("copied") : t("copy")}
            </button>
          </div>

          {/* Where to send it */}
          <ul className="grid grid-cols-4 gap-x-2 gap-y-4">
            {targets.map((target) => {
              const content = (
                <>
                  <span
                    className={cn(
                      "grid size-12 place-items-center rounded-full transition-transform duration-150 group-hover:scale-[1.06] group-active:scale-95",
                      target.brand ? "text-white" : "bg-bg-muted text-fg",
                    )}
                    style={
                      target.brand
                        ? { background: `#${target.brand.hex}` }
                        : undefined
                    }
                  >
                    {target.brand ? (
                      <BrandGlyph icon={target.brand} />
                    ) : (
                      target.icon && <target.icon className="size-5" />
                    )}
                  </span>
                  <span className="max-w-full truncate text-[12px] text-fg-secondary group-hover:text-fg">
                    {target.label}
                  </span>
                </>
              );
              const cls =
                "group flex w-full flex-col items-center gap-2 rounded-lg py-1 outline-none focus-visible:shadow-[0_0_0_2px_var(--border-strong)]";
              return (
                <li key={target.key} className="flex justify-center">
                  {target.href ? (
                    <a
                      href={target.href}
                      className={cls}
                      {...(target.external
                        ? { target: "_blank", rel: "noopener noreferrer" }
                        : {})}
                    >
                      {content}
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={target.onClick}
                      className={cls}
                    >
                      {content}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          {/* What the customer reads */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="share-message"
                className="text-[13px] font-medium"
              >
                {t("messageLabel")}
              </label>
              {message !== defaultMessage && (
                <button
                  type="button"
                  onClick={() => setMessage(defaultMessage)}
                  className="text-[12px] text-fg-muted hover:text-fg"
                >
                  {t("reset")}
                </button>
              )}
            </div>
            <textarea
              id="share-message"
              dir="auto"
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full resize-none rounded-lg border border-border-input bg-input hover:border-border-input-hover px-3 py-2 text-[13px] leading-relaxed outline-none transition-[border-color,box-shadow] focus-visible:border-border-strong rtl:text-right"
            />
            <p className="text-[12px] text-fg-subtle">{t("messageHint")}</p>
          </div>

          {shown && !shown.reusable && (
            <p className="-mt-2 text-[12px] text-warning">{t("oneTime")}</p>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
