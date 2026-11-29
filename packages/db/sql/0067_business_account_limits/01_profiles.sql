CREATE TABLE public.account_limit_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_provider_id SMALLINT NOT NULL
    REFERENCES public.payment_providers(id) ON DELETE RESTRICT,
  currency CHAR(3) NOT NULL DEFAULT 'MAD',

  max_balance_minor BIGINT NOT NULL,
  max_monthly_in_minor BIGINT NOT NULL,
  max_single_txn_minor BIGINT NOT NULL,

  CONSTRAINT account_limit_profiles_provider_currency_key
    UNIQUE (payment_provider_id, currency),

  CONSTRAINT account_limit_profiles_scope_key
    UNIQUE (id, payment_provider_id, currency),

  CONSTRAINT account_limit_profiles_currency_check
    CHECK (currency = 'MAD'),

  CONSTRAINT account_limit_profiles_balance_positive
    CHECK (max_balance_minor > 0),

  CONSTRAINT account_limit_profiles_monthly_incoming_positive
    CHECK (max_monthly_in_minor > 0),

  CONSTRAINT account_limit_profiles_single_transaction_positive
    CHECK (max_single_txn_minor > 0)
);

COMMENT ON TABLE public.account_limit_profiles IS
  'Provider-specific limits for a business account, covering Main and pots together.';

COMMENT ON COLUMN public.account_limit_profiles.max_monthly_in_minor IS
  'Maximum incoming volume per UTC calendar month; internal account transfers do not count.';