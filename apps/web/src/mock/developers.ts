// Mock developer data: API keys, webhook endpoints, request logs. In-memory, async like the real API.
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const clone = <T,>(v: T): T => structuredClone(v);

// Deterministic pseudo-random tokens so the preview looks the same every load.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}
const ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
function token(prefix: string, len: number, rand: () => number) {
  let s = prefix;
  for (let i = 0; i < len; i++) s += ALPHABET[Math.floor(rand() * ALPHABET.length)];
  return s;
}

const rand = rng(20261113);
const DAY = 86400e3;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

// ── API keys ────────────────────────────────────────────────────────────────

export interface KeySet {
  publishable: string;
  secret: string;
  secretCreatedAt: string;
  lastUsed: string;
}

let testKeys: KeySet = {
  publishable: token("pk_test_", 32, rand),
  secret: token("sk_test_", 32, rand),
  secretCreatedAt: ago(41 * DAY),
  lastUsed: ago(4 * 60e3),
};

export async function getKeys() {
  await wait();
  // Live keys exist only once the business is activated (bank account verified, documents reviewed).
  return { test: clone(testKeys), liveActivated: false };
}

export async function rollSecretKey() {
  await wait(300);
  testKeys = { ...testKeys, secret: token("sk_test_", 32, Math.random), secretCreatedAt: new Date().toISOString() };
  return { test: clone(testKeys), liveActivated: false };
}

// ── Webhooks ────────────────────────────────────────────────────────────────

export const WEBHOOK_EVENTS = [
  "payment.succeeded",
  "payment.failed",
  "refund.created",
  "dispute.created",
  "payout.paid",
  "invoice.paid",
  "payment_link.completed",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export interface Endpoint {
  id: string;
  url: string;
  description: string;
  events: WebhookEvent[];
  enabled: boolean;
  secret: string;
  createdAt: string;
  lastDelivery?: { at: string; status: number };
}

let endpoints: Endpoint[] = [
  {
    id: "we_1",
    url: "https://api.example.ma/webhooks/mizan",
    description: "Order fulfilment",
    events: ["payment.succeeded", "payment.failed", "refund.created", "payment_link.completed"],
    enabled: true,
    secret: token("whsec_", 32, rand),
    createdAt: ago(38 * DAY),
    lastDelivery: { at: ago(4 * 60e3), status: 200 },
  },
  {
    id: "we_2",
    url: "https://compta.example.ma/mizan/payouts",
    description: "Accounting sync",
    events: ["payout.paid", "invoice.paid"],
    enabled: false,
    secret: token("whsec_", 32, rand),
    createdAt: ago(12 * DAY),
    lastDelivery: { at: ago(3 * DAY), status: 500 },
  },
];

export async function listEndpoints() {
  await wait();
  return clone(endpoints);
}
export async function createEndpoint(input: { url: string; description: string; events: WebhookEvent[] }) {
  await wait(200);
  endpoints = [
    ...endpoints,
    { id: `we_${Date.now().toString(36)}`, ...input, enabled: true, secret: token("whsec_", 32, Math.random), createdAt: new Date().toISOString() },
  ];
  return clone(endpoints);
}
export async function setEndpointEnabled(id: string, enabled: boolean) {
  await wait(80);
  endpoints = endpoints.map((e) => (e.id === id ? { ...e, enabled } : e));
  return clone(endpoints);
}
export async function deleteEndpoint(id: string) {
  await wait(150);
  endpoints = endpoints.filter((e) => e.id !== id);
  return clone(endpoints);
}
/** Sends a test event. The mock endpoint always answers 200. */
export async function sendTestEvent(id: string) {
  await wait(500);
  endpoints = endpoints.map((e) => (e.id === id ? { ...e, lastDelivery: { at: new Date().toISOString(), status: 200 } } : e));
  return clone(endpoints);
}

// ── Request logs ────────────────────────────────────────────────────────────

export interface RequestLog {
  id: string;
  method: "GET" | "POST" | "DELETE";
  path: string;
  status: number;
  at: string;
  durationMs: number;
  source: "api" | "dashboard";
  response: unknown;
}

const ROUTES: { method: RequestLog["method"]; path: string; ok: unknown; fail?: [number, unknown] }[] = [
  {
    method: "POST",
    path: "/v1/payment_links",
    ok: { id: "plink_7Hq2", object: "payment_link", amount: 45000, currency: "mad", active: true },
    fail: [400, { error: { type: "invalid_request_error", param: "amount", message: "Amount must be at least 5.00 MAD." } }],
  },
  { method: "GET", path: "/v1/payments?limit=25", ok: { object: "list", has_more: true, data: ["…25 payments"] } },
  {
    method: "POST",
    path: "/v1/refunds",
    ok: { id: "re_3Kd9", object: "refund", amount: 12000, status: "succeeded" },
    fail: [402, { error: { type: "invalid_request_error", message: "This payment has already been fully refunded." } }],
  },
  { method: "GET", path: "/v1/balance", ok: { object: "balance", available: [{ amount: 1290455, currency: "mad" }] } },
  {
    method: "POST",
    path: "/v1/invoices",
    ok: { id: "in_8Fw1", object: "invoice", status: "open", total: 214800 },
    fail: [400, { error: { type: "invalid_request_error", param: "customer.ice", message: "ICE must have exactly 15 digits." } }],
  },
  {
    method: "GET",
    path: "/v1/payments/pay_9Xk2",
    ok: { id: "pay_9Xk2", object: "payment", status: "succeeded" },
    fail: [404, { error: { type: "invalid_request_error", message: "No such payment: 'pay_9Xk2'." } }],
  },
  { method: "DELETE", path: "/v1/webhook_endpoints/we_old", ok: { id: "we_old", object: "webhook_endpoint", deleted: true } },
];

const logRand = rng(77);
const logs: RequestLog[] = Array.from({ length: 48 }, (_, i) => {
  const r = ROUTES[Math.floor(logRand() * ROUTES.length)];
  const failed = !!r.fail && logRand() < 0.22;
  const unauthorized = logRand() < 0.03;
  const status = unauthorized ? 401 : failed ? r.fail![0] : 200;
  return {
    id: `req_${token("", 14, logRand)}`,
    method: r.method,
    path: r.path,
    status,
    at: ago(i * 47 * 60e3 + Math.floor(logRand() * 40 * 60e3) + 90e3),
    durationMs: 40 + Math.floor(logRand() * 380),
    source: logRand() < 0.8 ? "api" : "dashboard",
    response: unauthorized
      ? { error: { type: "authentication_error", message: "Invalid API key provided: sk_test_••••Qz1x." } }
      : failed
        ? r.fail![1]
        : r.ok,
  };
});

export async function listLogs(mode: "test" | "live") {
  await wait();
  return mode === "live" ? [] : clone(logs);
}
