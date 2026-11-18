"use client";

// Account activation: a modal over the dashboard, step by step (business type, details, owner,
// bank account, public details, review). Each step saves when the merchant continues.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Clock,
  Fingerprint,
  Loader2,
  X,
} from "@/components/ui/icons";
import { useTranslations } from "next-intl";
import { useQueryState } from "nuqs";
import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/menu";
import { Checkbox } from "@/components/ui/primitives";
import {
  approveActivation,
  getActivation,
  INDUSTRIES,
  saveActivationStep,
  STEPS,
  submitActivation,
  type Activation,
  type BusinessType,
  type Industry,
  type LegalForm,
  type OwnerRole,
  type StepKey,
} from "@/mock/onboarding";
import { formatMoney } from "@/lib/money";
import {
  ageOn,
  bankFromRib,
  cnieOk,
  descriptorOk,
  EMAIL,
  formatDate,
  formatMobile,
  formatRib,
  iceOk,
  mobileOk,
  normalizeCnie,
  normalizeDescriptor,
  onlyDigits,
  parseDate,
  rcOk,
  ribKeyOk,
  taxIdOk,
  websiteOk,
  withRibKey,
} from "@/lib/morocco";
import { cn } from "@/lib/utils";
import { useMode } from "../app/providers";
import { Form } from "@/components/ui/form";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Stage, StageActive } from "../ui/stage";

type Err = Record<string, string>;
const TEST_RIB = withRibKey("2307800000012345678901");

const control =
  "h-10 w-full min-w-0 rounded-lg border border-border-input bg-input hover:border-border-input-hover px-3 text-[14px] text-fg outline-none transition-[border-color,box-shadow] placeholder:text-fg-subtle focus-visible:border-focus aria-invalid:border-danger disabled:opacity-50";

// ── Entry: a modal over the dashboard, opened with ?activate (optionally ?activate=<step>) ──

/** Opens the activation modal from anywhere in the dashboard. */
export function useOpenActivation() {
  const [, setParam] = useQueryState("activate");
  return React.useCallback(
    (step?: StepKey) => void setParam(step ?? "start"),
    [setParam],
  );
}

