import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthFlow } from "@/components/auth/auth-flow";

// Outside the dashboard frame: a single quiet column.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("signupMeta") };
}

export default function Page() {
  return <AuthFlow mode="signup" />;
}
