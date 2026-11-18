"use client";

// Official Apple Pay and Google Pay buttons, drawn by Apple's and Google's own scripts
// (their brand rules require these exact buttons). If a script can't load, a plain
// stand-in keeps the checkout usable.
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";

const APPLE_SDK = "https://applepay.cdn-apple.com/jsapi/1.latest/apple-pay-sdk.js";
const GOOGLE_SDK = "https://pay.google.com/gp/p/js/pay.js";

declare module "react" {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "apple-pay-button": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        buttonstyle?: "black" | "white" | "white-outline";
        type?: "plain" | "buy" | "pay" | "checkout" | "book" | "donate" | "order" | "subscribe";
        locale?: string;
      };
    }
  }
}

type GooglePayClient = { createButton: (o: Record<string, unknown>) => HTMLElement };
type GoogleWindow = { google?: { payments?: { api?: { PaymentsClient: new (o: { environment: "TEST" | "PRODUCTION" }) => GooglePayClient } } } };

const loads = new Map<string, Promise<void>>();
function loadScript(src: string) {
  let p = loads.get(src);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.crossOrigin = "anonymous";
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`Could not load ${src}`));
      document.head.appendChild(s);
    });
    loads.set(src, p);
  }
  return p;
}

function useScript(src: string) {
  const [status, setStatus] = React.useState<"loading" | "ready" | "error">("loading");
  React.useEffect(() => {
    let alive = true;
    // Don't wait forever on a blocked network
    const timer = setTimeout(() => alive && setStatus((s) => (s === "loading" ? "error" : s)), 6000);
    loadScript(src).then(
      () => alive && setStatus("ready"),
      () => alive && setStatus("error"),
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [src]);
  return status;
}

const APPLE_LOCALES: Record<string, string> = { en: "en-US", fr: "fr-FR", ar: "ar-AE" };

export function ApplePayButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  const locale = useLocale();
  const status = useScript(APPLE_SDK);
  const ref = React.useRef<HTMLElement>(null);
  const [empty, setEmpty] = React.useState(false);
  const ready = !empty && status === "ready" && typeof customElements !== "undefined" && !!customElements.get("apple-pay-button");

  // Apple's script can leave the button blank (e.g. a browser without Apple Pay): fall back then
  React.useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      const el = ref.current;
      // Apple draws into a closed shadow root, so its size is the only reliable signal
      const drawn = !!el && el.getBoundingClientRect().height > 10;
      if (!drawn) setEmpty(true);
    }, 1200);
    return () => clearTimeout(t);
  }, [ready]);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const handler = () => !disabled && onClick();
    el.addEventListener("click", handler);
    return () => el.removeEventListener("click", handler);
  }, [ready, onClick, disabled]);

  if (!ready) return <Fallback kind="apple_pay" onClick={onClick} disabled={disabled} />;
  return (
    <div className={disabled ? "pointer-events-none opacity-40" : undefined}>
      <apple-pay-button
        ref={ref}
        buttonstyle="black"
        type="plain"
        locale={APPLE_LOCALES[locale] ?? "en-US"}
        style={
          {
            display: "block",
            "--apple-pay-button-width": "100%",
            "--apple-pay-button-height": "3rem",
            "--apple-pay-button-border-radius": "0.75rem",
            "--apple-pay-button-padding": "0px",
            "--apple-pay-button-box-sizing": "border-box",
          } as React.CSSProperties
        }
      />
    </div>
  );
}

export function GooglePayButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  const locale = useLocale();
  const status = useScript(GOOGLE_SDK);
  const box = React.useRef<HTMLDivElement>(null);
  const click = React.useRef(onClick);
  click.current = onClick;
  const [drawn, setDrawn] = React.useState(false);

  React.useEffect(() => {
    const api = (window as unknown as GoogleWindow).google?.payments?.api;
    if (status !== "ready" || !api || !box.current) return;
    // TEST environment until the merchant is approved; production uses the merchant ID
    const client = new api.PaymentsClient({ environment: "TEST" });
    const button = client.createButton({
      onClick: () => click.current(),
      buttonColor: "black",
      buttonType: "plain",
      buttonRadius: 12,
      buttonSizeMode: "fill",
      buttonLocale: locale,
      allowedPaymentMethods: [
        { type: "CARD", parameters: { allowedAuthMethods: ["PAN_ONLY", "CRYPTOGRAM_3DS"], allowedCardNetworks: ["VISA", "MASTERCARD"] } },
      ],
    });
    box.current.replaceChildren(button);
    // Only swap the stand-in out once Google's button really has a size
    requestAnimationFrame(() => setDrawn(button.getBoundingClientRect().height > 10));
    const node = box.current;
    return () => node.replaceChildren();
  }, [status, locale]);

  return (
    <div className="relative">
      <div
        ref={box}
        className={drawn ? (disabled ? "pointer-events-none h-12 opacity-40" : "h-12") : "pointer-events-none absolute h-12 w-full opacity-0"}
      />
      {!drawn && <Fallback kind="google_pay" onClick={onClick} disabled={disabled} />}
    </div>
  );
}

/** Shown only while the official script loads, or if it can't. */
function Fallback({ kind, onClick, disabled }: { kind: "apple_pay" | "google_pay"; onClick: () => void; disabled?: boolean }) {
  const t = useTranslations("checkout");
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={t(kind === "apple_pay" ? "payWithApple" : "payWithGoogle")}
      className="flex h-12 w-full items-center justify-center rounded-xl bg-[#000] text-[15px] font-medium text-white transition-[opacity,transform] hover:opacity-90 active:scale-[0.99] disabled:opacity-40"
    >
      {kind === "apple_pay" ? "Apple Pay" : "Google Pay"}
    </button>
  );
}
