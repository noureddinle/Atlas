"use client";

import { ArrowLeft } from "@/components/ui/icons";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import type { IllustrationName } from "@/components/illustrations/scenes";
import type { NavKey } from "@/lib/nav";
import { EmptyState, PageHeader } from "./bits";

type PlaceholderKey = Extract<NavKey, "customers">;

const ART: Record<PlaceholderKey, IllustrationName> = {
  customers: "people",
};

export function PlaceholderScreen({ page, crumb, phase = 2 }: { page: PlaceholderKey; crumb?: "developers" | "products" | "balance"; phase?: 2 | 3 }) {
  const t = useTranslations();
  return (
    <>
      <PageHeader title={t(`nav.${page}`)} crumbs={crumb ? t(`nav.${crumb}`) : undefined} />
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto">
        <EmptyState
          illustration={ART[page]}
          title={t("common.comingSoon")}
          body={`${t(`placeholder.${page}`)} ${phase === 2 ? t("common.phase2") : t("common.phase3")}`}
          action={
            <Button asChild size="sm">
              <Link href="/dashboard">
                <ArrowLeft className="rtl:rotate-180" />
                {t("common.backHome")}
              </Link>
            </Button>
          }
        />
      </div>
    </>
  );
}
