-- Demo defaults in centimes:
-- 10,000,000 MAD balance; 50,000,000 MAD monthly incoming; 1,000,000 MAD per operation.
INSERT INTO public.account_limit_profiles (
  payment_provider_id,
  currency,
  max_balance_minor,
  max_monthly_in_minor,
  max_single_txn_minor
)
SELECT
  provider.id,
  'MAD',
  1000000000::BIGINT,
  5000000000::BIGINT,
  100000000::BIGINT
FROM public.payment_providers AS provider
ON CONFLICT (payment_provider_id, currency) DO NOTHING;

UPDATE public.business_accounts AS business
SET limit_profile_id = profile.id
FROM public.account_limit_profiles AS profile
WHERE business.limit_profile_id IS NULL
  AND profile.payment_provider_id = business.payment_provider_id
  AND profile.currency = business.currency;

ALTER TABLE public.business_accounts
  ALTER COLUMN limit_profile_id SET NOT NULL;