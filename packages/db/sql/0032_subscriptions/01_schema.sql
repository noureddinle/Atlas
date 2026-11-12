CREATE TABLE public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE RESTRICT,
  mode public.env_mode NOT NULL,
  customer_id UUID NOT NULL,
  price_id UUID NOT NULL,
  currency CHAR(3) NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),

  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'past_due', 'paused', 'canceled')),

  billing_anchor_at TIMESTAMPTZ NOT NULL,
  current_period_start TIMESTAMPTZ NOT NULL,
  current_period_end TIMESTAMPTZ NOT NULL,
  next_invoice_at TIMESTAMPTZ,

  cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
  canceled_at TIMESTAMPTZ,

  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT subscriptions_context_key
    UNIQUE (id, merchant_id, mode, customer_id, currency),

  CONSTRAINT subscriptions_customer_fk
    FOREIGN KEY (customer_id, merchant_id, mode)
    REFERENCES public.customers (id, merchant_id, mode)
    ON DELETE RESTRICT,

  CONSTRAINT subscriptions_price_fk
    FOREIGN KEY (price_id, merchant_id, mode, currency)
    REFERENCES public.product_prices (id, merchant_id, mode, currency)
    ON DELETE RESTRICT,

  CONSTRAINT subscriptions_period CHECK (
    isfinite(billing_anchor_at) AND
    isfinite(current_period_start) AND
    isfinite(current_period_end) AND
    billing_anchor_at <= current_period_start AND
    current_period_end > current_period_start
  ),

  CONSTRAINT subscriptions_schedule CHECK (
    (
      status IN ('paused', 'canceled') AND
      next_invoice_at IS NULL
    )
    OR (
      status IN ('pending', 'active', 'past_due') AND
      next_invoice_at IS NOT NULL AND
      isfinite(next_invoice_at)
    )
  ),

  CONSTRAINT subscriptions_cancellation CHECK (
    (
      status = 'canceled' AND
      canceled_at IS NOT NULL AND
      NOT cancel_at_period_end
    )
    OR (
      status <> 'canceled' AND
      canceled_at IS NULL
    )
  ),

  CONSTRAINT subscriptions_timestamps CHECK (
    isfinite(created_at) AND
    isfinite(updated_at) AND
    updated_at >= created_at AND
    (
      canceled_at IS NULL OR
      (isfinite(canceled_at) AND canceled_at >= created_at)
    )
  ),

  CONSTRAINT subscriptions_metadata CHECK (
    jsonb_typeof(metadata) = 'object' AND
    octet_length(metadata::text) <= 16384
  )
);

CREATE INDEX subscriptions_customer_created_idx
  ON public.subscriptions (
    merchant_id, mode, customer_id, created_at DESC, id DESC
  );

CREATE INDEX subscriptions_created_idx
  ON public.subscriptions (merchant_id, mode, created_at DESC, id DESC);

CREATE INDEX subscriptions_due_idx
  ON public.subscriptions (next_invoice_at, id)
  WHERE status IN ('pending', 'active', 'past_due');

CREATE INDEX subscriptions_price_idx
  ON public.subscriptions (price_id);

COMMENT ON TABLE public.subscriptions IS
  'Recurring invoice schedules. Payment authorizations, automatic charges and renewal workers are separate integrations.';

COMMENT ON COLUMN public.subscriptions.billing_anchor_at IS
  'Stable UTC anchor for calendar-based billing. Calculate periods from this anchor to avoid month-end drift.';