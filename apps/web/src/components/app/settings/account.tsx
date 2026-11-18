"use client";

// Personal settings: profile, preferences, notifications, security.
import { useQuery } from "@tanstack/react-query";
import { Laptop, Smartphone } from "@/components/ui/icons";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { ThemeToggleButton, useThemeTransition, type ThemeChoice } from "@/components/ui/skiper/theme-toggle";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/primitives";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import {
  getNotifications,
  getProfile,
  listSessions,
  revokeOtherSessions,
  revokeSession,
  setNotification,
  updateProfile,
  type NotificationKey,
} from "@/mock/settings";
import { useMode } from "../providers";
import { useShell } from "../shell";
import { LOCALE_NAMES } from "../sidebar";
import { AutoField, ComingSoon, RowsSkeleton, SelectMenu, SettingsPage, SettingsRow, SettingsSection, useSave } from "./kit";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function ProfileSettings() {
  const t = useTranslations("settings.profile");
  const { data } = useQuery({ queryKey: ["settings", "profile"], queryFn: getProfile });
  const save = useSave(["settings", "profile"], updateProfile);

  return (
    <SettingsPage title={t("title")} description={t("description")}>
      <SettingsSection title={t("personal")}>
        {!data ? (
          <RowsSkeleton rows={4} />
        ) : (
          <>
            <SettingsRow
              label={t("photo")}
              description={t("photoHint")}
            >
              <ComingSoon />
            </SettingsRow>
            <SettingsRow label={t("name")} htmlFor="p-name" stack>
              <AutoField
                id="p-name"
                value={data.name}
                onSave={(v) => save.mutateAsync({ name: v })}
                validate={(v) => (v.length < 2 ? t("nameError") : null)}
              />
            </SettingsRow>
            <SettingsRow label={t("email")} description={t("emailHint")} htmlFor="p-email" stack>
              <AutoField
                id="p-email"
                type="email"
                dir="ltr"
                value={data.email}
                onSave={(v) => save.mutateAsync({ email: v })}
                validate={(v) => (EMAIL.test(v) ? null : t("emailError"))}
              />
            </SettingsRow>
            <SettingsRow label={t("phone")} description={t("phoneHint")} htmlFor="p-phone" stack>
              <AutoField
                id="p-phone"
                dir="ltr"
                inputMode="tel"
                value={data.phone}
                onSave={(v) => save.mutateAsync({ phone: v })}
                validate={(v) => (/^\+?[0-9 ]{9,16}$/.test(v) ? null : t("phoneError"))}
              />
            </SettingsRow>
          </>
        )}
      </SettingsSection>
    </SettingsPage>
  );
}

export function PreferencesSettings() {
  const t = useTranslations("settings.preferences");
  const tu = useTranslations("user");
  const { theme, change } = useThemeTransition();
  const themeRow = React.useRef<HTMLDivElement>(null);
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const { mode, setMode } = useMode();
  const { streaming, setStreaming } = useShell();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  return (
    <SettingsPage title={t("title")} description={t("description")}>
      <SettingsSection title={t("interface")}>
        <SettingsRow label={t("theme")} description={t("themeHint")}>
          <div ref={themeRow} className="flex items-center gap-3">
            <ThemeToggleButton label={t("toggleTheme")} />
            <SelectMenu
              label={t("theme")}
              value={(mounted ? theme : "light") ?? "light"}
              onChange={(v) => change(v as ThemeChoice, themeRow.current)}
              options={(["light", "dark", "system"] as const).map((v) => ({ value: v, label: tu(v) }))}
            />
          </div>
        </SettingsRow>
        <SettingsRow label={t("language")} description={t("languageHint")}>
          <SelectMenu
            label={t("language")}
            value={locale}
            onChange={(l) => router.replace(pathname, { locale: l as Locale })}
            options={routing.locales.map((l) => ({ value: l, label: LOCALE_NAMES[l] }))}
          />
        </SettingsRow>
      </SettingsSection>

      <SettingsSection title={t("dashboard")}>
        <SettingsRow label={t("mode")} description={t("modeHint")}>
          <SelectMenu
            label={t("mode")}
            value={mode}
            onChange={setMode}
            options={[
              { value: "test", label: t("modeTest") },
              { value: "live", label: t("modeLive") },
            ]}
          />
        </SettingsRow>
        <SettingsRow label={t("stream")} description={t("streamHint")} htmlFor="pref-stream">
          <Switch id="pref-stream" checked={streaming} onCheckedChange={setStreaming} disabled={mode !== "test"} />
        </SettingsRow>
      </SettingsSection>

      {/* Attribution required by Skiper UI's free licence */}
      <p className="mt-8 text-[12px] text-fg-subtle">
        {t("credit")} ·{" "}
        <a href="https://skiper-ui.com" target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-fg-muted hover:underline">
          {t("creditLink")}
        </a>
      </p>
    </SettingsPage>
  );
}

