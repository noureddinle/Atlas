"use client";

import { Circle, CircleAlert, CircleCheck, CircleDashed, CircleSlash, Clock } from "@/components/ui/icons";
import { useTranslations } from "next-intl";
import type * as React from "react";
import type { InvoiceStatus } from "@/mock/types";
import { cn } from "@/lib/utils";

const LOOK: Record<InvoiceStatus, [React.ElementType, string]> = {
  overdue: [CircleAlert, "text-warning"],
  open: [Circle, "text-fg-muted"],
  scheduled: [Clock, "text-info"],
  paid: [CircleCheck, "text-success"],
  draft: [CircleDashed, "text-fg-subtle"],
  void: [CircleSlash, "text-fg-subtle"],
};

/** Linear-style status: a small coloured icon, neutral text. */
export function InvoiceStatusTag({ status, className }: { status: InvoiceStatus; className?: string }) {
  const t = useTranslations("invoices.status");
  const [Icon, tone] = LOOK[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-fg-secondary", status === "void" && "text-fg-subtle", className)}>
      <Icon className={cn("size-3.5 shrink-0", tone)} strokeWidth={2.2} />
      {t(status)}
    </span>
  );
}
