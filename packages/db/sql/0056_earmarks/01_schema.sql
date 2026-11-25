ALTER TYPE public.api_key_permission ADD VALUE 'earmarks:read';
ALTER TYPE public.api_key_permission ADD VALUE 'earmarks:write';

CREATE TABLE public.earmarks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL
    REFERENCES public.merchants(id) ON DELETE RESTRICT,
  wallet_id UUID NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'MAD',

  name TEXT NOT NULL,
  amount_minor BIGINT NOT NULL,
  target_amount_minor BIGINT,
  archived_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT earmarks_scope_key
    UNIQUE (id, merchant_id),

  CONSTRAINT earmarks_wallet_scope_fk
    FOREIGN KEY (wallet_id, merchant_id, currency)
    REFERENCES public.wallets (id, merchant_id, currency)
    ON DELETE RESTRICT,

  CONSTRAINT earmarks_currency_check
    CHECK (currency = 'MAD'),

  CONSTRAINT earmarks_name_check CHECK (
    char_length(name) BETWEEN 1 AND 200 AND
    name ~ '[^[:space:]]' AND
    name !~ '[[:cntrl:]]'
  ),

  CONSTRAINT earmarks_amount_check
    CHECK (amount_minor >= 0),

  CONSTRAINT earmarks_target_amount_check
    CHECK (target_amount_minor IS NULL OR target_amount_minor > 0),

  CONSTRAINT earmarks_timestamps_check CHECK (
    isfinite(created_at) AND
    isfinite(updated_at) AND
    updated_at >= created_at
  ),

  CONSTRAINT earmarks_archive_timestamp_check CHECK (
    archived_at IS NULL OR (
      isfinite(archived_at) AND
      archived_at >= created_at AND
      archived_at <= updated_at
    )
  )
);

CREATE INDEX earmarks_merchant_idx
  ON public.earmarks (merchant_id, id DESC);

CREATE INDEX earmarks_active_wallet_idx
  ON public.earmarks (merchant_id, wallet_id, id DESC)
  WHERE archived_at IS NULL;

COMMENT ON TABLE public.earmarks IS
  'Merchant bookkeeping allocations against a wallet; no ledger movement.';

COMMENT ON COLUMN public.earmarks.amount_minor IS
  'Allocated integer centimes; may exceed the available wallet balance.';

COMMENT ON COLUMN public.earmarks.target_amount_minor IS
  'Optional positive savings goal, independent of the allocated amount.';