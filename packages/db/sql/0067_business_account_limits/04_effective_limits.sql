CREATE FUNCTION public.wallet_effective_limits(wallet_key UUID)
RETURNS TABLE (
  tier public.wallet_tier,
  max_balance_minor BIGINT,
  max_monthly_in_minor BIGINT,
  max_single_txn_minor BIGINT,
  requires_verified_rib BOOLEAN,
  description TEXT
)
LANGUAGE plpgsql
AS $function$
DECLARE
  wallet public.wallets%ROWTYPE;
  business public.business_accounts%ROWTYPE;
BEGIN
  SELECT * INTO wallet
  FROM public.wallets
  WHERE id = wallet_key;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT * INTO business
  FROM public.business_accounts
  WHERE wallet_id = wallet.id;

  IF FOUND THEN
    RETURN QUERY
    SELECT
      wallet.tier,
      profile.max_balance_minor,
      profile.max_monthly_in_minor,
      profile.max_single_txn_minor,
      FALSE,
      'Business account limits'::TEXT
    FROM public.account_limit_profiles AS profile
    WHERE profile.id = business.limit_profile_id
      AND profile.payment_provider_id = wallet.payment_provider_id
      AND profile.currency = wallet.currency
      AND business.merchant_id = wallet.merchant_id
      AND business.payment_provider_id = wallet.payment_provider_id
      AND business.currency = wallet.currency
      AND business.status = 'active'
      AND profile.max_balance_minor > 0
      AND profile.max_monthly_in_minor > 0
      AND profile.max_single_txn_minor > 0
    FOR SHARE OF profile;

    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    limits.tier,
    limits.max_balance_minor,
    limits.max_monthly_in_minor,
    limits.max_single_txn_minor,
    limits.requires_verified_rib,
    limits.description
  FROM public.wallet_tier_limits AS limits
  WHERE limits.tier = wallet.tier
    AND limits.max_balance_minor > 0
    AND limits.max_monthly_in_minor > 0
    AND limits.max_single_txn_minor > 0
  FOR SHARE OF limits;
END;
$function$;

COMMENT ON FUNCTION public.wallet_effective_limits(UUID) IS
  'Resolves business-profile or legacy wallet-tier limits and locks the selected policy row for the transaction.';

