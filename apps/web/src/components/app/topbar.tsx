"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, LogOut, Menu, PanelLeft, Search, Settings } from "@/components/ui/icons";
import { useLocale, useTranslations } from "next-intl";
import { useThemeTransition, type ThemeChoice } from "@/components/ui/skiper/theme-toggle";
import * as React from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  Tooltip,
} from "@/components/ui/menu";
import { Kbd } from "@/components/ui/primitives";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { signOut } from "@/mock/auth";
import { getProfile } from "@/mock/settings";
import { pageTrail } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { Avatar } from "./bits";
import { useMode } from "./providers";
import { useShell } from "./shell";
import { LOCALE_NAMES } from "./sidebar";

/** Mercury-style toolbar: quiet search and compact, unfilled utility actions. */
export function TopBar() {
  const t = useTranslations();
  const pathname = usePathname();
  const {
    setMobileNav,
    collapsed,
    toggleCollapsed,
    setNewLinkOpen,
    streaming,
    setStreaming,
    setCommandOpen,
  } = useShell();
  const { mode } = useMode();
  const trail = pageTrail(pathname);

  const iconBtn =
    "grid size-9 shrink-0 place-items-center rounded-full text-fg-muted hover:bg-soft hover:text-fg";

  return (
    <div className="flex h-12 shrink-0 items-center gap-1.5 bg-page px-3 md:px-4">
      <button
        className={cn(iconBtn, "md:hidden")}
        onClick={() => setMobileNav(true)}
        aria-label={t("nav.menu")}
      >
        <Menu className="size-4" />
      </button>
      <Tooltip
        content={collapsed ? t("nav.expand") : t("nav.collapse")}
        shortcut={<Kbd>[</Kbd>}
      >
        <button
          className={cn(iconBtn, "hidden md:grid")}
          onClick={toggleCollapsed}
          aria-label={collapsed ? t("nav.expand") : t("nav.collapse")}
        >
          <PanelLeft className="size-4 rtl:-scale-x-100" strokeWidth={1.8} />
        </button>
      </Tooltip>

      {/* Search, Mercury style: a quiet field rather than a breadcrumb */}
      <button
        type="button"
        onClick={() => setCommandOpen(true)}
        className="group inline-flex h-9 min-w-0 items-center gap-2.5 rounded-full px-3 text-[14px] text-fg-muted transition-colors hover:bg-soft hover:text-fg-secondary"
      >
        <Search className="size-4 shrink-0" strokeWidth={1.8} />
        <span className="truncate">{t("nav.searchAnything")}</span>
        <Kbd className="hidden opacity-0 transition-opacity group-hover:opacity-100 sm:inline-flex">⌘K</Kbd>
      </button>
      <h1 className="sr-only">{t(trail.label)}</h1>

      <div className="ms-auto flex items-center gap-1">
        {mode === "test" && (
          <Tooltip content={streaming ? t("live.on") : t("live.off")}>
            <button
              onClick={() => setStreaming(!streaming)}
              aria-pressed={streaming}
              className="hidden h-8 items-center gap-1.5 rounded-full px-3 text-[13px] text-fg-secondary transition-colors hover:bg-soft sm:inline-flex"
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  streaming ? "live-dot bg-accent" : "bg-fg-subtle",
                )}
              />
              {t("live.label")}
              {!streaming && (
                <span className="text-fg-subtle">· {t("live.paused")}</span>
              )}
            </button>
          </Tooltip>
        )}
        <Tooltip content={t("cmd.newLink")} shortcut={<Kbd>C</Kbd>}>
          <button
            onClick={() => setNewLinkOpen(true)}
            className="inline-flex h-9 items-center gap-2 rounded-full px-3 text-[14px] text-fg-secondary transition-colors hover:bg-soft hover:text-fg"
          >
            <ArrowLeftRight className="size-4" strokeWidth={1.8} />
            <span className="hidden lg:inline">{t("cmd.requestMoney")}</span>
          </button>
        </Tooltip>
        <AccountMenu />
      </div>
    </div>
  );
}

function AccountMenu() {
  const t = useTranslations("user");
  const qc = useQueryClient();
  const { data: profile } = useQuery({
    queryKey: ["settings", "profile"],
    queryFn: getProfile,
  });
  const name = profile?.name ?? t("name");
  const { theme, change } = useThemeTransition();
  const avatarRef = React.useRef<HTMLButtonElement>(null);
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        ref={avatarRef}
        aria-label={name}
        className="ms-1 rounded-full outline-none ring-offset-2 ring-offset-bg focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Avatar name={name} className="size-8 text-[11px]" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="flex flex-col gap-0.5 py-2 text-[13px] font-normal text-fg">
          {name}
          <span className="text-xs text-fg-subtle">{t("role")}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings/profile">
            <Settings />
            {t("settings")}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t("theme")}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={theme} onValueChange={(v) => change(v as ThemeChoice, avatarRef.current)}>
              <DropdownMenuRadioItem value="light">
                {t("light")}
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark">
                {t("dark")}
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="system">
                {t("system")}
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t("language")}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup
              value={locale}
              onValueChange={(l) =>
                router.replace(pathname, { locale: l as Locale })
              }
            >
              {routing.locales.map((l) => (
                <DropdownMenuRadioItem key={l} value={l}>
                  {LOCALE_NAMES[l]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={() => {
            void signOut().then(() => {
              qc.clear();
              router.push("/login");
            });
          }}
        >
          <LogOut />
          {t("signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
