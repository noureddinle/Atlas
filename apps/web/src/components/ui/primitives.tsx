// Small presentational primitives: Input, Label, Badge, Kbd, Separator, Skeleton, Switch, Checkbox, Card.
"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { Check } from "@/components/ui/icons";
import { Checkbox as CheckboxPrimitive, Switch as SwitchPrimitive } from "radix-ui";
import * as React from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-10 w-full min-w-0 rounded-lg border border-border-input bg-input px-3 text-[14px] font-normal text-fg-secondary outline-none transition-[background-color,border-color,box-shadow] placeholder:text-fg-subtle hover:border-border-input-hover hover:bg-bg",
        "focus-visible:border-focus focus-visible:bg-bg focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus",
        "aria-invalid:border-danger disabled:pointer-events-none disabled:bg-bg-subtle disabled:opacity-40",
        className,
      )}
      {...props}
    />
  );
}

export function Label({ className, ...props }: React.ComponentProps<"label">) {
  return <label className={cn("text-xs font-medium text-fg", className)} {...props} />;
}

const badge = cva("inline-flex items-center gap-1 rounded-xs px-1.5 h-5 text-2xs font-medium whitespace-nowrap", {
  variants: {
    tone: {
      neutral: "bg-bg-muted text-fg-muted",
      success: "bg-success-soft text-success",
      warning: "bg-warning-soft text-warning",
      danger: "bg-danger-soft text-danger",
      info: "bg-info-soft text-info",
      accent: "bg-accent-soft text-accent-soft-fg",
      outline: "border border-border text-fg-muted",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export function Badge({ className, tone, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badge>) {
  return <span className={cn(badge({ tone }), className)} {...props} />;
}

export function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      className={cn(
        "inline-flex h-[18px] min-w-[14px] items-center justify-center font-sans text-2xs font-medium text-fg-subtle",
        className,
      )}
      {...props}
    />
  );
}

export function Separator({ className, vertical }: { className?: string; vertical?: boolean }) {
  return <div role="separator" className={cn("shrink-0 border-border", vertical ? "h-full border-s" : "w-full border-t", className)} />;
}

export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("shimmer rounded-md", className)} {...props} />;
}

export function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "peer inline-flex h-4 w-7 shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-border-strong transition-colors data-[state=checked]:bg-accent disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="block size-3 rounded-full bg-white shadow-sm transition-transform translate-x-0.5 data-[state=checked]:translate-x-[13px] rtl:data-[state=checked]:-translate-x-[13px] rtl:-translate-x-0.5" />
    </SwitchPrimitive.Root>
  );
}

export function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        "grid size-3.5 shrink-0 place-items-center rounded-[3px] border border-border-strong bg-bg data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=checked]:text-accent-fg",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator>
        <Check className="size-2.5" strokeWidth={3} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export function Card({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("rounded-xl bg-card shadow-card", className)} {...props} />;
}
