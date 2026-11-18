"use client";

import { ArrowLeft, Check, ChevronDown, FlaskConical, Plus, Search, Settings, SquarePen, X } from "@/components/ui/icons";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useTranslations } from "next-intl";
import * as React from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  MenuShortcut,
  Tooltip,
} from "@/components/ui/menu";
import { Kbd, Switch } from "@/components/ui/primitives";
import { ProgressiveBlur } from "@/components/ui/skiper/progressive-blur";
import { ROLL_PARENT, TextRoll } from "@/components/ui/skiper/text-roll";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { listInvoices } from "@/mock/invoices";
import { getBusiness } from "@/mock/settings";
import { isActive, isSettingsPath, MAIN_NAV, type NavItem, PRODUCT_NAV, SETTINGS_GROUPS, settingsItem } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { useMode } from "./providers";
import { getLastAppPath, useShell } from "./shell";

export const LOCALE_NAMES: Record<Locale, string> = { en: "English", fr: "Français", ar: "العربية" };

const WIDTH = "w-[220px]";

const NARROW = "(max-width: 767px)";
function useNarrow() {
  return React.useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(NARROW);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}

export function Sidebar() {
  const { collapsed, mobileNav, setMobileNav } = useShell();
  const pathname = usePathname();
  const narrow = useNarrow();

  // Close the mobile drawer on navigation
  React.useEffect(() => setMobileNav(false), [pathname, setMobileNav]);

  return (
    <>
      {/* Desktop: docked, or fully hidden with a hover-to-peek panel */}
      <aside
        className={cn(
          "sidebar-width hidden shrink-0 flex-col overflow-hidden bg-sidebar md:flex",
          collapsed ? "w-0" : `${WIDTH} border-e border-border`,
        )}
        aria-hidden={collapsed}
      >
        {!collapsed && <SidebarInner />}
      </aside>
      {/* Whenever the sidebar isn't docked (collapsed, or a narrow window), the mouse at the edge brings it in */}
      {(collapsed || narrow) && !mobileNav && <PeekSidebar />}

      {/* Mobile drawer */}
      {mobileNav && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true">
          <button
            aria-label="Close"
            className="absolute inset-0 bg-scrim animate-[fade_0.15s_ease-out]"
            onClick={() => setMobileNav(false)}
          />
          <aside className="absolute inset-y-0 start-0 flex w-[264px] flex-col border-e border-border bg-sidebar shadow-pop animate-slide-in">
            <SidebarInner mobile />
          </aside>
        </div>
      )}
    </>
  );
}

/** How close to the start edge (px) the mouse has to come to bring the sidebar in. */
const EDGE = 16;

/**
 * Hidden sidebar: moving the mouse to the start edge (left, or right in Arabic) slides it in as a
 * floating panel; it leaves again once the mouse moves away. Mouse only: touch keeps the menu button.
 */
function PeekSidebar() {
  const { commandOpen } = useShell();
  const [open, setOpen] = React.useState(false);
  const showRef = React.useRef<() => void>(() => {});
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const show = () => {
    cancel();
    setOpen(true);
  };
  const hide = () => {
    cancel();
    timer.current = setTimeout(function check() {
      // Keep it open while one of its menus is still open
      if (document.querySelector("[role=menu]")) {
        timer.current = setTimeout(check, 250);
        return;
      }
      setOpen(false);
    }, 280);
  };

  React.useEffect(() => {
    if (commandOpen) {
      cancel();
      setOpen(false);
    }
  }, [commandOpen]);
  React.useEffect(() => cancel, []);
  showRef.current = show;

  React.useEffect(() => {
    // Distance from the start edge: the left edge, or the right edge in right-to-left languages
    const fromEdge = (x: number) => (document.documentElement.dir === "rtl" ? window.innerWidth - x : x);
    const blocked = () => !!document.querySelector("[role=dialog],[role=alertdialog]");
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && fromEdge(e.clientX) <= EDGE && !blocked()) showRef.current();
    };
    // A fast flick past the edge can leave the page without a move event close to it
    const onOut = (e: MouseEvent) => {
      if (!e.relatedTarget && fromEdge(e.clientX) <= EDGE * 3 && e.clientY > 0 && e.clientY < window.innerHeight && !blocked())
        showRef.current();
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("mouseout", onOut);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("mouseout", onOut);
    };
  }, []);

  return (
    <>
      <aside
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        className={cn(
          "fixed inset-y-2 start-2 z-50 flex w-[236px] flex-col rounded-xl border border-border bg-sidebar shadow-pop",
          "sidebar-peek",
          open
            ? "translate-x-0 opacity-100"
            : "pointer-events-none -translate-x-[calc(100%+16px)] opacity-0 rtl:translate-x-[calc(100%+16px)]",
        )}
      >
        <SidebarInner floating />
      </aside>
    </>
  );
}

