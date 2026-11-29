CREATE OR REPLACE FUNCTION public.payment_capacity_error(
  wallet_key UUID,
  excluded_payment UUID,
  incoming BIGINT,
  include_admissions BOOLEAN
)
RETURNS text
LANGUAGE plpgsql
AS $function$
DECLARE
  wallet public.wallets%ROWTYPE;
  limits public.wallet_tier_limits%ROWTYPE;

  core_account_count BIGINT;
  account_count BIGINT;
  valid_account_count BIGINT;

  balances NUMERIC;
  admissions NUMERIC;
  monthly NUMERIC;
  month_start TIMESTAMPTZ;
BEGIN
  SELECT * INTO wallet
  FROM public.wallets
  WHERE id = wallet_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 'account_configuration';
  END IF;

  SELECT * INTO limits
  FROM public.wallet_effective_limits(wallet.id);

  IF NOT FOUND
    OR limits.max_balance_minor <= 0
    OR limits.max_monthly_in_minor <= 0
    OR limits.max_single_txn_minor <= 0
  THEN
    RETURN 'limits_invalid';
  END IF;

  -- Count every wallet balance once, including pot accounts.
  -- Funds held for pot transfers are already in merchant_reserved.
  SELECT
    COUNT(*) FILTER (
      WHERE account.type IN (
        'merchant_pending',
        'merchant_available',
        'merchant_reserved'
      )
    ),
    COUNT(*),
    COUNT(*) FILTER (
      WHERE balance.account_id IS NOT NULL
        AND balance.balance_minor >= 0
        AND account.currency = wallet.currency
        AND account.normal_balance = 'credit'
        AND NOT account.allow_negative
        AND (
          account.type::text <> 'merchant_pot'
          OR pot.id IS NOT NULL
        )
    ),
    COALESCE(SUM(balance.balance_minor), 0)
  INTO
    core_account_count,
    account_count,
    valid_account_count,
    balances
  FROM public.ledger_accounts AS account
  LEFT JOIN public.account_balances AS balance
    ON balance.account_id = account.id
  LEFT JOIN public.pots AS pot
    ON pot.ledger_account_id = account.id
  WHERE account.wallet_id = wallet.id
    AND account.type::text IN (
      'merchant_pending',
      'merchant_available',
      'merchant_reserved',
      'merchant_pot'
    );

  IF core_account_count <> 3
    OR valid_account_count <> account_count
  THEN
    RETURN 'account_configuration';
  END IF;

  admissions := 0;

  IF include_admissions THEN
    SELECT COALESCE(SUM(amount_minor), 0)
    INTO admissions
    FROM public.payments
    WHERE wallet_id = wallet.id
      AND currency = wallet.currency
      AND status = 'pending'
      AND id IS DISTINCT FROM excluded_payment;
  END IF;

  month_start := date_trunc(
    'month',
    statement_timestamp() AT TIME ZONE 'UTC'
  ) AT TIME ZONE 'UTC';

  -- Monthly incoming volume comes from payments.
  SELECT COALESCE(SUM(amount_minor), 0)
  INTO monthly
  FROM public.payments
  WHERE wallet_id = wallet.id
    AND currency = wallet.currency
    AND succeeded_at IS NOT NULL
    AND confirmed_at >= month_start
    AND confirmed_at < (
      (month_start AT TIME ZONE 'UTC') + INTERVAL '1 month'
    ) AT TIME ZONE 'UTC';

  IF incoming > limits.max_single_txn_minor THEN
    RETURN 'single_transaction_limit';
  END IF;

  IF balances + admissions + incoming > limits.max_balance_minor THEN
    RETURN 'wallet_balance_limit';
  END IF;

  IF monthly + admissions + incoming > limits.max_monthly_in_minor THEN
    RETURN 'monthly_incoming_limit';
  END IF;

  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.review_payment_capture(payment_key UUID)
RETURNS void
LANGUAGE plpgsql
AS $function$
DECLARE
  payment public.payments%ROWTYPE;
  limits public.wallet_tier_limits%ROWTYPE;
  review_reason TEXT;
  wallet_key UUID;
BEGIN
  SELECT * INTO payment
  FROM public.payments
  WHERE id = payment_key;

  IF NOT FOUND
    OR payment.request_hash IS NULL
    OR payment.status <> 'succeeded'
  THEN
    RETURN;
  END IF;

  -- Confirmed funds remain recorded; a limit breach freezes the wallet for review.
  review_reason := public.payment_capacity_error(payment.wallet_id, NULL, 0, FALSE);

  IF review_reason IS NULL THEN
    SELECT * INTO limits
    FROM public.wallet_effective_limits(payment.wallet_id);

    IF NOT FOUND THEN
      review_reason := 'limits_invalid';
    ELSIF payment.amount_minor > limits.max_single_txn_minor THEN
      review_reason := 'single_transaction_limit';
    END IF;
  END IF;

  IF review_reason IS NOT NULL THEN
    UPDATE public.wallets
    SET status = 'frozen',
      frozen_reason = 'payment_limit_review',
      updated_at = statement_timestamp()
    WHERE id = payment.wallet_id
      AND status = 'active'
    RETURNING id INTO wallet_key;

    IF FOUND THEN
      INSERT INTO public.audit_logs (merchant_id, actor, action, target, data)
      VALUES (
        payment.merchant_id,
        'system:api',
        'wallet.limit_review_required',
        'wallet:' || wallet_key::TEXT,
        jsonb_build_object()
      );
    END IF;
  END IF;
END;
$function$;
