import type { Dict } from "./fr";

const en: Dict = {
  meta: {
    title: "Mizan — Get paid in Morocco, without the paperwork",
    description:
      "Payment links, a checkout page and an API for auto-entrepreneurs and companies in Morocco. One wallet in dirhams, payouts to your bank account.",
  },
  skip: "Skip to content",
  announce: {
    title: "Early access",
    a: "Merchants",
    b: "Developers",
    link: "Join the waitlist",
  },
  nav: {
    product: "Product",
    developers: "Developers",
    assistant: "Assistant",
    who: "Who it's for",
    cta: "Join the waitlist",
    menu: "Menu",
    language: "Language",
  },
  hero: {
    badgeNew: "New",
    badgeText: "Payment links in dirhams",
    lines: ["Get paid,", "Track,", "Pay out."],
    highlight: "To the dirham.",
    sub: "Payment links, a checkout page and an API for auto-entrepreneurs and companies in Morocco, with no paperwork to print.",
    cta: "Join early access",
    cta2: "See the API",
  },
  diagram: {
    title: "Every payment, checked",
    sources: ["Link", "Page", "API"],
    checks: ["Identity", "Card", "3-D Secure", "Ledger"],
    result: "Wallet",
  },
  pillars: [
    {
      icon: "id",
      title: "No paperwork",
      text: "Your identity is verified online. Nothing to print, nothing to scan, no branch to visit.",
    },
    {
      icon: "wallet",
      title: "One wallet",
      text: "Links, checkout and API all land in one place: pending, available, paid out.",
    },
    {
      icon: "bank",
      title: "Built for the dirham",
      text: "Moroccan cards with 3-D Secure, amounts in MAD and payouts to any Moroccan bank.",
    },
  ],
  ticker: [
    "Moroccan cards",
    "3-D Secure",
    "Dirham · MAD",
    "Français · العربية · English",
    "Signed webhooks",
    "Idempotent requests",
    "Double-entry ledger",
    "Scheduled payouts",
  ],
  platform: {
    title: "The Mizan platform",
    sample: "Sample",
    cards: [
      {
        key: "links",
        eyebrow: "Payment links",
        title: "Get paid without a website",
        subs: [
          { title: "Share in one tap", text: "Send the link on WhatsApp, Instagram or by SMS." },
          { title: "Fixed or reusable", text: "One link per order, or a single link for your whole shop." },
        ],
      },
      {
        key: "checkout",
        eyebrow: "Checkout",
        title: "A page in your colors",
        subs: [
          { title: "Three languages", text: "French, Arabic or English, to suit your customer." },
          { title: "3-D Secure included", text: "Strong authentication is handled for you." },
        ],
      },
      {
        key: "wallet",
        eyebrow: "Wallet and payouts",
        title: "Every dirham accounted for",
        subs: [
          { title: "Double-entry ledger", text: "Every movement has its counterpart. Nothing goes missing." },
          { title: "Scheduled payouts", text: "Daily, weekly, or on demand." },
        ],
      },
      {
        key: "assistant",
        eyebrow: "Assistant",
        title: "Ask your business a question",
        subs: [
          { title: "Typed or spoken", text: "In French, Arabic or English." },
          { title: "Every figure sourced", text: "Answers show the payments behind them." },
        ],
      },
    ],
    activity: {
      merchant: "Atelier Zellige",
      handle: "Payment links",
      heading: "Recent activity",
      updated: "Updated 2 minutes ago",
      filter: "All",
      rows: [
        { who: "Salma B.", what: "paid", ref: "Order 1042", amount: 125000, time: "2 min", status: "ok" },
        { who: "Youssef A.", what: "paid", ref: "Order 1041", amount: 48000, time: "9 min", status: "ok" },
        { who: "Nadia K.", what: "payment declined", ref: "Order 1040", amount: 32000, time: "21 min", status: "fail" },
        { who: "Omar T.", what: "paid", ref: "Shop link", amount: 15000, time: "34 min", status: "ok" },
      ],
    },
    checkout: {
      merchant: "Atelier Zellige",
      order: "Order no. 1042",
      items: [
        { name: "Zellige tray, 30 cm", amount: 95000 },
        { name: "Delivery, Casablanca", amount: 30000 },
      ],
      total: "Total",
      card: "4242 4242 4242 4242",
      pay: "Pay",
      secured: "Secure payment · 3-D Secure",
    },
    wallet: {
      available: "Available",
      pending: "Pending",
      auto: "Automatic payouts",
      autoMeta: "Every Monday",
      account: "Bank account",
      instant: "Payment notifications",
      ledger: [
        { label: "Payment · no. 1042", amount: 125000 },
        { label: "Fees", amount: -3125 },
        { label: "Payout", amount: -100000 },
      ],
    },
    chat: {
      question: "How much did I collect this month?",
      answerA: "You collected",
      answerB: "across 63 payments.",
      answerC: "is pending and available Thursday.",
      source: "Source: 63 payments · ledger",
      mic: "Hold to talk",
    },
  },
  facts: {
    title: "Built for Morocco from day one",
    items: [
      { value: "3", label: "checkout languages: French, Arabic, English" },
      { value: "0", label: "documents to scan before you start getting paid" },
      { value: "1", label: "wallet for every channel you sell on" },
    ],
  },
  dev: {
    eyebrow: "Developers",
    title: "An API that behaves, even when the network doesn't",
    sub: "Connections drop. Mizan is built so a retried call never creates a second payment.",
    points: [
      "Idempotency key on every write",
      "Signed webhooks, retried with backoff",
      "A sandbox that behaves like a real bank",
      "Clear errors, stable codes",
    ],
    request: "Request",
    response: "Response",
    description: "Order 1042",
    footer: "Test keys when early access opens",
  },
  who: {
    title: "Made for the way Morocco works",
    featured: [
      {
        name: "Auto-entrepreneurs",
        meta: "No website, no company",
        text: "Get paid with a simple link. No status yet? We'll guide you through getting one.",
      },
      {
        name: "Companies",
        meta: "Teams and accounting",
        text: "Checkout, API and payouts, with team roles and a complete history.",
      },
      {
        name: "Developers",
        meta: "API and webhooks",
        text: "Test keys in minutes, clear docs and real webhooks in the sandbox.",
      },
    ],
    tiles: ["Instagram shops", "Artisans", "Training", "Agencies", "Restaurants", "Freelancers"],
  },
  trust: {
    label: "Good to know",
    text: "Mizan is a technology company, not a bank. Payments will be processed and funds held by a partner payment institution licensed by Bank Al-Maghrib.",
  },
  final: {
    title: "Ready when you are.",
    highlight: "Join early access.",
    sub: "Leave your email and we'll reach out as soon as a spot opens.",
    emailLabel: "Your email address",
    emailPlaceholder: "you@example.ma",
    cta: "Join the waitlist",
    demoNotice: "Demo form: no address is sent yet.",
  },
  footer: {
    tagline: "Payments, made simple, for Moroccan merchants.",
    columns: [
      { title: "Product", links: ["Payment links", "Checkout", "Wallet", "Assistant"] },
      { title: "Developers", links: ["API", "Webhooks", "Sandbox"] },
      { title: "Company", links: ["About", "Contact", "Privacy"] },
    ],
    rights: "All rights reserved.",
  },
};

export default en;
