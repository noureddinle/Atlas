const messages = {
  invalid_tax_configuration:
    "Tax selections require calculated tax; calculated documents cannot switch to manual tax",
  merchant_not_found: "Tax rate merchant does not exist",
  merchant_not_eligible: "Merchant cannot configure tax rates in this mode",
  tax_rate_not_found: "Tax rate does not exist in this merchant and mode",
  tax_rate_inactive: "Archived tax rates cannot be selected for new billing",
  vat_status_unknown: "Configure the merchant VAT status before calculating tax",
  vat_not_registered: "Only VAT-registered merchants can apply tax rates",
} as const;

export class TaxRateError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "TaxRateError";
  }
}
