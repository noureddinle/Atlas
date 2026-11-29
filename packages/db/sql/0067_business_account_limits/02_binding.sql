ALTER TABLE public.business_accounts
  ADD COLUMN limit_profile_id UUID,

  ADD CONSTRAINT business_accounts_limit_profile_fk
    FOREIGN KEY (limit_profile_id, payment_provider_id, currency)
    REFERENCES public.account_limit_profiles (
      id,
      payment_provider_id,
      currency
    )
    ON DELETE RESTRICT;

COMMENT ON COLUMN public.business_accounts.limit_profile_id IS
  'Provider and currency-scoped limit profile shared by Main and its pots.';