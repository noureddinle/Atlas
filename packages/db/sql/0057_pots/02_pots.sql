ALTER TABLE public.ledger_accounts
  ADD CONSTRAINT ledger_accounts_id_wallet_currency_key
    UNIQUE (id, wallet_id, currency);

CREATE TABLE public.pots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL
    REFERENCES public.merchants(id) ON DELETE RESTRICT,
  wallet_id UUID NOT NULL,
  payment_provider_id SMALLINT NOT NULL
    REFERENCES public.payment_providers(id) ON DELETE RESTRICT,
  ledger_account_id UUID NOT NULL UNIQUE,
  currency CHAR(3) NOT NULL DEFAULT 'MAD',

  name TEXT NOT NULL,
  target_amount_minor BIGINT,
  status public.pot_status NOT NULL DEFAULT 'opening',

  provider_pot_reference TEXT,
  opening_started_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT pots_scope_key
    UNIQUE (id, merchant_id),

  CONSTRAINT pots_transfer_context_key
    UNIQUE (
      id,
      merchant_id,
      wallet_id,
      currency,
      payment_provider_id
    ),

  CONSTRAINT pots_provider_reference_key
    UNIQUE (payment_provider_id, provider_pot_reference),

  CONSTRAINT pots_wallet_context_fk
    FOREIGN KEY (
      wallet_id,
      merchant_id,
      currency,
      payment_provider_id
    )
    REFERENCES public.wallets (
      id,
      merchant_id,
      currency,
      payment_provider_id
    )
    ON DELETE RESTRICT,

  CONSTRAINT pots_ledger_account_context_fk
    FOREIGN KEY (ledger_account_id, wallet_id, currency)
    REFERENCES public.ledger_accounts (id, wallet_id, currency)
    ON DELETE RESTRICT,

  CONSTRAINT pots_currency_check
    CHECK (currency = 'MAD'),

  CONSTRAINT pots_name_check CHECK (
    char_length(name) BETWEEN 1 AND 200 AND
    name ~ '[^[:space:]]' AND
    name !~ '[[:cntrl:]]'
  ),

  CONSTRAINT pots_target_amount_check
    CHECK (
      target_amount_minor IS NULL OR
      target_amount_minor > 0
    ),

  CONSTRAINT pots_provider_reference_check
    CHECK (
      provider_pot_reference IS NULL OR
      provider_pot_reference ~ '^[!-~]{1,255}$'
    ),

  CONSTRAINT pots_active_provider_check
    CHECK (
      status <> 'active' OR (
        provider_pot_reference IS NOT NULL AND
        opening_started_at IS NOT NULL
      )
    ),

  CONSTRAINT pots_timestamps_check CHECK (
    isfinite(created_at) AND
    isfinite(updated_at) AND
    updated_at >= created_at
  ),

  CONSTRAINT pots_opening_timestamp_check CHECK (
    opening_started_at IS NULL OR (
      isfinite(opening_started_at) AND
      opening_started_at >= created_at AND
      opening_started_at <= updated_at
    )
  ),

  CONSTRAINT pots_closed_state_check
    CHECK ((status = 'closed') = (closed_at IS NOT NULL)),

  CONSTRAINT pots_closed_timestamp_check CHECK (
    closed_at IS NULL OR (
      isfinite(closed_at) AND
      closed_at >= created_at AND
      closed_at <= updated_at
    )
  )
);

CREATE INDEX pots_merchant_idx
  ON public.pots (merchant_id, id DESC);

CREATE INDEX pots_wallet_status_idx
  ON public.pots (merchant_id, wallet_id, status, id DESC);