const NOTIFY: { group: "email" | "app"; keys: NotificationKey[] }[] = [
  { group: "email", keys: ["payments", "payouts", "disputes", "invoices", "weekly"] },
  { group: "app", keys: ["inApp"] },
];

export function NotificationSettings() {
  const t = useTranslations("settings.notifications");
  const { data } = useQuery({ queryKey: ["settings", "notifications"], queryFn: getNotifications });
  const save = useSave(["settings", "notifications"], (a: { key: NotificationKey; on: boolean }) => setNotification(a.key, a.on), {
    silent: true,
  });

  return (
    <SettingsPage title={t("title")} description={t("description")}>
      {NOTIFY.map(({ group, keys }) => (
        <SettingsSection key={group} title={t(`groups.${group}`)}>
          {!data ? (
            <RowsSkeleton rows={keys.length} />
          ) : (
            keys.map((k) => (
              <SettingsRow key={k} label={t(`${k}.label`)} description={t(`${k}.hint`)} htmlFor={`n-${k}`}>
                <Switch id={`n-${k}`} checked={data[k]} onCheckedChange={(on) => save.mutate({ key: k, on })} />
              </SettingsRow>
            ))
          )}
        </SettingsSection>
      ))}
    </SettingsPage>
  );
}

export function SecuritySettings() {
  const t = useTranslations("settings.security");
  const format = useFormatter();
  const { data: sessions } = useQuery({ queryKey: ["settings", "sessions"], queryFn: listSessions });
  const revoke = useSave(["settings", "sessions"], revokeSession, { silent: true });
  const revokeAll = useSave(["settings", "sessions"], revokeOtherSessions, { silent: true });
  const [confirmAll, setConfirmAll] = React.useState(false);
  const others = (sessions ?? []).filter((s) => !s.current).length;

  return (
    <SettingsPage title={t("title")} description={t("description")}>
      <SettingsSection title={t("signIn")}>
        <SettingsRow label={t("password")} description={t("passwordHint")}>
          <ComingSoon />
        </SettingsRow>
        <SettingsRow label={t("twoStep")} description={t("twoStepHint")}>
          <ComingSoon />
        </SettingsRow>
      </SettingsSection>

      <SettingsSection
        title={t("sessions")}
        description={t("sessionsHint")}
        action={
          others > 0 ? (
            <Button size="sm" variant="ghost" onClick={() => setConfirmAll(true)}>
              {t("signOutOthers")}
            </Button>
          ) : undefined
        }
      >
        {!sessions ? (
          <RowsSkeleton rows={3} />
        ) : (
          sessions.map((s) => (
            <SettingsRow
              key={s.id}
              icon={
                <span className="grid size-5 shrink-0 place-items-center text-fg-muted">
                  {s.device === "phone" ? <Smartphone className="size-4" /> : <Laptop className="size-4" />}
                </span>
              }
              label={
                <span className="flex items-center gap-2">
                  {t("device", { browser: s.browser, os: s.os })}
                  {s.current && (
                    <span className="inline-flex h-5 items-center gap-1 rounded-full bg-success-soft px-2 text-[11px] text-success">
                      <span className="size-1.5 rounded-full bg-success" />
                      {t("thisDevice")}
                    </span>
                  )}
                </span>
              }
              description={
                s.current
                  ? `${s.city} · ${t("activeNow")}`
                  : `${s.city} · ${t("lastActive", { when: format.relativeTime(new Date(s.lastActive), new Date()) })}`
              }
            >
              {!s.current && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={revoke.isPending && revoke.variables === s.id}
                  onClick={() => revoke.mutate(s.id, { onSuccess: () => toast.success(t("signedOut")) })}
                >
                  {t("signOut")}
                </Button>
              )}
            </SettingsRow>
          ))
        )}
      </SettingsSection>

      <ConfirmDialog
        open={confirmAll}
        onOpenChange={setConfirmAll}
        title={t("confirmTitle")}
        description={t("confirmBody", { count: others })}
        confirm={t("signOutOthers")}
        cancel={t("cancel")}
        danger
        pending={revokeAll.isPending}
        onConfirm={() =>
          revokeAll.mutate(undefined, {
            onSuccess: () => {
              setConfirmAll(false);
              toast.success(t("signedOutAll"));
            },
          })
        }
      />
    </SettingsPage>
  );
}