/**
 * The sidebar holds two panels: the app navigation and the settings navigation.
 * Entering settings slides the app panel out and the settings panel in (Linear style).
 */
function SidebarInner({ mobile }: { mobile?: boolean; floating?: boolean }) {
  const pathname = usePathname();
  const inSettings = isSettingsPath(pathname);
  return (
    <div className="relative h-full min-h-0 overflow-hidden">
      <Panel shown={!inSettings} from="start">
        <AppNav mobile={mobile} />
      </Panel>
      <Panel shown={inSettings} from="end">
        <SettingsNav mobile={mobile} />
      </Panel>
    </div>
  );
}

function Panel({ shown, from, children }: { shown: boolean; from: "start" | "end"; children: React.ReactNode }) {
  return (
    <div
      inert={!shown}
      aria-hidden={!shown}
      className={cn(
        "sidebar-panel absolute inset-0 flex flex-col",
        shown
          ? "translate-x-0 opacity-100"
          : from === "start"
            ? "pointer-events-none -translate-x-1/4 opacity-0 rtl:translate-x-1/4"
            : "pointer-events-none translate-x-1/4 opacity-0 rtl:-translate-x-1/4",
      )}
    >
      {children}
    </div>
  );
}

function AppNav({ mobile }: { mobile?: boolean }) {
  const t = useTranslations();
  const { setMobileNav } = useShell();
  const [open, setOpen] = React.useState({ products: true });

  return (
    <div className="flex h-full min-h-0 flex-col px-2 pb-3">
      {/* Business */}
      <div className="flex h-12 shrink-0 items-center gap-0.5">
        <BusinessMenu />
        <span className="flex-1" />
        <HeaderIcons />
        {mobile && (
          <button
            onClick={() => setMobileNav(false)}
            className="grid size-8 place-items-center rounded-lg text-fg-subtle hover:bg-sidebar-hover"
            aria-label={t("common.close")}
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      <ModeSwitch />

      <div className="relative mt-4 flex min-h-0 flex-1 flex-col">
        <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overflow-x-hidden pb-6">
          {MAIN_NAV.map((item) => (
            <NavRow key={item.key} item={item} />
          ))}

          <Section label={t("nav.products")} open={open.products} onToggle={() => setOpen((o) => ({ ...o, products: !o.products }))}>
            {PRODUCT_NAV.map((item) => (
              <NavRow key={item.key} item={item} />
            ))}
          </Section>
        </nav>
        <ProgressiveBlur position="bottom" color="var(--sidebar)" className="h-8" />
      </div>

      <div className="flex flex-col gap-0.5 pt-2">
        <NavRow item={{ key: "settings", href: "/settings/general", icon: Settings, go: "s" }} />
      </div>
    </div>
  );
}

/** Settings navigation: back to app, a filter box, then the grouped sections. */
function SettingsNav({ mobile }: { mobile?: boolean }) {
  const t = useTranslations();
  const pathname = usePathname();
  const router = useRouter();
  const { setMobileNav } = useShell();
  const [query, setQuery] = React.useState("");
  const current = settingsItem(pathname).key;
  const inSettings = isSettingsPath(pathname);
  React.useEffect(() => {
    if (!inSettings) setQuery("");
  }, [inSettings]);

  const q = query.trim().toLowerCase();
  const groups = SETTINGS_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((i) => !q || t(`settings.nav.${i.key}`).toLowerCase().includes(q) || t(`settings.keywords.${i.key}`).toLowerCase().includes(q)),
  })).filter((g) => g.items.length);
  const first = groups[0]?.items[0];

  return (
    <div className="flex h-full min-h-0 flex-col px-3 pb-3">
      <div className="flex h-[46px] shrink-0 items-center">
        <button
          onClick={() => {
            router.push(getLastAppPath());
            if (mobile) setMobileNav(false);
          }}
          className="group flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[13px] font-medium text-fg-muted hover:bg-sidebar-hover hover:text-fg"
        >
          <ArrowLeft className="size-3.5 transition-transform duration-200 group-hover:-translate-x-0.5 rtl:rotate-180 rtl:group-hover:translate-x-0.5" />
          {t("settings.back")}
        </button>
        {mobile && (
          <button
            onClick={() => setMobileNav(false)}
            className="ms-auto grid size-8 place-items-center rounded-lg text-fg-subtle hover:bg-sidebar-hover"
            aria-label={t("common.close")}
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-subtle" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && first) {
              router.push(first.href);
              setQuery("");
              (e.currentTarget as HTMLInputElement).blur();
            }
            if (e.key === "Escape") setQuery("");
          }}
          placeholder={t("settings.search")}
          aria-label={t("settings.search")}
          className="h-7 w-full rounded-lg bg-card ps-8 pe-2 text-[13px] text-fg shadow-pill outline-none placeholder:text-fg-subtle focus:shadow-[0_0_0_1px_var(--border-strong),0_0_0_4px_var(--soft)]"
        />
      </div>

      <nav aria-label={t("nav.settings")} className="mt-1 flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden">
        {groups.map((g) => (
          <div key={g.key} className="mt-4 flex flex-col gap-px">
            <span className="mb-0.5 flex h-6 items-center px-2 text-[12px] font-medium text-fg-tertiary">{t(`settings.groups.${g.key}`)}</span>
            {g.items.map((item) => {
              const Icon = item.icon;
              const on = item.key === current;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  onClick={() => {
                    setQuery("");
                    if (mobile) setMobileNav(false);
                  }}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "flex h-7 items-center gap-2 rounded-md px-2 text-[13px] font-medium transition-colors",
                    on ? "bg-sidebar-active text-fg" : "text-fg-muted hover:bg-sidebar-hover hover:text-fg",
                  )}
                >
                  <motion.span {...ROLL_PARENT} className="-mx-2 flex h-full min-w-0 flex-1 items-center gap-2 px-2">
                    <Icon weight={on ? "fill" : "regular"} className={cn("size-[18px] shrink-0", on ? "text-fg" : "text-fg-muted")} />
                    <TextRoll className="min-w-0 flex-1">{t(`settings.nav.${item.key}`)}</TextRoll>
                  </motion.span>
                </Link>
              );
            })}
          </div>
        ))}
        {groups.length === 0 && <p className="mt-6 px-2 text-[12px] text-fg-subtle">{t("settings.noMatch")}</p>}
      </nav>
    </div>
  );
}

