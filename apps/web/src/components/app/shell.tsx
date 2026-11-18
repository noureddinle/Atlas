"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { usePathname, useRouter } from "@/i18n/navigation";
import { simulateIncomingPayment } from "@/mock/api";
import { formatMoney } from "@/lib/money";
import { ALL_NAV, isSettingsPath } from "@/lib/nav";
import { isTyping } from "@/lib/utils";
import { ProgressiveBlur } from "@/components/ui/skiper/progressive-blur";
import { ArrowDownLeft } from "@/components/ui/icons";
import type { Product } from "@/mock/products";
import {
  ProductDialog,
  type ProductDialogState,
} from "./products/product-dialog";
import { AskBar, AskProvider, AskWindow } from "./ask/ask-mizan";
import { CommandMenu } from "./command-menu";
import { CreateLinkDialog } from "./create-link-dialog";
import { ActivationDialog } from "../onboarding/activation-flow";
import { QrDialog } from "./qr-dialog";
import { ShareDialog } from "./share-dialog";
import type { PaymentLink } from "@/mock/types";
import { useMode } from "./providers";
import { Sidebar } from "./sidebar";
import { TopBar } from "./topbar";
import { LiveNotice } from "./bits";

interface ShellState {
  commandOpen: boolean;
  setCommandOpen: (o: boolean) => void;
  mobileNav: boolean;
  setMobileNav: (o: boolean) => void;
  collapsed: boolean;
  toggleCollapsed: () => void;
  newLinkOpen: boolean;
  setNewLinkOpen: (o: boolean) => void;
  /** product to prefill the "New payment link" dialog with */
  linkProductId: string | null;
  openLinkFor: (productId: string) => void;
  /** create or edit a product in a dialog; onCreated gets the new product (e.g. to select it) */
  openProduct: (opts?: {
    editId?: string;
    onCreated?: (p: Product) => void;
  }) => void;
  /** share dialog and QR code for a payment link */
  openShare: (link: PaymentLink) => void;
  openQr: (link: PaymentLink) => void;
  /** test mode: simulated payments keep arriving */
  streaming: boolean;
  setStreaming: (on: boolean) => void;
  /** new payments since the Payments page was last opened */
  unseen: number;
}

const ShellContext = React.createContext<ShellState | null>(null);
export const useShell = () => {
  const ctx = React.useContext(ShellContext);
  if (!ctx) throw new Error("useShell outside Shell");
  return ctx;
};

/** Where "Back to app" returns to: the last page visited outside settings. */
let lastAppPath = "/";
export const getLastAppPath = () => lastAppPath;