export function ActivationDialog() {
  const t = useTranslations("activation");
  const [param, setParam] = useQueryState("activate");
  const open = param !== null;
  const { data } = useQuery({
    queryKey: ["activation"],
    queryFn: getActivation,
    enabled: open,
  });
  const close = () => void setParam(null);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent
        hideClose
        // Typed details live in the step until Continue saves them: don't lose them to a stray click
        onInteractOutside={(e) => e.preventDefault()}
        // Land in the step, not on the close button
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          requestAnimationFrame(() =>
            document
              .querySelector<HTMLElement>(
                "[data-activation-body] [role=radio][tabindex='0'], [data-activation-body] input, [data-activation-body] textarea",
              )
              ?.focus({ preventScroll: true }),
          );
        }}
        className="top-[6vh] flex max-h-[calc(100dvh-12vh)] max-w-[520px] flex-col overflow-hidden rounded-xl p-0 md:top-[8vh] md:max-h-[calc(100dvh-16vh)]"
      >
        <DialogTitle className="sr-only">{t("title")}</DialogTitle>
        <DialogDescription className="sr-only">{t("intro")}</DialogDescription>
        <button
          type="button"
          onClick={close}
          aria-label={t("close")}
          className="absolute end-3 top-3.5 z-10 grid size-7 place-items-center rounded-md text-fg-muted outline-none transition-colors hover:bg-bg-hover hover:text-fg focus-visible:bg-bg-hover focus-visible:text-fg"
        >
          <X className="size-4" />
        </button>
        {!data ? (
          <div className="h-[420px]" />
        ) : data.status === "in_review" || data.status === "active" ? (
          <Submitted a={data} onClose={close} />
        ) : (
          <Steps a={data} param={param} setParam={(k) => void setParam(k)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

// ── Steps ───────────────────────────────────────────────────────────────────

const firstOpen = (a: Activation) => {
  const i = STEPS.findIndex((k) => k !== "review" && !a.done.includes(k));
  return i === -1 ? STEPS.length - 1 : i;
};

/** The footer lives outside the sliding step; the step on screen tells it what to do. */
type FooterMeta = { label?: string; busy: boolean; hasBack: boolean };
type FooterActions = { submit: () => void; back?: () => void };
const FooterCtx = React.createContext<{
  actions: React.RefObject<FooterActions | null>;
  setMeta: (m: FooterMeta) => void;
} | null>(null);

function Steps({
  a,
  param,
  setParam,
}: {
  a: Activation;
  param: string | null;
  setParam: (k: StepKey) => void;
}) {
  const t = useTranslations("activation");
  const qc = useQueryClient();
  const open = firstOpen(a);
  const reachable = (k: StepKey) => STEPS.indexOf(k) <= open;
  const step: StepKey =
    param && (STEPS as string[]).includes(param) && reachable(param as StepKey)
      ? (param as StepKey)
      : STEPS[open];
  const index = STEPS.indexOf(step);
  const [dir, setDir] = React.useState(1);
  const body = React.useRef<HTMLDivElement>(null);

  const actions = React.useRef<FooterActions | null>(null);
  const [meta, setMetaState] = React.useState<FooterMeta>({
    busy: false,
    hasBack: false,
  });
  const setMeta = React.useCallback(
    (m: FooterMeta) =>
      setMetaState((p) =>
        p.label === m.label && p.busy === m.busy && p.hasBack === m.hasBack
          ? p
          : m,
      ),
    [],
  );
  const footer = React.useMemo(() => ({ actions, setMeta }), [setMeta]);

  const go = React.useCallback(
    (k: StepKey) => {
      setDir(STEPS.indexOf(k) >= index ? 1 : -1);
      setParam(k);
      body.current?.scrollTo({ top: 0 });
    },
    [index, setParam],
  );

  const save = useMutation({
    mutationFn: saveActivationStep,
    onSuccess: (next) => {
      qc.setQueryData(["activation"], next);
      // Editing from the review page goes straight back to it
      go(firstOpen(next) === STEPS.length - 1 ? "review" : STEPS[index + 1]);
    },
  });

  const props: StepProps = {
    a,
    busy: save.isPending,
    save: (p) => save.mutate(p),
    back: index > 0 ? () => go(STEPS[index - 1]) : undefined,
    go,
  };

  return (
    <FooterCtx.Provider value={footer}>
      {/* Hairline progress along the top edge */}
      <div className="h-0.5 shrink-0 bg-bg-muted" aria-hidden>
        <div
          className="h-full bg-accent transition-[width] duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
          style={{ width: `${((index + 1) / STEPS.length) * 100}%` }}
        />
      </div>

      <div
        ref={body}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-6 pb-7 pt-7 sm:px-8"
      >
        <Stage stepKey={step} dir={dir}>
          <p className="mb-2 text-[12px] text-fg-subtle">
            {t("stepOf", { n: index + 1, total: STEPS.length })}
          </p>
          {step === "type" && <TypeStep {...props} />}
          {step === "business" && <BusinessStep {...props} />}
          {step === "owner" && <OwnerStep {...props} />}
          {step === "bank" && <BankStep {...props} />}
          {step === "public" && <PublicStep {...props} />}
          {step === "review" && <ReviewStep {...props} />}
        </Stage>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-t border-border bg-bg px-6 py-3.5 sm:px-8">
        {meta.hasBack && (
          <Button
            type="button"
            variant="ghost"
            className="h-9 rounded-lg px-3 text-[13px]"
            disabled={meta.busy}
            onClick={() => actions.current?.back?.()}
          >
            <ArrowLeft className="rtl:rotate-180" />
            {t("back")}
          </Button>
        )}
        <Button
          type="button"
          variant="primary"
          aria-busy={meta.busy || undefined}
          onClick={() => !meta.busy && actions.current?.submit()}
          className="ms-auto h-9 min-w-[112px] rounded-lg px-4 text-[13px] aria-busy:opacity-100"
        >
          {meta.busy && <Loader2 className="animate-spin" />}
          {meta.label ?? t("continue")}
        </Button>
      </div>
    </FooterCtx.Provider>
  );
}

// ── Shared pieces ───────────────────────────────────────────────────────────

type SavePatch = Parameters<typeof saveActivationStep>[0];
interface StepProps {
  a: Activation;
  busy: boolean;
  save: (p: SavePatch) => void;
  back?: () => void;
  go: (k: StepKey) => void;
}

function StepForm({
  title,
  body,
  children,
  onSubmit,
  back,
  busy,
  submitLabel,
}: {
  title: React.ReactNode;
  body?: React.ReactNode;
  children: React.ReactNode;
  onSubmit: () => void;
  back?: () => void;
  busy: boolean;
  submitLabel?: string;
}) {
  const footer = React.useContext(FooterCtx);
  const active = React.useContext(StageActive);
  const run = () => !busy && onSubmit();

  // Only the step on screen drives the footer (not the one fading out)
  React.useLayoutEffect(() => {
    if (active && footer) footer.actions.current = { submit: run, back };
  });
  React.useEffect(() => {
    if (active && footer)
      footer.setMeta({ label: submitLabel, busy, hasBack: !!back });
  }, [active, footer, submitLabel, busy, back]);

  return (
    <Form noValidate onSubmit={run} className="flex flex-col">
      <h1 className="text-[20px] font-medium leading-tight tracking-[-0.015em]">
        {title}
      </h1>
      {body && (
        <p className="mt-2 text-[14px] leading-relaxed text-fg-muted">{body}</p>
      )}
      <div className="mt-7 flex flex-col gap-8">{children}</div>
      {/* Enter in a field submits the step */}
      <button type="submit" tabIndex={-1} aria-hidden className="sr-only" />
    </Form>
  );
}

function Group({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col gap-5",
        title && "border-t border-border pt-7",
      )}
    >
      {title && <h2 className="text-[14px] font-medium">{title}</h2>}
      {children}
    </section>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  optional,
  className,
  children,
}: {
  id: string;
  label: string;
  hint?: React.ReactNode;
  error?: string;
  optional?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const t = useTranslations("activation");
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <label
        htmlFor={id}
        className="flex items-baseline gap-2 text-[13px] font-medium"
      >
        {label}
        {optional && (
          <span className="text-[12px] font-normal text-fg-subtle">
            {t("optional")}
          </span>
        )}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-[12px] text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[12px] leading-relaxed text-fg-subtle">{hint}</p>
      ) : null}
    </div>
  );
}