/** Mercury-style segmented control: Live / Test. */
function ModeSwitch() {
  const t = useTranslations("mode");
  const { mode, setMode } = useMode();
  return (
    <div role="radiogroup" aria-label={t("mode")} className="grid grid-cols-2 gap-0.5 rounded-lg bg-sidebar-hover p-0.5">
      {(["live", "test"] as const).map((m) => (
        <button
          key={m}
          role="radio"
          aria-checked={mode === m}
          onClick={() => setMode(m)}
          className={cn(
            "flex h-6 items-center justify-center gap-1.5 rounded-md border text-[12px] font-medium transition-colors",
            mode === m ? "border-transparent bg-card text-fg shadow-pill" : "border-transparent text-fg-muted hover:text-fg",
          )}
        >
          {m === "test" && <FlaskConical className={cn("size-3.5", mode === m ? "text-accent" : "text-fg-subtle")} />}
          {m === "live" && <span className={cn("size-1.5 rounded-full", mode === m ? "bg-accent" : "bg-fg-subtle/60")} />}
          {t(m)}
        </button>
      ))}
    </div>
  );
}

function Section({
  label,
  open,
  onToggle,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-4 flex flex-col gap-px">
      <button
        onClick={onToggle}
        aria-expanded={open}
        className="mb-0.5 flex h-6 w-fit items-center gap-1 rounded-md px-2 text-[12px] font-medium text-fg-tertiary hover:text-fg"
      >
        {label}
        <ChevronDown className={cn("size-3 transition-transform", !open && "-rotate-90 rtl:rotate-90")} strokeWidth={2.5} />
      </button>
      {open && children}
    </div>
  );
}

const rowBase =
  "group flex h-8 w-full items-center gap-2 rounded-lg px-2 text-[14px] font-normal text-fg-muted outline-none transition-colors hover:bg-sidebar-hover hover:text-fg focus-visible:bg-sidebar-hover";

