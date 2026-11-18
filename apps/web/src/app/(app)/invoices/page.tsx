import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { InvoicesScreen } from "@/components/app/invoices/invoices-screen";
import { ClientOnly } from "@/components/ui/client-only";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("invoices") };
}

export default function Page() {
  return (
    <Suspense>
      <ClientOnly><InvoicesScreen /></ClientOnly>
    </Suspense>
  );
}
