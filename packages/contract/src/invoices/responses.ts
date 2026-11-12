import { z } from "zod";
import { pageSchema } from "../common/index.js";
import { MAX_INVOICE_ITEMS } from "./requests.js";
import {
  InvoiceBalanceSchema,
  InvoiceDetailsSchema,
  InvoiceItemSchema,
  InvoicePaymentSchema,
  InvoiceSchema,
} from "./schemas.js";

export const InvoiceResponseSchema = z.strictObject({ invoice: InvoiceSchema });
export type InvoiceResponse = z.infer<typeof InvoiceResponseSchema>;
export const InvoiceDetailsResponseSchema = z.strictObject({ invoice: InvoiceDetailsSchema });
export type InvoiceDetailsResponse = z.infer<typeof InvoiceDetailsResponseSchema>;
export const InvoiceListResponseSchema = pageSchema(InvoiceSchema);
export type InvoiceListResponse = z.infer<typeof InvoiceListResponseSchema>;
export const InvoiceItemListResponseSchema = z.strictObject({
  items: z.array(InvoiceItemSchema).max(MAX_INVOICE_ITEMS),
});
export type InvoiceItemListResponse = z.infer<typeof InvoiceItemListResponseSchema>;
export const InvoicePaymentListResponseSchema = pageSchema(InvoicePaymentSchema);
export type InvoicePaymentListResponse = z.infer<typeof InvoicePaymentListResponseSchema>;
export const InvoiceBalanceResponseSchema = z.strictObject({ balance: InvoiceBalanceSchema });
export type InvoiceBalanceResponse = z.infer<typeof InvoiceBalanceResponseSchema>;
