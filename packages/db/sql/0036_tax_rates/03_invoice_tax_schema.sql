ALTER TABLE public.invoices
  ADD COLUMN tax_calculation TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN default_tax_rate_id UUID,
  ADD COLUMN issuer_vat_status TEXT,
  ADD COLUMN inclusive_tax_minor BIGINT NOT NULL DEFAULT 0,

  ADD CONSTRAINT invoices_tax_calculation CHECK (
    tax_calculation IN ('manual', 'rates')
  ),

  ADD CONSTRAINT invoices_issuer_vat_status CHECK (
    issuer_vat_status IN ('registered', 'exempt', 'out_of_scope')
  ),

  ADD CONSTRAINT invoices_inclusive_tax CHECK (
    inclusive_tax_minor >= 0 AND
    inclusive_tax_minor <= tax_minor
  ),

  ADD CONSTRAINT invoices_manual_tax_fields CHECK (
    tax_calculation = 'rates' OR (
      default_tax_rate_id IS NULL AND
      issuer_vat_status IS NULL AND
      inclusive_tax_minor = 0
    )
  ),

  ADD CONSTRAINT invoices_issued_tax_snapshot CHECK (
    tax_calculation = 'manual' OR
    issued_at IS NULL OR
    issuer_vat_status IS NOT NULL
  ),

  ADD CONSTRAINT invoices_default_tax_rate_fk
    FOREIGN KEY (default_tax_rate_id, merchant_id, mode)
    REFERENCES public.tax_rates (id, merchant_id, mode)
    ON DELETE RESTRICT;

-- Replace the stored expression while retaining the existing column name.
-- Existing invoices retain their totals because inclusive_tax_minor is zero.
ALTER TABLE public.invoices
  DROP COLUMN total_minor;

ALTER TABLE public.invoices
  ADD COLUMN total_minor BIGINT GENERATED ALWAYS AS (
    subtotal_minor - discount_minor
      + (tax_minor - inclusive_tax_minor)
  ) STORED;

ALTER TABLE public.invoice_items
  ADD COLUMN discount_minor BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN tax_rate_override BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN tax_rate_id UUID,

  ADD CONSTRAINT invoice_items_discount CHECK (
    discount_minor >= 0 AND
    discount_minor <= line_amount_minor
  ),

  ADD CONSTRAINT invoice_items_tax_selection CHECK (
    tax_rate_override OR tax_rate_id IS NULL
  ),

  ADD CONSTRAINT invoice_items_tax_rate_fk
    FOREIGN KEY (tax_rate_id, merchant_id, mode)
    REFERENCES public.tax_rates (id, merchant_id, mode)
    ON DELETE RESTRICT,

  ADD CONSTRAINT invoice_items_tax_context_key
    UNIQUE (id, invoice_id, merchant_id, mode, currency);

CREATE TABLE public.invoice_item_taxes (
  invoice_item_id UUID PRIMARY KEY,
  invoice_id UUID NOT NULL,
  merchant_id UUID NOT NULL,
  mode public.env_mode NOT NULL,
  currency CHAR(3) NOT NULL,

  tax_rate_id UUID NOT NULL,

  display_name TEXT NOT NULL,
  country TEXT NOT NULL,
  percentage NUMERIC NOT NULL,
  inclusive BOOLEAN NOT NULL,

  taxable_amount_minor BIGINT NOT NULL,
  amount_minor BIGINT NOT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT invoice_item_taxes_item_fk
    FOREIGN KEY (
      invoice_item_id,
      invoice_id,
      merchant_id,
      mode,
      currency
    )
    REFERENCES public.invoice_items (
      id,
      invoice_id,
      merchant_id,
      mode,
      currency
    )
    ON DELETE RESTRICT,

  CONSTRAINT invoice_item_taxes_rate_fk
    FOREIGN KEY (tax_rate_id, merchant_id, mode)
    REFERENCES public.tax_rates (id, merchant_id, mode)
    ON DELETE RESTRICT,

  CONSTRAINT invoice_item_taxes_display_name_format CHECK (
    length(display_name) BETWEEN 1 AND 200 AND
    display_name ~ '[^[:space:]]' AND
    display_name !~ '[[:cntrl:]]'
  ),

  CONSTRAINT invoice_item_taxes_country_format CHECK (
    country ~ '^[A-Z]{2}$'
  ),

  CONSTRAINT invoice_item_taxes_percentage CHECK (
    percentage BETWEEN 0 AND 100 AND
    percentage = round(percentage, 2)
  ),

  CONSTRAINT invoice_item_taxes_amounts CHECK (
    taxable_amount_minor >= 0 AND
    amount_minor >= 0
  ),

  CONSTRAINT invoice_item_taxes_created_at CHECK (
    isfinite(created_at)
  )
);

CREATE INDEX invoice_item_taxes_invoice_idx
  ON public.invoice_item_taxes (invoice_id);

CREATE INDEX invoice_item_taxes_rate_idx
  ON public.invoice_item_taxes (tax_rate_id);

COMMENT ON COLUMN public.invoices.tax_calculation IS
  'Manual preserves existing amount-based taxation; rates requires reconciled line tax snapshots.';

COMMENT ON COLUMN public.invoices.default_tax_rate_id IS
  'Document-level tax selection. Subsequent merchant default changes do not change this selection.';

COMMENT ON COLUMN public.invoices.issuer_vat_status IS
  'Issuer VAT treatment snapshot. Fiscal identifiers and exemption text belong in billing_details_encrypted.';

COMMENT ON COLUMN public.invoices.tax_minor IS
  'Total tax, including both inclusive and exclusive tax amounts.';

COMMENT ON COLUMN public.invoices.inclusive_tax_minor IS
  'Tax already included in quoted line amounts; excluded from the additional amount charged.';

COMMENT ON COLUMN public.invoice_items.discount_minor IS
  'Allocated line discount. Rate-based invoices must reconcile these allocations with the invoice discount.';

COMMENT ON COLUMN public.invoice_items.tax_rate_override IS
  'False inherits the invoice default. True uses tax_rate_id; true with a null rate explicitly selects no tax.';

COMMENT ON TABLE public.invoice_item_taxes IS
  'One VAT snapshot per taxed invoice item. Application and database guards reconcile amounts and freeze issued documents.';

COMMENT ON COLUMN public.invoice_item_taxes.taxable_amount_minor IS
  'Discounted taxable base excluding VAT, expressed in currency minor units.';