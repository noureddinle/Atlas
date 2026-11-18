"use client";

// Business settings: general, team, payouts, payment methods, taxes, branding, billing.
import { useQuery } from "@tanstack/react-query";
import {
  Archive,
  Check,
  ExternalLink,
  Landmark,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Star,
  UserMinus,
} from "@/components/ui/icons";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  ConfirmDialog,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tooltip,
} from "@/components/ui/menu";
import { Input, Label, Skeleton, Switch } from "@/components/ui/primitives";
import { getCardMix } from "@/mock/api";
import { formatMoney } from "@/lib/money";
import type { CardBrand } from "@/mock/types";
import {
  BRAND_COLORS,
  createTaxRate,
  getBranding,
  getBusiness,
  getMethods,
  getPayoutSettings,
  getTaxes,
  inviteMember,
  listFeeStatements,
  listMembers,
  removeMember,
  setMemberRole,
  setMethod,
  setTaxRateActive,
  updateBranding,
  updateBusiness,
  updatePayoutSettings,
  updateTaxes,
  type Business,
  type Member,
  type MethodKey,
  type PayoutSchedule,
  type Role,
} from "@/mock/settings";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { CardBrandMark, Money } from "../bits";
import { useMode } from "../providers";
import {
  AutoField,
  ComingSoon,
  RowsSkeleton,
  SelectMenu,
  SettingsPage,
  SettingsRow,
  SettingsSection,
  useSave,
} from "./kit";
import { Form } from "@/components/ui/form";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// ── General ─────────────────────────────────────────────────────────────────

export function GeneralSettings() {
  const t = useTranslations("settings.general");
  const { data } = useQuery({
    queryKey: ["settings", "business"],
    queryFn: getBusiness,
  });
  const save = useSave(["settings", "business"], updateBusiness);

  const field = (
    key: keyof Business,
    opts: {
      validate?: (v: string) => string | null;
      ltr?: boolean;
      numeric?: boolean;
      upper?: boolean;
      hint?: boolean;
    } = {},
  ) =>
    data && (
      <SettingsRow
        key={key}
        label={t(`${key}.label`)}
        description={opts.hint ? t(`${key}.hint`) : undefined}
        htmlFor={`b-${key}`}
        stack
      >
        <AutoField
          id={`b-${key}`}
          value={data[key]}
          dir={opts.ltr ? "ltr" : undefined}
          inputMode={opts.numeric ? "numeric" : undefined}
          transform={
            opts.upper
              ? (v) => v.toUpperCase()
              : opts.numeric
                ? (v) => v.replace(/\D/g, "")
                : undefined
          }
          onSave={(v) => save.mutateAsync({ [key]: v })}
          validate={opts.validate}
        />
      </SettingsRow>
    );

  const required = (v: string) => (v ? null : t("required"));
  return (
    <SettingsPage title={t("title")} description={t("description")}>
      <SettingsSection title={t("identity")} description={t("identityHint")}>
        {!data ? (
          <RowsSkeleton rows={5} />
        ) : (
          <>
            {field("name", { validate: required })}
            {field("legalName", { validate: required })}
            {field("ice", {
              numeric: true,
              ltr: true,
              hint: true,
              validate: (v) => (/^\d{15}$/.test(v) ? null : t("ice.error")),
            })}
            {field("taxId", {
              numeric: true,
              ltr: true,
              validate: (v) => (/^\d{6,10}$/.test(v) ? null : t("taxId.error")),
            })}
            {field("rc", {
              numeric: true,
              ltr: true,
              validate: (v) => (/^\d{1,8}$/.test(v) ? null : t("rc.error")),
            })}
          </>
        )}
      </SettingsSection>
      <SettingsSection title={t("location")}>
        {!data ? (
          <RowsSkeleton rows={2} />
        ) : (
          <>
            {field("address", { validate: required })}
            {field("city", { validate: required })}
          </>
        )}
      </SettingsSection>
      <SettingsSection title={t("public")} description={t("publicHint")}>
        {!data ? (
          <RowsSkeleton rows={3} />
        ) : (
          <>
            {field("supportEmail", {
              ltr: true,
              validate: (v) => (EMAIL.test(v) ? null : t("supportEmail.error")),
            })}
            {field("website", { ltr: true })}
            {field("descriptor", {
              upper: true,
              ltr: true,
              hint: true,
              validate: (v) =>
                /^[A-Z0-9 .\-]{5,22}$/.test(v) ? null : t("descriptor.error"),
            })}
          </>
        )}
      </SettingsSection>
    </SettingsPage>
  );
}

