-- Keep existing outbox history and subscriptions compatible with the public
-- checkout event names. Audit actions intentionally keep checkout_session.*.
UPDATE public.events
SET type = replace(type, 'checkout_session.', 'checkout.')
WHERE type IN ('checkout_session.completed', 'checkout_session.expired', 'checkout_session.canceled');

UPDATE public.webhook_endpoints
SET event_types = ARRAY(
  SELECT DISTINCT CASE
    WHEN type IN ('checkout_session.completed', 'checkout_session.expired', 'checkout_session.canceled')
      THEN replace(type, 'checkout_session.', 'checkout.')
    ELSE type
  END
  FROM unnest(event_types) AS type
  ORDER BY 1
)
WHERE event_types && ARRAY['checkout_session.completed', 'checkout_session.expired', 'checkout_session.canceled'];
