ALTER TABLE public.accounts
  ADD COLUMN recipient_confirmation_id UUID,

  ADD CONSTRAINT accounts_recipient_confirmation_reference_check CHECK (
    (
      recipient_confirmation_id IS NULL
      AND recipient_confirmed_at IS NULL
      AND recipient_confirmed_by IS NULL
    )
    OR (
      recipient_confirmation_id IS NOT NULL
      AND recipient_confirmed_at IS NOT NULL
      AND recipient_confirmed_by IS NOT NULL
    )
  ),

  ADD CONSTRAINT accounts_recipient_confirmation_fk
    FOREIGN KEY (
      recipient_confirmation_id,
      id,
      merchant_id,
      recipient_confirmed_by,
      recipient_confirmed_at
    )
    REFERENCES public.recipient_confirmation_challenges (
      id,
      recipient_id,
      merchant_id,
      user_id,
      consumed_at
    )
    ON DELETE RESTRICT
    DEFERRABLE INITIALLY DEFERRED;

COMMENT ON COLUMN public.accounts.recipient_confirmation_id IS
  'Consumed challenge matching this recipient, merchant, confirming user and exact confirmation timestamp.';