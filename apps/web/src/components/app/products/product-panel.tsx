"use client";

// One product in the right side panel, the same pattern as customers and cards:
// price and actions, the last 30 days, where it sells, recent payments, links and details.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, QrCode, Share, X } from "@/components/ui/icons";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/primitives";
import { Link, useRouter } from "@/i18n/navigation";
import { getProductInsights, setProductActive, type ProductWithStats } from "@/mock/products";
import type { Channel } from "@/mock/types";
import { cn } from "@/lib/utils";
import { CopyButton, Money, StatusBadge } from "../bits";
import { linkUrl } from "../create-link-dialog";
import { useMode } from "../providers";
import { useShell } from "../shell";
import { useTaxLabel } from "./products-screen";

const CHANNELS: Channel[] = ["link", "checkout", "api"];

export function ProductPanel({ id, fallback, onClose }: { id: string; fallback?: ProductWithStats; onClose: () => void }) {
  const t = useTranslations("products");
  const tp = useTranslations("products.page");
  const tc = useTranslations("channel");
  const tl = useTranslations("links.share");
  const format = useFormatter();
  const router = useRouter();
  const { mode } = useMode();
  const { openLinkFor, openProduct, openShare, openQr } = useShell();
  const taxLabel = useTaxLabel();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["product-insights", mode, id], queryFn: () => getProductInsights(mode, id) });
  const p = data?.product ?? fallback;

  const archive = useMutation({
    mutationFn: () => setProductActive(p!.id, !p!.active),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["products"] });
      void qc.invalidateQueries({ queryKey: ["product-insights"] });
      toast.success(p!.active ? t("archivedToast") : t("restoredToast"));
    },
  });

  const date = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "short", year: "numeric" });
  const tax = p ? taxLabel(p.taxRateId) : null;
  const avg = data && data.last30.sales ? Math.round(data.last30.revenue / data.last30.sales) : 0;
  // whole dirhams in the small stat cells, so big totals don't get cut off
  const whole = (minor: number) => format.number(minor / 100, { style: "currency", currency: "MAD", maximumFractionDigits: 0 });

  return (
    <aside
      aria-label={p?.name ?? id}
      className="animate-slide-in fixed inset-0 z-40 flex w-full flex-col bg-bg lg:static lg:z-auto lg:w-[420px] lg:shrink-0 lg:overflow-hidden lg:border-s lg:border-border lg:bg-bg"
    >
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border px-3">
        <span className="num min-w-0 truncate text-xs text-fg-muted" dir="ltr">
          {id}
        </span>
        <CopyButton value={id} />
        <Button variant="ghost" size="icon-sm" className="ms-auto" onClick={onClose} aria-label={t("editor.close")}>
          <X />
        </Button>
      </div>

      {data === null ? (
        <p className="p-5 text-[13px] text-fg-muted">{tp("notFound")}</p>
      ) : !p ? (
        <div className="p-5">
          <Skeleton className="h-10 w-2/3" />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Name, price, actions */}
          <div className="p-5">
            <div className="flex items-start gap-2">
              <h2 dir="auto" className="min-w-0 flex-1 text-start text-[16px] font-medium">
                {p.name}
              </h2>
              {!p.active && (
                <span className="mt-0.5 shrink-0 rounded-full bg-soft px-2 py-0.5 text-[11px] text-fg-muted">{t("archived")}</span>
              )}
            </div>
            <p className="mt-0.5 text-[13px] text-fg-muted">
              {p.priceType === "custom" ? t("customPrice") : <Money value={p.amount ?? 0} className="text-fg-secondary" />}
              <span> · {tax ?? t("noTax")}</span>
              {p.sku && (
                <span dir="ltr" className="font-mono text-[12px]">
                  {" "}
                  · {p.sku}
                </span>
              )}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              {p.active && (
                <Button size="sm" variant="primary" onClick={() => openLinkFor(p.id)}>
                  {t("createLink")}
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => openProduct({ editId: p.id })}>
                {t("edit")}
              </Button>
              <Button size="sm" variant="ghost" disabled={archive.isPending} onClick={() => archive.mutate()}>
                {p.active ? t("archive") : t("restore")}
              </Button>
            </div>
          </div>

          {/* Last 30 days */}
          <div className="px-5">
            <dl className="grid grid-cols-3 divide-x divide-border rounded-xl border border-border text-center rtl:divide-x-reverse">
              {(
                [
                  ["revenue", data ? <bdi key="r" className="num">{whole(data.last30.revenue)}</bdi> : null],
                  ["sales", data ? <span key="s" className="num">{format.number(data.last30.sales)}</span> : null],
                  ["average", data ? (avg ? <bdi key="a" className="num">{whole(avg)}</bdi> : <span key="a" className="text-fg-subtle">—</span>) : null],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="px-2 py-3">
                  <dt className="text-[12px] text-fg-muted">{t(`panel.${k}`)}</dt>
                  <dd className="mt-0.5 truncate text-[14px] font-medium">{v ?? <Skeleton className="mx-auto mt-1 h-4 w-14" />}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-[12px] text-fg-subtle">{t("panel.last30")}</p>
          </div>

          {/* Where it sells */}
          <section className="mt-5 border-t border-border p-5">
            <h3 className="text-[13px] font-medium">{tp("soldThrough")}</h3>
            {!data ? (
              <Skeleton className="mt-3 h-24 w-full" />
            ) : (
              <ul className="mt-2 flex flex-col">
                {CHANNELS.map((c) => (
                  <li key={c} className="flex items-center gap-3 border-b border-border py-2.5 text-[13px]">
                    <span className="flex-1 text-fg-secondary">{tc(c)}</span>
                    <span className="text-[12px] text-fg-muted">{tp("salesCount", { count: data.channels[c].sales })}</span>
                    <Money value={data.channels[c].revenue} className="min-w-[7.5rem] text-end" />
                  </li>
                ))}
                <li className="flex items-center gap-3 py-2.5 text-[13px]">
                  <span className="flex-1 text-fg-secondary">{tp("onInvoices")}</span>
                  <span className="text-[12px] text-fg-muted">{tp("invoicesCount", { count: data.invoices.count, paid: data.invoices.paid })}</span>
                  <Money value={data.invoices.amount} className="min-w-[7.5rem] text-end" />
                </li>
              </ul>
            )}
          </section>

          {/* Recent payments */}
          <section className="border-t border-border p-5">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-[13px] font-medium">{tp("payments")}</h3>
              {!!data?.payments.length && (
                <Link href={`/payments?q=${encodeURIComponent(p.name)}&range=all`} className="text-[12px] font-medium text-fg-muted hover:text-fg">
                  {t("panel.viewAll")}
                </Link>
              )}
            </div>
            {!data ? (
              <Skeleton className="h-24 w-full" />
            ) : data.payments.length === 0 ? (
              <p className="text-[13px] text-fg-muted">{tp("noPayments")}</p>
            ) : (
              <ul className="flex flex-col">
                {data.payments.slice(0, 6).map((pay) => (
                  <li key={pay.id} className="border-b border-border last:border-0">
                    <button
                      type="button"
                      onClick={() => router.push(`/payments?payment=${pay.id}&range=all`)}
                      className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2.5 text-start text-[13px] hover:bg-bg-subtle"
                    >
                      <span className="min-w-0 flex-1">
                        <span dir="auto" className="block truncate">
                          {pay.customer.name}
                        </span>
                        <span className="block text-[12px] text-fg-muted">
                          {format.dateTime(new Date(pay.createdAt), { dateStyle: "medium" })} · {tc(pay.channel)}
                        </span>
                      </span>
                      <StatusBadge status={pay.status} />
                      <Money value={pay.amount} className={cn("min-w-[6.5rem] text-end", pay.status === "failed" && "text-fg-subtle line-through")} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Payment links that sell it */}
          <section className="border-t border-border p-5">
            <h3 className="mb-2 text-[13px] font-medium">{tp("links")}</h3>
            {!data ? (
              <Skeleton className="h-12 w-full" />
            ) : data.links.length === 0 ? (
              <p className="text-[13px] text-fg-muted">{tp("noLinks")}</p>
            ) : (
              <ul className="flex flex-col">
                {data.links.map((l) => (
                  <li key={l.id} className="flex items-center gap-2 border-b border-border py-2 last:border-0">
                    <span className="min-w-0 flex-1">
                      <span dir="ltr" className="block truncate text-start font-mono text-[12px] text-fg-secondary">
                        {linkUrl(l.slug, mode)}
                      </span>
                      <span className="block text-[12px] text-fg-muted">
                        {tp("linkStats", { count: l.payments })}
                        {!l.active && ` · ${t("archived")}`}
                      </span>
                    </span>
                    <Button variant="ghost" size="icon-sm" aria-label={tl("action")} title={tl("action")} onClick={() => openShare(l)}>
                      <Share />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={tp("qr")} title={tp("qr")} onClick={() => openQr(l)}>
                      <QrCode />
                    </Button>
                    <Button asChild variant="ghost" size="icon-sm" aria-label={tp("openCheckout")} title={tp("openCheckout")}>
                      <Link href={`/c/${l.slug}`}>
                        <ExternalLink />
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Details */}
          <section className="border-t border-border p-5">
            <h3 className="text-[13px] font-medium">{t("panel.details")}</h3>
            {p.description && <p dir="auto" className="mt-2 text-start text-[13px] leading-relaxed text-fg-secondary">{p.description}</p>}
            {p.images.length > 0 && (
              <div className="mt-3 flex gap-2">
                {p.images.map((src, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={i} src={src} alt={`${t("editor.photos")} ${i + 1}`} className="size-12 rounded-lg object-cover ring-1 ring-border" />
                ))}
              </div>
            )}
            <dl className="mt-3 grid grid-cols-[100px_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13px]">
              <dt className="text-fg-muted">{t("panel.id")}</dt>
              <dd dir="ltr" className="truncate text-start font-mono text-[12px] text-fg-secondary">
                {p.id}
              </dd>
              <dt className="text-fg-muted">{t("panel.created")}</dt>
              <dd className="text-fg-secondary">{date(p.createdAt)}</dd>
              <dt className="text-fg-muted">{t("panel.updated")}</dt>
              <dd className="text-fg-secondary">{date(p.updatedAt)}</dd>
            </dl>
          </section>
        </div>
      )}
    </aside>
  );
}
