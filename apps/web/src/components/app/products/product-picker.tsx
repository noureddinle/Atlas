"use client";

// Searchable product list in a popover: used by "New payment link" and invoice lines.
import { useQuery } from "@tanstack/react-query";
import { Check, Plus, Search } from "@/components/ui/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/menu";
import { listProducts, type ProductWithStats } from "@/mock/products";
import { cn } from "@/lib/utils";
import { Money } from "../bits";
import { useMode } from "../providers";
import { useShell } from "../shell";

export function useProducts() {
  const { mode } = useMode();
  return useQuery({ queryKey: ["products", mode], queryFn: () => listProducts(mode) });
}

export function ProductPicker({
  trigger,
  selectedId,
  onPick,
  fixedOnly,
  align = "start",
}: {
  trigger: React.ReactNode;
  selectedId?: string | null;
  onPick: (p: ProductWithStats) => void;
  /** invoices need a price, so hide "customer chooses" products */
  fixedOnly?: boolean;
  align?: "start" | "end";
}) {
  const t = useTranslations("products.picker");
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [active, setActive] = React.useState(0);
  const { data } = useProducts();
  const { openProduct } = useShell();
  const list = (data ?? []).filter(
    (p) => p.active && (!fixedOnly || p.priceType === "fixed") && (!q.trim() || p.name.toLowerCase().includes(q.trim().toLowerCase()) || p.sku.toLowerCase().includes(q.trim().toLowerCase())),
  );
  React.useEffect(() => setActive(0), [q, open]);

  const pick = (p: ProductWithStats) => {
    onPick(p);
    setOpen(false);
    setQ("");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align={align} className="w-[var(--radix-popover-trigger-width)] min-w-[300px] p-0">
        <div className="relative border-b border-border">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-fg-subtle" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") (e.preventDefault(), setActive((a) => Math.min(list.length - 1, a + 1)));
              if (e.key === "ArrowUp") (e.preventDefault(), setActive((a) => Math.max(0, a - 1)));
              if (e.key === "Enter" && list[active]) (e.preventDefault(), pick(list[active]));
            }}
            placeholder={t("search")}
            aria-label={t("search")}
            className="h-10 w-full bg-transparent ps-8 pe-3 text-[13px] outline-none placeholder:text-fg-subtle"
          />
        </div>
        <div role="listbox" className="max-h-[280px] overflow-y-auto p-1">
          {list.map((p, i) => (
            <button
              key={p.id}
              type="button"
              role="option"
              aria-selected={p.id === selectedId}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(p)}
              className={cn("flex h-8 w-full items-center gap-2 rounded-md px-2 text-start text-[13px]", i === active && "bg-bg-hover")}
            >
              <span dir="auto" className="min-w-0 flex-1 truncate text-start text-fg">
                {p.name}
              </span>
              <span className="shrink-0 text-fg-muted">
                {p.priceType === "custom" ? t("custom") : <Money value={p.amount ?? 0} />}
              </span>
              <span className="grid w-3.5 shrink-0 place-items-center">
                {p.id === selectedId && <Check className="size-3.5 text-fg" />}
              </span>
            </button>
          ))}
          {list.length === 0 && <p className="px-3 py-6 text-center text-[12px] text-fg-muted">{t("none")}</p>}
        </div>
        <div className="border-t border-border p-1">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              openProduct({ onCreated: (np) => onPick({ ...np, sales: 0, revenue: 0, links: 0 }) });
            }}
            className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px] text-fg-secondary hover:bg-bg-hover hover:text-fg [&_svg]:size-3.5 [&_svg]:text-fg-muted"
          >
            <Plus />
            {t("create")}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