function NavRow({ item }: { item: NavItem }) {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const on = isActive(pathname, item.href);
  const Icon = item.icon;
  const badge = useNavBadge(item.key);
  return (
    <Link href={item.href} aria-current={on ? "page" : undefined} className={cn(rowBase, on && "bg-sidebar-active text-fg hover:bg-sidebar-active")}>
      {/* The whole row drives the label's text roll (Skiper UI · skiper58) */}
      <motion.span {...ROLL_PARENT} className="-mx-2 flex h-full min-w-0 flex-1 items-center gap-2 px-2">
        <Icon weight="regular" className="size-4 shrink-0 text-fg-tertiary" />
        <TextRoll className="min-w-0 flex-1">{t(item.key)}</TextRoll>
        {badge}
        {item.go && !badge && (
          <span dir="ltr" className="hidden gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 lg:flex">
            <Kbd>G</Kbd>
            <Kbd>{item.go.toUpperCase()}</Kbd>
          </span>
        )}
      </motion.span>
    </Link>
  );
}

/** Search and quick-create, like Linear's sidebar header. */
function HeaderIcons() {
  const t = useTranslations();
  const { setCommandOpen, setNewLinkOpen } = useShell();
  const btn = "grid size-7 place-items-center rounded-md text-fg-muted hover:bg-sidebar-hover hover:text-fg";
  return (
    <>
      <Tooltip content={t("cmd.searchAnything")} shortcut={<Kbd>⌘K</Kbd>}>
        <button className={btn} onClick={() => setCommandOpen(true)} aria-label={t("cmd.searchAnything")}>
          <Search className="size-[15px]" strokeWidth={1.9} />
        </button>
      </Tooltip>
      <Tooltip content={t("cmd.newLink")} shortcut={<Kbd>C</Kbd>}>
        <button className={btn} onClick={() => setNewLinkOpen(true)} aria-label={t("cmd.newLink")}>
          <SquarePen className="size-[14px]" strokeWidth={1.9} />
        </button>
      </Tooltip>
    </>
  );
}

/** Business menu: switch business, test mode, settings. */
function BusinessMenu() {
  const t = useTranslations();
  const { mode, setMode } = useMode();
  const { data: business } = useQuery({ queryKey: ["settings", "business"], queryFn: getBusiness });
  const name = business?.name || t("business.name");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex h-7 min-w-0 items-center gap-2 rounded-md px-1.5 text-[13px] font-semibold text-fg-secondary outline-none hover:bg-sidebar-hover data-[state=open]:bg-sidebar-hover">
        <span className="truncate">{name}</span>
        <ChevronDown className="size-3 shrink-0 text-fg-muted" strokeWidth={2.4} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>{t("business.switch")}</DropdownMenuLabel>
        <DropdownMenuItem>
          <span className="flex-1">{name}</span>
          <Check className="!text-fg" />
        </DropdownMenuItem>
        <DropdownMenuItem disabled>
          <Plus />
          <span className="flex-1">{t("business.create")}</span>
          <MenuShortcut>{t("business.soon")}</MenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            setMode(mode === "test" ? "live" : "test");
          }}
        >
          <FlaskConical />
          <span className="flex-1">{t("mode.label")}</span>
          <Switch checked={mode === "test"} tabIndex={-1} className="pointer-events-none" />
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings/general">
            <Settings />
            <span className="flex-1">{t("nav.settings")}</span>
            <MenuShortcut>G S</MenuShortcut>
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Live counters next to nav items: new test payments, overdue invoices. */
function useNavBadge(key: NavItem["key"]) {
  const { unseen } = useShell();
  const { mode } = useMode();
  const { data: invoices } = useQuery({
    queryKey: ["invoices", mode],
    queryFn: () => listInvoices(mode),
    enabled: key === "invoices",
  });
  if (key === "payments" && unseen > 0) {
    return (
      <span className="num text-[13px] text-fg-tertiary">
        {unseen}
      </span>
    );
  }
  if (key === "invoices") {
    const overdue = invoices?.filter((i) => i.status === "overdue").length ?? 0;
    if (overdue > 0)
      return (
        <span className="num text-[13px] text-fg-tertiary">
          {overdue}
        </span>
      );
  }
  return null;
}
