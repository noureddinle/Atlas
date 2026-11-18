"use client";

// Create / edit a product in a dialog, the same pattern as "New payment link" and "New card".
// Opened from anywhere through the shell: openProduct() or openProduct({ editId, onCreated }).
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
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
import { Form } from "@/components/ui/form";
import { X } from "@/components/ui/icons";
import { Input, Label, Skeleton } from "@/components/ui/primitives";
import {
  createProduct,
  getProduct,
  updateProduct,
  type Product,
  type ProductInput,
} from "@/mock/products";
import { getTaxes } from "@/mock/settings";
import { cn } from "@/lib/utils";
import { Money } from "../bits";
import { useMode } from "../providers";
import { SelectMenu } from "../settings/kit";

const MAX_IMAGES = 4;
const toMinor = (s: string) => Math.round(Number(s.replace(/\s/g, "").replace(",", ".")) * 100);

const schema = z
  .object({
    name: z.string().trim().min(2).max(120),
    description: z.string().max(500),
    priceType: z.enum(["fixed", "custom"]),
    amount: z.string(),
    taxRateId: z.string(),
    sku: z.string().regex(/^[A-Z0-9_-]{0,32}$/),
    images: z.array(z.string()).max(MAX_IMAGES),
  })
  .superRefine((v, ctx) => {
    if (v.priceType !== "fixed") return;
    const n = toMinor(v.amount);
    if (!/^\s*\d[\d\s]*([.,]\d{1,2})?\s*$/.test(v.amount) || !Number.isFinite(n) || n < 500 || n > 100_000_000)
      ctx.addIssue({ code: "custom", path: ["amount"], message: "amount" });
  });
type Values = z.infer<typeof schema>;

/** Shrink uploads so they stay light in memory (and later, in storage). */
function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.86));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export interface ProductDialogState {
  open: boolean;
  editId?: string | null;
  onCreated?: (p: Product) => void;
}

const EMPTY: Values = { name: "", description: "", priceType: "fixed", amount: "", taxRateId: "none", sku: "", images: [] };

