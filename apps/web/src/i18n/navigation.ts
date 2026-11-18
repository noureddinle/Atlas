// Same API the UI used with next-intl's localized routing, without a locale in the URL.
// Changing language writes the NEXT_LOCALE cookie and refreshes the server-rendered tree.
import NextLink from "next/link";
import {
  redirect as nextRedirect,
  usePathname as useNextPathname,
  useRouter as useNextRouter,
} from "next/navigation";
import * as React from "react";
import { LOCALE_COOKIE, type Locale } from "./routing";

export const Link = NextLink;

/** The current path, never null (the App Router always has one). */
export function usePathname(): string {
  return useNextPathname() ?? "/";
}

type NavOptions = { locale?: Locale; scroll?: boolean };

function setLocaleCookie(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
}

export function useRouter() {
  const router = useNextRouter();
  return React.useMemo(
    () => ({
      ...router,
      push(href: string, options?: NavOptions) {
        if (options?.locale) setLocaleCookie(options.locale);
        router.push(href, { scroll: options?.scroll });
        if (options?.locale) router.refresh();
      },
      replace(href: string, options?: NavOptions) {
        if (options?.locale) setLocaleCookie(options.locale);
        router.replace(href, { scroll: options?.scroll });
        if (options?.locale) router.refresh();
      },
    }),
    [router],
  );
}

/** Server-side redirect, kept in next-intl's shape ({ href, locale }) so pages read the same. */
export function redirect(target: string | { href: string; locale?: string }): never {
  return nextRedirect(typeof target === "string" ? target : target.href);
}
