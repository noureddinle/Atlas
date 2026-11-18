// MAD amounts are stored in minor units (centimes). Formatting follows the UI language,
// always with Latin digits (what Moroccan banks and receipts use).

const cache = new Map<string, Intl.NumberFormat>();

function nf(locale: string, opts: Intl.NumberFormatOptions) {
  const key = locale + JSON.stringify(opts);
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(`${locale}-MA-u-nu-latn`, opts);
    cache.set(key, f);
  }
  return f;
}

/** "MAD 1,250.00" (en) · "1 250,00 MAD" (fr) · "1.250,00 د.م." (ar) */
export function formatMoney(minor: number, locale: string, opts: { compact?: boolean; cents?: boolean } = {}) {
  const value = minor / 100;
  if (opts.compact) {
    return nf(locale, { style: "currency", currency: "MAD", notation: "compact", maximumFractionDigits: 1 }).format(value);
  }
  const digits = opts.cents === false ? 0 : 2;
  return nf(locale, { style: "currency", currency: "MAD", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

/** Splits a formatted amount into the main part, the cents (shown small) and any trailing currency. */
export function moneyParts(minor: number, locale: string) {
  const parts = nf(locale, { style: "currency", currency: "MAD", minimumFractionDigits: 2 }).formatToParts(minor / 100);
  let main = "";
  let cents = "";
  let suffix = "";
  let currency = "";
  let sign = "";
  let currencyFirst = false;
  let seenNumber = false;
  let stage: "main" | "cents" | "suffix" = "main";
  for (const p of parts) {
    if (p.type === "currency") {
      currency = p.value;
      currencyFirst = !seenNumber;
      continue;
    }
    // Keep the sign in front of everything ("-MAD 850.00", not "MAD- 850.00")
    if ((p.type === "minusSign" || p.type === "plusSign") && !seenNumber) {
      sign += p.value;
      continue;
    }
    if (p.type === "integer") seenNumber = true;
    if (p.type === "decimal") stage = "cents";
    else if (stage === "cents" && p.type !== "fraction") stage = "suffix";
    if (stage === "main") main += p.value;
    else if (stage === "cents") cents += p.value;
    else suffix += p.value;
  }
  return { main, cents, suffix, currency, currencyFirst, sign };
}

export function formatNumber(n: number, locale: string) {
  return nf(locale, {}).format(n);
}
