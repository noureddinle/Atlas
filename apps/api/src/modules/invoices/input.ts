import type {
  CreateInvoiceBody,
  InvoiceItemInput as InvoiceItemInputDto,
  UpdateInvoiceDraftBody,
} from "@software/contract";
import type { InvoiceDraftFields, InvoiceItemInput } from "@software/db";
import { AppError } from "@software/shared";

export function toInvoiceDraftFields(
  input: CreateInvoiceBody | UpdateInvoiceDraftBody,
): Omit<InvoiceDraftFields, "billing_details_encrypted"> {
  // Contracts describe rate-based billing before its repository integration.
  // Never acknowledge a tax selection that this adapter would discard.
  if (input.taxCalculation === "rates" || input.defaultTaxRateId !== undefined) {
    throw new AppError("service_unavailable", "Rate-based invoice taxation is not available yet.");
  }
  return {
    ...(input.number === undefined ? {} : { number: input.number }),
    ...(input.discountMinor === undefined ? {} : { discount_minor: BigInt(input.discountMinor) }),
    ...(input.taxMinor === undefined ? {} : { tax_minor: BigInt(input.taxMinor) }),
    ...(input.period === undefined
      ? {}
      : {
          period:
            input.period === null
              ? null
              : {
                  start: new Date(input.period.start),
                  end: new Date(input.period.end),
                },
        }),
    ...(input.dueAt === undefined
      ? {}
      : {
          due_at: input.dueAt === null ? null : new Date(input.dueAt),
        }),
    ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
  };
}

export function toInvoiceItemInputs(items: readonly InvoiceItemInputDto[]): InvoiceItemInput[] {
  return items.map((item): InvoiceItemInput => {
    if (item.taxRateId !== undefined) {
      throw new AppError("service_unavailable", "Invoice line tax rates are not available yet.");
    }
    if (typeof item.priceId === "string") {
      return {
        price_id: item.priceId.toLowerCase(),
        description: item.description,
        quantity: item.quantity,
      };
    }

    return {
      price_id: null,
      description: item.description,
      quantity: item.quantity,
      unit_amount_minor: BigInt(item.unitAmountMinor),
    };
  });
}
