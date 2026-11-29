-- Per-account reconciliation: one Main or pot account's ledger position at a
-- statement cutoff compared with the partner's reported balance for that same
-- partner account reference.
CREATE TABLE public.account_reconciliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL
    REFERENCES public.merchants(id) ON DELETE RESTRICT,
  wallet_id UUID NOT NULL,
  pot_id UUID,
  payment_provider_id SMALLINT NOT NULL
    REFERENCES public.payment_providers(id) ON DELETE RESTRICT,
  currency CHAR(3) NOT NULL,
  provider_account_reference TEXT NOT NULL,

  run_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  statement_reference TEXT NOT NULL,
  statement_as_of TIMESTAMPTZ NOT NULL,
  snapshot_at TIMESTAMPTZ NOT NULL,

  provider_reported_minor BIGINT NOT NULL,
  ledger_balance_minor BIGINT NOT NULL,
  in_flight_minor BIGINT NOT NULL,
  difference_minor NUMERIC GENERATED ALWAYS AS (
    provider_reported_minor::numeric
      - ledger_balance_minor::numeric
      - in_flight_minor::numeric
  ) STORED,
  status TEXT GENERATED ALWAYS AS (
    CASE
      WHEN provider_reported_minor::numeric
        = ledger_balance_minor::numeric + in_flight_minor::numeric
        THEN 'reconciled'
      ELSE 'mismatch'
    END
  ) STORED,
  high_water_entry_id BIGINT NOT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT account_reconciliations_run_key
    UNIQUE (merchant_id, run_key),

  CONSTRAINT account_reconciliations_wallet_fk
    FOREIGN KEY (wallet_id, merchant_id, currency, payment_provider_id)
    REFERENCES public.wallets (id, merchant_id, currency, payment_provider_id)
    ON DELETE RESTRICT,

  CONSTRAINT account_reconciliations_pot_fk
    FOREIGN KEY (pot_id, merchant_id, wallet_id, currency, payment_provider_id)
    REFERENCES public.pots (id, merchant_id, wallet_id, currency, payment_provider_id)
    ON DELETE RESTRICT,

  CONSTRAINT account_reconciliations_references_check CHECK (
    provider_account_reference ~ '^[!-~]{1,255}$'
    AND run_key ~ '^[!-~]{1,255}$'
    AND statement_reference ~ '^[!-~]{1,255}$'
    AND request_hash ~ '^[a-f0-9]{64}$'
  ),

  CONSTRAINT account_reconciliations_amounts_check CHECK (
    provider_reported_minor >= 0
    AND ledger_balance_minor >= 0
    AND in_flight_minor >= 0
    AND high_water_entry_id >= 0
  ),

  CONSTRAINT account_reconciliations_cutoff_check CHECK (
    isfinite(statement_as_of)
    AND isfinite(snapshot_at)
    AND statement_as_of <= snapshot_at
    AND snapshot_at <= created_at
  )
);

CREATE INDEX account_reconciliations_account_idx
  ON public.account_reconciliations (merchant_id, wallet_id, pot_id, statement_as_of DESC, id DESC);

CREATE FUNCTION public.account_reconciliations_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Account reconciliation results are append-only'
    USING ERRCODE = '23514';
END;
$function$;

CREATE TRIGGER account_reconciliations_no_update
BEFORE UPDATE OR DELETE ON public.account_reconciliations
FOR EACH ROW
EXECUTE FUNCTION public.account_reconciliations_append_only();

CREATE TRIGGER account_reconciliations_no_truncate
BEFORE TRUNCATE ON public.account_reconciliations
FOR EACH STATEMENT
EXECUTE FUNCTION public.account_reconciliations_append_only();
