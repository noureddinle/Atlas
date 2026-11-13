ALTER TABLE public.payment_links
  ADD COLUMN tax_calculation TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN default_tax_rate_id UUID,

  ADD CONSTRAINT payment_links_tax_calculation CHECK (
    tax_calculation IN ('manual', 'rates')
  ),

  ADD CONSTRAINT payment_links_manual_tax_fields CHECK (
    tax_calculation = 'rates'
    OR default_tax_rate_id IS NULL
  ),

  ADD CONSTRAINT payment_links_default_tax_rate_fk
    FOREIGN KEY (default_tax_rate_id, merchant_id, mode)
    REFERENCES public.tax_rates (id, merchant_id, mode)
    ON DELETE RESTRICT;

CREATE INDEX payment_links_default_tax_rate_idx
  ON public.payment_links (default_tax_rate_id, merchant_id, mode)
  WHERE default_tax_rate_id IS NOT NULL;


ALTER TABLE public.subscriptions
  ADD COLUMN tax_calculation TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN default_tax_rate_id UUID,

  ADD CONSTRAINT subscriptions_tax_calculation CHECK (
    tax_calculation IN ('manual', 'rates')
  ),

  ADD CONSTRAINT subscriptions_manual_tax_fields CHECK (
    tax_calculation = 'rates'
    OR default_tax_rate_id IS NULL
  ),

  ADD CONSTRAINT subscriptions_default_tax_rate_fk
    FOREIGN KEY (default_tax_rate_id, merchant_id, mode)
    REFERENCES public.tax_rates (id, merchant_id, mode)
    ON DELETE RESTRICT;

CREATE INDEX subscriptions_default_tax_rate_idx
  ON public.subscriptions (default_tax_rate_id, merchant_id, mode)
  WHERE default_tax_rate_id IS NOT NULL;


ALTER TABLE public.checkout_sessions
  ADD COLUMN tax_calculation TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN default_tax_rate_id UUID,

  ADD CONSTRAINT checkout_sessions_tax_calculation CHECK (
    tax_calculation IN ('manual', 'rates')
  ),

  ADD CONSTRAINT checkout_sessions_manual_tax_fields CHECK (
    tax_calculation = 'rates'
    OR default_tax_rate_id IS NULL
  ),

  ADD CONSTRAINT checkout_sessions_default_tax_rate_fk
    FOREIGN KEY (default_tax_rate_id, merchant_id, mode)
    REFERENCES public.tax_rates (id, merchant_id, mode)
    ON DELETE RESTRICT;

CREATE INDEX checkout_sessions_default_tax_rate_idx
  ON public.checkout_sessions (
    default_tax_rate_id,
    merchant_id,
    mode
  )
  WHERE default_tax_rate_id IS NOT NULL;


COMMENT ON COLUMN public.payment_links.default_tax_rate_id IS
  'Resolved tax selection for future checkouts. Null in rates mode explicitly selects no default tax.';

COMMENT ON COLUMN public.subscriptions.default_tax_rate_id IS
  'Resolved tax selection for future invoices. Updating it does not change existing invoices.';

COMMENT ON COLUMN public.checkout_sessions.default_tax_rate_id IS
  'Resolved tax selection for this checkout quote, independent of subsequent merchant default changes.';