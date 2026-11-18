import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { SettingsScreen } from "@/components/app/settings/settings-screen";
import { ClientOnly } from "@/components/ui/client-only";
import { SETTINGS_ITEMS, SETTINGS_SLUGS } from "@/lib/nav";

type Props = { params: Promise<{ section: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return SETTINGS_SLUGS.map((section) => ({ section }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { section } = await params;
  const item = SETTINGS_ITEMS.find((i) => i.slug === section);
  const t = await getTranslations("settings.nav");
  return { title: item ? t(item.key) : undefined };
}

export default async function Page({ params }: Props) {
  const { section } = await params;
  if (!SETTINGS_SLUGS.includes(section)) notFound();
  return (
    <Suspense>
      <ClientOnly>
        <SettingsScreen />
      </ClientOnly>
    </Suspense>
  );
}
