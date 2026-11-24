export const id = "00000000-0000-4000-8000-000000000001";
export const timestamp = "2026-01-01T00:00:00Z";
export const token = "synthetic_token_with_at_least_32_characters";
export const user = {
  id,
  email: "seller@example.invalid",
  fullName: "Synthetic Seller",
  phone: null,
  preferredLang: "fr",
  emailVerifiedAt: timestamp,
  createdAt: timestamp,
  updatedAt: timestamp,
};
export const session = {
  id,
  createdAt: timestamp,
  expiresAt: timestamp,
  idleExpiresAt: timestamp,
  lastSeenAt: timestamp,
};
export const merchant = {
  id,
  type: "auto_entrepreneur",
  status: "draft",
  legalName: "Synthetic Seller",
  displayName: "Synthetic Shop",
  ice: null,
  identifiantFiscal: null,
  vatStatus: "unknown",
  vatExemptionReason: null,
  vatExemptionReference: null,
  rcNumber: null,
  aeNumber: null,
  activity: null,
  city: null,
  logoUrl: null,
  approvedAt: null,
  createdAt: timestamp,
  updatedAt: timestamp,
};
export const verification = {
  id,
  merchantId: id,
  method: "mon_eid",
  paymentProviderCode: "synthetic",
  status: "verified",
  level: "level_1",
  createdAt: timestamp,
  updatedAt: timestamp,
};
export const account = {
  id,
  merchantId: id,
  holderName: "Synthetic Seller",
  bankName: null,
  ribLast4: "0000",
  isDefault: false,
  disabledAt: null,
  createdAt: timestamp,
  updatedAt: timestamp,
};
export const wallet = {
  id,
  merchantId: id,
  currency: "MAD",
  status: "active",
  tier: "level_1",
  createdAt: timestamp,
  updatedAt: timestamp,
};
export const payment = {
  id,
  merchantId: id,
  walletId: id,
  paymentLinkId: null,
  status: "pending",
  amountMinor: "9007199254740993",
  amountRefundedMinor: "0",
  currency: "MAD",
  orderRef: "synthetic-order",
  failureCode: null,
  succeededAt: null,
  createdAt: timestamp,
  updatedAt: timestamp,
  version: 1,
};
export const refund = {
  id,
  merchantId: id,
  paymentId: id,
  status: "requested",
  amountMinor: "1",
  currency: "MAD",
  createdAt: timestamp,
  updatedAt: timestamp,
};
export const payout = {
  id,
  merchantId: id,
  walletId: id,
  accountId: id,
  status: "requested",
  amountMinor: "1",
  feeMinor: "0",
  currency: "MAD",
  requestedAt: timestamp,
  paidAt: null,
  updatedAt: timestamp,
};
export const apiKey = {
  id,
  merchantId: id,
  prefix: "sk_abcdefghijklm",
  label: "Synthetic key",
  permissions: ["payments:read"],
  expiresAt: timestamp,
  revokedAt: null,
  lastUsedAt: null,
  createdAt: timestamp,
};
export const endpoint = {
  id,
  merchantId: id,
  url: "https://hooks.example.invalid/events",
  eventTypes: ["payment.succeeded"],
  active: true,
  createdAt: timestamp,
};
