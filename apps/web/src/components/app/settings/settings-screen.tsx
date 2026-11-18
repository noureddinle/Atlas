"use client";

import type * as React from "react";
import { usePathname } from "@/i18n/navigation";
import { settingsItem, type SettingsKey } from "@/lib/nav";
import { ApiKeySettings, LogSettings, WebhookSettings } from "./developers";
import { NotificationSettings, PreferencesSettings, ProfileSettings, SecuritySettings } from "./account";
import {
  BillingSettings,
  BrandingSettings,
  GeneralSettings,
  PaymentMethodSettings,
  PayoutSettings,
  TaxSettings,
  TeamSettings,
} from "./business";

const SCREENS: Record<SettingsKey, () => React.ReactNode> = {
  general: () => <GeneralSettings />,
  team: () => <TeamSettings />,
  payouts: () => <PayoutSettings />,
  paymentMethods: () => <PaymentMethodSettings />,
  taxes: () => <TaxSettings />,
  branding: () => <BrandingSettings />,
  billing: () => <BillingSettings />,
  apiKeys: () => <ApiKeySettings />,
  webhooks: () => <WebhookSettings />,
  logs: () => <LogSettings />,
  profile: () => <ProfileSettings />,
  preferences: () => <PreferencesSettings />,
  notifications: () => <NotificationSettings />,
  security: () => <SecuritySettings />,
};

/** One entry point for every settings route; the section comes from the URL. */
export function SettingsScreen() {
  const pathname = usePathname();
  return SCREENS[settingsItem(pathname).key]();
}
