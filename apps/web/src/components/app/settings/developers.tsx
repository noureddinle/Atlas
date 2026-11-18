"use client";

// Developer settings: API keys, webhook endpoints, request logs.
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Eye, EyeOff, Lock, MoreHorizontal, Plus, RefreshCw, Send, Trash2 } from "@/components/ui/icons";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Tooltip } from "@/components/ui/menu";
import { Checkbox, Input, Label, Switch } from "@/components/ui/primitives";
import {
  createEndpoint,
  deleteEndpoint,
  getKeys,
  listEndpoints,
  listLogs,
  rollSecretKey,
  sendTestEvent,
  setEndpointEnabled,
  WEBHOOK_EVENTS,
  type Endpoint,
  type RequestLog,
  type WebhookEvent,
} from "@/mock/developers";
import { cn } from "@/lib/utils";
import { CopyButton } from "../bits";
import { useMode } from "../providers";
import { RowsSkeleton, SettingsPage, SettingsRow, SettingsSection, useSave } from "./kit";
import { Form } from "@/components/ui/form";
import { copyText } from "@/lib/clipboard";

const mask = (key: string) => key.slice(0, key.indexOf("_", 3) + 1) + "•".repeat(12) + key.slice(-4);

function KeyField({ value, secret, label }: { value: string; secret?: boolean; label: string }) {
  const t = useTranslations("settings.apiKeys");
  const [shown, setShown] = React.useState(!secret);
  return (
    <div className="flex h-[30px] w-full items-center gap-0.5 rounded-lg border border-border-input bg-bg-subtle ps-2.5 pe-1 sm:w-[300px]">
      <code dir="ltr" aria-label={label} className="min-w-0 flex-1 truncate font-mono text-[12px] text-fg-secondary">
        {shown ? value : mask(value)}
      </code>
      {secret && (
        <Tooltip content={shown ? t("hide") : t("reveal")}>
          <button
            type="button"
            onClick={() => setShown((s) => !s)}
            aria-label={shown ? t("hide") : t("reveal")}
            className="grid size-6 place-items-center rounded-xs text-fg-muted hover:bg-bg-hover hover:text-fg"
          >
            {shown ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          </button>
        </Tooltip>
      )}
      <CopyButton value={value} className="size-6 justify-center px-0" />
    </div>
  );
}

// ── API keys ────────────────────────────────────────────────────────────────

export function ApiKeySettings() {
  const t = useTranslations("settings.apiKeys");
  const format = useFormatter();
  const { data } = useQuery({ queryKey: ["dev", "keys"], queryFn: getKeys });
  const roll = useSave(["dev", "keys"], rollSecretKey, { silent: true });
  const [confirm, setConfirm] = React.useState(false);
  const date = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "short", year: "numeric" });

  return (
    <SettingsPage title={t("title")} description={t("description")}>
      <SettingsSection
        title={
          <span className="flex items-center gap-2">
            {t("test")}
            <span className="inline-flex h-5 items-center text-[12px] font-normal text-fg-muted">{t("testTag")}</span>
          </span>
        }
        description={t("testHint")}
      >
        {!data ? (
          <RowsSkeleton rows={2} />
        ) : (
          <>
            <SettingsRow label={t("publishable")} description={t("publishableHint")} stack>
              <KeyField value={data.test.publishable} label={t("publishable")} />
            </SettingsRow>
            <SettingsRow
              label={t("secret")}
              description={
                <>
                  {t("secretHint")}
                  <span className="mt-1 block text-fg-subtle">
                    {t("secretMeta", {
                      created: date(data.test.secretCreatedAt),
                      used: format.relativeTime(new Date(data.test.lastUsed), new Date()),
                    })}
                  </span>
                </>
              }
              stack
            >
              <KeyField key={data.test.secret} value={data.test.secret} secret label={t("secret")} />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label={t("secretActions")}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setConfirm(true)}>
                    <RefreshCw />
                    {t("roll")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SettingsRow>
          </>
        )}
      </SettingsSection>

      <SettingsSection title={t("live")} description={t("liveHint")}>
        <SettingsRow
          icon={
            <span className="grid size-5 shrink-0 place-items-center text-fg-muted">
              <Lock className="size-3.5" />
            </span>
          }
          label={t("liveLocked")}
          description={t("liveLockedHint")}
        />
      </SettingsSection>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t("rollTitle")}
        description={t("rollBody")}
        confirm={t("roll")}
        cancel={t("cancel")}
        danger
        pending={roll.isPending}
        onConfirm={() =>
          roll.mutate(undefined, {
            onSuccess: () => {
              setConfirm(false);
              toast.success(t("rolled"));
            },
          })
        }
      />
    </SettingsPage>
  );
}

