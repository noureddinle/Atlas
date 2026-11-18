"use client";

// Settings pages share the dashboard's solid borders, quiet surfaces and form controls.
import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { Check, ChevronDown } from "@/components/ui/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export function SettingsPage({
  title,
  description,
  actions,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[680px] px-4 pb-24 pt-10 md:px-6 md:pt-14">
        <header className="rise mb-9 flex flex-wrap items-end gap-3" style={{ "--i": 0 } as React.CSSProperties}>
          <div className="min-w-0 flex-1">
            <h1 className="text-[28px] font-[var(--font-weight-display)] leading-9 tracking-[-0.025em] text-fg">{title}</h1>
            {description && <p className="mt-1.5 max-w-[52ch] text-[13px] text-fg-muted">{description}</p>}
          </div>
          {actions}
        </header>
        <div className="flex flex-col gap-10">
          {React.Children.toArray(children).map((c, i) =>
            React.isValidElement(c) ? (
              <div key={i} className="rise" style={{ "--i": i + 1 } as React.CSSProperties}>
                {c}
              </div>
            ) : (
              c
            ),
          )}
        </div>
      </div>
    </div>
  );
}

export function SettingsSection({
  title,
  description,
  action,
  children,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section>
      <div className="mb-3 flex items-end gap-3 px-0.5">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-medium text-fg">{title}</h2>
          {description && <p className="mt-0.5 text-[12px] text-fg-muted">{description}</p>}
        </div>
        {action}
      </div>
      <div className={cn("settings-card", className)}>{children}</div>
    </section>
  );
}

export function SettingsRow({
  label,
  description,
  children,
  htmlFor,
  stack,
  icon,
  className,
}: {
  label: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  htmlFor?: string;
  /** put the control under the text on phones (wide inputs) */
  stack?: boolean;
  icon?: React.ReactNode;
  className?: string;
}) {
  const Label = htmlFor ? "label" : "div";
  return (
    <div
      className={cn(
        "flex min-h-[62px] gap-x-4 gap-y-2.5 px-4 py-3",
        stack ? "flex-col sm:flex-row sm:items-center" : "items-center",
        className,
      )}
    >
      {icon}
      <div className="min-w-0 flex-1">
        <Label htmlFor={htmlFor} className="block text-[13px] font-medium text-fg">
          {label}
        </Label>
        {description && <div className="mt-0.5 text-[12px] leading-[1.45] text-fg-muted">{description}</div>}
      </div>
      {children !== undefined && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  );
}

export function RowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex min-h-[62px] items-center gap-4 px-4">
          <div className="flex-1">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="mt-2 h-3 w-56" />
          </div>
          <Skeleton className="h-7 w-28" />
        </div>
      ))}
    </>
  );
}

export function ComingSoon() {
  const t = useTranslations("common");
  return (
    <span className="inline-flex h-6 items-center whitespace-nowrap text-[12px] text-fg-subtle">
      {t("comingSoon")}
    </span>
  );
}

const control =
  "h-9 rounded-lg border border-border-input bg-input text-[14px] font-normal text-fg-secondary outline-none transition-[background-color,border-color,box-shadow] hover:border-border-input-hover hover:bg-bg focus-visible:border-focus focus-visible:ring-1 focus-visible:ring-focus";

/** Compact select built on the dropdown menu (keyboard friendly, RTL aware). */
export function SelectMenu<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled,
  className,
}: {
  value: T;
  options: { value: T; label: React.ReactNode }[];
  onChange: (v: T) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  const current = options.find((o) => o.value === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label={label}
        className={cn(
          control,
          "inline-flex min-w-[120px] items-center justify-between gap-3 px-3 data-[state=open]:border-focus data-[state=open]:bg-bg disabled:pointer-events-none disabled:opacity-40",
          className,
        )}
      >
        <span className="truncate">{current?.label}</span>
        <ChevronDown className="size-3.5 shrink-0 text-fg-muted" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[max(180px,var(--radix-dropdown-menu-trigger-width))]">
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => onChange(v as T)}>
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

/**
 * Text field that saves itself on blur or Enter (like Linear), with inline validation.
 * Escape restores the saved value.
 */
export function AutoField({
  id,
  value,
  onSave,
  validate,
  placeholder,
  className,
  dir,
  transform,
  inputMode,
  type = "text",
}: {
  id: string;
  value: string;
  onSave: (v: string) => Promise<unknown> | void;
  validate?: (v: string) => string | null;
  placeholder?: string;
  className?: string;
  dir?: "ltr" | "rtl" | "auto";
  transform?: (v: string) => string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  type?: string;
}) {
  const [draft, setDraft] = React.useState(value);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  React.useEffect(() => setDraft(value), [value]);

  const commit = async () => {
    const v = draft.trim();
    if (v === value) return setError(null);
    const err = validate?.(v) ?? null;
    setError(err);
    if (err) return;
    await onSave(v);
    setSaved(true);
    setTimeout(() => setSaved(false), 1400);
  };

  return (
    <div className="w-full sm:w-[280px]">
      <div className="relative">
        <input
          id={id}
          type={type}
          dir={dir}
          inputMode={inputMode}
          value={draft}
          placeholder={placeholder}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => {
            setDraft(transform ? transform(e.target.value) : e.target.value);
            if (error) setError(null);
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
            if (e.key === "Escape") {
              setDraft(value);
              setError(null);
              (e.currentTarget as HTMLInputElement).blur();
            }
          }}
          className={cn(
            control,
            "w-full px-2.5 pe-8 placeholder:text-fg-subtle hover:border-border-input-hover focus:border-focus",
            "aria-invalid:border-danger aria-invalid:focus:shadow-[0_0_0_3px_var(--danger-soft)]",
            className,
          )}
        />
        <Check
          aria-hidden
          className={cn(
            "pointer-events-none absolute end-2.5 top-1/2 size-3.5 -translate-y-1/2 text-success transition-opacity duration-300",
            saved ? "opacity-100" : "opacity-0",
          )}
        />
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-[12px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Mutation helper: run, write the result into the query cache, toast "Saved". */
export function useSave<TArgs, TResult>(key: QueryKey, fn: (args: TArgs) => Promise<TResult>, opts?: { silent?: boolean }) {
  const qc = useQueryClient();
  const t = useTranslations("settings");
  return useMutation({
    mutationFn: fn,
    onSuccess: (data) => {
      qc.setQueryData(key, data);
      // Settings feed other screens (payout schedule → Balances), so let those refetch
      qc.invalidateQueries({ queryKey: ["balances"] });
      if (!opts?.silent) toast.success(t("saved"));
    },
  });
}