// ── Team ────────────────────────────────────────────────────────────────────

const ROLES: Role[] = ["admin", "developer", "viewer"];

export function TeamSettings() {
  const t = useTranslations("settings.team");
  const { data } = useQuery({
    queryKey: ["settings", "members"],
    queryFn: listMembers,
  });
  const setRole = useSave(
    ["settings", "members"],
    (a: { id: string; role: Role }) => setMemberRole(a.id, a.role),
  );
  const remove = useSave(["settings", "members"], removeMember, {
    silent: true,
  });
  const [inviting, setInviting] = React.useState(false);
  const [removing, setRemoving] = React.useState<Member | null>(null);

  return (
    <SettingsPage
      title={t("title")}
      description={t("description")}
      actions={
        <Button variant="primary" size="sm" onClick={() => setInviting(true)}>
          <Plus />
          {t("invite")}
        </Button>
      }
    >
      <SettingsSection title={t("members", { count: data?.length ?? 0 })}>
        {!data ? (
          <RowsSkeleton rows={4} />
        ) : (
          data.map((m) => (
            <SettingsRow
              key={m.id}
              label={
                <span className="flex items-center gap-2">
                  <span className="truncate">{m.name ?? m.email}</span>
                  {m.you && (
                    <span className="text-[12px] font-normal text-fg-subtle">
                      {t("you")}
                    </span>
                  )}
                  {m.status === "invited" && (
                    <span className="inline-flex h-5 items-center text-[12px] font-normal text-fg-muted">
                      {t("invited")}
                    </span>
                  )}
                </span>
              }
              description={<span dir="ltr">{m.email}</span>}
            >
              {m.role === "owner" ? (
                <span className="px-2.5 text-[13px] text-fg-muted">
                  {t("roles.owner")}
                </span>
              ) : (
                <>
                  <SelectMenu
                    label={t("role")}
                    value={m.role}
                    onChange={(role) => setRole.mutate({ id: m.id, role })}
                    options={ROLES.map((r) => ({
                      value: r,
                      label: t(`roles.${r}`),
                    }))}
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t("more", { name: m.name ?? m.email })}
                      >
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onSelect={() => setRemoving(m)}
                        className="text-danger"
                      >
                        <UserMinus />
                        {m.status === "invited" ? t("revoke") : t("remove")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              )}
            </SettingsRow>
          ))
        )}
      </SettingsSection>

      <SettingsSection title={t("rolesTitle")}>
        {ROLES.concat().map((r) => (
          <SettingsRow
            key={r}
            label={t(`roles.${r}`)}
            description={t(`rolesHint.${r}`)}
          />
        ))}
      </SettingsSection>

      <InviteDialog open={inviting} onOpenChange={setInviting} />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={
          removing?.status === "invited"
            ? t("revokeTitle")
            : t("removeTitle", { name: removing?.name ?? "" })
        }
        description={
          removing?.status === "invited"
            ? t("revokeBody", { email: removing?.email ?? "" })
            : t("removeBody")
        }
        confirm={removing?.status === "invited" ? t("revoke") : t("remove")}
        cancel={t("cancel")}
        danger
        pending={remove.isPending}
        onConfirm={() =>
          removing &&
          remove.mutate(removing.id, {
            onSuccess: () => {
              toast.success(
                removing.status === "invited" ? t("revoked") : t("removed"),
              );
              setRemoving(null);
            },
          })
        }
      />
    </SettingsPage>
  );
}

function InviteDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const t = useTranslations("settings.team");
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<Role>("developer");
  const [error, setError] = React.useState<string | null>(null);
  const invite = useSave(
    ["settings", "members"],
    (a: { email: string; role: Role }) => inviteMember(a.email, a.role),
    { silent: true },
  );
  React.useEffect(() => {
    if (open) {
      setEmail("");
      setRole("developer");
      setError(null);
    }
  }, [open]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = email.trim();
    if (!EMAIL.test(v)) return setError(t("emailError"));
    invite.mutate(
      { email: v, role },
      {
        onSuccess: () => {
          toast.success(t("invitedToast", { email: v }));
          onOpenChange(false);
        },
        onError: () => setError(t("exists")),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <Form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{t("inviteTitle")}</DialogTitle>
            <DialogDescription>{t("inviteBody")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="inv-email">{t("email")}</Label>
              <Input
                id="inv-email"
                type="email"
                dir="ltr"
                autoFocus
                value={email}
                placeholder="name@example.ma"
                aria-invalid={!!error || undefined}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
              />
              {error && (
                <p role="alert" className="text-[12px] text-danger">
                  {error}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{t("role")}</Label>
              <div
                role="radiogroup"
                aria-label={t("role")}
                className="grid gap-1.5"
              >
                {ROLES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={role === r}
                    onClick={() => setRole(r)}
                    className={cn(
                      "flex items-start gap-3 rounded-lg border px-3 py-2.5 text-start transition-colors",
                      role === r
                        ? "border-fg/25 bg-bg-subtle"
                        : "border-border hover:bg-bg-subtle",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
                        role === r
                          ? "border-accent bg-accent"
                          : "border-border-strong",
                      )}
                    >
                      {role === r && (
                        <span className="size-1.5 rounded-full bg-white" />
                      )}
                    </span>
                    <span>
                      <span className="block text-[13px] font-medium">
                        {t(`roles.${r}`)}
                      </span>
                      <span className="block text-[12px] text-fg-muted">
                        {t(`rolesHint.${r}`)}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={invite.isPending}
            >
              {t("send")}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// ── Payouts ─────────────────────────────────────────────────────────────────

export function PayoutSettings() {
  const t = useTranslations("settings.payouts");
  const format = useFormatter();
  const { data } = useQuery({
    queryKey: ["settings", "payouts"],
    queryFn: getPayoutSettings,
  });
  const save = useSave(["settings", "payouts"], updatePayoutSettings);
  const weekdays = [1, 2, 3, 4, 5].map((d) => ({
    value: String(d),
    // 2024-01-01 was a Monday
    label: format.dateTime(new Date(2024, 0, d), { weekday: "long" }),
  }));

  return (
    <SettingsPage title={t("title")} description={t("description")}>
      <SettingsSection title={t("bank")}>
        {!data ? (
          <RowsSkeleton rows={1} />
        ) : (
          <SettingsRow
            icon={
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-bg-hover text-fg-muted">
                <Landmark className="size-4" />
              </span>
            }
            label={data.bank}
            description={
              <>
                <span dir="ltr">RIB •••• •••• •••• {data.last4}</span> · MAD ·{" "}
                {data.holder}
              </>
            }
          >
            <ComingSoon />
          </SettingsRow>
        )}
      </SettingsSection>

      <SettingsSection title={t("schedule")} description={t("scheduleHint")}>
        {!data ? (
          <RowsSkeleton rows={2} />
        ) : (
          <>
            <SettingsRow label={t("frequency")}>
              <SelectMenu
                label={t("frequency")}
                value={data.schedule}
                onChange={(v: PayoutSchedule) => save.mutate({ schedule: v })}
                options={(["daily", "weekly", "monthly"] as const).map((v) => ({
                  value: v,
                  label: t(`freq.${v}`),
                }))}
              />
            </SettingsRow>
            {data.schedule === "weekly" && (
              <SettingsRow label={t("day")} className="rise">
                <SelectMenu
                  label={t("day")}
                  value={String(data.weekday)}
                  onChange={(v) => save.mutate({ weekday: Number(v) })}
                  options={weekdays}
                  className="capitalize"
                />
              </SettingsRow>
            )}
            <SettingsRow
              label={t("timing")}
              description={t(`timingHint.${data.schedule}`)}
            />
          </>
        )}
      </SettingsSection>
    </SettingsPage>
  );
}

// ── Payment methods ─────────────────────────────────────────────────────────

const MIX_COLORS: Record<CardBrand, string> = {
  cmi: "var(--accent)",
  visa: "color-mix(in srgb, var(--accent) 55%, var(--bg))",
  mastercard: "var(--border-strong)",
};

/** Which cards customers actually pay with, last 30 days. */
function CardMix() {
  const t = useTranslations("settings.methods");
  const locale = useLocale();
  const format = useFormatter();
  const { mode } = useMode();
  const { data } = useQuery({
    queryKey: ["card-mix", mode],
    queryFn: () => getCardMix(mode),
  });
  if (data && !data.total) return null;
  const pct = (n: number) =>
    format.number(data && data.total ? n / data.total : 0, {
      style: "percent",
      maximumFractionDigits: 0,
    });
  return (
    <SettingsSection
      title={t("mix.title")}
      description={data ? t("mix.hint", { count: data.total }) : undefined}
    >
      <div className="px-4 py-4">
        {!data ? (
          <Skeleton className="h-2 w-full" />
        ) : (
          <>
            <div
              className="flex h-2 gap-0.5 overflow-hidden rounded-full"
              role="img"
              aria-label={t("mix.title")}
            >
              {data.brands
                .filter((b) => b.count)
                .map((b) => (
                  <span
                    key={b.brand}
                    className="grow-x h-full origin-left rtl:origin-right"
                    style={{
                      width: `${(b.count / data.total) * 100}%`,
                      background: MIX_COLORS[b.brand],
                    }}
                  />
                ))}
            </div>
            <ul className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {data.brands.map((b) => (
                <li
                  key={b.brand}
                  className="flex items-center gap-2.5 text-[13px]"
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: MIX_COLORS[b.brand] }}
                  />
                  <CardBrandMark brand={b.brand} />
                  <span className="num font-medium">{pct(b.count)}</span>
<span className="num truncate text-fg-muted">{formatMoney(b.volume, locale, { compact: true })}</span>
                </li>
              ))}
            </ul>
            {data.wallets > 0 && (
              <p className="mt-3 text-[12px] text-fg-subtle">
                {t("mix.wallets", { pct: pct(data.wallets) })}
              </p>
            )}
          </>
        )}
      </div>
    </SettingsSection>
  );
}

export function PaymentMethodSettings() {
  const t = useTranslations("settings.methods");
  const { data } = useQuery({
    queryKey: ["settings", "methods"],
    queryFn: getMethods,
  });
  const save = useSave(
    ["settings", "methods"],
    (a: { key: MethodKey; on: boolean }) => setMethod(a.key, a.on),
    { silent: true },
  );

  return (
    <SettingsPage title={t("title")} description={t("description")}>
      <CardMix />
      <SettingsSection title={t("cards")} description={t("cardsHint")}>
        {!data ? (
          <RowsSkeleton rows={3} />
        ) : (
          (["cmi", "visa", "mastercard"] as const).map((k) => (
            <SettingsRow
              key={k}
              htmlFor={`m-${k}`}
              icon={
                <span className="grid h-8 w-11 shrink-0 place-items-center">
                  <CardBrandMark brand={k} />
                </span>
              }
              label={t(`${k}.label`)}
              description={t(`${k}.hint`)}
            >
              <Switch
                id={`m-${k}`}
                checked={data[k]}
                onCheckedChange={(on) =>
                  save.mutate(
                    { key: k, on },
                    { onError: () => toast.error(t("lastError")) },
                  )
                }
              />
            </SettingsRow>
          ))
        )}
      </SettingsSection>

      <SettingsSection title={t("acceptance")}>
        {!data ? (
          <RowsSkeleton rows={4} />
        ) : (
          <>
            <SettingsRow
              htmlFor="m-international"
              label={t("international.label")}
              description={t("international.hint")}
            >
              <Switch
                id="m-international"
                checked={data.international}
                onCheckedChange={(on) =>
                  save.mutate({ key: "international", on })
                }
              />
            </SettingsRow>
            <SettingsRow
              htmlFor="m-saveCards"
              label={t("saveCards.label")}
              description={t("saveCards.hint")}
            >
              <Switch
                id="m-saveCards"
                checked={data.saveCards}
                onCheckedChange={(on) => save.mutate({ key: "saveCards", on })}
              />
            </SettingsRow>
            <SettingsRow
              label={t("threeDS.label")}
              description={t("threeDS.hint")}
            >
              <span className="text-[13px] text-fg-secondary">
                {t("threeDS.value")}
              </span>
            </SettingsRow>
            <SettingsRow label={t("fees.label")} description={t("fees.hint")}>
              <span className="num text-[13px] font-medium">
                {t("fees.value")}
              </span>
            </SettingsRow>
          </>
        )}
      </SettingsSection>

      <SettingsSection title={t("wallets")} description={t("walletsHint")}>
        {!data ? (
          <RowsSkeleton rows={2} />
        ) : (
          (["applePay", "googlePay"] as const).map((k) => (
            <SettingsRow
              key={k}
              label={t(`${k}.label`)}
              description={t(`${k}.hint`)}
              htmlFor={`m-${k}`}
            >
              <Switch
                id={`m-${k}`}
                checked={data[k]}
                onCheckedChange={(on) => save.mutate({ key: k, on })}
              />
            </SettingsRow>
          ))
        )}
      </SettingsSection>

      <SettingsSection title={t("other")}>
        <SettingsRow
          label={t("transfer.label")}
          description={t("transfer.hint")}
        >
          <ComingSoon />
        </SettingsRow>
      </SettingsSection>
    </SettingsPage>
  );
}

// ── Taxes ───────────────────────────────────────────────────────────────────

export function TaxSettings() {
  const t = useTranslations("settings.taxes");
  const format = useFormatter();
  const { data } = useQuery({
    queryKey: ["settings", "taxes"],
    queryFn: getTaxes,
  });
  const save = useSave(["settings", "taxes"], updateTaxes);
  const setActive = useSave(
    ["settings", "taxes"],
    (a: { id: string; active: boolean }) => setTaxRateActive(a.id, a.active),
    { silent: true },
  );
  const [creating, setCreating] = React.useState(false);
  const [showArchived, setShowArchived] = React.useState(false);

  const exempt = data?.status === "exempt";
  const active = data?.rates.filter((r) => r.active) ?? [];
  const archived = data?.rates.filter((r) => !r.active) ?? [];
  const pct = (p: number) =>
    format.number(p / 100, { style: "percent", maximumFractionDigits: 2 });

  return (
    <SettingsPage title={t("title")} description={t("description")}>
      <SettingsSection title={t("status")}>
        {!data ? (
          <RowsSkeleton rows={2} />
        ) : (
          <>
            <SettingsRow
              label={t("registration")}
              description={exempt ? t("exemptHint") : t("registeredHint")}
            >
              <SelectMenu
                label={t("registration")}
                value={data.status}
                onChange={(v) => save.mutate({ status: v })}
                options={[
                  { value: "registered", label: t("registered") },
                  { value: "exempt", label: t("exempt") },
                ]}
              />
            </SettingsRow>
            <SettingsRow
              label={t("inclusive")}
              description={t("inclusiveHint")}
              htmlFor="tax-incl"
            >
              <Switch
                id="tax-incl"
                disabled={exempt}
                checked={data.pricesIncludeTax}
                onCheckedChange={(on) => save.mutate({ pricesIncludeTax: on })}
              />
            </SettingsRow>
          </>
        )}
      </SettingsSection>

      <SettingsSection
        title={t("rates")}
        description={t("ratesHint")}
        action={
          <Button
            size="sm"
            disabled={exempt || !data}
            onClick={() => setCreating(true)}
          >
            <Plus />
            {t("newRate")}
          </Button>
        }
        className={cn(
          "transition-opacity duration-300",
          exempt && "opacity-50",
        )}
      >
        {!data ? (
          <RowsSkeleton rows={2} />
        ) : (
          <>
            {active.map((r) => (
              <SettingsRow
                key={r.id}
                icon={
                  <span className="num grid h-8 min-w-14 shrink-0 place-items-center rounded-lg bg-bg-hover px-2 text-[13px] font-medium text-fg">
                    {pct(r.percentage)}
                  </span>
                }
                label={
                  <span className="flex items-center gap-2">
                    {r.name}
                    {data.defaultRateId === r.id && (
                      <span className="inline-flex h-5 items-center rounded-full bg-accent-soft px-2 text-[11px] font-normal text-accent">
                        {t("default")}
                      </span>
                    )}
                  </span>
                }
                description={
                  <>
                    {r.description} ·{" "}
                    <span className="font-mono text-[11px]" dir="ltr">
                      {r.id}
                    </span>
                  </>
                }
              >
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      disabled={exempt}
                      aria-label={t("actions", { rate: pct(r.percentage) })}
                    >
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      disabled={data.defaultRateId === r.id}
                      onSelect={() => save.mutate({ defaultRateId: r.id })}
                    >
                      <Star />
                      {t("makeDefault")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() =>
                        setActive.mutate(
                          { id: r.id, active: false },
                          {
                            onSuccess: () =>
                              toast.success(
                                t("archived", { rate: pct(r.percentage) }),
                              ),
                          },
                        )
                      }
                    >
                      <Archive />
                      {t("archive")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </SettingsRow>
            ))}
            {active.length === 0 && (
              <SettingsRow label={t("none")} description={t("noneHint")} />
            )}
            {showArchived &&
              archived.map((r) => (
                <SettingsRow
                  key={r.id}
                  className="rise bg-bg-subtle/60"
                  icon={
                    <span className="num grid h-8 min-w-14 shrink-0 place-items-center rounded-lg border border-border px-2 text-[13px] text-fg-muted">
                      {pct(r.percentage)}
                    </span>
                  }
                  label={<span className="text-fg-muted">{r.name}</span>}
                  description={`${r.description} · ${t("archivedTag")}`}
                >
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={exempt}
                    onClick={() =>
                      setActive.mutate(
                        { id: r.id, active: true },
                        { onSuccess: () => toast.success(t("restored")) },
                      )
                    }
                  >
                    <RotateCcw />
                    {t("restore")}
                  </Button>
                </SettingsRow>
              ))}
          </>
        )}
      </SettingsSection>
      {data && (
        <div className="-mt-7 flex flex-wrap items-center justify-between gap-2 px-0.5 text-[12px] text-fg-muted">
          <span>{t("note")}</span>
          {archived.length > 0 && (
            <button
              className="text-fg-secondary underline-offset-4 hover:underline"
              onClick={() => setShowArchived((v) => !v)}
            >
              {showArchived
                ? t("hideArchived")
                : t("showArchived", { count: archived.length })}
            </button>
          )}
        </div>
      )}

      <NewRateDialog open={creating} onOpenChange={setCreating} />
    </SettingsPage>
  );
}

function NewRateDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const t = useTranslations("settings.taxes");
  const [name, setName] = React.useState("TVA");
  const [percentage, setPercentage] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [errors, setErrors] = React.useState<{
    name?: string;
    percentage?: string;
  }>({});
  const create = useSave(["settings", "taxes"], createTaxRate, {
    silent: true,
  });
  React.useEffect(() => {
    if (open) {
      setName("TVA");
      setPercentage("");
      setDescription("");
      setErrors({});
    }
  }, [open]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const p = Number(percentage.replace(",", "."));
    const next: typeof errors = {};
    if (!name.trim()) next.name = t("nameError");
    if (
      !percentage ||
      Number.isNaN(p) ||
      p < 0 ||
      p > 100 ||
      !/^\d{1,3}([.,]\d{1,2})?$/.test(percentage)
    )
      next.percentage = t("percentError");
    setErrors(next);
    if (Object.keys(next).length) return;
    create.mutate(
      { name: name.trim(), percentage: p, description: description.trim() },
      {
        onSuccess: () => {
          toast.success(t("created"));
          onOpenChange(false);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[440px]">
        <Form onSubmit={submit} noValidate>
          <DialogHeader>
            <DialogTitle>{t("newRate")}</DialogTitle>
            <DialogDescription>{t("newRateBody")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid grid-cols-[1fr_120px] gap-x-3 gap-y-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tr-name">{t("name")}</Label>
              <Input
                id="tr-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={!!errors.name || undefined}
              />
              {errors.name && (
                <p className="text-[12px] text-danger">{errors.name}</p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tr-pct">{t("percentage")}</Label>
              <div className="relative">
                <Input
                  id="tr-pct"
                  dir="ltr"
                  inputMode="decimal"
                  autoFocus
                  placeholder="20"
                  value={percentage}
                  onChange={(e) => setPercentage(e.target.value)}
                  aria-invalid={!!errors.percentage || undefined}
                  className="pe-7"
                />
                <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[13px] text-fg-muted">
                  %
                </span>
              </div>
            </div>
            {errors.percentage && (
              <p className="col-span-2 -mt-2 text-[12px] text-danger">
                {errors.percentage}
              </p>
            )}
            <div className="col-span-2 flex flex-col gap-1.5">
              <Label htmlFor="tr-desc">{t("descriptionLabel")}</Label>
              <Input
                id="tr-desc"
                value={description}
                placeholder={t("descriptionPlaceholder")}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <p className="col-span-2 rounded-lg bg-bg-subtle px-3 py-2.5 text-[12px] text-fg-muted">
              {t("immutable")}
            </p>
          </DialogBody>
          <DialogFooter>
            <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={create.isPending}
            >
              {t("create")}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// ── Branding ────────────────────────────────────────────────────────────────

export function BrandingSettings() {
  const t = useTranslations("settings.branding");
  const tb = useTranslations("business");
  const { data } = useQuery({
    queryKey: ["settings", "branding"],
    queryFn: getBranding,
  });
  const save = useSave(["settings", "branding"], updateBranding, {
    silent: true,
  });
  const color = data?.color ?? BRAND_COLORS[0];

  return (
    <SettingsPage title={t("title")} description={t("description")}>
      <SettingsSection title={t("brand")}>
        <SettingsRow label={t("color")} description={t("colorHint")} stack>
          <div
            role="radiogroup"
            aria-label={t("color")}
            className="flex flex-wrap gap-2"
          >
            {BRAND_COLORS.map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={color === c}
                aria-label={c}
                onClick={() => save.mutate({ color: c })}
                className={cn(
                  "grid size-7 place-items-center rounded-full ring-offset-2 ring-offset-bg transition-[box-shadow,transform] hover:scale-110",
                  color === c && "ring-2 ring-fg/30",
                )}
                style={{ background: c }}
              >
                {color === c && (
                  <Check className="size-3.5 text-white" strokeWidth={3} />
                )}
              </button>
            ))}
          </div>
        </SettingsRow>
        <SettingsRow
          label={t("icon")}
          description={t("iconHint")}
          icon={
            <span
              className="grid size-10 shrink-0 place-items-center rounded-lg text-[12px] font-semibold text-white transition-colors duration-300"
              style={{ background: color }}
            >
              AZ
            </span>
          }
        >
          <ComingSoon />
        </SettingsRow>
      </SettingsSection>

      <SettingsSection
        title={t("preview")}
        description={t("previewHint")}
        action={
          <Button asChild size="sm" variant="ghost">
            <Link href="/c/plateau-zellige-30">
              {t("openCheckout")}
              <ExternalLink />
            </Link>
          </Button>
        }
      >
        <div className="grid place-items-center bg-bg-subtle/70 px-4 py-10">
          <div className="w-full max-w-[320px] rounded-xl border border-border bg-bg p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_24px_-12px_rgb(0_0_0/0.12)]">
            <div className="flex items-center gap-2.5">
              <span
                className="grid size-7 place-items-center rounded-md text-[10px] font-semibold text-white transition-colors duration-300"
                style={{ background: color }}
              >
                AZ
              </span>
              <span className="text-[13px] font-medium">{tb("name")}</span>
            </div>
            <p className="mt-5 text-[12px] text-fg-muted">{t("previewItem")}</p>
            <p className="mt-1 text-[24px] font-medium tracking-[-0.01em]">
              <Money value={45000} />
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <div
                className="h-9 rounded-lg border border-border px-3 text-[12px] leading-9 text-fg-subtle"
                dir="ltr"
              >
                1234 1234 1234 1234
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="h-9 rounded-lg border border-border px-3 text-[12px] leading-9 text-fg-subtle">
                  MM / YY
                </div>
                <div className="h-9 rounded-lg border border-border px-3 text-[12px] leading-9 text-fg-subtle">
                  CVC
                </div>
              </div>
            </div>
            <div
              className="mt-4 h-9 rounded-lg text-center text-[13px] font-medium leading-9 text-white transition-colors duration-300"
              style={{ background: color }}
            >
              {t("pay")}
            </div>
          </div>
        </div>
      </SettingsSection>
    </SettingsPage>
  );
}

// ── Billing ─────────────────────────────────────────────────────────────────

export function BillingSettings() {
  const t = useTranslations("settings.billing");
  const format = useFormatter();
  const { mode } = useMode();
  const { data } = useQuery({
    queryKey: ["settings", "statements", mode],
    queryFn: () => listFeeStatements(mode),
  });

  return (
    <SettingsPage title={t("title")} description={t("description")}>
      <SettingsSection title={t("plan")}>
        <SettingsRow label={t("standard")} description={t("standardHint")}>
          <span className="inline-flex h-6 items-center rounded-full bg-accent-soft px-2.5 text-[12px] text-accent">
            {t("current")}
          </span>
        </SettingsRow>
        <SettingsRow label={t("vat")} description={t("vatHint")} />
      </SettingsSection>

      <SettingsSection
        title={t("statements")}
        description={t("statementsHint")}
      >
        {!data ? (
          <RowsSkeleton rows={2} />
        ) : data.length === 0 ? (
          <SettingsRow label={t("emptyTitle")} description={t("emptyBody")} />
        ) : (
          data.map((s) => (
            <SettingsRow
              key={s.month}
              label={
                <span className="flex items-center gap-2 capitalize">
                  {format.dateTime(new Date(s.month), {
                    month: "long",
                    year: "numeric",
                  })}
                  {s.current && (
                    <span className="inline-flex h-5 items-center text-[12px] font-normal normal-case text-fg-muted">
                      {t("inProgress")}
                    </span>
                  )}
                </span>
              }
              description={t("payments", { count: s.payments })}
            >
              <Money value={s.fees} className="text-[13px] font-medium" />
              <Tooltip content={t("downloadSoon")}>
                <span>
                  <Button size="sm" variant="ghost" disabled>
                    PDF
                  </Button>
                </span>
              </Tooltip>
            </SettingsRow>
          ))
        )}
      </SettingsSection>
    </SettingsPage>
  );
}
