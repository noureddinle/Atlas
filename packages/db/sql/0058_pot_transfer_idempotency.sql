ALTER TABLE public.pot_transfers
  DROP CONSTRAINT pot_transfers_idempotency_key_check,
  ADD CONSTRAINT pot_transfers_idempotency_key_check CHECK (
    char_length(idempotency_key) BETWEEN 1 AND 512 AND
    idempotency_key ~ '^[!-~]+$'
  );