// ── Webhooks ────────────────────────────────────────────────────────────────

export function WebhookSettings() {
  const t = useTranslations("settings.webhooks");
  const format = useFormatter();
  const { data } = useQuery({ queryKey: ["dev", "endpoints"], queryFn: listEndpoints });
  const toggle = useSave(["dev", "endpoints"], (a: { id: string; on: boolean }) => setEndpointEnabled(a.id, a.on), { silent: true });
  const test = useSave(["dev", "endpoints"], sendTestEvent, { silent: true });
  const remove = useSave(["dev", "endpoints"], deleteEndpoint, { silent: true });
  const [adding, setAdding] = React.useState(false);
  const [deleting, setDeleting] = React.useState<Endpoint | null>(null);

  return (
    <SettingsPage
      title={t("title")}
      description={t("description")}
      actions={
        <Button variant="primary" size="sm" onClick={() => setAdding(true)}>
          <Plus />
          {t("add")}
        </Button>
      }
    >
      <SettingsSection title={t("endpoints")} description={t("endpointsHint")}>
        {!data ? (
          <RowsSkeleton rows={2} />
        ) : data.length === 0 ? (
          <SettingsRow label={t("emptyTitle")} description={t("emptyBody")} />
        ) : (
          data.map((e) => {
            const ok = e.lastDelivery && e.lastDelivery.status < 300;
            return (
              <SettingsRow
                key={e.id}
                htmlFor={`we-${e.id}`}
                icon={
                  <span className="grid size-8 shrink-0 place-items-center">
                    <span
                      className={cn(
                        "size-2 rounded-full",
                        !e.enabled ? "bg-fg-subtle/60" : ok ? "bg-success" : e.lastDelivery ? "bg-danger" : "bg-fg-subtle",
                      )}
                    />
                  </span>
                }
                label={
                  <span dir="ltr" className="block truncate font-mono text-[12.5px] font-normal">
                    {e.url}
                  </span>
                }
                description={
                  <>
                    {[e.description, t("events", { count: e.events.length })].filter(Boolean).join(" · ")}
                    {e.lastDelivery && (
                      <span className={cn("mt-0.5 block", ok ? "text-fg-subtle" : "text-danger")}>
                        {t("lastDelivery", {
                          status: e.lastDelivery.status,
                          when: format.relativeTime(new Date(e.lastDelivery.at), new Date()),
                        })}
                      </span>
                    )}
                  </>
                }
              >
                <Switch id={`we-${e.id}`} checked={e.enabled} onCheckedChange={(on) => toggle.mutate({ id: e.id, on })} aria-label={t("enabled")} />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label={t("actions")}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <DropdownMenuItem
                      disabled={!e.enabled}
                      onSelect={() =>
                        test.mutate(e.id, {
                          onSuccess: () => toast.success(t("testSent"), { description: t("testSentBody") }),
                        })
                      }
                    >
                      <Send />
                      {t("sendTest")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        void copyText(e.secret);
                        toast(t("secretCopied"));
                      }}
                    >
                      <Lock />
                      {t("copySecret")}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-danger" onSelect={() => setDeleting(e)}>
                      <Trash2 />
                      {t("delete")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </SettingsRow>
            );
          })
        )}
      </SettingsSection>

      <SettingsSection title={t("signing")}>
        <SettingsRow label={t("signingLabel")} description={t("signingHint")} />
        <SettingsRow label={t("retries")} description={t("retriesHint")} />
      </SettingsSection>

      <EndpointDialog open={adding} onOpenChange={setAdding} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t("deleteTitle")}
        description={t("deleteBody", { url: deleting?.url ?? "" })}
        confirm={t("delete")}
        cancel={t("cancel")}
        danger
        pending={remove.isPending}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => {
              toast.success(t("deleted"));
              setDeleting(null);
            },
          })
        }
      />
    </SettingsPage>
  );
}

function EndpointDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("settings.webhooks");
  const [url, setUrl] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [events, setEvents] = React.useState<WebhookEvent[]>(["payment.succeeded"]);
  const [errors, setErrors] = React.useState<{ url?: string; events?: string }>({});
  const create = useSave(["dev", "endpoints"], createEndpoint, { silent: true });
  React.useEffect(() => {
    if (open) {
      setUrl("");
      setDescription("");
      setEvents(["payment.succeeded"]);
      setErrors({});
    }
  }, [open]);

  const all = events.length === WEBHOOK_EVENTS.length;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    let parsed: URL | null = null;
    try {
      parsed = new URL(url.trim());
    } catch {}
    if (!parsed || parsed.protocol !== "https:") next.url = t("urlError");
    if (!events.length) next.events = t("eventsError");
    setErrors(next);
    if (Object.keys(next).length) return;
    create.mutate(
      { url: url.trim(), description: description.trim(), events },
      {
        onSuccess: () => {
          toast.success(t("added"));
          onOpenChange(false);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[500px]">
        <Form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{t("addTitle")}</DialogTitle>
            <DialogDescription>{t("addBody")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="we-url">{t("url")}</Label>
              <Input
                id="we-url"
                dir="ltr"
                autoFocus
                placeholder="https://example.ma/webhooks/mizan"
                value={url}
                aria-invalid={!!errors.url || undefined}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setErrors((x) => ({ ...x, url: undefined }));
                }}
                className="font-mono text-[12.5px]"
              />
              {errors.url && <p className="text-[12px] text-danger">{errors.url}</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="we-desc">{t("descriptionLabel")}</Label>
              <Input id="we-desc" value={description} placeholder={t("descriptionPlaceholder")} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <fieldset className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <legend className="text-xs font-medium">{t("eventsLabel")}</legend>
                <button
                  type="button"
                  className="text-[12px] text-fg-muted hover:text-fg"
                  onClick={() => setEvents(all ? [] : [...WEBHOOK_EVENTS])}
                >
                  {all ? t("selectNone") : t("selectAll")}
                </button>
              </div>
              <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-border sm:grid-cols-2">
                {WEBHOOK_EVENTS.map((ev) => {
                  const on = events.includes(ev);
                  return (
                    <label key={ev} className="flex cursor-pointer items-center gap-2.5 bg-bg px-3 py-2 hover:bg-bg-subtle">
                      <Checkbox
                        checked={on}
                        onCheckedChange={(c) => {
                          setEvents((x) => (c ? [...x, ev] : x.filter((y) => y !== ev)));
                          setErrors((x) => ({ ...x, events: undefined }));
                        }}
                      />
                      <code dir="ltr" className="font-mono text-[12px] text-fg-secondary">
                        {ev}
                      </code>
                    </label>
                  );
                })}
              </div>
              {errors.events && <p className="text-[12px] text-danger">{errors.events}</p>}
            </fieldset>
          </DialogBody>
          <DialogFooter>
            <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" size="sm" variant="primary" disabled={create.isPending}>
              {t("create")}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// ── Logs ────────────────────────────────────────────────────────────────────

const FILTERS = ["all", "ok", "failed"] as const;

export function LogSettings() {
  const t = useTranslations("settings.logs");
  const { mode } = useMode();
  const { data } = useQuery({ queryKey: ["dev", "logs", mode], queryFn: () => listLogs(mode) });
  const [filter, setFilter] = React.useState<(typeof FILTERS)[number]>("all");
  const [open, setOpen] = React.useState<string | null>(null);

  const rows = (data ?? []).filter((l) => filter === "all" || (filter === "ok" ? l.status < 400 : l.status >= 400));
  const failed = (data ?? []).filter((l) => l.status >= 400).length;

  return (
    <SettingsPage title={t("title")} description={t("description")}>
      <SettingsSection
        title={t("requests")}
        description={data && data.length > 0 ? t("summary", { count: data.length, failed }) : undefined}
        action={
          <div role="radiogroup" aria-label={t("filter")} className="flex gap-0.5 rounded-lg bg-bg-hover p-0.5">
            {FILTERS.map((f) => (
              <button
                key={f}
                role="radio"
                aria-checked={filter === f}
                onClick={() => setFilter(f)}
                className={cn(
                  "h-6 rounded-md border px-2.5 text-[12px] font-medium transition-colors",
                  filter === f ? "border-border bg-bg text-fg shadow-[0_1px_1px_rgb(0_0_0/0.04)]" : "border-transparent text-fg-muted hover:text-fg",
                )}
              >
                {t(`filters.${f}`)}
              </button>
            ))}
          </div>
        }
      >
        {!data ? (
          <RowsSkeleton rows={6} />
        ) : data.length === 0 ? (
          <SettingsRow label={t("emptyTitle")} description={mode === "live" ? t("emptyLive") : t("emptyBody")} />
        ) : rows.length === 0 ? (
          <SettingsRow label={t("noMatch")} />
        ) : (
          rows.map((l) => <LogRow key={l.id} log={l} open={open === l.id} onToggle={() => setOpen(open === l.id ? null : l.id)} />)
        )}
      </SettingsSection>
    </SettingsPage>
  );
}

function LogRow({ log, open, onToggle }: { log: RequestLog; open: boolean; onToggle: () => void }) {
  const t = useTranslations("settings.logs");
  const format = useFormatter();
  const tone = log.status < 300 ? "bg-success-soft text-success" : log.status < 500 ? "bg-warning-soft text-warning" : "bg-danger-soft text-danger";
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-[48px] w-full items-center gap-3 px-4 text-start transition-colors hover:bg-bg-subtle"
      >
        <span className={cn("num inline-flex h-5 w-10 shrink-0 items-center justify-center rounded-[5px] text-[11px] font-medium", tone)}>
          {log.status}
        </span>
        <span dir="ltr" className="flex min-w-0 flex-1 items-center gap-2 font-mono text-[12px]">
          <span className="w-[52px] shrink-0 text-fg-muted">{log.method}</span>
          <span className="truncate text-fg-secondary">{log.path}</span>
        </span>
        <span className="hidden shrink-0 text-[12px] text-fg-muted sm:block">
          {format.dateTime(new Date(log.at), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" })}
        </span>
        <ChevronRight className={cn("size-3.5 shrink-0 text-fg-subtle transition-transform duration-200 rtl:rotate-180", open && "rotate-90 rtl:rotate-90")} />
      </button>
      {open && (
        <div className="rise border-t border-border bg-bg-subtle/60 px-4 py-4">
          <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[12px]">
            <dt className="text-fg-muted">{t("requestId")}</dt>
            <dd className="flex items-center gap-1">
              <code dir="ltr" className="truncate font-mono text-fg-secondary">
                {log.id}
              </code>
              <CopyButton value={log.id} />
            </dd>
            <dt className="text-fg-muted">{t("time")}</dt>
            <dd className="text-fg-secondary">
              {format.dateTime(new Date(log.at), { dateStyle: "medium", timeStyle: "medium" })}
            </dd>
            <dt className="text-fg-muted">{t("duration")}</dt>
            <dd className="num text-fg-secondary">{t("ms", { ms: log.durationMs })}</dd>
            <dt className="text-fg-muted">{t("source")}</dt>
            <dd className="text-fg-secondary">{t(`sources.${log.source}`)}</dd>
          </dl>
          <p className="mb-1.5 mt-4 text-[12px] text-fg-muted">{t("response")}</p>
          <pre dir="ltr" className="overflow-x-auto rounded-lg border border-border bg-bg p-3 font-mono text-[11.5px] leading-[1.6] text-fg-secondary">
            {JSON.stringify(log.response, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
