ALTER TABLE public.ledger_transactions
  ADD COLUMN pot_transfer_id UUID,
  ADD CONSTRAINT ledger_transactions_pot_transfer_context_key
    UNIQUE (id, merchant_id, pot_transfer_id),
  ADD CONSTRAINT ledger_transactions_pot_transfer_binding_check
    CHECK (
      (
        pot_transfer_id IS NULL AND
        type::text <> 'pot_transfer'
      ) OR (
        pot_transfer_id IS NOT NULL AND
        merchant_id IS NOT NULL AND
        type::text IN ('hold', 'pot_transfer', 'adjustment') AND
        payment_id IS NULL AND
        payout_id IS NULL AND
        refund_id IS NULL
      )
    );

CREATE TABLE public.pot_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL
    REFERENCES public.merchants(id) ON DELETE RESTRICT,
  pot_id UUID NOT NULL,
  wallet_id UUID NOT NULL,
  payment_provider_id SMALLINT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'MAD',

  direction public.pot_transfer_direction NOT NULL,
  amount_minor BIGINT NOT NULL,
  status public.pot_transfer_status NOT NULL DEFAULT 'pending',

  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  provider_transfer_reference TEXT,

  reservation_transaction_id UUID UNIQUE,
  completion_transaction_id UUID UNIQUE,

  failure_code public.pot_transfer_failure_code,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT pot_transfers_scope_key
    UNIQUE (id, merchant_id),

  CONSTRAINT pot_transfers_request_key
    UNIQUE (merchant_id, idempotency_key),

  CONSTRAINT pot_transfers_provider_reference_key
    UNIQUE (payment_provider_id, provider_transfer_reference),

  CONSTRAINT pot_transfers_pot_context_fk
    FOREIGN KEY (
      pot_id,
      merchant_id,
      wallet_id,
      currency,
      payment_provider_id
    )
    REFERENCES public.pots (
      id,
      merchant_id,
      wallet_id,
      currency,
      payment_provider_id
    )
    ON DELETE RESTRICT,

  CONSTRAINT pot_transfers_reservation_context_fk
    FOREIGN KEY (reservation_transaction_id, merchant_id, id)
    REFERENCES public.ledger_transactions (
      id,
      merchant_id,
      pot_transfer_id
    )
    DEFERRABLE INITIALLY DEFERRED,

  CONSTRAINT pot_transfers_completion_context_fk
    FOREIGN KEY (completion_transaction_id, merchant_id, id)
    REFERENCES public.ledger_transactions (
      id,
      merchant_id,
      pot_transfer_id
    )
    DEFERRABLE INITIALLY DEFERRED,

  CONSTRAINT pot_transfers_currency_check
    CHECK (currency = 'MAD'),

  CONSTRAINT pot_transfers_amount_check
    CHECK (amount_minor > 0),

  CONSTRAINT pot_transfers_idempotency_key_check
    CHECK (idempotency_key ~ '^[!-~]{1,512}$'),

  CONSTRAINT pot_transfers_request_hash_check
    CHECK (request_hash ~ '^[a-f0-9]{64}$'),

  CONSTRAINT pot_transfers_provider_reference_check
    CHECK (
      provider_transfer_reference IS NULL OR (
        provider_transfer_reference ~ '^[!-~]{1,255}$' AND
        started_at IS NOT NULL
      )
    ),

  CONSTRAINT pot_transfers_success_reference_check
    CHECK (
      status <> 'succeeded' OR
      provider_transfer_reference IS NOT NULL
    ),

  CONSTRAINT pot_transfers_reservation_check
    CHECK (
      status = 'pending' OR
      reservation_transaction_id IS NOT NULL
    ),

  CONSTRAINT pot_transfers_completion_check
    CHECK (
      (status IN ('succeeded', 'failed', 'canceled')) =
      (completion_transaction_id IS NOT NULL)
    ),

  CONSTRAINT pot_transfers_distinct_journals_check
    CHECK (
      completion_transaction_id IS NULL OR
      completion_transaction_id <> reservation_transaction_id
    ),

  CONSTRAINT pot_transfers_failure_check
    CHECK ((status = 'failed') = (failure_code IS NOT NULL)),

  CONSTRAINT pot_transfers_state_check CHECK (
    (
      status = 'pending' AND
      started_at IS NULL AND
      completed_at IS NULL
    ) OR (
      status = 'processing' AND
      started_at IS NOT NULL AND
      completed_at IS NULL
    ) OR (
      status = 'succeeded' AND
      started_at IS NOT NULL AND
      completed_at IS NOT NULL
    ) OR (
      status = 'failed' AND
      completed_at IS NOT NULL
    ) OR (
      status = 'canceled' AND
      started_at IS NULL AND
      completed_at IS NOT NULL
    )
  ),

  CONSTRAINT pot_transfers_timestamps_check CHECK (
    isfinite(created_at) AND
    isfinite(updated_at) AND
    updated_at >= created_at
  ),

  CONSTRAINT pot_transfers_started_timestamp_check CHECK (
    started_at IS NULL OR (
      isfinite(started_at) AND
      started_at >= created_at AND
      started_at <= updated_at
    )
  ),

  CONSTRAINT pot_transfers_completed_timestamp_check CHECK (
    completed_at IS NULL OR (
      isfinite(completed_at) AND
      completed_at >= COALESCE(started_at, created_at) AND
      completed_at <= updated_at
    )
  )
);

ALTER TABLE public.ledger_transactions
  ADD CONSTRAINT ledger_transactions_pot_transfer_fk
    FOREIGN KEY (pot_transfer_id, merchant_id)
    REFERENCES public.pot_transfers (id, merchant_id)
    ON DELETE RESTRICT
    DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX pot_transfers_pot_idx
  ON public.pot_transfers (merchant_id, pot_id, id DESC);

CREATE INDEX pot_transfers_pending_idx
  ON public.pot_transfers (created_at, id)
  WHERE status = 'pending';

CREATE INDEX pot_transfers_processing_idx
  ON public.pot_transfers (started_at, id)
  WHERE status = 'processing';