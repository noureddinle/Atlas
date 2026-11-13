ALTER TABLE public.checkout_line_items
  ADD COLUMN merchant_id UUID,
  ADD COLUMN mode public.env_mode,
  ADD COLUMN currency CHAR(3),

  ADD COLUMN line_amount_minor BIGINT GENERATED ALWAYS AS (
    quantity::BIGINT * unit_amount_minor
  ) STORED,

  ADD COLUMN discount_minor BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN tax_rate_override BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN tax_rate_id UUID;

-- Derive existing line scope from its checkout.
UPDATE public.checkout_line_items AS item
SET
  merchant_id = session.merchant_id,
  mode = session.mode,
  currency = session.currency
FROM public.checkout_sessions AS session
WHERE session.id = item.checkout_session_id;

ALTER TABLE public.checkout_line_items
  ALTER COLUMN merchant_id SET NOT NULL,
  ALTER COLUMN mode SET NOT NULL,
  ALTER COLUMN currency SET NOT NULL,

  ADD CONSTRAINT checkout_line_items_quote_fk
    FOREIGN KEY (
      checkout_session_id,
      merchant_id,
      mode,
      currency
    )
    REFERENCES public.checkout_sessions (
      id,
      merchant_id,
      mode,
      currency
    )
    ON DELETE CASCADE,

  ADD CONSTRAINT checkout_line_items_discount CHECK (
    discount_minor >= 0
    AND discount_minor <= line_amount_minor
  ),

  ADD CONSTRAINT checkout_line_items_tax_selection CHECK (
    tax_rate_override
    OR tax_rate_id IS NULL
  ),

  ADD CONSTRAINT checkout_line_items_tax_rate_fk
    FOREIGN KEY (tax_rate_id, merchant_id, mode)
    REFERENCES public.tax_rates (id, merchant_id, mode)
    ON DELETE RESTRICT,

  ADD CONSTRAINT checkout_line_items_tax_context_key
    UNIQUE (
      id,
      checkout_session_id,
      merchant_id,
      mode,
      currency
    );

CREATE INDEX checkout_line_items_session_idx
  ON public.checkout_line_items (checkout_session_id, id);

CREATE INDEX checkout_line_items_tax_rate_idx
  ON public.checkout_line_items (tax_rate_id, merchant_id, mode)
  WHERE tax_rate_id IS NOT NULL;


CREATE TABLE public.checkout_line_item_taxes (
  checkout_line_item_id BIGINT PRIMARY KEY,
  checkout_session_id UUID NOT NULL,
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

  CONSTRAINT checkout_line_item_taxes_item_fk
    FOREIGN KEY (
      checkout_line_item_id,
      checkout_session_id,
      merchant_id,
      mode,
      currency
    )
    REFERENCES public.checkout_line_items (
      id,
      checkout_session_id,
      merchant_id,
      mode,
      currency
    )
    ON DELETE RESTRICT,

  CONSTRAINT checkout_line_item_taxes_rate_fk
    FOREIGN KEY (tax_rate_id, merchant_id, mode)
    REFERENCES public.tax_rates (id, merchant_id, mode)
    ON DELETE RESTRICT,

  CONSTRAINT checkout_line_item_taxes_display_name CHECK (
    length(display_name) BETWEEN 1 AND 200
    AND display_name ~ '[^[:space:]]'
    AND display_name !~ '[[:cntrl:]]'
  ),

  CONSTRAINT checkout_line_item_taxes_country CHECK (
    country ~ '^[A-Z]{2}$'
  ),

  CONSTRAINT checkout_line_item_taxes_percentage CHECK (
    percentage BETWEEN 0 AND 100
    AND percentage = round(percentage, 2)
  ),

  CONSTRAINT checkout_line_item_taxes_amounts CHECK (
    taxable_amount_minor >= 0
    AND amount_minor >= 0
  ),

  CONSTRAINT checkout_line_item_taxes_created_at CHECK (
    isfinite(created_at)
  )
);

CREATE INDEX checkout_line_item_taxes_session_idx
  ON public.checkout_line_item_taxes (checkout_session_id);

CREATE INDEX checkout_line_item_taxes_rate_idx
  ON public.checkout_line_item_taxes (
    tax_rate_id,
    merchant_id,
    mode
  );

COMMENT ON COLUMN public.checkout_line_items.tax_rate_override IS
  'False inherits the checkout default. True uses tax_rate_id; true with null explicitly selects no tax.';

COMMENT ON TABLE public.checkout_line_item_taxes IS
  'One frozen VAT snapshot per taxed checkout line. Zero-percent selections also require a snapshot.';

COMMENT ON COLUMN public.checkout_line_item_taxes.taxable_amount_minor IS
  'Discounted line amount excluding included VAT, expressed in currency minor units.';