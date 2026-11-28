ALTER TABLE public.earmarks
  ADD CONSTRAINT earmarks_conversion_context_key
    UNIQUE (id, merchant_id, wallet_id, currency);

ALTER TABLE public.pot_transfers
  ADD COLUMN source_earmark_id UUID,
  ADD CONSTRAINT pot_transfers_source_earmark_context_fk
    FOREIGN KEY (
      source_earmark_id,
      merchant_id,
      wallet_id,
      currency
    )
    REFERENCES public.earmarks (
      id,
      merchant_id,
      wallet_id,
      currency
    )
    ON DELETE RESTRICT,
  ADD CONSTRAINT pot_transfers_source_earmark_direction_check
    CHECK (
      source_earmark_id IS NULL OR
      direction = 'in'
    );

CREATE UNIQUE INDEX pot_transfers_source_earmark_once_idx
  ON public.pot_transfers (source_earmark_id)
  WHERE source_earmark_id IS NOT NULL
    AND status IN ('pending', 'processing', 'succeeded');

CREATE INDEX pot_transfers_source_earmark_history_idx
  ON public.pot_transfers (
    merchant_id,
    source_earmark_id,
    id DESC
  )
  WHERE source_earmark_id IS NOT NULL;

COMMENT ON COLUMN public.pot_transfers.source_earmark_id IS
  'Source bookkeeping allocation for a full earmark-to-pot conversion.';