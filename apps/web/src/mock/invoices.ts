// Mock invoices API. Same contract the Fastify API will expose (GET/POST /v1/invoices…).
import type { Invoice, InvoiceCustomer, InvoiceInput, InvoiceLine, InvoiceStatus, Mode } from "./types";

const DAY = 86400000;
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));

export const INVOICE_CUSTOMERS: InvoiceCustomer[] = [
  { id: "icus_01", name: "Riad Yasmine & Co", email: "compta@riadyasmine.example.ma", city: "Marrakech", ice: "002871654000038" },
  { id: "icus_02", name: "Studio Kenza Architecture", email: "studio@kenza-archi.example.ma", city: "Casablanca", ice: "001963027000064" },
  { id: "icus_03", name: "Maison Tazi Intérieurs", email: "achats@maisontazi.example.ma", city: "Rabat", ice: "002450918000015" },
  { id: "icus_04", name: "Hôtel Palmeraie Nord", email: "factures@palmeraienord.example.ma", city: "Marrakech", ice: "001128834000072" },
  { id: "icus_05", name: "Café Lune Bleue", email: "gerance@lunebleue.example.ma", city: "Tanger" },
  { id: "icus_06", name: "Atlas Concept Store", email: "buying@atlasconcept.example.ma", city: "Casablanca", ice: "002316475000049" },
  { id: "icus_07", name: "Dar Nour Guesthouse", email: "contact@darnour.example.ma", city: "Chefchaouen" },
  { id: "icus_08", name: "Bureau Alami Design", email: "admin@alamidesign.example.ma", city: "Fès", ice: "001705362000081" },
];

const CATALOG: [string, number][] = [
  ["Panneau zellige sur mesure (m²)", 145000],
  ["Fontaine murale, zellige vert", 920000],
  ["Table basse zellige, 90 cm", 480000],
  ["Lot de carreaux 10×10 (100 pcs)", 65000],
  ["Pose et finition (jour)", 120000],
  ["Vasque en tadelakt", 310000],
  ["Livraison et installation", 50000],
  ["Miroir encadré zellige", 160000],
];

export function totals(lines: InvoiceLine[], vatRate: number) {
  const subtotal = lines.reduce((n, l) => n + Math.round(l.quantity * l.unitPrice), 0);
  const vat = Math.round((subtotal * vatRate) / 100);
  return { subtotal, vat, total: subtotal + vat };
}

/** Status is derived from dates, so "overdue" stays correct as time passes. */
export function statusOf(inv: Pick<Invoice, "status" | "issueDate" | "dueDate">, now = Date.now()): InvoiceStatus {
  if (inv.status === "paid" || inv.status === "void" || inv.status === "draft") return inv.status;
  if (Date.parse(inv.issueDate) > now) return "scheduled";
  const endOfDue = Date.parse(inv.dueDate) + DAY;
  return endOfDue < now ? "overdue" : "open";
}

const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

function seed(now: number): Invoice[] {
  let s = 17;
  const r = () => ((s = (s * 9301 + 49297) % 233280), s / 233280);
  // [customer, issued days ago, net days, kind]
  const plan: [number, number, number, "paid" | "unpaid" | "draft" | "void" | "future"][] = [
    [0, 64, 30, "unpaid"],
    [5, 48, 30, "unpaid"],
    [2, 36, 15, "unpaid"],
    [3, 22, 30, "unpaid"],
    [1, 12, 30, "unpaid"],
    [7, 6, 30, "unpaid"],
    [4, 3, 15, "unpaid"],
    [6, 1, 30, "unpaid"],
    [0, -14, 30, "future"],
    [5, -21, 30, "future"],
    [3, 2, 30, "draft"],
    [1, 75, 30, "paid"],
    [2, 58, 30, "paid"],
    [6, 44, 15, "paid"],
    [4, 33, 30, "paid"],
    [7, 27, 30, "paid"],
    [0, 19, 15, "paid"],
    [5, 9, 30, "paid"],
    [2, 52, 30, "void"],
  ];
  return plan
    .map(([ci, ago, net, kind], i) => {
      const issue = startOfDay(now - ago * DAY) + 9 * 3600e3;
      const due = issue + net * DAY;
      const n = 1 + Math.floor(r() * 3);
      const lines: InvoiceLine[] = Array.from({ length: n }, () => {
        const [description, price] = CATALOG[Math.floor(r() * CATALOG.length)];
        return { description, quantity: 1 + Math.floor(r() * (price < 100000 ? 6 : 2)), unitPrice: price };
      });
      const vatRate = 20;
      const t = totals(lines, vatRate);
      const customer = INVOICE_CUSTOMERS[ci];
      const events: Invoice["events"] = [{ type: "created", at: new Date(issue - 3600e3).toISOString() }];
      let status: InvoiceStatus = "open";
      let paidAt: string | undefined;
      if (kind === "draft") status = "draft";
      else {
        if (kind !== "future") events.push({ type: "sent", at: new Date(issue).toISOString() });
        if (kind !== "future" && r() > 0.3) events.push({ type: "viewed", at: new Date(issue + 5 * 3600e3).toISOString() });
        if (kind === "unpaid" && due < now) events.push({ type: "reminder", at: new Date(due).toISOString(), auto: true });
        if (kind === "paid") {
          status = "paid";
          paidAt = new Date(Math.min(now - DAY, issue + Math.floor(r() * net) * DAY + 3 * 3600e3)).toISOString();
          events.push({ type: "paid", at: paidAt });
        }
        if (kind === "void") {
          status = "void";
          events.push({ type: "voided", at: new Date(issue + 4 * DAY).toISOString() });
        }
      }
      const number = `INV-${String(i + 1).padStart(4, "0")}`;
      return {
        id: `inv_${(i + 1).toString(36)}${Math.floor(r() * 1e8).toString(36)}`,
        number,
        customer,
        status,
        lines,
        vatRate,
        ...t,
        currency: "MAD" as const,
        issueDate: new Date(issue).toISOString(),
        dueDate: new Date(due).toISOString(),
        paidAt,
        recurring: ci === 4 || ci === 6,
        reminders: kind !== "draft",
        memo: "Merci pour votre confiance.",
        slug: number.toLowerCase(),
        events,
      };
    })
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
}

