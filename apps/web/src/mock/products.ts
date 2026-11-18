// Product catalogue (mock). One product is reused by payment links, checkout, invoices and the API.
import { listLinks, listPayments } from "./api";
import { listInvoices } from "./invoices";
import type { Channel, Mode, Payment, PaymentLink } from "./types";

const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const DAY = 86400e3;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

export type PriceType = "fixed" | "custom";

export interface ProductInput {
  name: string;
  description: string;
  /** photos uploaded by the merchant (data: URLs in this mock) */
  images: string[];
  priceType: PriceType;
  /** minor units; null when the customer chooses the amount */
  amount: number | null;
  taxRateId: string | null;
  sku: string;
}

export interface Product extends ProductInput {
  id: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductWithStats extends Product {
  sales: number;
  revenue: number;
  links: number;
}

let products: Product[] = [
  {
    id: "prod_PlateauZ30cm",
    name: "Plateau en zellige, 30 cm",
    description: "Plateau rond en zellige taillé à la main, sur base en cèdre. Chaque pièce est unique, les teintes varient légèrement.",
    images: [],
    priceType: "fixed",
    amount: 125000,
    taxRateId: "txr_20",
    sku: "PLT-30",
    active: true,
    createdAt: ago(160 * DAY),
    updatedAt: ago(12 * DAY),
  },
  {
    id: "prod_TableBasseZl",
    name: "Table basse zellige",
    description: "Table basse 90 × 50 cm, plateau en zellige sur structure en fer forgé. Fabriquée à la commande en 3 semaines.",
    images: [],
    priceType: "fixed",
    amount: 480000,
    taxRateId: "txr_20",
    sku: "TBL-90",
    active: true,
    createdAt: ago(150 * DAY),
    updatedAt: ago(40 * DAY),
  },
  {
    id: "prod_VasqueTadlkt",
    name: "Vasque en tadelakt",
    description: "Vasque de 45 cm en tadelakt poli à la main. Finition imperméable au savon noir.",
    images: [],
    priceType: "fixed",
    amount: 255500,
    taxRateId: "txr_20",
    sku: "VSQ-45",
    active: true,
    createdAt: ago(140 * DAY),
    updatedAt: ago(9 * DAY),
  },
  {
    id: "prod_Lot12Carrx",
    name: "Lot de 12 carreaux",
    description: "Douze carreaux de zellige 10 × 10 cm. Précisez la couleur dans la commande.",
    images: [],
    priceType: "fixed",
    amount: 64000,
    taxRateId: "txr_20",
    sku: "CRX-12",
    active: true,
    createdAt: ago(130 * DAY),
    updatedAt: ago(30 * DAY),
  },
  {
    id: "prod_FontaineMrl",
    name: "Fontaine murale",
    description: "Fontaine murale en zellige et plâtre sculpté, pompe incluse. Pose à Casablanca sur demande.",
    images: [],
    priceType: "fixed",
    amount: 976000,
    taxRateId: "txr_20",
    sku: "FTN-W",
    active: true,
    createdAt: ago(120 * DAY),
    updatedAt: ago(5 * DAY),
  },
  {
    id: "prod_SurMesureAcp",
    name: "Commande sur mesure, acompte",
    description: "Acompte pour une pièce sur mesure. Le montant est convenu ensemble avant le paiement.",
    images: [],
    priceType: "custom",
    amount: null,
    taxRateId: "txr_20",
    sku: "",
    active: true,
    createdAt: ago(110 * DAY),
    updatedAt: ago(60 * DAY),
  },
  {
    id: "prod_MiroirZllge",
    name: "Miroir encadré zellige",
    description: "Miroir de 60 cm encadré de zellige. Kit de fixation inclus.",
    images: [],
    priceType: "fixed",
    amount: 182500,
    taxRateId: "txr_20",
    sku: "MIR-60",
    active: true,
    createdAt: ago(100 * DAY),
    updatedAt: ago(18 * DAY),
  },
  {
    id: "prod_LivraisonCas",
    name: "Livraison Casablanca",
    description: "Livraison dans Casablanca sous 24 à 48 heures.",
    images: [],
    priceType: "fixed",
    amount: 4500,
    taxRateId: "txr_20",
    sku: "SHIP-CASA",
    active: true,
    createdAt: ago(98 * DAY),
    updatedAt: ago(98 * DAY),
  },
  {
    id: "prod_AtelierInit1",
    name: "Atelier initiation zellige (samedi)",
    description: "Atelier découverte de 3 heures le samedi matin. Outils, carreaux et thé à la menthe inclus.",
    images: [],
    priceType: "fixed",
    amount: 45000,
    taxRateId: "txr_20",
    sku: "WKS-SAT",
    active: true,
    createdAt: ago(80 * DAY),
    updatedAt: ago(20 * DAY),
  },
  {
    id: "prod_PlateauZ20cm",
    name: "Plateau en zellige, 20 cm",
    description: "La petite version de notre plateau. N'est plus fabriquée.",
    images: [],
    priceType: "fixed",
    amount: 69000,
    taxRateId: "txr_20",
    sku: "PLT-20",
    active: false,
    createdAt: ago(300 * DAY),
    updatedAt: ago(90 * DAY),
  },
];

const clone = <T,>(v: T): T => structuredClone(v);

/** Payments that belong to a product: same name, or paid through one of its payment links. */
function productPayments(p: Product, payments: Payment[], links: PaymentLink[]) {
  const linkIds = new Set(links.filter((l) => l.productId === p.id).map((l) => l.id));
  return payments.filter((x) => x.description === p.name || (x.linkId && linkIds.has(x.linkId)));
}
const counts = (x: Payment) => x.status === "succeeded" || x.status === "refunded" || x.status === "disputed";

async function withStats(mode: Mode, list: Product[]): Promise<ProductWithStats[]> {
  const [payments, links] = await Promise.all([listPayments(mode), listLinks(mode)]);
  return list.map((p) => {
    const sold = productPayments(p, payments, links).filter(counts);
    return {
      ...clone(p),
      sales: sold.length,
      revenue: sold.reduce((n, x) => n + x.amount - x.refunded, 0),
      links: links.filter((l) => l.productId === p.id).length,
    };
  });
}

export async function listProducts(mode: Mode): Promise<ProductWithStats[]> {
  await wait();
  if (mode === "live") return [];
  return withStats(mode, [...products].sort((a, b) => Number(b.active) - Number(a.active) || b.updatedAt.localeCompare(a.updatedAt)));
}

export async function getProduct(mode: Mode, id: string): Promise<ProductWithStats | null> {
  await wait();
  const p = mode === "live" ? undefined : products.find((x) => x.id === id);
  return p ? (await withStats(mode, [p]))[0] : null;
}

function newId() {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return "prod_" + Array.from({ length: 12 }, () => abc[Math.floor(Math.random() * abc.length)]).join("");
}

export async function createProduct(input: ProductInput): Promise<Product> {
  await wait(300);
  const now = new Date().toISOString();
  const p: Product = { ...clone(input), id: newId(), active: true, createdAt: now, updatedAt: now };
  products = [p, ...products];
  return clone(p);
}

export async function updateProduct(id: string, input: ProductInput): Promise<Product> {
  await wait(300);
  products = products.map((p) => (p.id === id ? { ...p, ...clone(input), updatedAt: new Date().toISOString() } : p));
  return clone(products.find((p) => p.id === id)!);
}

export async function setProductActive(id: string, active: boolean) {
  await wait(150);
  products = products.map((p) => (p.id === id ? { ...p, active, updatedAt: new Date().toISOString() } : p));
}

// ── Product page: performance and activity ──────────────────────────────────

export interface ProductInsights {
  product: ProductWithStats;
  /** most recent first */
  payments: Payment[];
  /** daily revenue for the last 30 days, oldest first */
  series: { date: string; revenue: number; sales: number }[];
  last30: { revenue: number; sales: number; refunded: number; failed: number };
  prev30: { revenue: number; sales: number };
  channels: Record<Channel, { sales: number; revenue: number }>;
  links: PaymentLink[];
  invoices: { count: number; amount: number; paid: number };
}

export async function getProductInsights(mode: Mode, id: string): Promise<ProductInsights | null> {
  const product = await getProduct(mode, id);
  if (!product) return null;
  const [all, links, invoices] = await Promise.all([listPayments(mode), listLinks(mode), listInvoices(mode)]);
  const own = links.filter((l) => l.productId === id);
  const payments = productPayments(product, all, links).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const counted = counts;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const from = start.getTime() - 29 * DAY;
  const series = Array.from({ length: 30 }, (_, i) => {
    const d = from + i * DAY;
    const day = payments.filter((p) => counted(p) && Date.parse(p.createdAt) >= d && Date.parse(p.createdAt) < d + DAY);
    return { date: new Date(d).toISOString(), revenue: day.reduce((n, p) => n + p.amount - p.refunded, 0), sales: day.length };
  });
  const window = (a: number, b: number) => payments.filter((p) => Date.parse(p.createdAt) >= a && Date.parse(p.createdAt) < b);
  const cur = window(from, Date.now() + 1);
  const prev = window(from - 30 * DAY, from);

  const channels = { link: { sales: 0, revenue: 0 }, checkout: { sales: 0, revenue: 0 }, api: { sales: 0, revenue: 0 } } as ProductInsights["channels"];
  for (const p of payments.filter(counted)) {
    channels[p.channel].sales += 1;
    channels[p.channel].revenue += p.amount - p.refunded;
  }
  const onInvoices = invoices.filter((inv) => inv.lines.some((l) => l.description === product.name));
  const lineAmount = (inv: (typeof onInvoices)[number]) =>
    inv.lines.filter((l) => l.description === product.name).reduce((n, l) => n + Math.round(l.quantity * l.unitPrice), 0);

  return {
    product,
    payments,
    series,
    last30: {
      revenue: cur.filter(counted).reduce((n, p) => n + p.amount - p.refunded, 0),
      sales: cur.filter(counted).length,
      refunded: cur.reduce((n, p) => n + p.refunded, 0),
      failed: cur.filter((p) => p.status === "failed").length,
    },
    prev30: { revenue: prev.filter(counted).reduce((n, p) => n + p.amount - p.refunded, 0), sales: prev.filter(counted).length },
    channels,
    links: own,
    invoices: {
      count: onInvoices.length,
      amount: onInvoices.reduce((n, inv) => n + lineAmount(inv), 0),
      paid: onInvoices.filter((inv) => inv.status === "paid").length,
    },
  };
}
