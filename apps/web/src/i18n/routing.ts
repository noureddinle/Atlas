// Languages the UI ships with. The locale is not part of the URL: it's read from the NEXT_LOCALE
// cookie (set by the language pickers), then the browser's Accept-Language, then English.
export const routing = {
  locales: ["en", "fr", "ar"],
  defaultLocale: "en",
} as const;

export type Locale = (typeof routing.locales)[number];
export const rtlLocales: Locale[] = ["ar"];
export const LOCALE_COOKIE = "NEXT_LOCALE";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (routing.locales as readonly string[]).includes(value);
}
