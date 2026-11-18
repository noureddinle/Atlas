import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { CheckoutPage } from "@/components/checkout/checkout-page";
import { ClientOnly } from "@/components/ui/client-only";

// Hosted checkout, outside the dashboard frame. The page reads the token from the URL.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("checkout");
  return { title: t("metaTitle") };
}

export default function Page() {
  return (
    <Suspense>
      <ClientOnly>
        <CheckoutPage />
      </ClientOnly>
    </Suspense>
  );
}
