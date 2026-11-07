export type Minor = bigint;

export function toMinor(decimal: string): Minor {
  if (!/^\d+(?:\.\d{1,2})?$/.test(decimal)) {
    throw new RangeError("Use a non-negative decimal with a dot and at most two decimal places");
  }
  const [whole = "0", fraction = ""] = decimal.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function formatMAD(amount: Minor, locale = "fr-MA"): string {
  assertMinor(amount);
  const absolute = amount < 0n ? -amount : amount;
  const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(absolute / 100n);
  const fraction = new Intl.NumberFormat(locale, {
    minimumIntegerDigits: 2,
    maximumFractionDigits: 0,
    useGrouping: false,
  }).format(absolute % 100n);
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "MAD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .formatToParts(amount < 0n ? -1n : 1n)
    .map((part) =>
      part.type === "integer" ? whole : part.type === "fraction" ? fraction : part.value,
    )
    .join("");
}

export function addMinor(...amounts: Minor[]): Minor {
  return amounts.reduce((sum, amount) => {
    assertMinor(amount);
    return sum + amount;
  }, 0n);
}

export function assertPositiveMinor(amount: Minor): void {
  assertMinor(amount);
  if (amount <= 0n) throw new RangeError("Amount must be positive integer centimes");
}

function assertMinor(amount: Minor): void {
  if (typeof amount !== "bigint") throw new TypeError("Amount must be bigint centimes");
}
