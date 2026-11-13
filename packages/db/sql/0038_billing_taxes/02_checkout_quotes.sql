ALTER TABLE public.checkout_sessions
  ADD COLUMN subtotal_minor BIGINT,
  ADD COLUMN discount_minor BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN tax_minor BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN inclusive_tax_minor BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN issuer_vat_status TEXT;

UPDATE public.checkout_sessions
SET subtotal_minor = amount_minor
WHERE subtotal_minor IS NULL;

ALTER TABLE public.checkout_sessions
  ALTER COLUMN subtotal_minor SET NOT NULL,

  ADD CONSTRAINT checkout_sessions_quote_context_key
    UNIQUE (id, merchant_id, mode, currency),

  ADD CONSTRAINT checkout_sessions_quote_amounts CHECK (
    subtotal_minor >= 0
    AND discount_minor >= 0
    AND discount_minor <= subtotal_minor
    AND tax_minor >= 0
    AND inclusive_tax_minor >= 0
    AND inclusive_tax_minor <= tax_minor
  ),

  ADD CONSTRAINT checkout_sessions_quote_total CHECK (
    amount_minor::NUMERIC =
      subtotal_minor::NUMERIC
      - discount_minor::NUMERIC
      + tax_minor::NUMERIC
      - inclusive_tax_minor::NUMERIC
  ),

  ADD CONSTRAINT checkout_sessions_issuer_vat_status CHECK (
    issuer_vat_status IN (
      'registered',
      'exempt',
      'out_of_scope'
    )
  ),

  ADD CONSTRAINT checkout_sessions_calculated_issuer CHECK (
    tax_calculation = 'manual'
    OR issuer_vat_status IS NOT NULL
  ),

  ADD CONSTRAINT checkout_sessions_manual_quote CHECK (
    tax_calculation = 'rates'
    OR (
      discount_minor = 0
      AND tax_minor = 0
      AND inclusive_tax_minor = 0
      AND issuer_vat_status IS NULL
    )
  ),

  ADD CONSTRAINT checkout_sessions_registered_tax CHECK (
    issuer_vat_status IS NOT DISTINCT FROM 'registered'
    OR (
      default_tax_rate_id IS NULL
      AND tax_minor = 0
      AND inclusive_tax_minor = 0
    )
  );

COMMENT ON COLUMN public.checkout_sessions.amount_minor IS
  'Frozen payable amount. Inclusive VAT is already contained in quoted prices and must not be added again.';

COMMENT ON COLUMN public.checkout_sessions.tax_minor IS
  'Total quoted VAT, including both inclusive and exclusive amounts.';

COMMENT ON COLUMN public.checkout_sessions.issuer_vat_status IS
  'Merchant VAT treatment frozen when the checkout quote is created.';