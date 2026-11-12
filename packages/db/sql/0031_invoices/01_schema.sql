ALTER TABLE public.payments
  ADD CONSTRAINT payments_invoice_context_key
    UNIQUE (id, merchant_id, mode, currency);

CREATE TABLE public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE RESTRICT,
  mode public.env_mode NOT NULL,
  customer_id UUID NOT NULL,
  currency CHAR(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  number TEXT,

  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'open', 'paid', 'void', 'uncollectible')),

  billing_details_encrypted TEXT,

  subtotal_minor BIGINT NOT NULL DEFAULT 0 CHECK (subtotal_minor >= 0),
  discount_minor BIGINT NOT NULL DEFAULT 0 CHECK (discount_minor >= 0),
  tax_minor BIGINT NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),

  total_minor BIGINT GENERATED ALWAYS AS (
    subtotal_minor - discount_minor + tax_minor
  ) STORED,

  period_start TIMESTAMPTZ,
  period_end TIMESTAMPTZ,
  due_at TIMESTAMPTZ,
  issued_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  voided_at TIMESTAMPTZ,

  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT invoices_context_key
    UNIQUE (id, merchant_id, mode, currency),

  CONSTRAINT invoices_customer_fk
    FOREIGN KEY (customer_id, merchant_id, mode)
    REFERENCES public.customers (id, merchant_id, mode)
    ON DELETE RESTRICT,

  CONSTRAINT invoices_discount CHECK (
    discount_minor <= subtotal_minor
  ),

  CONSTRAINT invoices_number CHECK (
    number IS NULL OR (
      length(number) BETWEEN 1 AND 64 AND
      number ~ '[^[:space:]]' AND
      number !~ '[[:cntrl:]]'
    )
  ),

  CONSTRAINT invoices_billing_details CHECK (
    billing_details_encrypted IS NULL OR
    octet_length(billing_details_encrypted) BETWEEN 1 AND 65536
  ),

  CONSTRAINT invoices_period CHECK (
    (period_start IS NULL AND period_end IS NULL)
    OR (
      period_start IS NOT NULL AND
      period_end IS NOT NULL AND
      isfinite(period_start) AND
      isfinite(period_end) AND
      period_end > period_start
    )
  ),

  CONSTRAINT invoices_state CHECK (
    (
      status = 'draft' AND
      issued_at IS NULL AND paid_at IS NULL AND voided_at IS NULL
    )
    OR (
      status IN ('open', 'uncollectible') AND
      issued_at IS NOT NULL AND paid_at IS NULL AND voided_at IS NULL
    )
    OR (
      status = 'paid' AND
      issued_at IS NOT NULL AND paid_at IS NOT NULL AND voided_at IS NULL
    )
    OR (
      status = 'void' AND
      paid_at IS NULL AND voided_at IS NOT NULL
    )
  ),

  CONSTRAINT invoices_issued_details CHECK (
    issued_at IS NULL OR (
      number IS NOT NULL AND billing_details_encrypted IS NOT NULL
    )
  ),

  CONSTRAINT invoices_timestamps CHECK (
    isfinite(created_at) AND
    isfinite(updated_at) AND
    updated_at >= created_at AND

    (
      issued_at IS NULL OR
      (isfinite(issued_at) AND issued_at >= created_at)
    ) AND

    (
      paid_at IS NULL OR
      (isfinite(paid_at) AND paid_at >= issued_at)
    ) AND

    (
      voided_at IS NULL OR
      (isfinite(voided_at) AND voided_at >= created_at)
    ) AND

    (
      due_at IS NULL OR (
        isfinite(due_at) AND
        (issued_at IS NULL OR due_at >= issued_at)
      )
    )
  ),

  CONSTRAINT invoices_metadata CHECK (
    jsonb_typeof(metadata) = 'object' AND
    octet_length(metadata::text) <= 16384
  )
);

CREATE UNIQUE INDEX invoices_number_key
  ON public.invoices (merchant_id, mode, number)
  WHERE number IS NOT NULL;

