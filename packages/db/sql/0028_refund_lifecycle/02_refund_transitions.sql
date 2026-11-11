CREATE OR REPLACE FUNCTION public.refunds_preserve_request()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Refund history cannot be deleted'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.request_hash IS NULL
      OR NEW.idempotency_key IS NULL
      OR NEW.merchant_id IS NULL
      OR NEW.mode IS NULL
      OR NEW.currency IS NULL
      OR NEW.payment_provider_id IS NULL
      OR NEW.wallet_id IS NULL
      OR NEW.merchant_payment_provider_account_id IS NULL
      OR NEW.status <> 'requested'
      OR NEW.reason IS NULL
      OR NEW.reason NOT IN (
        'requested_by_customer',
        'duplicate',
        'fraudulent'
      )
    THEN
      RAISE EXCEPTION
        'New refunds require normalized intent and pinned payment routing'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.reservation_transaction_id IS NOT NULL
      OR NEW.completion_transaction_id IS NOT NULL
      OR NEW.processing_started_at IS NOT NULL
      OR NEW.provider_refund_reference IS NOT NULL
      OR NEW.submitted_at IS NOT NULL
      OR NEW.succeeded_at IS NOT NULL
      OR NEW.failed_at IS NOT NULL
      OR NEW.failure_code IS NOT NULL
    THEN
      RAISE EXCEPTION
        'New refunds must start without journals or processing metadata'
        USING ERRCODE = '23514';
    END IF;

    NEW.created_at := clock_timestamp();
    NEW.updated_at := NEW.created_at;
    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id,
    NEW.payment_id,
    NEW.merchant_id,
    NEW.mode,
    NEW.currency,
    NEW.payment_provider_id,
    NEW.wallet_id,
    NEW.merchant_payment_provider_account_id,
    NEW.amount_minor,
    NEW.reason,
    NEW.idempotency_key,
    NEW.request_hash,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id,
    OLD.payment_id,
    OLD.merchant_id,
    OLD.mode,
    OLD.currency,
    OLD.payment_provider_id,
    OLD.wallet_id,
    OLD.merchant_payment_provider_account_id,
    OLD.amount_minor,
    OLD.reason,
    OLD.idempotency_key,
    OLD.request_hash,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Refund intent and routing are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.request_hash IS NULL THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION
        'Historical refunds require a separate reconciliation workflow'
        USING ERRCODE = '23514';
    END IF;

    RETURN OLD;
  END IF;

  IF OLD.status IN ('succeeded', 'failed', 'canceled') THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Refund terminal outcomes are immutable'
        USING ERRCODE = '23514';
    END IF;

    RETURN OLD;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
    AND NOT (
      (
        OLD.status = 'requested'
        AND NEW.status IN ('processing', 'canceled')
      )
      OR (
        OLD.status = 'processing'
        AND NEW.status IN ('pending', 'succeeded', 'failed')
      )
      OR (
        OLD.status = 'pending'
        AND NEW.status IN ('succeeded', 'failed')
      )
    )
  THEN
    RAISE EXCEPTION 'Invalid refund lifecycle transition'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.reservation_transaction_id IS NOT NULL
    AND NEW.reservation_transaction_id
      IS DISTINCT FROM OLD.reservation_transaction_id
  THEN
    RAISE EXCEPTION 'Refund reservation journal is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status <> 'requested'
    AND OLD.reservation_transaction_id IS NULL
  THEN
    RAISE EXCEPTION
      'Refund requires a reservation before leaving requested status'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IN ('succeeded', 'failed', 'canceled') THEN
    IF NEW.completion_transaction_id IS NULL THEN
      RAISE EXCEPTION 'Terminal refund requires its completion journal'
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.completion_transaction_id IS NOT NULL THEN
    RAISE EXCEPTION 'Unfinished refund cannot have a completion journal'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status = 'requested' AND NEW.status = 'processing' THEN
    NEW.processing_started_at := clock_timestamp();
  ELSIF NEW.processing_started_at
    IS DISTINCT FROM OLD.processing_started_at
  THEN
    RAISE EXCEPTION 'Refund processing timestamp is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.provider_refund_reference
    IS DISTINCT FROM OLD.provider_refund_reference
  THEN
    IF OLD.provider_refund_reference IS NOT NULL
      OR OLD.status NOT IN ('processing', 'pending')
    THEN
      RAISE EXCEPTION
        'Refund reference can only be assigned once after processing starts'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF OLD.provider_refund_reference IS NULL
    AND NEW.provider_refund_reference IS NOT NULL
  THEN
    NEW.submitted_at := clock_timestamp();
  ELSIF NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
    RAISE EXCEPTION 'Refund submission timestamp is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'failed' THEN
    NEW.failed_at := clock_timestamp();
  ELSIF NEW.failed_at IS DISTINCT FROM OLD.failed_at THEN
    RAISE EXCEPTION
      'Refund failure timestamp requires a definitive failed outcome'
      USING ERRCODE = '23514';
  END IF;

  IF NEW IS NOT DISTINCT FROM OLD THEN
    RETURN OLD;
  END IF;

  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$function$;
