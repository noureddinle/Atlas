CREATE OR REPLACE FUNCTION public.payments_check_history()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  payment_key UUID;
  payment_row public.payments%ROWTYPE;
  event_row RECORD;
  next_version BIGINT := 0;
  previous_status public.payment_status;
  expected_refund_status public.payment_status;
  refund_event_count BIGINT := 0;
  successful_refund_count BIGINT;
  refunded_amount NUMERIC := 0;
BEGIN
  IF TG_TABLE_NAME = 'payments' THEN
    payment_key := NEW.id;
  ELSE
    payment_key := NEW.payment_id;
  END IF;

  SELECT *
  INTO payment_row
  FROM public.payments
  WHERE id = payment_key
  FOR NO KEY UPDATE;

  IF NOT FOUND OR payment_row.request_hash IS NULL THEN
    RETURN NULL;
  END IF;

  FOR event_row IN
    SELECT
      e.payment_version,
      e.from_status,
      e.to_status,
      e.source,
      r.id AS refund_id,
      r.amount_minor AS refund_amount_minor,
      COUNT(*) OVER (
        PARTITION BY r.id
      ) AS refund_event_copies
    FROM public.payment_events e
    LEFT JOIN public.refunds r
      ON e.payment_version >= 3
      AND r.payment_id = e.payment_id
      AND r.request_hash IS NOT NULL
      AND r.status = 'succeeded'
      AND e.data = jsonb_build_object('refund_id', r.id::text)
    WHERE e.payment_id = payment_key
    ORDER BY e.payment_version NULLS FIRST
  LOOP
    IF event_row.payment_version::bigint
      IS DISTINCT FROM next_version
    THEN
      RAISE EXCEPTION
        'Payment history versions must be consecutive and start at zero'
        USING ERRCODE = '23514';
    END IF;

    IF event_row.payment_version > 0
      AND event_row.from_status IS DISTINCT FROM previous_status
    THEN
      RAISE EXCEPTION 'Payment history must form a continuous status chain'
        USING ERRCODE = '23514';
    END IF;

    IF event_row.payment_version = 0 THEN
      IF event_row.from_status IS NOT NULL
        OR event_row.to_status <> 'created'
        OR event_row.source <> 'api'
      THEN
        RAISE EXCEPTION 'Payment history must begin with its API creation'
          USING ERRCODE = '23514';
      END IF;

    ELSIF event_row.payment_version = 1 THEN
      IF event_row.to_status <> 'pending'
        OR event_row.source <> 'api'
      THEN
        RAISE EXCEPTION
          'Payment version one must record its API processing claim'
          USING ERRCODE = '23514';
      END IF;

    ELSIF event_row.payment_version = 2 THEN
      IF event_row.to_status NOT IN ('succeeded', 'failed', 'canceled')
        OR event_row.source IS DISTINCT FROM payment_row.outcome_source
      THEN
        RAISE EXCEPTION
          'Payment version two must record its original provider outcome'
          USING ERRCODE = '23514';
      END IF;

    ELSE
      IF event_row.source <> 'refund'
        OR event_row.refund_id IS NULL
        OR event_row.refund_event_copies <> 1
      THEN
        RAISE EXCEPTION
          'Refund history must reference one distinct successful managed refund'
          USING ERRCODE = '23514';
      END IF;

      IF event_row.from_status NOT IN ('succeeded', 'partially_refunded') THEN
        RAISE EXCEPTION
          'Refund history must follow a captured payment with refundable principal'
          USING ERRCODE = '23514';
      END IF;

      refunded_amount :=
        refunded_amount + event_row.refund_amount_minor::numeric;

      IF refunded_amount <= 0
        OR refunded_amount > payment_row.amount_minor::numeric
      THEN
        RAISE EXCEPTION
          'Refund history exceeds the original payment principal'
          USING ERRCODE = '23514';
      END IF;

      expected_refund_status := (
        CASE
          WHEN refunded_amount = payment_row.amount_minor::numeric
            THEN 'refunded'
          ELSE 'partially_refunded'
        END
      )::public.payment_status;

      IF event_row.to_status IS DISTINCT FROM expected_refund_status THEN
        RAISE EXCEPTION
          'Refund history status must match its cumulative refunded amount'
          USING ERRCODE = '23514';
      END IF;

      refund_event_count := refund_event_count + 1;
    END IF;

    previous_status := event_row.to_status;
    next_version := next_version + 1;
  END LOOP;

  IF next_version <> payment_row.version::bigint + 1
    OR previous_status IS DISTINCT FROM payment_row.status
  THEN
    RAISE EXCEPTION
      'Payment history must match its current version and status'
      USING ERRCODE = '23514';
  END IF;

  SELECT COUNT(*)
  INTO successful_refund_count
  FROM public.refunds r
  WHERE r.payment_id = payment_key
    AND r.request_hash IS NOT NULL
    AND r.status = 'succeeded';

  IF successful_refund_count <> refund_event_count
    OR refunded_amount
      IS DISTINCT FROM payment_row.amount_refunded_minor::numeric
  THEN
    RAISE EXCEPTION
      'Payment history must account for every successful managed refund'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$function$;
