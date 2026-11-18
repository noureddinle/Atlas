import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { BalancesScreen } from "@/components/app/balances-screen";
import { ClientOnly } from "@/components/ui/client-only";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("balances.tabs");
  return { title: t("payouts") };
}

export default function Page() {
  return (
    <Suspense>
      <ClientOnly><BalancesScreen tab="payouts" /></ClientOnly>
    </Suspense>
  );
}