CREATE INDEX invoices_created_idx
  ON public.invoices (merchant_id, mode, created_at DESC, id DESC);

CREATE INDEX invoices_customer_created_idx
  ON public.invoices (
    merchant_id, mode, customer_id, created_at DESC, id DESC
  );

CREATE INDEX invoices_due_idx
  ON public.invoices (due_at, id)
  WHERE status IN ('open', 'uncollectible') AND due_at IS NOT NULL;

ALTER TABLE public.payments
  ADD COLUMN invoice_id UUID,
  ADD CONSTRAINT payments_invoice_fk
    FOREIGN KEY (invoice_id, merchant_id, mode, currency)
    REFERENCES public.invoices (id, merchant_id, mode, currency)
    ON DELETE RESTRICT;

ALTER TABLE public.checkout_sessions
  ADD COLUMN invoice_id UUID,
  ADD CONSTRAINT checkout_sessions_invoice_fk
    FOREIGN KEY (invoice_id, merchant_id, mode, currency)
    REFERENCES public.invoices (id, merchant_id, mode, currency)
    ON DELETE RESTRICT;

CREATE INDEX payments_invoice_idx
  ON public.payments (invoice_id)
  WHERE invoice_id IS NOT NULL;

CREATE INDEX checkout_sessions_invoice_idx
  ON public.checkout_sessions (invoice_id)
  WHERE invoice_id IS NOT NULL;

CREATE TABLE public.invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL,
  merchant_id UUID NOT NULL,
  mode public.env_mode NOT NULL,
  currency CHAR(3) NOT NULL,
  price_id UUID,

  position INTEGER NOT NULL CHECK (position > 0),

  description TEXT NOT NULL CHECK (
    length(description) BETWEEN 1 AND 4000 AND
    description ~ '[^[:space:]]'
  ),

  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_amount_minor BIGINT NOT NULL CHECK (unit_amount_minor >= 0),

  line_amount_minor BIGINT GENERATED ALWAYS AS (
    quantity::bigint * unit_amount_minor
  ) STORED,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT invoice_items_position_key
    UNIQUE (invoice_id, position),

  CONSTRAINT invoice_items_invoice_fk
    FOREIGN KEY (invoice_id, merchant_id, mode, currency)
    REFERENCES public.invoices (id, merchant_id, mode, currency)
    ON DELETE RESTRICT,

  CONSTRAINT invoice_items_price_fk
    FOREIGN KEY (price_id, merchant_id, mode, currency)
    REFERENCES public.product_prices (id, merchant_id, mode, currency)
    ON DELETE RESTRICT
);

CREATE INDEX invoice_items_price_idx
  ON public.invoice_items (price_id)
  WHERE price_id IS NOT NULL;

CREATE TABLE public.invoice_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL,
  payment_id UUID NOT NULL UNIQUE,
  merchant_id UUID NOT NULL,
  mode public.env_mode NOT NULL,
  currency CHAR(3) NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT invoice_payments_invoice_fk
    FOREIGN KEY (invoice_id, merchant_id, mode, currency)
    REFERENCES public.invoices (id, merchant_id, mode, currency)
    ON DELETE RESTRICT,

  CONSTRAINT invoice_payments_payment_fk
    FOREIGN KEY (payment_id, merchant_id, mode, currency)
    REFERENCES public.payments (id, merchant_id, mode, currency)
    ON DELETE RESTRICT
);

CREATE INDEX invoice_payments_invoice_idx
  ON public.invoice_payments (invoice_id, created_at, id);

COMMENT ON COLUMN public.invoices.billing_details_encrypted IS
  'Encrypted issuer and recipient snapshot. Validate its plaintext schema in the API and freeze it when issued.';

COMMENT ON TABLE public.invoice_payments IS
  'Append-only original capture receipts. Refunds remain separate; overpayments and late receipts on void invoices remain visible for reconciliation.';