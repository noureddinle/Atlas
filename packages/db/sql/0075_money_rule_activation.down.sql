ALTER TABLE public.money_rules
  DROP CONSTRAINT IF EXISTS money_rules_activation_check,
  DROP COLUMN IF EXISTS activated_at;