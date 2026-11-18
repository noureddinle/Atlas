import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ProductsScreen } from "@/components/app/products/products-screen";
import { ClientOnly } from "@/components/ui/client-only";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("catalog") };
}

export default function Page() {
  return (
    <Suspense>
      <ClientOnly><ProductsScreen /></ClientOnly>
    </Suspense>
  );
}
