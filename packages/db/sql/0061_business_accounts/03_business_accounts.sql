CREATE TABLE public.business_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL
    REFERENCES public.merchants(id) ON DELETE RESTRICT,
  application_id UUID NOT NULL UNIQUE,
  payment_provider_id SMALLINT NOT NULL
    REFERENCES public.payment_providers(id) ON DELETE RESTRICT,
  currency CHAR(3) NOT NULL DEFAULT 'MAD',
  status public.business_account_status NOT NULL DEFAULT 'opening',

  -- The Main account's ledger container, bound only on provider-confirmed activation.
  wallet_id UUID UNIQUE,
  provider_account_reference TEXT,
  rib_last4 CHAR(4),

  opening_started_at TIMESTAMPTZ,
  activated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT business_accounts_scope_key
    UNIQUE (id, merchant_id),

  CONSTRAINT business_accounts_provider_reference_key
    UNIQUE (payment_provider_id, provider_account_reference),

  CONSTRAINT business_accounts_application_fk
    FOREIGN KEY (application_id, merchant_id, payment_provider_id, currency)
    REFERENCES public.account_applications (id, merchant_id, payment_provider_id, currency)
    ON DELETE RESTRICT,

  CONSTRAINT business_accounts_wallet_fk
    FOREIGN KEY (wallet_id, merchant_id, currency, payment_provider_id)
    REFERENCES public.wallets (id, merchant_id, currency, payment_provider_id)
    ON DELETE RESTRICT,

  CONSTRAINT business_accounts_currency_check
    CHECK (currency = 'MAD'),

  CONSTRAINT business_accounts_provider_reference_check CHECK (
    provider_account_reference IS NULL OR (
      provider_account_reference ~ '^[!-~]{1,255}$'
      AND opening_started_at IS NOT NULL
    )
  ),

  CONSTRAINT business_accounts_rib_suffix_check
    CHECK (rib_last4 IS NULL OR rib_last4 ~ '^[0-9]{4}$'),

  CONSTRAINT business_accounts_state_check CHECK (
    (
      status = 'opening'
      AND wallet_id IS NULL AND rib_last4 IS NULL AND activated_at IS NULL
    ) OR (
      status = 'active'
      AND wallet_id IS NOT NULL AND provider_account_reference IS NOT NULL
      AND rib_last4 IS NOT NULL
      AND opening_started_at IS NOT NULL AND activated_at IS NOT NULL
    ) OR (
      status = 'failed'
      AND wallet_id IS NULL AND rib_last4 IS NULL AND activated_at IS NULL
    )
  ),

  CONSTRAINT business_accounts_timestamps_check CHECK (
    isfinite(created_at) AND isfinite(updated_at) AND updated_at >= created_at
    AND (opening_started_at IS NULL OR (
      isfinite(opening_started_at) AND opening_started_at >= created_at
      AND opening_started_at <= updated_at
    ))
    AND (activated_at IS NULL OR (
      isfinite(activated_at) AND activated_at >= opening_started_at
      AND activated_at <= updated_at
    ))
  )
);

-- One business relationship per merchant and currency is opening or active.
CREATE UNIQUE INDEX business_accounts_one_current_idx
  ON public.business_accounts (merchant_id, currency)
  WHERE status IN ('opening', 'active');

CREATE INDEX business_accounts_opening_idx
  ON public.business_accounts (created_at, id)
  WHERE status = 'opening';

COMMENT ON TABLE public.business_accounts IS
  'Merchant relationship with the partner opened from an approved application; its Main account is the bound wallet.';
