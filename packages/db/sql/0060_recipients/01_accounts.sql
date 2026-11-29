CREATE TYPE public.recipient_status AS ENUM (
  'pending_confirmation',
  'active',
  'disabled'
);

ALTER TABLE public.accounts
  ADD COLUMN display_name TEXT,
  ADD COLUMN recipient_confirmed_at TIMESTAMPTZ,
  ADD COLUMN recipient_confirmed_by UUID
    REFERENCES public.users(id) ON DELETE RESTRICT;

UPDATE public.accounts
SET display_name = holder_name;

ALTER TABLE public.accounts
  ALTER COLUMN display_name SET NOT NULL,

  ADD COLUMN recipient_status public.recipient_status
    GENERATED ALWAYS AS (
      CASE
        WHEN disabled_at IS NOT NULL
          THEN 'disabled'::public.recipient_status
        WHEN recipient_confirmed_at IS NOT NULL
          THEN 'active'::public.recipient_status
        ELSE 'pending_confirmation'::public.recipient_status
      END
    ) STORED NOT NULL,

  ADD CONSTRAINT accounts_recipient_display_name_check CHECK (
    char_length(display_name) BETWEEN 1 AND 200
    AND display_name ~ '[^[:space:]]'
    AND display_name !~ '[[:cntrl:]]'
  ),

  ADD CONSTRAINT accounts_recipient_ciphertext_check CHECK (
    octet_length(rib_encrypted) BETWEEN 1 AND 65536
  ),

  ADD CONSTRAINT accounts_recipient_rib_suffix_check CHECK (
    rib_last4 ~ '^[0-9]{4}$'
  ),

  ADD CONSTRAINT accounts_recipient_timestamps_check CHECK (
    isfinite(created_at)
    AND isfinite(updated_at)
    AND updated_at >= created_at
    AND (
      disabled_at IS NULL OR (
        isfinite(disabled_at)
        AND disabled_at >= created_at
        AND disabled_at <= updated_at
      )
    )
  ),

  ADD CONSTRAINT accounts_recipient_confirmation_check CHECK (
    (
      recipient_confirmed_at IS NULL
      AND recipient_confirmed_by IS NULL
    )
    OR (
      recipient_confirmed_at IS NOT NULL
      AND recipient_confirmed_by IS NOT NULL
      AND isfinite(recipient_confirmed_at)
      AND recipient_confirmed_at >= created_at
      AND recipient_confirmed_at <= updated_at
      AND (
        disabled_at IS NULL
        OR recipient_confirmed_at <= disabled_at
      )
    )
  );

CREATE INDEX accounts_recipient_list_idx
  ON public.accounts (
    merchant_id,
    recipient_status,
    created_at DESC,
    id DESC
  );

COMMENT ON COLUMN public.accounts.recipient_status IS
  'Recipient confirmation lifecycle; legacy ownership verification does not activate a recipient.';

COMMENT ON COLUMN public.accounts.recipient_confirmed_by IS
  'Owner or admin who explicitly confirmed the recipient; legacy verified flags are unrelated.';