export function Shell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [commandOpen, setCommandOpen] = React.useState(false);
  const [mobileNav, setMobileNav] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);
  const [newLinkOpen, setNewLinkOpenState] = React.useState(false);
  const [linkProductId, setLinkProductId] = React.useState<string | null>(null);
  const setNewLinkOpen = React.useCallback((o: boolean) => {
    setNewLinkOpenState(o);
    if (!o) setLinkProductId(null);
  }, []);
  const openLinkFor = React.useCallback((productId: string) => {
    setLinkProductId(productId);
    setNewLinkOpenState(true);
  }, []);
  const [productDialog, setProductDialog] = React.useState<ProductDialogState>({
    open: false,
  });
  const openProduct = React.useCallback(
    (opts?: { editId?: string; onCreated?: (p: Product) => void }) =>
      setProductDialog({ open: true, ...opts }),
    [],
  );
  const [shareFor, setShareFor] = React.useState<PaymentLink | null>(null);
  const [qrFor, setQrFor] = React.useState<PaymentLink | null>(null);
  const openShare = React.useCallback((l: PaymentLink) => setShareFor(l), []);
  const openQr = React.useCallback((l: PaymentLink) => setQrFor(l), []);
  const [streaming, setStreaming] = React.useState(true);
  const pathname = usePathname();
  React.useEffect(() => {
    if (!isSettingsPath(pathname)) lastAppPath = pathname;
  }, [pathname]);
  const unseen = useLiveStream(streaming, pathname);

  React.useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("mizan-sidebar") === "collapsed");
    } catch {}
  }, []);

  const toggleCollapsed = React.useCallback(() => {
    setCollapsed((c) => {
      try {
        localStorage.setItem("mizan-sidebar", c ? "open" : "collapsed");
      } catch {}
      return !c;
    });
  }, []);

  // Global shortcuts: ⌘K command menu, [ sidebar, G then a letter to jump, C to create a link.
  React.useEffect(() => {
    let gAt = 0;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((o) => !o);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e)) return;
      if (
        document.querySelector("[role=dialog],[role=alertdialog],[role=menu]")
      )
        return;
      const k = e.key.toLowerCase();
      if (k === "[") {
        toggleCollapsed();
        return;
      }
      if (k === "g") {
        gAt = Date.now();
        return;
      }
      if (Date.now() - gAt < 1200) {
        gAt = 0;
        const target = ALL_NAV.find((n) => n.go === k);
        if (target) {
          e.preventDefault();
          router.push(target.href);
        }
        return;
      }
      if (k === "c") {
        e.preventDefault();
        setNewLinkOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, toggleCollapsed]);

  const value = React.useMemo(
    () => ({
      commandOpen,
      setCommandOpen,
      mobileNav,
      setMobileNav,
      collapsed,
      toggleCollapsed,
      newLinkOpen,
      setNewLinkOpen,
      linkProductId,
      openLinkFor,
      openProduct,
      openShare,
      openQr,
      streaming,
      setStreaming,
      unseen,
    }),
    [
      commandOpen,
      mobileNav,
      collapsed,
      toggleCollapsed,
      newLinkOpen,
      setNewLinkOpen,
      linkProductId,
      openLinkFor,
      openProduct,
      openShare,
      openQr,
      streaming,
      unseen,
    ],
  );

  return (
    <ShellContext.Provider value={value}>
      <AskProvider>
        <div className="flex h-dvh overflow-hidden bg-bg md:bg-sidebar">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-page">
              <TopBar />
              <LiveNotice />
              <div className="relative flex min-h-0 flex-1 flex-col">
                <div
                  key={pathname}
                  className="page-enter flex min-h-0 flex-1 flex-col"
                >
                  {children}
                </div>
                {/* Content softens as it scrolls under the top bar (Skiper UI · skiper41) */}
                <ProgressiveBlur position="top" className="h-5" blur="2px" />
              </div>
              <AskWindow />
            </main>
            {/* Keep the chat available without adding an inset frame around the page. */}
            <footer className="flex h-10 shrink-0 items-center justify-end border-t border-border bg-page px-3">
              <AskBar />
            </footer>
          </div>
        </div>
      </AskProvider>
      <CommandMenu />
      <CreateLinkDialog />
      <React.Suspense fallback={null}>
        <ActivationDialog />
      </React.Suspense>
      <ShareDialog
        link={shareFor}
        onOpenChange={(o) => !o && setShareFor(null)}
        onShowQr={(l) => {
          setShareFor(null);
          setQrFor(l);
        }}
      />
      <QrDialog link={qrFor} onOpenChange={(o) => !o && setQrFor(null)} />
      <ProductDialog
        state={productDialog}
        onOpenChange={(o) =>
          setProductDialog((s) => (o ? { ...s, open: true } : { open: false }))
        }
        onCreateLink={openLinkFor}
      />
    </ShellContext.Provider>
  );
}

/**
 * Test mode only: a simulated payment arrives every 8–16 s. Queries are refreshed so every
 * screen updates, a quiet toast announces it, and the Payments item counts what you haven't seen.
 */
function useLiveStream(enabled: boolean, pathname: string) {
  const { mode } = useMode();
  const qc = useQueryClient();
  const t = useTranslations("live");
  const locale = useLocale();
  const router = useRouter();
  const [unseen, setUnseen] = React.useState(0);
  const onPayments = pathname.startsWith("/payments");

  React.useEffect(() => {
    if (onPayments) setUnseen(0);
  }, [onPayments]);

  const onPaymentsRef = React.useRef(onPayments);
  onPaymentsRef.current = onPayments;

  React.useEffect(() => {
    if (mode !== "test" || !enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    let alive = true;
    const schedule = () => {
      timer = setTimeout(
        async () => {
          if (!alive) return;
          if (document.hidden) return schedule();
          const p = await simulateIncomingPayment();
          if (!alive) return;
          for (const key of [
            "payments",
            "overview",
            "links",
            "search",
            "transactions",
            "balances",
            "products",
            "product-insights",
          ])
            qc.invalidateQueries({ queryKey: [key] });
          if (!onPaymentsRef.current) setUnseen((n) => n + 1);
          const prefs = qc.getQueryData<{ inApp?: boolean }>([
            "settings",
            "notifications",
          ]);
          if (p.status !== "failed" && prefs?.inApp !== false) {
            toast(t("toast", { amount: formatMoney(p.amount, locale) }), {
              description: `${p.customer.name} · ${p.description}`,
              icon: (
                <ArrowDownLeft
                  weight="bold"
                  className="size-[18px] text-success"
                />
              ),
              action: {
                label: t("view"),
                onClick: () => router.push(`/payments?payment=${p.id}`),
              },
              duration: 4000,
            });
          }
          schedule();
        },
        8000 + Math.random() * 8000,
      );
    };
    schedule();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [mode, enabled, qc, t, locale, router]);

  return unseen;
}
