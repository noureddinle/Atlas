ALTER TABLE public.payouts
  ADD CONSTRAINT payouts_return_context_key
    UNIQUE (id, merchant_id, wallet_id, currency, payment_provider_id);

CREATE TABLE public.payout_returns (
  payout_id UUID PRIMARY KEY,
  merchant_id UUID NOT NULL,
  wallet_id UUID NOT NULL,
  payment_provider_id SMALLINT NOT NULL,
  currency CHAR(3) NOT NULL,

  -- NULL credits Main; otherwise this pins the pot actually credited.
  credited_pot_id UUID,
  amount_minor BIGINT NOT NULL,
  provider_return_reference TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  return_transaction_id UUID NOT NULL UNIQUE,
  returned_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT payout_returns_provider_reference_key
    UNIQUE (payment_provider_id, provider_return_reference),

  CONSTRAINT payout_returns_payout_fk
    FOREIGN KEY (payout_id, merchant_id, wallet_id, currency, payment_provider_id)
    REFERENCES public.payouts (id, merchant_id, wallet_id, currency, payment_provider_id)
    ON DELETE RESTRICT,

  CONSTRAINT payout_returns_credited_pot_fk
    FOREIGN KEY (credited_pot_id, merchant_id, wallet_id, currency, payment_provider_id)
    REFERENCES public.pots (id, merchant_id, wallet_id, currency, payment_provider_id)
    ON DELETE RESTRICT,

  CONSTRAINT payout_returns_journal_fk
    FOREIGN KEY (return_transaction_id, merchant_id, payout_id)
    REFERENCES public.ledger_transactions (id, merchant_id, payout_id)
    DEFERRABLE INITIALLY DEFERRED,

  CONSTRAINT payout_returns_currency_check
    CHECK (currency = 'MAD'),

  CONSTRAINT payout_returns_amount_check
    CHECK (amount_minor > 0),

  CONSTRAINT payout_returns_provider_reference_check
    CHECK (provider_return_reference ~ '^[!-~]{1,255}$'),

  CONSTRAINT payout_returns_reason_check CHECK (
    reason_code IN (
      'account_closed',
      'invalid_destination',
      'compliance_rejected',
      'bank_returned'
    )
  ),

  CONSTRAINT payout_returns_timestamps_check CHECK (
    isfinite(returned_at)
    AND isfinite(created_at)
    AND returned_at <= created_at
  )
);

COMMENT ON TABLE public.payout_returns IS
  'One full bank return per paid payout. Only principal is credited; Atlas retains the fee.';

COMMENT ON COLUMN public.payout_returns.credited_pot_id IS
  'Pot actually credited by the return journal; NULL means Main, including fallback from a closed source pot.';