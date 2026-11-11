import ar from "./ar";
import en from "./en";
import fr, { type Dict } from "./fr";

export const locales = ["fr", "ar", "en"] as const;
export type Locale = (typeof locales)[number];
export type { Dict };

const dicts: Record<Locale, Dict> = { fr, ar, en };

export const localeLabels: Record<Locale, { short: string; name: string }> = {
  fr: { short: "FR", name: "Français" },
  ar: { short: "ع", name: "العربية" },
  en: { short: "EN", name: "English" },
};

const intlLocale: Record<Locale, string> = { fr: "fr-MA", ar: "ar-MA", en: "en-MA" };

export function t(locale: Locale): Dict {
  return dicts[locale];
}

export function dir(locale: Locale): "rtl" | "ltr" {
  return locale === "ar" ? "rtl" : "ltr";
}

/** URL path of the home page in a locale: French lives at the root. */
export function homePath(locale: Locale): string {
  return locale === "fr" ? "/" : `/${locale}/`;
}

export interface MoneyParts {
  /** Everything before the decimal separator, sign and currency included where they come first. */
  main: string;
  /** The decimal separator and the fraction, shown smaller. */
  cents: string;
  /** Currency or marks that follow the number. */
  tail: string;
}

/**
 * Formats an amount in centimes (minor units, like the ledger) with the
 * Moroccan conventions of each language: `1.250,00 MAD`, `1.250,00 د.م.`, `MAD 1,250.00`.
 * The cents are split out so they can be set smaller.
 */
export function money(locale: Locale, minor: number, options: { signed?: boolean } = {}): MoneyParts {
  const format = new Intl.NumberFormat(intlLocale[locale], {
    style: "currency",
    currency: "MAD",
    signDisplay: options.signed ? "exceptZero" : "auto",
  });
  const parts = format.formatToParts(minor / 100);
  let main = "";
  let cents = "";
  let tail = "";
  let afterNumber = false;
  for (const part of parts) {
    if (part.type === "decimal" || part.type === "fraction") {
      cents += part.value;
      afterNumber = true;
    } else if (afterNumber) {
      tail += part.value;
    } else {
      main += part.value;
    }
  }
  // Drop bidi marks: the component isolates the amount itself.
  const clean = (s: string) => s.replace(/[‎‏؜]/g, "");
  return { main: clean(main), cents: clean(cents), tail: clean(tail) };
}

export function moneyText(locale: Locale, minor: number, options: { signed?: boolean } = {}): string {
  const { main, cents, tail } = money(locale, minor, options);
  return `${main}${cents}${tail}`;
}