export function ProductDialog({
  state,
  onOpenChange,
  onCreateLink,
}: {
  state: ProductDialogState;
  onOpenChange: (o: boolean) => void;
  onCreateLink: (productId: string) => void;
}) {
  const t = useTranslations("products.editor");
  const { mode } = useMode();
  const qc = useQueryClient();
  const { open, editId } = state;
  const { data: taxes } = useQuery({ queryKey: ["settings", "taxes"], queryFn: getTaxes, enabled: open });
  const { data: existing } = useQuery({
    queryKey: ["product", mode, editId],
    queryFn: () => getProduct(mode, editId!),
    enabled: open && !!editId,
  });

  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: EMPTY });
  const { control, register, handleSubmit, formState, setValue, reset, getValues } = form;
  const v = useWatch({ control }) as Values;

  // Fill the form each time it opens: the product being edited, or the default VAT rate
  React.useEffect(() => {
    if (!open) return;
    if (editId) {
      if (!existing) return;
      reset({
        name: existing.name,
        description: existing.description,
        priceType: existing.priceType,
        amount: existing.amount != null ? (existing.amount / 100).toFixed(2).replace(".", ",") : "",
        taxRateId: existing.taxRateId ?? "none",
        sku: existing.sku,
        images: existing.images,
      });
    } else {
      reset({ ...EMPTY, taxRateId: taxes ? (taxes.status === "exempt" ? "none" : (taxes.defaultRateId ?? "none")) : "none" });
    }
  }, [open, editId, existing, taxes, reset]);

  const save = useMutation({
    mutationFn: (values: Values) => {
      const input: ProductInput = {
        name: values.name.trim(),
        description: values.description.trim(),
        images: values.images,
        priceType: values.priceType,
        amount: values.priceType === "fixed" ? toMinor(values.amount) : null,
        taxRateId: values.taxRateId === "none" ? null : values.taxRateId,
        sku: values.sku,
      };
      return editId ? updateProduct(editId, input) : createProduct(input);
    },
    onSuccess: (p) => {
      void qc.invalidateQueries({ queryKey: ["products"] });
      void qc.invalidateQueries({ queryKey: ["product"] });
      void qc.invalidateQueries({ queryKey: ["product-insights"] });
      onOpenChange(false);
      if (editId) {
        toast.success(t("updated"));
        return;
      }
      state.onCreated?.(p);
      toast.success(t("created"), {
        description: p.name,
        action: state.onCreated ? undefined : { label: t("createLink"), onClick: () => onCreateLink(p.id) },
      });
    },
  });

  const fileInput = React.useRef<HTMLInputElement>(null);
  const addFiles = async (files: FileList | File[]) => {
    const room = MAX_IMAGES - getValues("images").length;
    const picked = [...files].filter((f) => f.type.startsWith("image/")).slice(0, room);
    if ([...files].length > room) toast(t("maxPhotos", { max: MAX_IMAGES }));
    const urls = await Promise.all(picked.map(readImage)).catch(() => {
      toast.error(t("photoError"));
      return [] as string[];
    });
    setValue("images", [...getValues("images"), ...urls], { shouldDirty: true });
  };

  const exempt = taxes?.status === "exempt";
  const rates = taxes?.rates.filter((r) => r.active || r.id === v.taxRateId) ?? [];
  const rate = rates.find((r) => r.id === v.taxRateId);
  const amount = v.priceType === "fixed" ? toMinor(v.amount || "0") : 0;
  const incl = taxes?.pricesIncludeTax ?? false;
  const customerPays = rate && amount > 0 ? (incl ? amount : Math.round(amount * (1 + rate.percentage / 100))) : amount;
  const fe = formState.errors;
  const loading = !!editId && !existing;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[480px]">
        <Form noValidate onSubmit={handleSubmit((values) => save.mutate(values))}>
          <DialogHeader>
            <DialogTitle>{editId ? t("editTitle") : t("title")}</DialogTitle>
            <DialogDescription>{t("intro")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            {loading ? (
              <>
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-9 w-full" />
              </>
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="p-name">{t("name")}</Label>
                  <Input id="p-name" dir="auto" autoFocus placeholder={t("namePlaceholder")} aria-invalid={!!fe.name || undefined} {...register("name")} />
                  {fe.name && <p className="text-xs text-danger">{t("nameError")}</p>}
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="p-desc">
                      {t("description")} <span className="font-normal text-fg-subtle">· {t("optional")}</span>
                    </Label>
                    <span className={cn("num text-[11px]", (v.description?.length ?? 0) > 500 ? "text-danger" : "text-fg-subtle")}>
                      {v.description?.length ?? 0}/500
                    </span>
                  </div>
                  <textarea
                    id="p-desc"
                    dir="auto"
                    rows={2}
                    placeholder={t("descriptionPlaceholder")}
                    className="w-full resize-none rounded-lg border border-border-input bg-input hover:border-border-input-hover px-3 py-2 text-[13px] outline-none placeholder:text-fg-subtle focus:border-focus"
                    {...register("description")}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label>{t("price")}</Label>
                  <Controller
                    control={control}
                    name="priceType"
                    render={({ field }) => (
                      <div role="radiogroup" aria-label={t("price")} className="grid grid-cols-2 gap-1 rounded-sm bg-bg-muted p-0.5">
                        {(["fixed", "custom"] as const).map((k) => (
                          <button
                            key={k}
                            type="button"
                            role="radio"
                            aria-checked={field.value === k}
                            onClick={() => field.onChange(k)}
                            className={cn(
                              "h-7 rounded-xs text-[13px] text-fg-muted transition-colors",
                              field.value === k && "bg-bg font-medium text-fg shadow-[0_1px_2px_rgb(0_0_0/0.08)] ring-1 ring-border",
                            )}
                          >
                            {t(`priceType.${k}`)}
                          </button>
                        ))}
                      </div>
                    )}
                  />
                  <p className="text-xs text-fg-subtle">{t(`priceTypeHint.${v.priceType}`)}</p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {v.priceType === "fixed" && (
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="p-amount">{t("amount")}</Label>
                      <div className="relative">
                        <Input
                          id="p-amount"
                          dir="ltr"
                          inputMode="decimal"
                          placeholder="1 250,00"
                          aria-invalid={!!fe.amount || undefined}
                          className="num pe-12 text-start"
                          {...register("amount")}
                        />
                        <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[12px] text-fg-subtle">MAD</span>
                      </div>
                    </div>
                  )}
                  <div className={cn("flex flex-col gap-1.5", v.priceType !== "fixed" && "sm:col-span-2")}>
                    <Label>{t("tax")}</Label>
                    <Controller
                      control={control}
                      name="taxRateId"
                      render={({ field }) => (
                        <SelectMenu
                          label={t("tax")}
                          value={field.value}
                          onChange={field.onChange}
                          disabled={exempt}
                          className="h-9 w-full justify-between"
                          options={[
                            ...rates.map((r) => ({ value: r.id, label: `${r.name} ${r.percentage} %` })),
                            { value: "none", label: t("noTax") },
                          ]}
                        />
                      )}
                    />
                  </div>
                </div>
                <p className={cn("-mt-2 text-xs", fe.amount ? "text-danger" : "text-fg-subtle")}>
                  {fe.amount
                    ? t("amountError")
                    : exempt
                      ? t("exemptHint")
                      : rate && v.priceType === "fixed" && amount > 0
                        ? t.rich(incl ? "inclHint" : "exclHint", { total: () => <Money value={customerPays} className="text-fg-secondary" /> })
                        : t("taxHint")}
                </p>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="p-sku">
                    {t("sku")} <span className="font-normal text-fg-subtle">· {t("optional")}</span>
                  </Label>
                  <Input
                    id="p-sku"
                    dir="ltr"
                    placeholder="PLT-30"
                    aria-invalid={!!fe.sku || undefined}
                    className="font-mono text-[12.5px] uppercase"
                    {...register("sku", { setValueAs: (s: string) => s.toUpperCase().trim() })}
                  />
                  {fe.sku && <p className="text-xs text-danger">{t("skuError")}</p>}
                </div>

                {/* Photos: optional, shown on the payment page */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <Label>
                      {t("photos")} <span className="font-normal text-fg-subtle">· {t("optional")}</span>
                    </Label>
                    {(v.images?.length ?? 0) < MAX_IMAGES && (
                      <button type="button" onClick={() => fileInput.current?.click()} className="text-[13px] text-accent hover:underline">
                        {t("addPhoto")}
                      </button>
                    )}
                  </div>
                  {v.images?.length ? (
                    <div className="flex flex-wrap gap-2">
                      {v.images.map((src, i) => (
                        <div key={i} className="group relative">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={src} alt={`${t("photos")} ${i + 1}`} className="size-14 rounded-lg object-cover ring-1 ring-border" />
                          <button
                            type="button"
                            aria-label={t("removePhoto")}
                            onClick={() => setValue("images", getValues("images").filter((_, j) => j !== i), { shouldDirty: true })}
                            className="absolute -end-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-popover text-fg-muted opacity-0 shadow-pop ring-1 ring-border-strong transition-opacity hover:text-fg focus-visible:opacity-100 group-hover:opacity-100"
                          >
                            <X className="size-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-fg-subtle">{t("photosHint", { max: MAX_IMAGES })}</p>
                  )}
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={(e) => {
                      if (e.target.files) void addFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </div>
              </>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" size="sm" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" size="sm" variant="primary" disabled={save.isPending || loading}>
              {editId ? t("saveChanges") : t("save")}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
