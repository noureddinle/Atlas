// Hosted checkout (pay.mizan.ma/<slug>): everything the payment page needs, from one payment link.
import { listLinks, recordCheckoutPayment } from "./api";
import { getProduct } from "./products";
import { getBranding, getBusiness, getMethods, getTaxes } from "./settings";
import type { CardBrand, Payment } from "./types";

export interface CheckoutSession {
  slug: string;
  linkId: string;
  active: boolean;
  title: string;
  description: string;
  images: string[];
  /** price per unit the customer pays, VAT included; null = customer enters the amount */
  unitAmount: number | null;
  allowQuantity: boolean;
  tax: { name: string; percentage: number } | null;
  business: { name: string; initials: string; color: string; supportEmail: string; website: string };
  methods: { cards: CardBrand[]; applePay: boolean; googlePay: boolean; saveCards: boolean };
}

export async function getCheckout(slug: string): Promise<CheckoutSession | null> {
  const links = await listLinks("test");
  const link = links.find((l) => l.slug === slug);
  if (!link) return null;
  const [product, business, branding, methods, taxes] = await Promise.all([
    link.productId ? getProduct("test", link.productId) : Promise.resolve(null),
    getBusiness(),
    getBranding(),
    getMethods(),
    getTaxes(),
  ]);

  const rate = product?.taxRateId && taxes.status === "registered" ? taxes.rates.find((r) => r.id === product.taxRateId) : undefined;
  // Catalogue prices may exclude VAT; the customer always sees what they pay
  const base = product ? (product.priceType === "custom" ? null : product.amount) : link.amount;
  const unitAmount = base == null ? null : rate && !taxes.pricesIncludeTax ? Math.round(base * (1 + rate.percentage / 100)) : base;

  return {
    slug,
    linkId: link.id,
    active: link.active,
    title: product?.name ?? link.title,
    description: product?.description ?? "",
    images: product?.images ?? [],
    unitAmount,
    allowQuantity: !!product && unitAmount != null && link.reusable,
    tax: rate ? { name: rate.name, percentage: rate.percentage } : null,
    business: {
      name: business.name,
      initials: business.name
        .split(/\s+/)
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase(),
      color: branding.color,
      supportEmail: business.supportEmail,
      website: business.website,
    },
    methods: {
      cards: (["cmi", "visa", "mastercard"] as const).filter((k) => methods[k]),
      applePay: methods.applePay,
      googlePay: methods.googlePay,
      saveCards: methods.saveCards,
    },
  };
}

export async function payCheckout(
  session: CheckoutSession,
  input: { amount: number; email: string; name: string; brand: CardBrand; last4: string; wallet?: "apple_pay" | "google_pay"; declined?: boolean },
): Promise<Payment> {
  return recordCheckoutPayment({ linkId: session.linkId, description: session.title, ...input });
}

/** Sample slugs, for pre-rendering the static preview. */
export async function checkoutSlugs() {
  return (await listLinks("test")).map((l) => l.slug);
}
