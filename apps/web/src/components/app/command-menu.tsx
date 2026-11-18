"use client";

import { useQuery } from "@tanstack/react-query";
import { Command } from "cmdk";
import { CornerDownLeft, FileText, FlaskConical, Languages, Link2, Moon, Search, Sun, User } from "@/components/ui/icons";
import { useLocale, useTranslations } from "next-intl";
import { useThemeTransition } from "@/components/ui/skiper/theme-toggle";
import { Dialog as DialogPrimitive, VisuallyHidden } from "radix-ui";
import * as React from "react";
import { toast } from "sonner";
import { Kbd } from "@/components/ui/primitives";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { searchAll } from "@/mock/api";
import { ALL_NAV } from "@/lib/nav";
import { Money, StatusBadge } from "./bits";
import { useMode } from "./providers";
import { useShell } from "./shell";
import { LOCALE_NAMES } from "./sidebar";

export function CommandMenu() {
  const t = useTranslations();
  const { commandOpen, setCommandOpen, setNewLinkOpen } = useShell();
  const { mode, setMode } = useMode();
  const { isDark, change } = useThemeTransition();
  const router = useRouter();
  const pathname = usePathname();
  const locale = useLocale();
  const [q, setQ] = React.useState("");
  const [debounced, setDebounced] = React.useState("");

  React.useEffect(() => {
    const id = setTimeout(() => setDebounced(q), 150);
    return () => clearTimeout(id);
  }, [q]);
  React.useEffect(() => {
    if (!commandOpen) setQ("");
  }, [commandOpen]);

  const results = useQuery({
    queryKey: ["search", mode, debounced],
    queryFn: () => searchAll(mode, debounced),
    enabled: commandOpen && debounced.trim().length >= 2,
  });

  const run = (fn: () => void) => {
    setCommandOpen(false);
    fn();
  };

  const item =
    "flex h-9 cursor-default select-none items-center gap-2.5 rounded-sm px-2.5 text-[13px] text-fg data-[selected=true]:bg-bg-hover [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-fg-muted";
  const group =
    "px-1.5 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:text-2xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-fg-subtle";

  return (
    <DialogPrimitive.Root open={commandOpen} onOpenChange={setCommandOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-scrim animate-[fade_0.12s_ease-out]" />
        <DialogPrimitive.Content className="fixed start-1/2 top-[12vh] z-50 w-[calc(100vw-2rem)] max-w-[600px] -translate-x-1/2 overflow-hidden rounded-lg border border-border bg-popover shadow-pop outline-none animate-in rtl:translate-x-1/2">
          <VisuallyHidden.Root>
            <DialogPrimitive.Title>{t("cmd.placeholder")}</DialogPrimitive.Title>
          </VisuallyHidden.Root>
          <Command shouldFilter={true} loop className="flex flex-col">
            <div className="flex items-center gap-2.5 border-b border-border px-4">
              <Search className="size-4 shrink-0 text-fg-subtle" />
              <Command.Input
                value={q}
                onValueChange={setQ}
                placeholder={t("cmd.placeholder")}
                className="h-12 w-full bg-transparent text-[13px] text-fg outline-none placeholder:text-fg-subtle"
              />
            </div>
            <Command.List className="max-h-[min(400px,60vh)] overflow-y-auto overscroll-contain py-1.5">
              <Command.Empty className="py-10 text-center text-[13px] text-fg-muted">{t("cmd.empty")}</Command.Empty>

              {(results.data?.payments.length ?? 0) > 0 && (
                <Command.Group heading={t("cmd.payments")} className={group}>
                  {results.data!.payments.map((p) => (
                    <Command.Item
                      key={p.id}
                      value={`${p.id} ${p.customer.name} ${q}`}
                      className={item}
                      onSelect={() => run(() => router.push(`/payments?payment=${p.id}`))}
                    >
                      <Money value={p.amount} className="w-28 shrink-0" />
                      <span className="min-w-0 flex-1 truncate text-fg-muted">{p.customer.name}</span>
                      <StatusBadge status={p.status} />
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {(results.data?.customers.length ?? 0) > 0 && (
                <Command.Group heading={t("cmd.customers")} className={group}>
                  {results.data!.customers.map((c) => (
                    <Command.Item
                      key={c.id}
                      value={`${c.name} ${c.email} ${q}`}
                      className={item}
                      onSelect={() => run(() => router.push(`/payments?q=${encodeURIComponent(c.name)}`))}
                    >
                      <User />
                      <span className="flex-1 truncate">{c.name}</span>
                      <span className="truncate text-xs text-fg-subtle">{c.email}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              <Command.Group heading={t("cmd.actions")} className={group}>
                <Command.Item className={item} onSelect={() => run(() => router.push("/invoices/new"))}>
                  <FileText />
                  <span className="flex-1">{t("cmd.newInvoice")}</span>
                </Command.Item>
                <Command.Item className={item} onSelect={() => run(() => setNewLinkOpen(true))}>
                  <Link2 />
                  <span className="flex-1">{t("cmd.newLink")}</span>
                  <Kbd>C</Kbd>
                </Command.Item>
                <Command.Item
                  className={item}
                  onSelect={() =>
                    run(() => {
                      const next = mode === "test" ? "live" : "test";
                      setMode(next);
                      toast(next === "test" ? t("mode.switchedTest") : t("mode.switchedLive"));
                    })
                  }
                >
                  <FlaskConical />
                  <span className="flex-1">{t("cmd.toggleMode")}</span>
                </Command.Item>
                <Command.Item
                  className={item}
                  onSelect={() => run(() => change(isDark ? "light" : "dark"))}
                >
                  {isDark ? <Sun /> : <Moon />}
                  <span className="flex-1">{t("cmd.toggleTheme")}</span>
                </Command.Item>
                {routing.locales
                  .filter((l) => l !== locale)
                  .map((l) => (
                    <Command.Item
                      key={l}
                      value={`${t("cmd.language")} ${LOCALE_NAMES[l]}`}
                      className={item}
                      onSelect={() => run(() => router.replace(pathname, { locale: l }))}
                    >
                      <Languages />
                      <span className="flex-1">
                        {t("cmd.language")}: {LOCALE_NAMES[l]}
                      </span>
                    </Command.Item>
                  ))}
              </Command.Group>

              <Command.Group heading={t("cmd.navigation")} className={group}>
                {ALL_NAV.map((n) => {
                  const Icon = n.icon;
                  return (
                    <Command.Item key={n.key} className={item} onSelect={() => run(() => router.push(n.href))}>
                      <Icon />
                      <span className="flex-1">{t(`nav.${n.key}`)}</span>
                      {n.go && (
                        <span className="flex gap-0.5" dir="ltr">
                          <Kbd>G</Kbd>
                          <Kbd>{n.go.toUpperCase()}</Kbd>
                        </span>
                      )}
                    </Command.Item>
                  );
                })}
              </Command.Group>
            </Command.List>
            <div className="flex items-center gap-3 border-t border-border bg-bg-subtle px-4 py-2 text-2xs text-fg-subtle">
              <span className="flex items-center gap-1">
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd> {t("cmd.hint")}
              </span>
              <span className="flex items-center gap-1">
                <Kbd>
                  <CornerDownLeft className="size-2.5" />
                </Kbd>{" "}
                {t("cmd.open")}
              </span>
            </div>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
