import {
  ArrowDownUp,
  Package,
  Bell,
  Building2,
  Palette,
  Percent,
  Receipt,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  UsersRound,
  ArrowLeftRight,
  CreditCard,
  FileText,
  House,
  KeyRound,
  Landmark,
  Link2,
  type AppIcon,
  ScrollText,
  Settings,
  ShieldAlert,
  Users,
  WalletCards,
  Webhook,
} from "@/components/ui/icons";

export type NavKey =
  | "home"
  | "payments"
  | "transactions"
  | "balance"
  | "cards"
  | "customers"
  | "catalog"
  | "links"
  | "invoices"
  | "payouts"
  | "disputes"
  | "apiKeys"
  | "webhooks"
  | "logs"
  | "settings";

export interface NavItem {
  key: NavKey;
  href: string;
  icon: AppIcon;
  /** second key of a "G then X" shortcut */
  go?: string;
}

/** Top of the sidebar: where merchants spend their day. */
export const MAIN_NAV: NavItem[] = [
  { key: "home", href: "/dashboard", icon: House, go: "h" },
  { key: "payments", href: "/payments", icon: CreditCard, go: "p" },
  { key: "transactions", href: "/transactions", icon: ArrowDownUp, go: "t" },
  { key: "balance", href: "/balance", icon: Landmark, go: "b" },
  { key: "cards", href: "/cards", icon: WalletCards, go: "a" },
  { key: "customers", href: "/customers", icon: Users, go: "c" },
];

/** Ways to get paid. QR codes live on each payment link; checkout is configured in Settings. */
export const PRODUCT_NAV: NavItem[] = [
  { key: "catalog", href: "/products", icon: Package, go: "r" },
  { key: "links", href: "/payment-links", icon: Link2, go: "l" },
  { key: "invoices", href: "/invoices", icon: FileText, go: "i" },
];

export const DEV_NAV: NavItem[] = [
  { key: "apiKeys", href: "/settings/api-keys", icon: KeyRound, go: "k" },
  { key: "webhooks", href: "/settings/webhooks", icon: Webhook, go: "w" },
  { key: "logs", href: "/settings/logs", icon: ScrollText },
];

/** Not in the sidebar: tabs and filters of other screens, reached by shortcut or ⌘K. */
export const OTHER_NAV: NavItem[] = [
  { key: "payouts", href: "/balance/payouts", icon: ArrowLeftRight, go: "o" },
  { key: "disputes", href: "/payments?status=disputed", icon: ShieldAlert, go: "d" },
  { key: "settings", href: "/settings/general", icon: Settings, go: "s" },
];

export const ALL_NAV: NavItem[] = [...MAIN_NAV, ...PRODUCT_NAV, ...DEV_NAV, ...OTHER_NAV];

/** Pages that belong to a sidebar item without having their own entry. */
const PARENT: Partial<Record<string, string>> = {};

export function isActive(pathname: string, href: string) {
  const p = PARENT[pathname] ?? pathname;
  return p === href || p.startsWith(href + "/");
}

// ── Balances tabs ───────────────────────────────────────────────────────────

export const BALANCE_TABS = [
  { key: "overview", href: "/balance" },
  { key: "payouts", href: "/balance/payouts" },
] as const;

// ── Settings ────────────────────────────────────────────────────────────────

export type SettingsKey =
  | "profile"
  | "preferences"
  | "notifications"
  | "security"
  | "general"
  | "team"
  | "payouts"
  | "paymentMethods"
  | "taxes"
  | "branding"
  | "billing"
  | "apiKeys"
  | "webhooks"
  | "logs";

export interface SettingsItem {
  key: SettingsKey;
  slug: string;
  href: string;
  icon: AppIcon;
}

const s = (key: SettingsKey, slug: string, icon: AppIcon): SettingsItem => ({ key, slug, href: `/settings/${slug}`, icon });

export const SETTINGS_GROUPS: { key: "business" | "developers" | "account"; items: SettingsItem[] }[] = [
  {
    key: "business",
    items: [
      s("general", "general", Building2),
      s("team", "team", UsersRound),
      s("payouts", "payouts", Landmark),
      s("paymentMethods", "payment-methods", CreditCard),
      s("taxes", "taxes", Percent),
      s("branding", "branding", Palette),
      s("billing", "billing", Receipt),
    ],
  },
  {
    key: "developers",
    items: [s("apiKeys", "api-keys", KeyRound), s("webhooks", "webhooks", Webhook), s("logs", "logs", ScrollText)],
  },
  {
    key: "account",
    items: [
      s("profile", "profile", UserRound),
      s("preferences", "preferences", SlidersHorizontal),
      s("notifications", "notifications", Bell),
      s("security", "security", ShieldCheck),
    ],
  },
];

export const SETTINGS_ITEMS = SETTINGS_GROUPS.flatMap((g) => g.items);
export const SETTINGS_SLUGS = SETTINGS_ITEMS.map((i) => i.slug);

export const isSettingsPath = (pathname: string) => pathname === "/settings" || pathname.startsWith("/settings/");

/** "/settings" opens the first section. */
export function settingsItem(pathname: string): SettingsItem {
  return SETTINGS_ITEMS.find((i) => i.href === pathname) ?? SETTINGS_ITEMS[0];
}

/** Breadcrumb for the header bar as message keys: section (if any) › page. */
export function pageTrail(pathname: string): { section?: string; label: string } {
  if (isSettingsPath(pathname)) return { section: "nav.settings", label: `settings.nav.${settingsItem(pathname).key}` };
  if (/^\/products\/prod_/.test(pathname)) return { section: "nav.catalog", label: "products.page.crumb" };
  const tab = BALANCE_TABS.find((x) => x.href === pathname);
  if (tab && tab.key !== "overview") return { section: "nav.balance", label: `balances.tabs.${tab.key}` };
  const exact = ALL_NAV.find((i) => i.href === pathname) ?? ALL_NAV.filter((i) => i.href !== "/").find((i) => pathname.startsWith(i.href + "/"));
  const item = exact ?? MAIN_NAV[0];
  const section = PRODUCT_NAV.includes(item) ? "nav.products" : DEV_NAV.includes(item) ? "nav.developers" : undefined;
  return { section, label: `nav.${item.key}` };
}
