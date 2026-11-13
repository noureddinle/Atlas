import type {
  CreateInvoiceBody,
  InvoiceItemInput as InvoiceItemInputDto,
  UpdateInvoiceDraftBody,
} from "@software/contract";
import type { InvoiceDraftFields, InvoiceItemInput } from "@software/db";

export function toInvoiceDraftFields(
  input: CreateInvoiceBody | UpdateInvoiceDraftBody,
): Omit<InvoiceDraftFields, "billing_details_encrypted"> {
  return {
    ...(input.taxCalculation === undefined ? {} : { tax_calculation: input.taxCalculation }),
    ...(input.defaultTaxRateId === undefined
      ? {}
      : {
          default_tax_rate_id: input.defaultTaxRateId?.toLowerCase() ?? null,
        }),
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
    const taxSelection =
      item.taxRateId === undefined
        ? {}
        : {
            tax_rate_id: item.taxRateId?.toLowerCase() ?? null,
          };
    if (typeof item.priceId === "string") {
      return {
        ...taxSelection,
        price_id: item.priceId.toLowerCase(),
        description: item.description,
        quantity: item.quantity,
      };
    }

    return {
      ...taxSelection,
      price_id: null,
      description: item.description,
      quantity: item.quantity,
      unit_amount_minor: BigInt(item.unitAmountMinor),
    };
  });
}
