CREATE OR REPLACE FUNCTION public.payments_preserve_request()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  capacity_error TEXT;
  refund_increased BOOLEAN := FALSE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Payment history cannot be deleted'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.request_hash IS NULL
      OR NEW.idempotency_key IS NULL
      OR NEW.wallet_id IS NULL
      OR NEW.merchant_payment_provider_account_id IS NULL
    THEN
      RAISE EXCEPTION
        'New payments require request metadata and pinned payment routing'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.status <> 'created'
      OR NEW.version <> 0
      OR NEW.amount_refunded_minor <> 0
      OR NEW.pending_at IS NOT NULL
      OR NEW.capture_transaction_id IS NOT NULL
      OR NEW.confirmed_at IS NOT NULL
      OR NEW.outcome_source IS NOT NULL
    THEN
      RAISE EXCEPTION
        'New payments must start as unsubmitted created requests'
        USING ERRCODE = '23514';
    END IF;

    NEW.created_at := statement_timestamp();
  ELSE
    IF ROW(
      NEW.id,
      NEW.merchant_id,
      NEW.payment_provider_id,
      NEW.payment_link_id,
      NEW.customer_id,
      NEW.mode,
      NEW.amount_minor,
      NEW.currency,
      NEW.order_ref,
      NEW.wallet_id,
      NEW.merchant_payment_provider_account_id,
      NEW.idempotency_key,
      NEW.request_hash,
      NEW.created_at
    ) IS DISTINCT FROM ROW(
      OLD.id,
      OLD.merchant_id,
      OLD.payment_provider_id,
      OLD.payment_link_id,
      OLD.customer_id,
      OLD.mode,
      OLD.amount_minor,
      OLD.currency,
      OLD.order_ref,
      OLD.wallet_id,
      OLD.merchant_payment_provider_account_id,
      OLD.idempotency_key,
      OLD.request_hash,
      OLD.created_at
    ) THEN
      RAISE EXCEPTION 'Payment intent and routing are immutable'
        USING ERRCODE = '23514';
    END IF;

    -- Preserve the existing handling of historical unmanaged payments.
    IF OLD.request_hash IS NULL THEN
      RETURN NEW;
    END IF;

    IF NEW.version IS DISTINCT FROM OLD.version THEN
      RAISE EXCEPTION 'Payment version is managed by the database'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.pending_at IS DISTINCT FROM OLD.pending_at THEN
      RAISE EXCEPTION 'Payment pending timestamp is immutable'
        USING ERRCODE = '23514';
    END IF;

    -- Refunds change the refunded total and payment status.
    -- They must never rewrite the original provider outcome.
    IF OLD.status IN (
      'succeeded',
      'partially_refunded',
      'refunded',
      'failed',
      'canceled'
    ) AND ROW(
      NEW.provider_transaction_reference,
      NEW.succeeded_at,
      NEW.failure_code,
      NEW.capture_transaction_id,
      NEW.confirmed_at,
      NEW.outcome_source
    ) IS DISTINCT FROM ROW(
      OLD.provider_transaction_reference,
      OLD.succeeded_at,
      OLD.failure_code,
      OLD.capture_transaction_id,
      OLD.confirmed_at,
      OLD.outcome_source
    ) THEN
      RAISE EXCEPTION 'Original payment outcome is immutable'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.amount_refunded_minor < OLD.amount_refunded_minor THEN
      RAISE EXCEPTION 'Payment refunded total cannot decrease'
        USING ERRCODE = '23514';
    END IF;

    refund_increased :=
      NEW.amount_refunded_minor > OLD.amount_refunded_minor;

    IF refund_increased THEN
      IF OLD.status NOT IN ('succeeded', 'partially_refunded')
        OR NEW.status NOT IN ('partially_refunded', 'refunded')
      THEN
        RAISE EXCEPTION
          'Refund totals may increase only for captured payments'
          USING ERRCODE = '23514';
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM public.refunds r
        WHERE r.payment_id = OLD.id
          AND r.request_hash IS NOT NULL
      ) THEN
        RAISE EXCEPTION
          'Payment refund totals require managed refund accounting'
          USING ERRCODE = '23514';
      END IF;

      -- refunds_check_reservation() verifies the successful refund sum
      -- and all associated journals at transaction commit.

    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status = 'created' AND NEW.status = 'pending' THEN
        capacity_error := public.payment_capacity_error(
          NEW.wallet_id,
          NEW.id,
          NEW.amount_minor,
          TRUE
        );

        IF capacity_error IS NOT NULL THEN
          RAISE EXCEPTION 'Payment admission capacity check failed'
            USING
              ERRCODE = '23514',
              CONSTRAINT = 'payments_' || capacity_error;
        END IF;

        IF NOT EXISTS (
          SELECT 1
          FROM public.ledger_accounts a
          JOIN public.account_balances b ON b.account_id = a.id
          WHERE a.payment_provider_id = NEW.payment_provider_id
            AND a.mode = NEW.mode
            AND a.currency = NEW.currency
            AND a.type = 'payment_provider_receivable'
            AND b.balance_minor >= 0
        ) THEN
          RAISE EXCEPTION 'Payment provider receivable account is not ready'
            USING
              ERRCODE = '23514',
              CONSTRAINT = 'payments_receivable_not_ready';
        END IF;

        NEW.pending_at := statement_timestamp();

      ELSIF OLD.status = 'pending'
        AND NEW.status IN ('succeeded', 'failed', 'canceled')
      THEN
        IF OLD.pending_at IS NULL OR NEW.outcome_source IS NULL THEN
          RAISE EXCEPTION
            'Payment outcome requires a claimed payment and normalized source'
            USING ERRCODE = '23514';
        END IF;

        NEW.confirmed_at := statement_timestamp();

      ELSE
        RAISE EXCEPTION 'Invalid payment lifecycle transition'
          USING ERRCODE = '23514';
      END IF;

    ELSIF NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at
      OR NEW.outcome_source IS DISTINCT FROM OLD.outcome_source
    THEN
      RAISE EXCEPTION 'Payment confirmation metadata is immutable'
        USING ERRCODE = '23514';
    END IF;

    IF refund_increased OR NEW.status IS DISTINCT FROM OLD.status THEN
      NEW.version := OLD.version + 1;
    END IF;
  END IF;

  IF NEW.provider_authorization_code IS NOT NULL
    OR NEW.failure_message IS NOT NULL
  THEN
    RAISE EXCEPTION 'Raw provider fields cannot be stored on managed payments'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.provider_transaction_reference IS NOT NULL
    AND NEW.provider_transaction_reference !~ '^[!-~]{1,255}$'
  THEN
    RAISE EXCEPTION 'Invalid normalized provider transaction reference'
      USING ERRCODE = '23514';
  END IF;

  IF (
    NEW.status IN ('created', 'pending', 'succeeded', 'failed', 'canceled')
    AND NEW.amount_refunded_minor <> 0
  ) OR (
    NEW.status = 'partially_refunded'
    AND (
      NEW.amount_refunded_minor <= 0
      OR NEW.amount_refunded_minor >= NEW.amount_minor
    )
  ) OR (
    NEW.status = 'refunded'
    AND NEW.amount_refunded_minor <> NEW.amount_minor
  ) THEN
    RAISE EXCEPTION 'Payment status does not match its refunded total'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IN ('created', 'pending') THEN
    IF NEW.provider_transaction_reference IS NOT NULL
      OR NEW.succeeded_at IS NOT NULL
      OR NEW.failure_code IS NOT NULL
      OR NEW.capture_transaction_id IS NOT NULL
      OR NEW.confirmed_at IS NOT NULL
      OR NEW.outcome_source IS NOT NULL
    THEN
      RAISE EXCEPTION
        'Unconfirmed payment cannot contain terminal outcome metadata'
        USING ERRCODE = '23514';
    END IF;

  ELSIF NEW.status IN ('succeeded', 'partially_refunded', 'refunded') THEN
    IF NEW.provider_transaction_reference IS NULL
      OR NEW.succeeded_at IS NULL
      OR NOT isfinite(NEW.succeeded_at)
      OR NEW.failure_code IS NOT NULL
      OR NEW.capture_transaction_id IS NULL
      OR NEW.pending_at IS NULL
      OR NEW.confirmed_at IS NULL
      OR NOT isfinite(NEW.confirmed_at)
      OR NEW.outcome_source IS NULL
    THEN
      RAISE EXCEPTION
        'Captured payment requires its original receipt and capture journal'
        USING ERRCODE = '23514';
    END IF;

  ELSIF NEW.status IN ('failed', 'canceled') THEN
    IF NEW.succeeded_at IS NOT NULL
      OR NEW.capture_transaction_id IS NOT NULL
      OR NEW.pending_at IS NULL
      OR NEW.confirmed_at IS NULL
      OR NOT isfinite(NEW.confirmed_at)
      OR NEW.outcome_source IS NULL
      OR NEW.failure_code IS NULL
      OR (
        NEW.status = 'failed'
        AND NEW.failure_code NOT IN (
          'declined',
          'insufficient_funds',
          'authentication_failed',
          'expired',
          'provider_rejected'
        )
      )
      OR (
        NEW.status = 'canceled'
        AND NEW.failure_code NOT IN (
          'customer_canceled',
          'provider_canceled'
        )
      )
    THEN
      RAISE EXCEPTION
        'Non-captured payment requires a definitive normalized outcome'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  NEW.updated_at := statement_timestamp();
  RETURN NEW;
END;
$function$;
