import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { HomeScreen } from "@/components/app/home-screen";
import { ClientOnly } from "@/components/ui/client-only";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("home") };
}

export default function Page() {
  return (
    <Suspense>
      <ClientOnly><HomeScreen /></ClientOnly>
    </Suspense>
  );
}
