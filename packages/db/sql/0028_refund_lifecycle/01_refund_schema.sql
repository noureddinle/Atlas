-- Refund lifecycle for managed, settled-payment refunds.
-- Historical refunds remain unchanged and require separate reconciliation.

LOCK TABLE
  public.payments,
  public.payment_events,
  public.refunds,
  public.settlements,
  public.settlement_lines,
  public.ledger_transactions,
  public.ledger_entries
IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.refunds
  ADD COLUMN processing_started_at TIMESTAMPTZ,
  ADD COLUMN submitted_at TIMESTAMPTZ,
  ADD COLUMN succeeded_at TIMESTAMPTZ,
  ADD COLUMN failed_at TIMESTAMPTZ,
  ADD COLUMN failure_code TEXT,

  ADD CONSTRAINT refunds_lifecycle_timestamps_finite CHECK (
    request_hash IS NULL OR (
      (
        processing_started_at IS NULL OR
        isfinite(processing_started_at)
      )
      AND (
        submitted_at IS NULL OR
        isfinite(submitted_at)
      )
      AND (
        succeeded_at IS NULL OR
        isfinite(succeeded_at)
      )
      AND (
        failed_at IS NULL OR
        isfinite(failed_at)
      )
    )
  ),

  ADD CONSTRAINT refunds_provider_reference_format CHECK (
    request_hash IS NULL OR
    provider_refund_reference IS NULL OR
    provider_refund_reference ~ '^[!-~]{1,255}$'
  ),

  ADD CONSTRAINT refunds_submission_metadata_pair CHECK (
    request_hash IS NULL OR (
      (provider_refund_reference IS NULL) =
      (submitted_at IS NULL)
    )
  ),

  ADD CONSTRAINT refunds_failure_code CHECK (
    request_hash IS NULL OR
    failure_code IS NULL OR
    failure_code IN (
      'provider_rejected',
      'payment_not_refundable',
      'refund_window_expired',
      'compliance_rejected'
    )
  ),

  ADD CONSTRAINT refunds_lifecycle_metadata CHECK (
    request_hash IS NULL OR (
      (
        status::text IN ('requested', 'canceled')
        AND processing_started_at IS NULL
        AND submitted_at IS NULL
        AND provider_refund_reference IS NULL
        AND succeeded_at IS NULL
        AND failed_at IS NULL
        AND failure_code IS NULL
      )
      OR (
        status::text = 'processing'
        AND processing_started_at IS NOT NULL
        AND succeeded_at IS NULL
        AND failed_at IS NULL
        AND failure_code IS NULL
      )
      OR (
        status::text = 'pending'
        AND processing_started_at IS NOT NULL
        AND submitted_at IS NOT NULL
        AND provider_refund_reference IS NOT NULL
        AND succeeded_at IS NULL
        AND failed_at IS NULL
        AND failure_code IS NULL
      )
      OR (
        status::text = 'succeeded'
        AND processing_started_at IS NOT NULL
        AND submitted_at IS NOT NULL
        AND provider_refund_reference IS NOT NULL
        AND succeeded_at IS NOT NULL
        AND failed_at IS NULL
        AND failure_code IS NULL
      )
      OR (
        status::text = 'failed'
        AND processing_started_at IS NOT NULL
        AND succeeded_at IS NULL
        AND failed_at IS NOT NULL
        AND failure_code IS NOT NULL
      )
    )
  );

CREATE UNIQUE INDEX refunds_payment_provider_reference_key
  ON public.refunds (
    payment_provider_id,
    mode,
    provider_refund_reference
  )
  WHERE request_hash IS NOT NULL
    AND provider_refund_reference IS NOT NULL;

CREATE INDEX refunds_processing_recovery_idx
  ON public.refunds (processing_started_at, id)
  WHERE request_hash IS NOT NULL
    AND processing_started_at IS NOT NULL
    AND completion_transaction_id IS NULL;
