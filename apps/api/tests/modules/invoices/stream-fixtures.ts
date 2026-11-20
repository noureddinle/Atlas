import {
  type InvoiceStatus,
  type InvoiceStreamSnapshot,
  InvoiceStreamSnapshotSchema,
} from "@atlas/contract";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";

export const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
export const at = "2026-11-16T00:00:00.000Z";
export const context = {
  principal: { kind: "session", user: { id }, session: { id } },
  merchant: { merchantId: id, mode: "test", role: "owner" },
} as AuthContext;
export const openInvoice = InvoiceStreamSnapshotSchema.parse({
  invoice: {
    id,
    merchantId: id,
    mode: "test",
    customerId: id,
    currency: "MAD",
    number: "INV-1",
    status: "open",
    subtotalMinor: "9007199254740993",
    discountMinor: "0",
    taxMinor: "0",
    totalMinor: "9007199254740993",
    taxCalculation: "manual",
    defaultTaxRateId: null,
    issuerVatStatus: null,
    inclusiveTaxMinor: "0",
    periodStart: null,
    periodEnd: null,
    dueAt: null,
    issuedAt: at,
    paidAt: null,
    voidedAt: null,
    subscriptionId: null,
    subscriptionPriceId: null,
    subscriptionQuantity: null,
    metadata: {},
    createdAt: at,
    updatedAt: at,
  },
  balance: {
    totalMinor: "9007199254740993",
    capturedMinor: "0",
    remainingMinor: "9007199254740993",
    overpaidMinor: "0",
  },
});
export const partial = InvoiceStreamSnapshotSchema.parse({
  ...openInvoice,
  balance: { ...openInvoice.balance, capturedMinor: "400", remainingMinor: "9007199254740593" },
});
export function snapshotForStatus(status: InvoiceStatus): InvoiceStreamSnapshot {
  return InvoiceStreamSnapshotSchema.parse({
    invoice: {
      ...openInvoice.invoice,
      status,
      number: status === "draft" ? null : "INV-1",
      issuedAt: status === "draft" ? null : at,
      paidAt: status === "paid" ? at : null,
      voidedAt: status === "void" ? at : null,
    },
    balance:
      status === "paid"
        ? {
            ...openInvoice.balance,
            capturedMinor: openInvoice.invoice.totalMinor,
            remainingMinor: "0",
          }
        : openInvoice.balance,
  });
}
export const target = {
  resource: "invoice" as const,
  merchantId: id,
  mode: "test" as const,
  resourceId: id,
};
