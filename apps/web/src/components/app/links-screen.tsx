"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Copy,
  Ellipsis,
  ExternalLink,
  Plus,
  QrCode,
  Share,
} from "@/components/ui/icons";
import * as React from "react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tooltip,
} from "@/components/ui/menu";
import { Kbd, Skeleton, Switch } from "@/components/ui/primitives";
import { listLinks, setLinkActive } from "@/mock/api";
import type { PaymentLink } from "@/mock/types";
import { copyText } from "@/lib/clipboard";
import { cn } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import { EmptyState, Money, PageHeader, SwitchToTestButton } from "./bits";
import { linkUrl } from "./create-link-dialog";
import { useMode } from "./providers";
import { useShell } from "./shell";

export function LinksScreen() {
  const t = useTranslations("links");
  const tn = useTranslations("nav");
  const format = useFormatter();
  const { mode } = useMode();
  const { setNewLinkOpen, openShare, openQr } = useShell();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["links", mode],
    queryFn: () => listLinks(mode),
  });

  const toggle = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      setLinkActive(mode, id, active),
    onMutate: async ({ id, active }) => {
      await qc.cancelQueries({ queryKey: ["links", mode] });
      const prev = qc.getQueryData<PaymentLink[]>(["links", mode]);
      qc.setQueryData<PaymentLink[]>(["links", mode], (old) =>
        old?.map((l) => (l.id === id ? { ...l, active } : l)),
      );
      return { prev };
    },
    onError: (_e, _v, ctx) =>
      ctx?.prev && qc.setQueryData(["links", mode], ctx.prev),
  });

  const copy = (l: PaymentLink) => {
    void copyText(`https://${linkUrl(l.slug, mode)}`);
    toast(t("copied"), { description: linkUrl(l.slug, mode) });
  };

  const newButton = (
    <Tooltip content={t("new")} shortcut={<Kbd>C</Kbd>}>
      <Button
        variant="primary"
        className="h-7 rounded-md px-2.5"
        onClick={() => setNewLinkOpen(true)}
      >
        <Plus />
        {t("new")}
      </Button>
    </Tooltip>
  );

  return (
    <>
      <PageHeader
        title={t("title")}
        crumbs={tn("products")}
        actions={newButton}
      >
        <p className="max-w-2xl text-[13px] text-fg-muted">{t("subtitle")}</p>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="flex flex-col gap-4 p-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-6 w-full" />
            ))}
          </div>
        ) : !data?.length ? (
          <EmptyState
            illustration="links"
            title={t("empty")}
            body={mode === "live" ? t("emptyLiveBody") : t("emptyBody")}
            action={mode === "test" ? newButton : <SwitchToTestButton />}
          />
        ) : (
          <div className="table-card">
            <table className="w-full table-fixed border-separate border-spacing-0 text-[13px]">
              <thead className="sticky top-0 z-10 bg-bg">
                <tr>
                  {[
                    ["title", ""],
                    ["price", "hidden w-[150px] sm:table-cell"],
                    ["type", "hidden w-[120px] md:table-cell"],
                    ["payments", "hidden w-[100px] text-end lg:table-cell"],
                    ["collected", "hidden w-[150px] text-end sm:table-cell"],
                    ["active", "w-[70px]"],
                  ].map(([k, cls]) => (
                    <th
                      key={k}
                      className={cn(
                        "h-10 border-y border-border px-3 text-start text-[13px] font-normal text-fg-muted first:ps-4 md:first:ps-6",
                        cls,
                      )}
                    >
                      {t(`col.${k}`)}
                    </th>
                  ))}
                  <th className="h-10 w-[92px] border-y border-border pe-4 md:pe-6" />
                </tr>
              </thead>
              <tbody>
                {data.map((l) => (
                  <tr
                    key={l.id}
                    className={cn(
                      "group hover:bg-bg-subtle",
                      !l.active && "text-fg-muted",
                    )}
                  >
                    <td className="h-14 border-b border-border px-3 ps-4 md:ps-6">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="min-w-0">
                          <div
                            className={cn(
                              "truncate",
                              l.active ? "text-fg" : "text-fg-muted",
                            )}
                          >
                            {l.title}
                          </div>
                          <div
                            className="truncate font-mono text-2xs text-fg-subtle"
                            dir="ltr"
                          >
                            {linkUrl(l.slug, mode)}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="hidden border-b border-border px-3 sm:table-cell">
                      {l.amount === null ? (
                        <span className="text-fg-muted">
                          {t("customerChooses")}
                        </span>
                      ) : (
                        <Money value={l.amount} />
                      )}
                    </td>
                    <td className="hidden border-b border-border px-3 md:table-cell">
                      <span className="text-fg-muted">
                        {l.reusable ? t("reusable") : t("oneTime")}
                      </span>
                    </td>
                    <td className="num hidden border-b border-border px-3 text-end lg:table-cell">
                      {l.payments}
                    </td>
                    <td className="hidden border-b border-border px-3 text-end sm:table-cell">
                      <Money value={l.collected} />
                    </td>
                    <td className="border-b border-border px-3">
                      <Switch
                        checked={l.active}
                        onCheckedChange={(active) =>
                          toggle.mutate({ id: l.id, active })
                        }
                        aria-label={l.active ? t("deactivate") : t("activate")}
                      />
                    </td>
                    <td className="border-b border-border pe-4 text-end md:pe-6">
                      <Tooltip content={t("share.action")}>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`${t("share.action")} · ${l.title}`}
                          onClick={() => openShare(l)}
                        >
                          <Share />
                        </Button>
                      </Tooltip>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label="…">
                            <Ellipsis />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => openShare(l)}>
                            <Share />
                            {t("share.action")}…
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => copy(l)}>
                            <Copy />
                            {t("copyLink")}
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => openQr(l)}>
                            <QrCode />
                            {t("qr.menu")}
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild>
                            <Link href={`/c/${l.slug}`}>
                              <ExternalLink />
                              {t("open")}
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() =>
                              toggle.mutate({ id: l.id, active: !l.active })
                            }
                          >
                            {l.active ? t("deactivate") : t("activate")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                      <span className="sr-only">
                        {format.dateTime(new Date(l.createdAt), {
                          dateStyle: "medium",
                        })}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
