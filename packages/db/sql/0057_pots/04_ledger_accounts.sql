ALTER TABLE public.ledger_accounts
  DROP CONSTRAINT ledger_accounts_check,
  DROP CONSTRAINT ledger_accounts_wallet_id_type_key,

  -- Text comparisons support the enum label added in this transaction.
  ADD CONSTRAINT ledger_accounts_wallet_scope_check CHECK (
    (
      type::text IN (
        'merchant_available',
        'merchant_pending',
        'merchant_reserved',
        'merchant_pot'
      )
    ) = (wallet_id IS NOT NULL)
  ),

  ADD CONSTRAINT ledger_accounts_pot_shape_check CHECK (
    type::text <> 'merchant_pot' OR (
      normal_balance = 'credit' AND
      NOT allow_negative AND
      payment_provider_id IS NULL AND
      currency = 'MAD'
    )
  );

CREATE UNIQUE INDEX ledger_accounts_wallet_bucket_key
  ON public.ledger_accounts (wallet_id, type)
  WHERE type IN (
    'merchant_available',
    'merchant_pending',
    'merchant_reserved'
  );