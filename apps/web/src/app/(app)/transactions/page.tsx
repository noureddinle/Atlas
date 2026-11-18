import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { TransactionsScreen } from "@/components/app/transactions-screen";
import { ClientOnly } from "@/components/ui/client-only";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("transactions") };
}

export default function Page() {
  return (
    <Suspense>
      <ClientOnly><TransactionsScreen /></ClientOnly>
    </Suspense>
  );
}
