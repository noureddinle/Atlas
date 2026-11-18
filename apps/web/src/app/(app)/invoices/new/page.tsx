import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { InvoiceEditor } from "@/components/app/invoices/invoice-editor";
import { ClientOnly } from "@/components/ui/client-only";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("invoices");
  return { title: t("new") };
}

export default function Page() {
  return (
    <Suspense>
      <ClientOnly><InvoiceEditor /></ClientOnly>
    </Suspense>
  );
}