let invoices = seed(Date.now());
let counter = invoices.length;

const withStatus = (i: Invoice): Invoice => ({ ...i, status: statusOf(i) });

export async function listInvoices(mode: Mode): Promise<Invoice[]> {
  await wait();
  if (mode === "live") return [];
  // Overdue first (oldest due first), then everything else by due date
  const list = invoices.map(withStatus);
  const rank = (s: InvoiceStatus) => (s === "overdue" ? 0 : s === "open" ? 1 : s === "scheduled" ? 2 : s === "draft" ? 3 : 4);
  return list.sort((a, b) => rank(a.status) - rank(b.status) || (a.status === "overdue" ? a.dueDate.localeCompare(b.dueDate) : b.dueDate.localeCompare(a.dueDate)));
}

export async function getInvoice(mode: Mode, id: string): Promise<Invoice | null> {
  await wait(100);
  if (mode === "live") return null;
  const inv = invoices.find((i) => i.id === id);
  return inv ? withStatus(inv) : null;
}

export function nextInvoiceNumber() {
  return `INV-${String(counter + 1).padStart(4, "0")}`;
}

export async function createInvoice(mode: Mode, input: InvoiceInput): Promise<Invoice> {
  await wait(450);
  const now = new Date().toISOString();
  const number = nextInvoiceNumber();
  const inv: Invoice = {
    id: `inv_${Math.random().toString(36).slice(2, 10)}`,
    number,
    customer: input.customer,
    status: input.draft ? "draft" : "open",
    lines: input.lines,
    vatRate: input.vatRate,
    ...totals(input.lines, input.vatRate),
    currency: "MAD",
    issueDate: input.issueDate,
    dueDate: input.dueDate,
    recurring: input.recurring,
    reminders: input.reminders,
    memo: input.memo,
    slug: number.toLowerCase(),
    events: input.draft ? [{ type: "created", at: now }] : [{ type: "created", at: now }, { type: "sent", at: now }],
  };
  if (mode === "test") {
    invoices = [inv, ...invoices];
    counter += 1;
  }
  return withStatus(inv);
}

function update(id: string, fn: (i: Invoice) => Invoice) {
  invoices = invoices.map((i) => (i.id === id ? fn(i) : i));
  return withStatus(invoices.find((i) => i.id === id)!);
}

export async function remindInvoice(mode: Mode, id: string) {
  await wait(300);
  if (mode === "live") throw new Error("not_found");
  return update(id, (i) => ({ ...i, events: [...i.events, { type: "reminder", at: new Date().toISOString() }] }));
}

export async function markInvoicePaid(mode: Mode, id: string) {
  await wait(350);
  if (mode === "live") throw new Error("not_found");
  const at = new Date().toISOString();
  return update(id, (i) => ({ ...i, status: "paid", paidAt: at, events: [...i.events, { type: "paid", at }] }));
}

export async function voidInvoice(mode: Mode, id: string) {
  await wait(300);
  if (mode === "live") throw new Error("not_found");
  return update(id, (i) => ({ ...i, status: "void", events: [...i.events, { type: "voided", at: new Date().toISOString() }] }));
}

export async function setInvoiceReminders(mode: Mode, id: string, on: boolean) {
  await wait(150);
  if (mode === "live") throw new Error("not_found");
  return update(id, (i) => ({ ...i, reminders: on }));
}

export async function setInvoiceNote(mode: Mode, id: string, note: string) {
  await wait(150);
  if (mode === "live") throw new Error("not_found");
  return update(id, (i) => ({ ...i, note }));
}

export async function sendDraft(mode: Mode, id: string) {
  await wait(350);
  if (mode === "live") throw new Error("not_found");
  const at = new Date().toISOString();
  return update(id, (i) => ({ ...i, status: "open", events: [...i.events, { type: "sent", at }] }));
}

export function invoiceStats(list: Invoice[], now = Date.now()) {
  const open = list.filter((i) => i.status === "open" || i.status === "overdue" || i.status === "scheduled");
  const overdue = list.filter((i) => i.status === "overdue");
  const paid = list.filter((i) => i.status === "paid" && i.paidAt && Date.parse(i.paidAt) > now - 30 * DAY);
  const sum = (l: Invoice[]) => l.reduce((n, i) => n + i.total, 0);
  return {
    open: { amount: sum(open), count: open.length },
    overdue: { amount: sum(overdue), count: overdue.length },
    paid: { amount: sum(paid), count: paid.length },
  };
}