/** Controlled form state with errors shown after the first submit. */
function useStepState<T extends Record<string, string>>(
  initial: T,
  validate: (v: T) => Err,
) {
  const t = useTranslations("activation.errors");
  const [v, setV] = React.useState(initial);
  const [shown, setShown] = React.useState(false);
  const raw = shown ? validate(v) : {};
  const errors: Err = Object.fromEntries(
    Object.entries(raw).map(([k, key]) => [k, t(key)]),
  );
  const set = <K extends keyof T>(k: K, value: T[K]) =>
    setV((x) => ({ ...x, [k]: value }));
  const submit = (fn: (v: T) => void) => {
    setShown(true);
    const e = validate(v);
    const first = Object.keys(e)[0];
    if (first) {
      document.getElementById(`f-${first}`)?.focus();
      return;
    }
    fn(v);
  };
  const field = (k: keyof T & string) => ({
    id: `f-${k}`,
    value: v[k],
    "aria-invalid": errors[k] ? true : undefined,
    "aria-describedby": errors[k] ? `f-${k}-error` : undefined,
  });
  return { v, set, errors, submit, field };
}

function Select<T extends string>({
  id,
  value,
  options,
  placeholder,
  onChange,
  invalid,
}: {
  id: string;
  value: T | "";
  options: { value: T; label: string }[];
  placeholder?: string;
  onChange: (v: T) => void;
  invalid?: boolean;
}) {
  const current = options.find((o) => o.value === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        id={id}
        aria-invalid={invalid || undefined}
        className={cn(
          control,
          "flex items-center justify-between gap-2 text-start data-[state=open]:border-border-strong",
        )}
      >
        <span className={cn("truncate", !current && "text-fg-subtle")}>
          {current?.label ?? placeholder}
        </span>
        <ChevronDown className="size-4 shrink-0 text-fg-muted" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-[320px] w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto"
      >
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(v) => onChange(v as T)}
        >
          {options.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value}>
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function PhoneInput({
  value,
  onChange,
  ...rest
}: { value: string; onChange: (v: string) => void } & Omit<
  React.ComponentProps<"input">,
  "value" | "onChange"
>) {
  return (
    <div
      dir="ltr"
      className={cn(
        control,
        "flex items-center gap-2 px-0 focus-within:border-focus",
        rest["aria-invalid"] && "border-danger",
      )}
    >
      <span className="ps-3 text-fg-muted">+212</span>
      <input
        {...rest}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        value={value}
        onChange={(e) => onChange(formatMobile(e.target.value))}
        placeholder="6 12 34 56 78"
        className="num h-full min-w-0 flex-1 bg-transparent pe-3 outline-none placeholder:text-fg-subtle"
      />
    </div>
  );
}

const legalType = (type: BusinessType | null) =>
  type === "company" || type === "association";
const ownerName = (a: Activation) =>
  `${a.owner.firstName} ${a.owner.lastName}`.trim();
const holderDefault = (a: Activation) =>
  legalType(a.type) ? a.business.legalName : ownerName(a);

// ── 1. Business type ────────────────────────────────────────────────────────

const TYPES: BusinessType[] = ["individual", "auto", "company", "association"];

function TypeStep({ a, busy, save, back }: StepProps) {
  const t = useTranslations("activation");
  const [value, setValue] = React.useState<BusinessType | null>(a.type);
  const [error, setError] = React.useState(false);
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);

  const move = (e: React.KeyboardEvent, i: number) => {
    const dir =
      e.key === "ArrowDown" || e.key === "ArrowRight"
        ? 1
        : e.key === "ArrowUp" || e.key === "ArrowLeft"
          ? -1
          : 0;
    if (!dir) return;
    e.preventDefault();
    const n = (i + dir + TYPES.length) % TYPES.length;
    setValue(TYPES[n]);
    refs.current[n]?.focus();
  };

  return (
    <StepForm
      title={t("type.title")}
      body={t("type.body")}
      busy={busy}
      back={back}
      onSubmit={() => (value ? save({ step: "type", value }) : setError(true))}
    >
      <div>
        <div
          role="radiogroup"
          aria-label={t("type.title")}
          aria-invalid={error || undefined}
          className={cn(
            "overflow-hidden rounded-xl border",
            error ? "border-danger" : "border-border",
          )}
        >
          {TYPES.map((key, i) => {
            const checked = value === key;
            return (
              <button
                key={key}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={checked}
                tabIndex={checked || (!value && i === 0) ? 0 : -1}
                onClick={() => {
                  setValue(key);
                  setError(false);
                }}
                onKeyDown={(e) => move(e, i)}
                className={cn(
                  "flex w-full items-start gap-3.5 px-4 py-3.5 text-start transition-colors focus-visible:outline-none focus-visible:bg-bg-subtle",
                  i > 0 && "border-t border-border",
                  checked ? "bg-bg-subtle" : "hover:bg-bg-subtle/60",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border transition-colors",
                    checked
                      ? "border-accent bg-accent"
                      : "border-border-strong bg-bg",
                  )}
                >
                  {checked && <span className="size-1.5 rounded-full bg-bg" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-medium">
                    {t(`type.${key}.title`)}
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-relaxed text-fg-muted">
                    {t(`type.${key}.body`)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {error && (
          <p className="mt-2 text-[12px] text-danger">{t("errors.type")}</p>
        )}
      </div>
    </StepForm>
  );
}

// ── 2. Business details ─────────────────────────────────────────────────────

function BusinessStep({ a, busy, save, back }: StepProps) {
  const t = useTranslations("activation");
  const type = a.type ?? "individual";
  const needsIce = type === "company" || type === "auto";
  const b = a.business;
  const { v, set, errors, submit, field } = useStepState(
    {
      name: b.name,
      industry: b.industry as string,
      description: b.description,
      website: b.website,
      legalName: b.legalName,
      legalForm: b.legalForm as string,
      ice: b.ice,
      taxId: b.taxId,
      rc: b.rc,
      rcCourt: b.rcCourt,
      regNumber: b.regNumber,
      address: b.address,
      city: b.city,
    },
    (v) => {
      const e: Err = {};
      if (!v.name.trim()) e.name = "required";
      if (!v.industry) e.industry = "required";
      if (!v.description.trim()) e.description = "required";
      if (v.website.trim() && !websiteOk(v.website)) e.website = "website";
      if (legalType(type) && !v.legalName.trim()) e.legalName = "required";
      if (needsIce && !v.ice.trim()) e.ice = "required";
      else if (v.ice.trim() && type !== "individual" && !iceOk(v.ice))
        e.ice = "ice";
      if (needsIce && !taxIdOk(v.taxId))
        e.taxId = v.taxId.trim() ? "taxId" : "required";
      if (type === "company" && !rcOk(v.rc))
        e.rc = v.rc.trim() ? "rc" : "required";
      if (type === "company" && !v.rcCourt.trim()) e.rcCourt = "required";
      if (type === "association" && !v.regNumber.trim())
        e.regNumber = "required";
      if (!v.address.trim()) e.address = "required";
      if (!v.city.trim()) e.city = "required";
      return e;
    },
  );

  return (
    <StepForm
      title={t(
        type === "individual" ? "business.titleIndividual" : "business.title",
      )}
      body={t("business.body")}
      busy={busy}
      back={back}
      onSubmit={() =>
        submit((v) =>
          save({
            step: "business",
            value: {
              ...v,
              industry: v.industry as Industry,
              legalForm: v.legalForm as LegalForm,
              ice: onlyDigits(v.ice),
              name: v.name.trim(),
              website: v.website.trim(),
            },
          }),
        )
      }
    >
      <Group>
        <Field
          id="f-name"
          label={t(
            type === "individual" ? "business.nameIndividual" : "business.name",
          )}

          error={errors.name}
        >
          <input
            {...field("name")}
            dir="auto"
            onChange={(e) => set("name", e.target.value)}
            autoComplete="organization"
            className={cn(control, "rtl:text-right")}
          />
        </Field>
        <Field
          id="f-industry"
          label={t("business.industry")}
          error={errors.industry}
        >
          <Select
            id="f-industry"
            value={v.industry as Industry | ""}
            placeholder={t("business.industryPlaceholder")}
            invalid={!!errors.industry}
            onChange={(x) => set("industry", x)}
            options={INDUSTRIES.map((k) => ({
              value: k,
              label: t(`business.industries.${k}`),
            }))}
          />
        </Field>
        <Field
          id="f-description"
          label={t("business.description")}

          error={errors.description}
        >
          <textarea
            {...field("description")}
            dir="auto"
            rows={3}
            onChange={(e) => set("description", e.target.value)}
            placeholder={t("business.descriptionPlaceholder")}
            className={cn(
              control,
              "h-auto resize-none py-2.5 leading-relaxed rtl:text-right",
            )}
          />
        </Field>
        <Field
          id="f-website"
          label={t("business.website")}
          optional
          error={errors.website}
        >
          <input
            {...field("website")}
            dir="ltr"
            inputMode="url"
            autoComplete="url"
            onChange={(e) => set("website", e.target.value)}
            placeholder={t("business.websitePlaceholder")}
            className={cn(control, "text-start")}
          />
        </Field>
      </Group>

      {type !== "individual" && (
        <Group title={t("business.legal")}>
          {legalType(type) && (
            <Field
              id="f-legalName"
              label={t("business.legalName")}
              hint={t("business.legalNameHint")}
              error={errors.legalName}
            >
              <input
                {...field("legalName")}
                dir="auto"
                onChange={(e) => set("legalName", e.target.value)}
                className={cn(control, "rtl:text-right")}
              />
            </Field>
          )}
          {type === "company" && (
            <Field id="f-legalForm" label={t("business.legalForm")}>
              <Select
                id="f-legalForm"
                value={v.legalForm as LegalForm}
                onChange={(x) => set("legalForm", x)}
                options={(
                  ["sarl", "sarlau", "sa", "snc", "other"] as LegalForm[]
                ).map((k) => ({ value: k, label: t(`business.forms.${k}`) }))}
              />
            </Field>
          )}
          <Field
            id="f-ice"
            label={t("business.ice")}
            hint={t("business.iceHint")}
            error={errors.ice}
            optional={type === "association"}
          >
            <input
              {...field("ice")}
              dir="ltr"
              inputMode="numeric"
              maxLength={15}
              onChange={(e) =>
                set("ice", onlyDigits(e.target.value).slice(0, 15))
              }
              placeholder="001234567000089"
              className={cn(control, "num text-start tracking-wide")}
            />
          </Field>
          {needsIce && (
            <Field
              id="f-taxId"
              label={t("business.taxId")}
              error={errors.taxId}
            >
              <input
                {...field("taxId")}
                dir="ltr"
                inputMode="numeric"
                onChange={(e) =>
                  set("taxId", onlyDigits(e.target.value).slice(0, 10))
                }
                className={cn(control, "num text-start")}
              />
            </Field>
          )}
          {type === "company" && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field id="f-rc" label={t("business.rc")} error={errors.rc}>
                <input
                  {...field("rc")}
                  dir="ltr"
                  inputMode="numeric"
                  onChange={(e) =>
                    set("rc", onlyDigits(e.target.value).slice(0, 8))
                  }
                  className={cn(control, "num text-start")}
                />
              </Field>
              <Field
                id="f-rcCourt"
                label={t("business.rcCourt")}
                error={errors.rcCourt}
              >
                <input
                  {...field("rcCourt")}
                  dir="auto"
                  onChange={(e) => set("rcCourt", e.target.value)}
                  placeholder={t("business.cityPlaceholder")}
                  className={cn(control, "rtl:text-right")}
                />
              </Field>
            </div>
          )}
          {type === "association" && (
            <Field
              id="f-regNumber"
              label={t("business.regNumber")}
              hint={t("business.regNumberHint")}
              error={errors.regNumber}
            >
              <input
                {...field("regNumber")}
                dir="auto"
                onChange={(e) => set("regNumber", e.target.value)}
                className={cn(control, "rtl:text-right")}
              />
            </Field>
          )}
        </Group>
      )}

      <Group title={t("business.addressGroup")}>
        <Field
          id="f-address"
          label={t("business.street")}
          hint={
            type === "individual"
              ? t("business.streetHintIndividual")
              : undefined
          }
          error={errors.address}
        >
          <input
            {...field("address")}
            dir="auto"
            autoComplete="street-address"
            onChange={(e) => set("address", e.target.value)}
            className={cn(control, "rtl:text-right")}
          />
        </Field>
        <Field
          id="f-city"
          label={t("business.city")}
          error={errors.city}
          className="sm:max-w-[260px]"
        >
          <input
            {...field("city")}
            dir="auto"
            autoComplete="address-level2"
            onChange={(e) => set("city", e.target.value)}
            placeholder={t("business.cityPlaceholder")}
            className={cn(control, "rtl:text-right")}
          />
        </Field>
      </Group>
    </StepForm>
  );
}

// ── 3. Owner ────────────────────────────────────────────────────────────────

function OwnerStep({ a, busy, save, back }: StepProps) {
  const t = useTranslations("activation");
  const o = a.owner;
  const withRole = legalType(a.type);
  const { v, set, errors, submit, field } = useStepState(
    {
      firstName: o.firstName,
      lastName: o.lastName,
      cnie: o.cnie,
      dob: o.dob,
      phone: o.phone,
      role: o.role as string,
    },
    (v) => {
      const e: Err = {};
      if (!v.firstName.trim()) e.firstName = "required";
      if (!v.lastName.trim()) e.lastName = "required";
      if (!cnieOk(v.cnie)) e.cnie = v.cnie.trim() ? "cnie" : "required";
      const birth = parseDate(v.dob);
      if (!birth) e.dob = v.dob.trim() ? "dob" : "required";
      else if (ageOn(birth) < 18) e.dob = "age";
      else if (ageOn(birth) > 120) e.dob = "dob";
      if (!mobileOk(v.phone)) e.phone = v.phone.trim() ? "phone" : "required";
      return e;
    },
  );

  return (
    <StepForm
      title={t(
        a.type === "individual" || a.type === "auto"
          ? "owner.titleSelf"
          : "owner.title",
      )}
      body={t("owner.body")}
      busy={busy}
      back={back}
      onSubmit={() =>
        submit((v) =>
          save({
            step: "owner",
            value: {
              ...v,
              firstName: v.firstName.trim(),
              lastName: v.lastName.trim(),
              cnie: normalizeCnie(v.cnie),
              role: v.role as OwnerRole,
            },
          }),
        )
      }
    >
      <Group>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            id="f-firstName"
            label={t("owner.firstName")}
            error={errors.firstName}
          >
            <input
              {...field("firstName")}
              dir="auto"
              autoComplete="given-name"
              onChange={(e) => set("firstName", e.target.value)}
              className={cn(control, "rtl:text-right")}
            />
          </Field>
          <Field
            id="f-lastName"
            label={t("owner.lastName")}
            error={errors.lastName}
          >
            <input
              {...field("lastName")}
              dir="auto"
              autoComplete="family-name"
              onChange={(e) => set("lastName", e.target.value)}
              className={cn(control, "rtl:text-right")}
            />
          </Field>
        </div>
        {withRole && (
          <Field
            id="f-role"
            label={t("owner.role")}
            className="sm:max-w-[260px]"
          >
            <Select
              id="f-role"
              value={v.role as OwnerRole}
              onChange={(x) => set("role", x)}
              options={(
                ["manager", "director", "president", "other"] as OwnerRole[]
              ).map((k) => ({ value: k, label: t(`owner.roles.${k}`) }))}
            />
          </Field>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            id="f-cnie"
            label={t("owner.cnie")}
            hint={t("owner.cnieHint")}
            error={errors.cnie}
          >
            <input
              {...field("cnie")}
              dir="ltr"
              autoCapitalize="characters"
              onChange={(e) =>
                set("cnie", normalizeCnie(e.target.value).slice(0, 9))
              }
              placeholder="BE123456"
              className={cn(control, "num text-start tracking-wide")}
            />
          </Field>
          <Field id="f-dob" label={t("owner.dob")} error={errors.dob}>
            <input
              {...field("dob")}
              dir="ltr"
              inputMode="numeric"
              autoComplete="bday"
              onChange={(e) => set("dob", formatDate(e.target.value, v.dob))}
              placeholder={t("owner.dobPlaceholder")}
              className={cn(control, "num text-start")}
            />
          </Field>
        </div>
        <Field
          id="f-phone"
          label={t("owner.phone")}
          hint={t("owner.contact", { email: a.contactEmail })}
          error={errors.phone}
          className="sm:max-w-[260px]"
        >
          <PhoneInput
            id="f-phone"
            value={v.phone}
            onChange={(x) => set("phone", x)}
            aria-invalid={errors.phone ? true : undefined}
            aria-describedby={errors.phone ? "f-phone-error" : undefined}
          />
        </Field>
      </Group>

      <div className="flex items-start gap-3.5 rounded-xl border border-border p-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-bg-muted text-fg-muted">
          <Fingerprint className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium">
            {t("owner.eid")}
            <span className="text-[12px] font-normal text-fg-subtle">
              {t("soon")}
            </span>
          </p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-fg-muted">
            {t("owner.eidBody")}
          </p>
        </div>
      </div>
    </StepForm>
  );
}

// ── 4. Bank account ─────────────────────────────────────────────────────────

function BankStep({ a, busy, save, back }: StepProps) {
  const t = useTranslations("activation");
  const expected = holderDefault(a);
  const { v, set, errors, submit, field } = useStepState(
    { rib: formatRib(a.bank.rib), holder: a.bank.holder || expected },
    (v) => {
      const e: Err = {};
      const d = onlyDigits(v.rib);
      if (d.length !== 24) e.rib = d.length ? "rib" : "required";
      else if (!ribKeyOk(d)) e.rib = "ribKey";
      if (!v.holder.trim()) e.holder = "required";
      return e;
    },
  );
  const d = onlyDigits(v.rib);
  const bank = bankFromRib(d);
  const complete = d.length === 24;
  const keyOk = complete && ribKeyOk(d);

  return (
    <StepForm
      title={t("bank.title")}
      body={t("bank.body")}
      busy={busy}
      back={back}
      onSubmit={() =>
        submit((v) =>
          save({
            step: "bank",
            value: { rib: onlyDigits(v.rib), holder: v.holder.trim() },
          }),
        )
      }
    >
      <Group>
        <Field
          id="f-rib"
          label={t("bank.rib")}
          hint={!complete && t("bank.ribHint")}
          error={errors.rib}
        >
          <input
            {...field("rib")}
            dir="ltr"
            inputMode="numeric"
            autoComplete="off"
            onChange={(e) => set("rib", formatRib(e.target.value))}
            placeholder="000 000 0000 0000 0000 0000 00"
            className={cn(control, "num text-start tracking-wide")}
          />
          {d.length >= 3 && !errors.rib && (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
              <span className={bank ? "text-fg-secondary" : "text-fg-subtle"}>
                {bank ?? t("bank.unknownBank")}
              </span>
              {complete && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1",
                    keyOk ? "text-success" : "text-danger",
                  )}
                >
                  {keyOk ? <Check className="size-3.5" /> : null}
                  {keyOk ? t("bank.keyOk") : t("errors.ribKey")}
                </span>
              )}
            </p>
          )}
        </Field>
        <Field
          id="f-holder"
          label={t("bank.holder")}
          hint={expected ? t("bank.holderHint", { name: expected }) : undefined}
          error={errors.holder}
        >
          <input
            {...field("holder")}
            dir="auto"
            onChange={(e) => set("holder", e.target.value)}
            className={cn(control, "rtl:text-right")}
          />
        </Field>
      </Group>
      <p className="-mt-3 text-[12px] text-fg-subtle">
        {t("bank.testRib")}{" "}
        <button
          type="button"
          className="underline decoration-border-strong underline-offset-4 hover:text-fg-muted"
          onClick={() => set("rib", formatRib(TEST_RIB))}
        >
          {t("bank.fill")}
        </button>
      </p>
    </StepForm>
  );
}

// ── 5. Public details ───────────────────────────────────────────────────────

function PublicStep({ a, busy, save, back }: StepProps) {
  const t = useTranslations("activation");
  const p = a.public;
  const { v, set, errors, submit, field } = useStepState(
    {
      descriptor:
        p.descriptor || normalizeDescriptor(a.business.name).slice(0, 22),
      supportEmail: p.supportEmail,
      supportPhone: p.supportPhone,
    },
    (v) => {
      const e: Err = {};
      if (!descriptorOk(v.descriptor))
        e.descriptor = v.descriptor.trim() ? "descriptor" : "required";
      if (!EMAIL.test(v.supportEmail.trim()))
        e.supportEmail = v.supportEmail.trim() ? "email" : "required";
      if (v.supportPhone.trim() && !mobileOk(v.supportPhone))
        e.supportPhone = "phone";
      return e;
    },
  );

  return (
    <StepForm
      title={t("public.title")}
      body={t("public.body")}
      busy={busy}
      back={back}
      onSubmit={() =>
        submit((v) =>
          save({
            step: "public",
            value: {
              descriptor: v.descriptor.trim(),
              supportEmail: v.supportEmail.trim(),
              supportPhone: v.supportPhone,
            },
          }),
        )
      }
    >
      <Group>
        <Field
          id="f-descriptor"
          label={t("public.descriptor")}
          hint={t("public.descriptorHint")}
          error={errors.descriptor}
        >
          <div className="relative">
            <input
              {...field("descriptor")}
              dir="ltr"
              maxLength={22}
              autoCapitalize="characters"
              onChange={(e) =>
                set(
                  "descriptor",
                  normalizeDescriptor(e.target.value).slice(0, 22),
                )
              }
              className={cn(control, "pe-14 text-start tracking-wide")}
            />
            <span className="num pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[12px] text-fg-subtle">
              {v.descriptor.length}/22
            </span>
          </div>
        </Field>
        <div className="rounded-xl border border-border px-4 py-3.5">
          <p className="text-[12px] text-fg-subtle">{t("public.preview")}</p>
          <div
            dir="ltr"
            className="mt-2.5 flex items-center gap-4 font-mono text-[12px]"
          >
            <span className="text-fg-subtle">
              {new Intl.DateTimeFormat("fr-MA", {
                day: "2-digit",
                month: "2-digit",
              }).format(new Date())}
            </span>
            <span className="min-w-0 flex-1 truncate">
              {v.descriptor.trim() || "—"}
            </span>
            <span className="text-fg-muted">{formatMoney(-125000, "fr")}</span>
          </div>
        </div>
      </Group>
      <Group title={t("public.support")}>
        <Field
          id="f-supportEmail"
          label={t("public.supportEmail")}
          hint={t("public.supportEmailHint")}
          error={errors.supportEmail}
        >
          <input
            {...field("supportEmail")}
            dir="ltr"
            type="email"
            autoComplete="email"
            onChange={(e) => set("supportEmail", e.target.value)}
            className={cn(control, "text-start")}
          />
        </Field>
        <Field
          id="f-supportPhone"
          label={t("public.supportPhone")}
          optional
          error={errors.supportPhone}
          className="sm:max-w-[260px]"
        >
          <PhoneInput
            id="f-supportPhone"
            value={v.supportPhone}
            onChange={(x) => set("supportPhone", x)}
            aria-invalid={errors.supportPhone ? true : undefined}
            aria-describedby={
              errors.supportPhone ? "f-supportPhone-error" : undefined
            }
          />
        </Field>
      </Group>
    </StepForm>
  );
}

// ── 6. Review ───────────────────────────────────────────────────────────────

function ReviewStep({ a, back, go }: StepProps) {
  const t = useTranslations("activation");
  const qc = useQueryClient();
  const [agreed, setAgreed] = React.useState(false);
  const [tried, setTried] = React.useState(false);
  const submit = useMutation({
    mutationFn: submitActivation,
    onSuccess: (next) => {
      qc.setQueryData(["activation"], next);
      void qc.invalidateQueries({ queryKey: ["settings"] });
      window.scrollTo({ top: 0 });
    },
  });
  const type = a.type ?? "individual";
  const b = a.business;
  const o = a.owner;
  const rib = onlyDigits(a.bank.rib);
  const dash = t("review.none");

  const sections: { step: StepKey; rows: [string, React.ReactNode][] }[] = [
    { step: "type", rows: [[t("steps.type"), t(`type.${type}.title`)]] },
    {
      step: "business",
      rows: [
        [
          t(
            type === "individual" ? "business.nameIndividual" : "business.name",
          ),
          b.name,
        ],
        [
          t("business.industry"),
          b.industry ? t(`business.industries.${b.industry}`) : dash,
        ],
        [t("business.description"), b.description],
        [t("business.website"), b.website || dash],
        ...(legalType(type)
          ? ([[t("business.legalName"), b.legalName]] as [
              string,
              React.ReactNode,
            ][])
          : []),
        ...(type === "company"
          ? ([
              [t("business.legalForm"), t(`business.forms.${b.legalForm}`)],
            ] as [string, React.ReactNode][])
          : []),
        ...(type !== "individual"
          ? ([[t("business.ice"), <Mono key="ice">{b.ice || dash}</Mono>]] as [
              string,
              React.ReactNode,
            ][])
          : []),
        ...(type === "company" || type === "auto"
          ? ([[t("business.taxId"), <Mono key="if">{b.taxId}</Mono>]] as [
              string,
              React.ReactNode,
            ][])
          : []),
        ...(type === "company"
          ? ([
              [
                t("business.rc"),
                <Mono key="rc">{`${b.rc} · ${b.rcCourt}`}</Mono>,
              ],
            ] as [string, React.ReactNode][])
          : []),
        ...(type === "association"
          ? ([[t("business.regNumber"), b.regNumber]] as [
              string,
              React.ReactNode,
            ][])
          : []),
        [t("business.addressGroup"), `${b.address}, ${b.city}`],
      ],
    },
    {
      step: "owner",
      rows: [
        [t("review.name"), `${o.firstName} ${o.lastName}`],
        ...(legalType(type)
          ? ([[t("owner.role"), t(`owner.roles.${o.role}`)]] as [
              string,
              React.ReactNode,
            ][])
          : []),
        [t("owner.cnie"), <Mono key="cnie">{o.cnie}</Mono>],
        [t("owner.dob"), <Mono key="dob">{o.dob}</Mono>],
        [t("owner.phone"), <Mono key="ph">{`+212 ${o.phone}`}</Mono>],
      ],
    },
    {
      step: "bank",
      rows: [
        [t("bank.bank"), bankFromRib(rib) ?? dash],
        [
          t("bank.rib"),
          <Mono key="rib">{`•••• ${rib.slice(18, 22)} ${rib.slice(22)}`}</Mono>,
        ],
        [t("bank.holder"), a.bank.holder],
      ],
    },
    {
      step: "public",
      rows: [
        [t("public.descriptor"), <Mono key="d">{a.public.descriptor}</Mono>],
        [
          t("public.supportEmail"),
          <Mono key="e">{a.public.supportEmail}</Mono>,
        ],
        [
          t("public.supportPhone"),
          a.public.supportPhone ? (
            <Mono key="p">{`+212 ${a.public.supportPhone}`}</Mono>
          ) : (
            dash
          ),
        ],
      ],
    },
  ];

  return (
    <StepForm
      title={t("review.title")}
      body={t("review.body")}
      busy={submit.isPending}
      back={back}
      submitLabel={
        submit.isPending ? t("review.submitting") : t("review.submit")
      }
      onSubmit={() => {
        setTried(true);
        if (agreed) submit.mutate();
      }}
    >
      <div className="flex flex-col gap-3">
        {sections.map((s) => (
          <section key={s.step} className="rounded-xl border border-border">
            <header
              className={cn(
                "flex h-11 items-center justify-between gap-3 px-4",
                s.step !== "type" && "border-b border-border",
              )}
            >
              <h2 className="text-[13px] font-medium">
                {t(`steps.${s.step}`)}
                {s.step === "type" && (
                  <span className="ms-2 font-normal text-fg-muted">
                    {s.rows[0][1]}
                  </span>
                )}
              </h2>
              <button
                type="button"
                onClick={() => go(s.step)}
                className="rounded-md px-2 py-1 text-[12px] font-medium text-fg-muted transition-colors hover:bg-bg-hover hover:text-fg"
              >
                {t("review.edit")}
              </button>
            </header>
            {s.step !== "type" && (
              <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 px-4 py-3.5 text-[13px] sm:grid-cols-[150px_minmax(0,1fr)]">
                {s.rows.map(([k, val]) => (
                  <React.Fragment key={k}>
                    <dt className="text-fg-muted">{k}</dt>
                    <dd className="-mt-2 min-w-0 break-words sm:mt-0">
                      <bdi>{val}</bdi>
                    </dd>
                  </React.Fragment>
                ))}
              </dl>
            )}
          </section>
        ))}
      </div>

      <div>
        <label className="flex cursor-pointer items-start gap-3 text-[13px] leading-relaxed">
          <Checkbox
            checked={agreed}
            onCheckedChange={(c) => setAgreed(c === true)}
            aria-invalid={(tried && !agreed) || undefined}
            className="mt-0.5"
          />
          <span>{t("review.confirm")}</span>
        </label>
        {tried && !agreed && (
          <p className="mt-2 ps-7 text-[12px] text-danger">
            {t("errors.confirm")}
          </p>
        )}
        {submit.isError && (
          <p className="mt-2 ps-7 text-[12px] text-danger">
            {t("errors.submit")}
          </p>
        )}
      </div>
    </StepForm>
  );
}

function Mono({ children }: { children: React.ReactNode }) {
  return (
    <span dir="ltr" className="num inline-block">
      {children}
    </span>
  );
}

// ── Submitted ───────────────────────────────────────────────────────────────

function Submitted({ a, onClose }: { a: Activation; onClose: () => void }) {
  const t = useTranslations("activation.done");
  const qc = useQueryClient();
  const { setMode } = useMode();
  const approve = useMutation({
    mutationFn: approveActivation,
    onSuccess: (next) => qc.setQueryData(["activation"], next),
  });
  const active = a.status === "active";

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-8 pt-12 text-center sm:px-10">
        <Stage stepKey={a.status} dir={1}>
          <div
            className={cn(
              "mx-auto grid size-11 place-items-center rounded-full",
              active
                ? "success-pop bg-accent text-accent-fg"
                : "bg-bg-muted text-fg-muted",
            )}
          >
            {active ? (
              <Check className="size-5" strokeWidth={2.5} />
            ) : (
              <Clock className="size-5" />
            )}
          </div>
          <h2 className="mt-5 text-[18px] font-medium tracking-[-0.015em]">
            {active
              ? t("activeTitle")
              : t("reviewTitle", { name: a.owner.firstName })}
          </h2>
          <p className="mx-auto mt-2 max-w-[38ch] text-[14px] leading-relaxed text-fg-muted">
            {active
              ? t("activeBody")
              : t("reviewBody", { email: a.contactEmail })}
          </p>
          {!active && (
            <p className="mt-6 text-[12px] text-fg-subtle">
              {t("testNote")}{" "}
              <button
                type="button"
                disabled={approve.isPending}
                onClick={() => approve.mutate()}
                className="underline decoration-border-strong underline-offset-4 hover:text-fg-muted"
              >
                {t("approve")}
              </button>
            </p>
          )}
        </Stage>
      </div>
      <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-6 py-3.5 sm:px-8">
        {active ? (
          <>
            <Button
              type="button"
              className="h-9 rounded-lg px-4 text-[13px]"
              onClick={onClose}
            >
              {t("close")}
            </Button>
            <Button
              type="button"
              variant="primary"
              className="h-9 rounded-lg px-4 text-[13px]"
              onClick={() => {
                setMode("live");
                onClose();
              }}
            >
              {t("goLive")}
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="primary"
            className="h-9 rounded-lg px-4 text-[13px]"
            onClick={onClose}
          >
            {t("close")}
          </Button>
        )}
      </div>
    </>
  );
}
