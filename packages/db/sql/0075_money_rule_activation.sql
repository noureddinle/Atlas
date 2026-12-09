ALTER TABLE public.money_rules ADD COLUMN activated_at timestamptz;

COMMENT ON COLUMN public.money_rules.activated_at IS
  'Start of the current activation period. Set when the rule is enabled and kept after it is disabled. Payments captured before it never trigger the rule.';

-- Chat confirmation inserts enabled rules in one statement and nothing updates them,
-- so updated_at is the approval time. Rules that were never enabled stay NULL.
UPDATE public.money_rules SET activated_at = updated_at WHERE enabled;

ALTER TABLE public.money_rules
  ADD CONSTRAINT money_rules_activation_check CHECK (
    (NOT enabled OR activated_at IS NOT NULL)
    AND (
      activated_at IS NULL
      OR (isfinite(activated_at) AND activated_at BETWEEN created_at AND updated_at)
    )
  );