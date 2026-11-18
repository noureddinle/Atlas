"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Link2, X } from "@/components/ui/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Label, Switch } from "@/components/ui/primitives";
import { createLink } from "@/mock/api";
import type { Mode } from "@/mock/types";
import { cn } from "@/lib/utils";
import type { ProductWithStats } from "@/mock/products";
import { Money } from "./bits";
import { ProductPicker, useProducts } from "./products/product-picker";
import { useMode } from "./providers";
import { useShell } from "./shell";
import { Form } from "@/components/ui/form";

export const linkUrl = (slug: string, mode: Mode) =>
  `pay.mizan.ma/${mode === "test" ? "test/" : ""}${slug}`;

const toSlug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

const schema = z
  .object({
    title: z.string().trim().min(2),
    pricing: z.enum(["fixed", "open"]),
    amount: z.string(),
    reusable: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.pricing !== "fixed") return;
    const n = Number(v.amount.replace(/\s/g, "").replace(",", "."));
    if (!Number.isFinite(n) || n < 10 || n > 50000)
      ctx.addIssue({ code: "custom", path: ["amount"], message: "amount" });
  });

type Values = z.infer<typeof schema>;

export function CreateLinkDialog() {
  const t = useTranslations("links.form");
  const tl = useTranslations("links");
  const tc = useTranslations("common");
  const { newLinkOpen, setNewLinkOpen, linkProductId, openShare } = useShell();
  const tp = useTranslations("products.picker");
  const { data: products } = useProducts();
  const [productId, setProductId] = React.useState<string | null>(null);
  const product = products?.find((p) => p.id === productId) ?? null;
  const { mode } = useMode();
  const qc = useQueryClient();

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { title: "", pricing: "fixed", amount: "", reusable: true },
  });
  const { register, handleSubmit, control, watch, formState, reset, setValue } =
    form;

  // A link made from a product takes its name and price; the customer sees the product's photo and description.
  const applyProduct = React.useCallback(
    (p: ProductWithStats) => {
      setProductId(p.id);
      setValue("title", p.name, { shouldValidate: formState.isSubmitted });
      setValue("pricing", p.priceType === "custom" ? "open" : "fixed");
      setValue("amount", p.amount != null ? String(p.amount / 100) : "", {
        shouldValidate: formState.isSubmitted,
      });
    },
    [setValue, formState.isSubmitted],
  );
  const pricing = watch("pricing");
  const title = watch("title");

  React.useEffect(() => {
    if (!newLinkOpen) {
      reset();
      setProductId(null);
    }
  }, [newLinkOpen, reset]);
  React.useEffect(() => {
    const p =
      newLinkOpen && linkProductId
        ? products?.find((x) => x.id === linkProductId)
        : undefined;
    if (p) applyProduct(p);
  }, [newLinkOpen, linkProductId, products, applyProduct]);

  const mutation = useMutation({
    mutationFn: (v: Values) =>
      createLink(mode, {
        title: v.title.trim(),
        amount:
          v.pricing === "fixed"
            ? Math.round(
                Number(v.amount.replace(/\s/g, "").replace(",", ".")) * 100,
              )
            : null,
        reusable: v.reusable,
        productId: productId ?? undefined,
      }),
    onSuccess: (link) => {
      qc.invalidateQueries({ queryKey: ["links"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["product-insights"] });
      setNewLinkOpen(false);
      toast.success(t("created"), {
        description: linkUrl(link.slug, mode),
        action: {
          label: tl("share.action"),
          onClick: () => openShare(link),
        },
      });
    },
  });

  return (
    <Dialog open={newLinkOpen} onOpenChange={setNewLinkOpen}>
      <DialogContent>
        <Form onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate>
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label>{tp("label")}</Label>
              <div className="flex items-center gap-1.5">
                <ProductPicker
                  selectedId={productId}
                  onPick={applyProduct}
                  trigger={
                    <button
                      type="button"
                      className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-border-input bg-input hover:border-border-input-hover px-3 text-start text-[13px] hover:bg-bg-subtle"
                    >
                      {product ? (
                        <>
                          <span className="min-w-0 flex-1 truncate">
                            {product.name}
                          </span>
                          <span className="shrink-0 text-[12px] text-fg-muted">
                            {product.priceType === "custom" ? (
                              tp("custom")
                            ) : (
                              <Money value={product.amount ?? 0} />
                            )}
                          </span>
                        </>
                      ) : (
                        <span className="flex-1 text-fg-subtle">
                          {tp("placeholder")}
                        </span>
                      )}
                      <ChevronDown className="size-3.5 shrink-0 text-fg-subtle" />
                    </button>
                  }
                />
                {product && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={tp("clear")}
                    onClick={() => setProductId(null)}
                  >
                    <X />
                  </Button>
                )}
              </div>
              {product && (
                <p className="text-[12px] text-fg-muted">{tp("linked")}</p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="link-title">{t("name")}</Label>
              <Input
                id="link-title"
                autoFocus
                placeholder={t("namePlaceholder")}
                aria-invalid={!!formState.errors.title}
                {...register("title")}
              />
              {formState.errors.title && (
                <p className="text-xs text-danger">{t("nameError")}</p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label>{t("pricing")}</Label>
              <Controller
                control={control}
                name="pricing"
                render={({ field }) => (
                  <div
                    role="radiogroup"
                    className="grid grid-cols-2 gap-1 rounded-sm bg-bg-muted p-0.5"
                  >
                    {(["fixed", "open"] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        role="radio"
                        aria-checked={field.value === p}
                        onClick={() => field.onChange(p)}
                        className={cn(
                          "h-7 rounded-xs text-[13px] text-fg-muted transition-colors",
                          field.value === p &&
                            "bg-bg font-medium text-fg shadow-[0_1px_2px_rgb(0_0_0/0.08)] ring-1 ring-border",
                        )}
                      >
                        {t(p)}
                      </button>
                    ))}
                  </div>
                )}
              />
            </div>

            {pricing === "fixed" && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="link-amount">{t("amount")}</Label>
                <div className="relative">
                  <Input
                    id="link-amount"
                    inputMode="decimal"
                    placeholder="1 250"
                    className="num pe-12"
                    aria-invalid={!!formState.errors.amount}
                    {...register("amount")}
                  />
                  <span className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-xs text-fg-subtle">
                    MAD
                  </span>
                </div>
                {formState.errors.amount && (
                  <p className="text-xs text-danger">{t("amountError")}</p>
                )}
              </div>
            )}

            <Controller
              control={control}
              name="reusable"
              render={({ field }) => (
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3">
                  <div className="flex-1">
                    <div className="text-[13px] font-medium">
                      {t("reusable")}
                    </div>
                    <div className="mt-0.5 text-xs text-fg-muted">
                      {t("reusableHint")}
                    </div>
                  </div>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    className="mt-0.5"
                  />
                </label>
              )}
            />

            <div className="flex items-center gap-2 rounded-sm bg-bg-subtle px-3 py-2 text-xs text-fg-muted">
              <Link2 className="size-3.5 shrink-0" />
              <span className="shrink-0">{t("preview")}:</span>
              <bdi className="truncate font-mono text-fg" dir="ltr">
                {linkUrl(toSlug(title) || "…", mode)}
              </bdi>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              size="sm"
              onClick={() => setNewLinkOpen(false)}
            >
              {tc("cancel")}
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={mutation.isPending}
            >
              {t("submit")}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
