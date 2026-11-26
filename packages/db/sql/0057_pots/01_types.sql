ALTER TYPE public.api_key_permission ADD VALUE 'pots:read';
ALTER TYPE public.api_key_permission ADD VALUE 'pots:write';

ALTER TYPE public.ledger_account_type ADD VALUE 'merchant_pot';
ALTER TYPE public.ledger_txn_type ADD VALUE 'pot_transfer';

CREATE TYPE public.pot_status AS ENUM (
  'opening',
  'active',
  'failed',
  'closed'
);

CREATE TYPE public.pot_transfer_direction AS ENUM (
  'in',
  'out'
);

CREATE TYPE public.pot_transfer_status AS ENUM (
  'pending',
  'processing',
  'succeeded',
  'failed',
  'canceled'
);

CREATE TYPE public.pot_transfer_failure_code AS ENUM (
  'wallet_not_eligible',
  'pot_not_eligible',
  'limits_exceeded',
  'provider_rejected',
  'transfer_failed'
);