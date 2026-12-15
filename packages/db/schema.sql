--
-- PostgreSQL database dump
--

\restrict AtlasSchemaSnapshot


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: account_application_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.account_application_status AS ENUM (
    'draft',
    'submitted',
    'under_review',
    'approved',
    'rejected'
);


--
-- Name: alert_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.alert_status AS ENUM (
    'open',
    'reviewing',
    'escalated',
    'dismissed'
);


--
-- Name: api_key_permission; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.api_key_permission AS ENUM (
    'payments:read',
    'payments:write',
    'payment_links:read',
    'payment_links:write',
    'checkout:read',
    'checkout:write',
    'refunds:read',
    'refunds:write',
    'wallets:read',
    'payouts:read',
    'payouts:write',
    'webhooks:read',
    'webhooks:write',
    'customers:read',
    'customers:write',
    'products:read',
    'products:write',
    'prices:read',
    'prices:write',
    'plans:read',
    'plans:write',
    'invoices:read',
    'invoices:write',
    'subscriptions:read',
    'subscriptions:write',
    'tax_rates:read',
    'tax_rates:write',
    'earmarks:read',
    'earmarks:write',
    'pots:read',
    'pots:write'
);


--
-- Name: auth_token_purpose; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.auth_token_purpose AS ENUM (
    'email_verification',
    'password_reset'
);


--
-- Name: checkout_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.checkout_status AS ENUM (
    'open',
    'redirected',
    'complete',
    'expired',
    'canceled'
);


--
-- Name: delivery_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.delivery_status AS ENUM (
    'pending',
    'succeeded',
    'failed',
    'gave_up'
);


--
-- Name: entry_direction; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.entry_direction AS ENUM (
    'debit',
    'credit'
);


--
-- Name: ledger_account_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.ledger_account_type AS ENUM (
    'merchant_available',
    'merchant_pending',
    'merchant_reserved',
    'safeguarding_asset',
    'payment_provider_receivable',
    'payout_clearing',
    'refund_clearing',
    'fees_revenue',
    'adjustments',
    'merchant_pot'
);


--
-- Name: ledger_txn_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.ledger_txn_type AS ENUM (
    'payment_captured',
    'payment_settled',
    'payout_requested',
    'payout_paid',
    'payout_failed',
    'refund',
    'hold',
    'release',
    'fee',
    'adjustment',
    'pot_transfer',
    'payout_returned'
);


--
-- Name: main_account_opening_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.main_account_opening_status AS ENUM (
    'opening',
    'active',
    'failed'
);


--
-- Name: member_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.member_role AS ENUM (
    'owner',
    'admin',
    'developer',
    'viewer'
);


--
-- Name: merchant_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.merchant_status AS ENUM (
    'draft',
    'submitted',
    'under_review',
    'approved',
    'rejected',
    'suspended'
);


--
-- Name: merchant_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.merchant_type AS ENUM (
    'auto_entrepreneur',
    'company'
);


--
-- Name: normal_side; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.normal_side AS ENUM (
    'debit',
    'credit'
);


--
-- Name: payment_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payment_status AS ENUM (
    'created',
    'pending',
    'succeeded',
    'failed',
    'canceled',
    'refunded',
    'partially_refunded'
);


--
-- Name: payout_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payout_status AS ENUM (
    'requested',
    'processing',
    'paid',
    'failed',
    'canceled'
);


--
-- Name: pot_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.pot_status AS ENUM (
    'opening',
    'active',
    'failed',
    'closing',
    'closed'
);


--
-- Name: pot_transfer_failure_code; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.pot_transfer_failure_code AS ENUM (
    'wallet_not_eligible',
    'pot_not_eligible',
    'limits_exceeded',
    'provider_rejected',
    'transfer_failed'
);


--
-- Name: pot_transfer_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.pot_transfer_status AS ENUM (
    'pending',
    'processing',
    'succeeded',
    'failed',
    'canceled'
);


--
-- Name: recipient_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.recipient_status AS ENUM (
    'pending_confirmation',
    'active',
    'disabled'
);


--
-- Name: recipient_verification_method; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.recipient_verification_method AS ENUM (
    'name_check',
    'test_transfer'
);


--
-- Name: refund_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.refund_status AS ENUM (
    'pending',
    'succeeded',
    'failed',
    'requested',
    'processing',
    'canceled'
);


--
-- Name: verification_method; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.verification_method AS ENUM (
    'mon_eid',
    'provider_kyc'
);


--
-- Name: verification_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.verification_status AS ENUM (
    'pending',
    'verified',
    'rejected',
    'expired'
);


--
-- Name: wallet_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.wallet_status AS ENUM (
    'active',
    'frozen',
    'closed'
);


--
-- Name: wallet_tier; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.wallet_tier AS ENUM (
    'level_1',
    'level_2',
    'level_3'
);


--
-- Name: account_applications_guard_lifecycle(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.account_applications_guard_lifecycle() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft'
      OR NEW.provider_application_reference IS NOT NULL
      OR NEW.submitted_by IS NOT NULL
      OR NEW.submitted_at IS NOT NULL
      OR NEW.submission_started_at IS NOT NULL
      OR NEW.under_review_at IS NOT NULL
      OR NEW.decided_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New account applications must start as drafts'
        USING ERRCODE = '23514';
    END IF;

    NEW.created_at := statement_timestamp();
    NEW.updated_at := NEW.created_at;
    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id, NEW.merchant_id, NEW.payment_provider_id, NEW.currency,
    NEW.business_type, NEW.legal_name, NEW.registration_number,
    NEW.tax_identifier, NEW.created_by, NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id, OLD.merchant_id, OLD.payment_provider_id, OLD.currency,
    OLD.business_type, OLD.legal_name, OLD.registration_number,
    OLD.tax_identifier, OLD.created_by, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Account application identity is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status IN ('approved', 'rejected') THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Decided account applications are immutable'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status <> 'draft' AND ROW(
    NEW.activity, NEW.address_line, NEW.city, NEW.expected_monthly_volume_minor
  ) IS DISTINCT FROM ROW(
    OLD.activity, OLD.address_line, OLD.city, OLD.expected_monthly_volume_minor
  ) THEN
    RAISE EXCEPTION 'Submitted account application details are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status = 'draft' AND NEW.status = 'submitted') OR
    (OLD.status = 'submitted' AND NEW.status IN ('under_review', 'approved', 'rejected')) OR
    (OLD.status = 'under_review' AND NEW.status IN ('approved', 'rejected'))
  ) THEN
    RAISE EXCEPTION 'Invalid account application status transition'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.submitted_by IS NOT NULL
    AND NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
  THEN
    RAISE EXCEPTION 'Account application submitter is immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, statement_timestamp());

  IF OLD.status = 'draft' AND NEW.status = 'submitted' THEN
    NEW.submitted_at := NEW.updated_at;
  ELSIF NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
    RAISE EXCEPTION 'Account application submission time is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.submission_started_at IS DISTINCT FROM OLD.submission_started_at THEN
    IF OLD.submission_started_at IS NOT NULL
      OR NEW.submission_started_at IS NULL
      OR OLD.status <> 'submitted'
      OR NEW.status <> 'submitted'
    THEN
      RAISE EXCEPTION 'Account application submission can only be claimed once'
        USING ERRCODE = '23514';
    END IF;
    NEW.submission_started_at := NEW.updated_at;
  END IF;

  IF OLD.provider_application_reference IS NOT NULL
    AND NEW.provider_application_reference
      IS DISTINCT FROM OLD.provider_application_reference
  THEN
    RAISE EXCEPTION 'Account application provider reference is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IN ('under_review', 'approved', 'rejected')
    AND OLD.submission_started_at IS NULL
  THEN
    RAISE EXCEPTION 'Account application decisions require a submitted provider request'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'under_review' AND OLD.status <> 'under_review' THEN
    NEW.under_review_at := NEW.updated_at;
  ELSIF NEW.under_review_at IS DISTINCT FROM OLD.under_review_at THEN
    RAISE EXCEPTION 'Account application review time is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IN ('approved', 'rejected') THEN
    NEW.decided_at := NEW.updated_at;
  ELSIF NEW.decided_at IS DISTINCT FROM OLD.decided_at THEN
    RAISE EXCEPTION 'Account application decision time requires a decision'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: account_reconciliations_append_only(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.account_reconciliations_append_only() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Account reconciliation results are append-only'
    USING ERRCODE = '23514';
END;
$$;


--
-- Name: billing_guard_invoice_collection(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.billing_guard_invoice_collection() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  bill public.invoices%ROWTYPE;
  remaining NUMERIC;
BEGIN
  IF NEW.invoice_id IS NULL THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'payments' THEN
    -- Recorded provider outcomes must still be accepted after an uncertain result.
    IF NEW.status::text NOT IN ('created', 'pending') THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' THEN
      IF OLD.status::text <> 'created' OR NEW.status::text <> 'pending' THEN RETURN NEW; END IF;
    END IF;
  END IF;

  SELECT * INTO bill FROM public.invoices
  WHERE id = NEW.invoice_id AND merchant_id = NEW.merchant_id
    AND currency = NEW.currency
  FOR UPDATE;
  IF NOT FOUND OR bill.status NOT IN ('open', 'uncollectible')
    OR bill.issued_at IS NULL OR bill.customer_id IS DISTINCT FROM NEW.customer_id
    OR NEW.payment_link_id IS NOT NULL THEN
    RAISE EXCEPTION 'Invoice collection requires a matching payable invoice'
      USING ERRCODE = '23514', CONSTRAINT = 'billing_invoice_not_collectible';
  END IF;
  SELECT bill.total_minor::numeric - COALESCE(SUM(amount_minor), 0)
  INTO remaining FROM public.invoice_payments WHERE invoice_id = bill.id;
  IF NEW.amount_minor <= 0 OR NEW.amount_minor::numeric > remaining THEN
    RAISE EXCEPTION 'Invoice collection exceeds the remaining balance'
      USING ERRCODE = '23514', CONSTRAINT = 'billing_invoice_balance_changed';
  END IF;

  IF TG_TABLE_NAME = 'payments' AND EXISTS (
    SELECT 1 FROM public.payments AS payment
    WHERE payment.invoice_id = bill.id AND payment.id <> NEW.id AND (
      payment.status::text IN ('created', 'pending') OR (
        payment.status::text IN ('succeeded', 'partially_refunded', 'refunded') AND NOT EXISTS (
          SELECT 1 FROM public.invoice_payments AS receipt WHERE receipt.payment_id = payment.id
        )
      )
    )
  ) THEN
    RAISE EXCEPTION 'Invoice already has an unsettled payment'
      USING ERRCODE = '23514', CONSTRAINT = 'billing_invoice_payment_in_progress';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: billing_guard_tax_configuration(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.billing_guard_tax_configuration() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  merchant_vat_status TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.id,
      NEW.merchant_id,
      NEW.currency,
      NEW.created_at
    ) IS DISTINCT FROM (
      OLD.id,
      OLD.merchant_id,
      OLD.currency,
      OLD.created_at
    ) THEN
      RAISE EXCEPTION 'Billing identity and scope are immutable'
        USING ERRCODE = '23514';
    END IF;

    IF OLD.tax_calculation = 'rates'
      AND NEW.tax_calculation <> 'rates' THEN
      RAISE EXCEPTION
        'Rate-based billing cannot revert to manual tax calculation'
        USING ERRCODE = '23514';
    END IF;

    -- Preserve unrelated updates after rate archival or VAT profile changes.
    IF (
      NEW.tax_calculation,
      NEW.default_tax_rate_id
    ) IS NOT DISTINCT FROM (
      OLD.tax_calculation,
      OLD.default_tax_rate_id
    ) THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Existing manual billing does not require a configured VAT profile.
  IF NEW.tax_calculation = 'manual' THEN
    RETURN NEW;
  END IF;

  SELECT merchant.vat_status
  INTO merchant_vat_status
  FROM public.merchants AS merchant
  WHERE merchant.id = NEW.merchant_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Billing merchant does not exist'
      USING ERRCODE = '23503';
  END IF;

  IF merchant_vat_status = 'unknown' THEN
    RAISE EXCEPTION
      'Configure the merchant VAT status before enabling calculated taxation'
      USING ERRCODE = '23514';
  END IF;

  -- A configured merchant may explicitly select no default tax.
  IF NEW.default_tax_rate_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF merchant_vat_status <> 'registered' THEN
    RAISE EXCEPTION
      'Only VAT-registered merchants can select billing tax rates'
      USING ERRCODE = '23514';
  END IF;

  PERFORM 1
  FROM public.tax_rates AS rate
  WHERE rate.id = NEW.default_tax_rate_id
    AND rate.merchant_id = NEW.merchant_id
    AND rate.active
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Billing default tax rate must be active and belong to its merchant'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: billing_preserve_invoice_origin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.billing_preserve_invoice_origin() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  bill public.invoices%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.invoice_id IS DISTINCT FROM OLD.invoice_id
      OR (
        OLD.invoice_id IS NOT NULL AND
        NEW.customer_id IS DISTINCT FROM OLD.customer_id
      ) THEN
      RAISE EXCEPTION 'Invoice origin and customer are fixed at creation'
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.invoice_id IS NOT NULL THEN
    SELECT * INTO bill
    FROM public.invoices
    WHERE id = NEW.invoice_id
    FOR SHARE;

    IF NOT FOUND OR bill.status NOT IN ('open', 'uncollectible')
      OR NEW.customer_id IS DISTINCT FROM bill.customer_id THEN
      RAISE EXCEPTION 'Invoice collection requires a matching payable invoice'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: billing_reject_mutation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.billing_reject_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Billing history must be preserved'
    USING ERRCODE = '23514';
END;
$$;


--
-- Name: billing_tax_amount(bigint, numeric, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.billing_tax_amount(p_amount_minor bigint, p_percentage numeric, p_inclusive boolean) RETURNS bigint
    LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
DECLARE
  rate_basis_points NUMERIC;
  denominator NUMERIC;
BEGIN
  IF p_amount_minor < 0
    OR p_percentage NOT BETWEEN 0 AND 100
    OR p_percentage <> round(p_percentage, 2) THEN
    RAISE EXCEPTION 'Invalid tax calculation input'
      USING ERRCODE = '22023';
  END IF;

  rate_basis_points := p_percentage * 100;

  denominator := CASE
    WHEN p_inclusive THEN 10000 + rate_basis_points
    ELSE 10000
  END;

  -- Exact half-up rounding for nonnegative values.
  -- NUMERIC intermediates prevent BIGINT multiplication overflow.
  RETURN div(
    2 * p_amount_minor::NUMERIC * rate_basis_points + denominator,
    2 * denominator
  )::BIGINT;
END;
$$;


--
-- Name: FUNCTION billing_tax_amount(p_amount_minor bigint, p_percentage numeric, p_inclusive boolean); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.billing_tax_amount(p_amount_minor bigint, p_percentage numeric, p_inclusive boolean) IS 'Exact half-up tax calculation in minor units, supporting inclusive and exclusive rates.';


--
-- Name: business_onboarding_reject_removal(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.business_onboarding_reject_removal() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Business onboarding history cannot be removed'
    USING ERRCODE = '23514';
END;
$$;


--
-- Name: checkout_line_item_taxes_guard_quote(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.checkout_line_item_taxes_guard_quote() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  session_key UUID;
  quote public.checkout_sessions%ROWTYPE;
  item public.checkout_line_items%ROWTYPE;
  rate public.tax_rates%ROWTYPE;

  selected_rate_id UUID;
  discounted_amount BIGINT;
  expected_tax BIGINT;
  expected_base BIGINT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.checkout_line_item_id,
      NEW.checkout_session_id,
      NEW.merchant_id,
      NEW.currency,
      NEW.created_at
    ) IS DISTINCT FROM (
      OLD.checkout_line_item_id,
      OLD.checkout_session_id,
      OLD.merchant_id,
      OLD.currency,
      OLD.created_at
    ) THEN
      RAISE EXCEPTION 'Checkout tax identity and scope are immutable'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  session_key := CASE
    WHEN TG_OP = 'DELETE' THEN OLD.checkout_session_id
    ELSE NEW.checkout_session_id
  END;

  SELECT *
  INTO quote
  FROM public.checkout_sessions
  WHERE id = session_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Checkout quote does not exist'
      USING ERRCODE = '23503';
  END IF;

  IF quote.quote_xid IS DISTINCT FROM pg_current_xact_id()
    OR quote.status <> 'open'
    OR quote.payment_id IS NOT NULL THEN
    RAISE EXCEPTION
      'Checkout taxes can only change while creating their quote'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF quote.tax_calculation <> 'rates'
    OR quote.issuer_vat_status IS DISTINCT FROM 'registered' THEN
    RAISE EXCEPTION
      'Checkout tax snapshots require a registered issuer and rate-based calculation'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.merchant_id := COALESCE(
      NEW.merchant_id,
      quote.merchant_id
    );

    NEW.currency := COALESCE(
      NEW.currency,
      quote.currency
    );
  END IF;

  IF (
    NEW.merchant_id,
    NEW.currency
  ) IS DISTINCT FROM (
    quote.merchant_id,
    quote.currency
  ) THEN
    RAISE EXCEPTION 'Checkout tax scope must match its quote'
      USING ERRCODE = '23503';
  END IF;

  SELECT *
  INTO item
  FROM public.checkout_line_items
  WHERE id = NEW.checkout_line_item_id
    AND checkout_session_id = quote.id
    AND merchant_id = quote.merchant_id
    AND currency = quote.currency;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Checkout tax must reference a line on its quote'
      USING ERRCODE = '23503';
  END IF;

  selected_rate_id := CASE
    WHEN item.tax_rate_override THEN item.tax_rate_id
    ELSE quote.default_tax_rate_id
  END;

  IF selected_rate_id IS NULL
    OR NEW.tax_rate_id IS DISTINCT FROM selected_rate_id THEN
    RAISE EXCEPTION
      'Checkout tax snapshot must match its line tax selection'
      USING ERRCODE = '23514';
  END IF;

  SELECT *
  INTO rate
  FROM public.tax_rates
  WHERE id = selected_rate_id
    AND merchant_id = quote.merchant_id
    AND active
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Checkout tax rate must be active and belong to its merchant'
      USING ERRCODE = '23514';
  END IF;

  discounted_amount := item.line_amount_minor - item.discount_minor;

  expected_tax := public.billing_tax_amount(
    discounted_amount,
    rate.percentage,
    rate.inclusive
  );

  expected_base := CASE
    WHEN rate.inclusive THEN discounted_amount - expected_tax
    ELSE discounted_amount
  END;

  IF (
    NEW.taxable_amount_minor,
    NEW.amount_minor
  ) IS DISTINCT FROM (
    expected_base,
    expected_tax
  ) THEN
    RAISE EXCEPTION
      'Checkout tax amounts must match the discounted line'
      USING ERRCODE = '23514';
  END IF;

  -- Freeze catalogue values instead of trusting supplied labels or rates.
  NEW.display_name := rate.display_name;
  NEW.country := rate.country;
  NEW.percentage := rate.percentage;
  NEW.inclusive := rate.inclusive;

  RETURN NEW;
END;
$$;


--
-- Name: checkout_line_items_guard_quote(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.checkout_line_items_guard_quote() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  session_key UUID;
  quote public.checkout_sessions%ROWTYPE;
  selected_rate_id UUID;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.id,
      NEW.checkout_session_id,
      NEW.merchant_id,
      NEW.currency
    ) IS DISTINCT FROM (
      OLD.id,
      OLD.checkout_session_id,
      OLD.merchant_id,
      OLD.currency
    ) THEN
      RAISE EXCEPTION 'Checkout line identity and scope are immutable'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  session_key := CASE
    WHEN TG_OP = 'DELETE' THEN OLD.checkout_session_id
    ELSE NEW.checkout_session_id
  END;

  SELECT *
  INTO quote
  FROM public.checkout_sessions
  WHERE id = session_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Checkout quote does not exist'
      USING ERRCODE = '23503';
  END IF;

  IF quote.quote_xid IS DISTINCT FROM pg_current_xact_id()
    OR quote.status <> 'open'
    OR quote.payment_id IS NOT NULL THEN
    RAISE EXCEPTION
      'Checkout lines can only change while creating their quote'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  -- Existing repository inserts omit these derived scope fields.
  IF TG_OP = 'INSERT' THEN
    NEW.merchant_id := COALESCE(
      NEW.merchant_id,
      quote.merchant_id
    );

    NEW.currency := COALESCE(
      NEW.currency,
      quote.currency
    );
  END IF;

  IF (
    NEW.merchant_id,
    NEW.currency
  ) IS DISTINCT FROM (
    quote.merchant_id,
    quote.currency
  ) THEN
    RAISE EXCEPTION 'Checkout line scope must match its quote'
      USING ERRCODE = '23503';
  END IF;

  IF quote.tax_calculation = 'manual' THEN
    IF NEW.discount_minor <> 0
      OR NEW.tax_rate_override
      OR NEW.tax_rate_id IS NOT NULL THEN
      RAISE EXCEPTION
        'Manual checkout lines cannot contain calculated tax selections or discounts'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF NOT NEW.tax_rate_override
    AND NEW.tax_rate_id IS NOT NULL THEN
    RAISE EXCEPTION
      'Inherited checkout taxation cannot specify an override rate'
      USING ERRCODE = '23514';
  END IF;

  selected_rate_id := CASE
    WHEN NEW.tax_rate_override THEN NEW.tax_rate_id
    ELSE quote.default_tax_rate_id
  END;

  IF selected_rate_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF quote.issuer_vat_status IS DISTINCT FROM 'registered' THEN
    RAISE EXCEPTION
      'Only VAT-registered issuers can select checkout tax rates'
      USING ERRCODE = '23514';
  END IF;

  PERFORM 1
  FROM public.tax_rates AS rate
  WHERE rate.id = selected_rate_id
    AND rate.merchant_id = quote.merchant_id
    AND rate.active
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Checkout line tax rate must be active and belong to its merchant'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: checkout_quotes_check_totals(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.checkout_quotes_check_totals() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  session_key UUID;
  quote public.checkout_sessions%ROWTYPE;

  item_total NUMERIC;
  item_discount NUMERIC;
  item_count BIGINT;
  max_quantity INTEGER;

  tax_total NUMERIC;
  inclusive_tax_total NUMERIC;
  tax_count BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'checkout_sessions' THEN
    session_key := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    session_key := OLD.checkout_session_id;
  ELSE
    session_key := NEW.checkout_session_id;
  END IF;

  SELECT *
  INTO quote
  FROM public.checkout_sessions
  WHERE id = session_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Historical quotes retain their original contents and charges.
  IF quote.quote_xid IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT
    COALESCE(SUM(line_amount_minor), 0),
    COALESCE(SUM(discount_minor), 0),
    COUNT(*),
    COALESCE(MAX(quantity), 0)
  INTO item_total, item_discount, item_count, max_quantity
  FROM public.checkout_line_items
  WHERE checkout_session_id = session_key;

  IF item_count > 100 OR max_quantity > 10000 THEN
    RAISE EXCEPTION 'Checkout lines exceed supported limits'
      USING ERRCODE = '23514';
  END IF;

  IF quote.tax_calculation = 'rates' AND item_count = 0 THEN
    RAISE EXCEPTION 'Calculated checkout quotes require line items'
      USING ERRCODE = '23514';
  END IF;

  -- Manual amount-only checkout remains supported.
  IF item_count > 0 AND item_total <> quote.subtotal_minor THEN
    RAISE EXCEPTION 'Checkout subtotal must equal its line amounts'
      USING ERRCODE = '23514';
  END IF;

  SELECT
    COALESCE(SUM(amount_minor), 0),
    COALESCE(SUM(amount_minor) FILTER (WHERE inclusive), 0),
    COUNT(*)
  INTO tax_total, inclusive_tax_total, tax_count
  FROM public.checkout_line_item_taxes
  WHERE checkout_session_id = session_key;

  IF quote.tax_calculation = 'manual' THEN
    IF item_discount <> 0
      OR tax_count <> 0
      OR EXISTS (
        SELECT 1
        FROM public.checkout_line_items
        WHERE checkout_session_id = session_key
          AND (
            tax_rate_override
            OR tax_rate_id IS NOT NULL
          )
      ) THEN
      RAISE EXCEPTION
        'Manual checkout quotes cannot contain calculated line tax settings'
        USING ERRCODE = '23514';
    END IF;

    RETURN NULL;
  END IF;

  IF item_discount <> quote.discount_minor THEN
    RAISE EXCEPTION
      'Checkout discount must equal its line discount allocations'
      USING ERRCODE = '23514';
  END IF;

  IF tax_total <> quote.tax_minor
    OR inclusive_tax_total <> quote.inclusive_tax_minor THEN
    RAISE EXCEPTION
      'Checkout tax totals must equal their line snapshots'
      USING ERRCODE = '23514';
  END IF;

  IF quote.issuer_vat_status IS DISTINCT FROM 'registered' THEN
    IF tax_count <> 0
      OR quote.default_tax_rate_id IS NOT NULL
      OR EXISTS (
        SELECT 1
        FROM public.checkout_line_items
        WHERE checkout_session_id = session_key
          AND tax_rate_id IS NOT NULL
      ) THEN
      RAISE EXCEPTION
        'Only registered issuers can select checkout VAT rates'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    -- Check frozen values without consulting the current catalogue.
    IF EXISTS (
      SELECT 1
      FROM public.checkout_line_items AS item
      LEFT JOIN public.checkout_line_item_taxes AS tax
        ON tax.checkout_line_item_id = item.id
      WHERE item.checkout_session_id = session_key
        AND (
          tax.tax_rate_id IS DISTINCT FROM (
            CASE
              WHEN item.tax_rate_override THEN item.tax_rate_id
              ELSE quote.default_tax_rate_id
            END
          )
          OR (
            tax.checkout_line_item_id IS NOT NULL
            AND (
              tax.amount_minor IS DISTINCT FROM
                public.billing_tax_amount(
                  item.line_amount_minor - item.discount_minor,
                  tax.percentage,
                  tax.inclusive
                )
              OR tax.taxable_amount_minor IS DISTINCT FROM (
                CASE
                  WHEN tax.inclusive THEN
                    item.line_amount_minor
                      - item.discount_minor
                      - tax.amount_minor
                  ELSE
                    item.line_amount_minor - item.discount_minor
                END
              )
            )
          )
        )
    ) THEN
      RAISE EXCEPTION
        'Checkout tax snapshots must match their line selections and amounts'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NULL;
END;
$$;


--
-- Name: checkout_sessions_check_invoice_payment(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.checkout_sessions_check_invoice_payment() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.invoice_id IS NOT NULL AND NEW.payment_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.payments
      WHERE id = NEW.payment_id
        AND invoice_id = NEW.invoice_id
        AND customer_id = NEW.customer_id
    ) THEN
    RAISE EXCEPTION 'Checkout payment must have the same invoice origin'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: checkout_sessions_guard_quote(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.checkout_sessions_guard_quote() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  merchant_vat_status TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.id,
      NEW.merchant_id,
      NEW.currency,
      NEW.payment_link_id,
      NEW.invoice_id,
      NEW.amount_minor,
      NEW.subtotal_minor,
      NEW.discount_minor,
      NEW.tax_minor,
      NEW.inclusive_tax_minor,
      NEW.tax_calculation,
      NEW.default_tax_rate_id,
      NEW.issuer_vat_status,
      NEW.created_at,
      NEW.quote_xid
    ) IS DISTINCT FROM (
      OLD.id,
      OLD.merchant_id,
      OLD.currency,
      OLD.payment_link_id,
      OLD.invoice_id,
      OLD.amount_minor,
      OLD.subtotal_minor,
      OLD.discount_minor,
      OLD.tax_minor,
      OLD.inclusive_tax_minor,
      OLD.tax_calculation,
      OLD.default_tax_rate_id,
      OLD.issuer_vat_status,
      OLD.created_at,
      OLD.quote_xid
    ) THEN
      RAISE EXCEPTION 'Checkout quote contents are immutable'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.status <> 'open'
    OR NEW.payment_id IS NOT NULL
    OR NEW.completed_at IS NOT NULL THEN
    RAISE EXCEPTION 'Checkout quotes must start open without a payment'
      USING ERRCODE = '23514';
  END IF;

  -- Never trust a caller-supplied creation transaction.
  NEW.quote_xid := pg_current_xact_id();

  IF NEW.tax_calculation = 'manual' THEN
    -- Compatibility with existing manual checkout inserts.
    NEW.subtotal_minor := COALESCE(
      NEW.subtotal_minor,
      NEW.amount_minor
    );

    RETURN NEW;
  END IF;

  IF NEW.invoice_id IS NOT NULL THEN
    RAISE EXCEPTION
      'Invoice collection must use its payable amount without recalculating VAT'
      USING ERRCODE = '23514';
  END IF;

  SELECT merchant.vat_status
  INTO merchant_vat_status
  FROM public.merchants AS merchant
  WHERE merchant.id = NEW.merchant_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Checkout merchant does not exist'
      USING ERRCODE = '23503';
  END IF;

  IF merchant_vat_status = 'unknown'
    OR NEW.issuer_vat_status IS DISTINCT FROM merchant_vat_status THEN
    RAISE EXCEPTION
      'Checkout VAT snapshot must match the configured merchant VAT status'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.default_tax_rate_id IS NOT NULL THEN
    PERFORM 1
    FROM public.tax_rates AS rate
    WHERE rate.id = NEW.default_tax_rate_id
      AND rate.merchant_id = NEW.merchant_id
      AND rate.active
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'Checkout default tax rate must be active and belong to its merchant'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: checkout_sessions_preserve_redirect(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.checkout_sessions_preserve_redirect() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.payment_id IS DISTINCT FROM OLD.payment_id AND NEW.payment_redirect_encrypted IS NOT NULL THEN
    RAISE EXCEPTION 'A new checkout payment must clear the previous redirect'
      USING ERRCODE = '23514';
  END IF;
  IF OLD.payment_redirect_encrypted IS NOT NULL
    AND NEW.payment_id IS NOT DISTINCT FROM OLD.payment_id
    AND NEW.payment_redirect_encrypted IS DISTINCT FROM OLD.payment_redirect_encrypted THEN
    RAISE EXCEPTION 'A recorded checkout payment redirect is immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: checkout_sessions_preserve_wallet(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.checkout_sessions_preserve_wallet() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF OLD.wallet_id IS NOT NULL
     AND NEW.wallet_id IS DISTINCT FROM OLD.wallet_id THEN
    RAISE EXCEPTION 'Checkout wallet binding is immutable'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: claim_next_chat_run(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.claim_next_chat_run() RETURNS TABLE(chat_run_id uuid, merchant_id uuid, lease_token uuid)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
  WITH candidate AS (
    SELECT run.id
    FROM public.chat_runs AS run
    WHERE run.attempts < 3
      AND run.created_at >= statement_timestamp() - interval '1 day'
      AND (
        (run.status = 'queued' AND run.next_attempt_at <= statement_timestamp())
        OR
        (run.status = 'running' AND run.lease_expires_at <= statement_timestamp())
      )
    ORDER BY run.created_at, run.id
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.chat_runs AS run
  SET status = 'running',
      attempts = run.attempts + 1,
      started_at = statement_timestamp(),
      updated_at = statement_timestamp(),
      lease_token = gen_random_uuid(),
      lease_expires_at = statement_timestamp() + interval '5 minutes'
  FROM candidate
  WHERE run.id = candidate.id
  RETURNING run.id, run.merchant_id, run.lease_token;
$$;


--
-- Name: customers_preserve_identity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.customers_preserve_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (NEW.id, NEW.merchant_id, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.merchant_id, OLD.created_at) THEN
    RAISE EXCEPTION 'Customer identity and scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.anonymized_at IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'Anonymized customer records are immutable'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: earmark_events_reject_mutation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.earmark_events_reject_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Earmark history is append-only'
    USING ERRCODE = '23514';
END;
$$;


--
-- Name: earmarks_guard_pot_conversion(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.earmarks_guard_pot_conversion() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(
    NEW.name,
    NEW.amount_minor,
    NEW.target_amount_minor,
    NEW.archived_at
  ) IS NOT DISTINCT FROM ROW(
    OLD.name,
    OLD.amount_minor,
    OLD.target_amount_minor,
    OLD.archived_at
  ) THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.pot_transfers
    WHERE source_earmark_id = OLD.id
      AND status IN ('pending', 'processing')
  ) THEN
    RAISE EXCEPTION 'Earmark has an unfinished pot conversion'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: earmarks_preserve_identity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.earmarks_preserve_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.archived_at IS NOT NULL THEN
      RAISE EXCEPTION 'New earmarks must be active'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id,
    NEW.merchant_id,
    NEW.wallet_id,
    NEW.currency,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id,
    OLD.merchant_id,
    OLD.wallet_id,
    OLD.currency,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Earmark identity, ownership and wallet are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.archived_at IS NOT NULL THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Archived earmarks are immutable'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    statement_timestamp()
  );

  IF NEW.archived_at IS NOT NULL THEN
    NEW.archived_at := NEW.updated_at;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: earmarks_reject_delete(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.earmarks_reject_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Earmarks must be archived instead of deleted'
    USING ERRCODE = '23514';
END;
$$;


--
-- Name: events_relayed_at_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.events_relayed_at_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF OLD.relayed_at IS NOT NULL AND NEW.relayed_at IS DISTINCT FROM OLD.relayed_at THEN
    RAISE EXCEPTION 'events.relayed_at cannot change once set'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: invoice_item_taxes_require_draft(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invoice_item_taxes_require_draft() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  invoice_key UUID;
  bill public.invoices%ROWTYPE;
  item public.invoice_items%ROWTYPE;
  rate public.tax_rates%ROWTYPE;

  expected_rate_id UUID;
  discounted_amount BIGINT;
  expected_tax BIGINT;
  expected_base BIGINT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.invoice_item_id,
      NEW.invoice_id,
      NEW.merchant_id,
      NEW.currency,
      NEW.created_at
    ) IS DISTINCT FROM (
      OLD.invoice_item_id,
      OLD.invoice_id,
      OLD.merchant_id,
      OLD.currency,
      OLD.created_at
    ) THEN
      RAISE EXCEPTION 'Invoice tax identity and scope are immutable'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  invoice_key := CASE
    WHEN TG_OP = 'DELETE' THEN OLD.invoice_id
    ELSE NEW.invoice_id
  END;

  SELECT *
  INTO bill
  FROM public.invoices
  WHERE id = invoice_key
  FOR UPDATE;

  IF NOT FOUND OR bill.status <> 'draft' THEN
    RAISE EXCEPTION 'Invoice tax changes require a draft invoice'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF (
    NEW.merchant_id,
    NEW.currency
  ) IS DISTINCT FROM (
    bill.merchant_id,
    bill.currency
  ) THEN
    RAISE EXCEPTION 'Invoice tax scope must match its invoice'
      USING ERRCODE = '23503';
  END IF;

  IF bill.tax_calculation <> 'rates'
    OR bill.issuer_vat_status IS DISTINCT FROM 'registered' THEN
    RAISE EXCEPTION
      'Tax snapshots require a registered issuer and rate-based calculation'
      USING ERRCODE = '23514';
  END IF;

  SELECT *
  INTO item
  FROM public.invoice_items
  WHERE id = NEW.invoice_item_id
    AND invoice_id = bill.id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice tax must reference an item on its invoice'
      USING ERRCODE = '23503';
  END IF;

  expected_rate_id := CASE
    WHEN item.tax_rate_override THEN item.tax_rate_id
    ELSE bill.default_tax_rate_id
  END;

  IF expected_rate_id IS NULL
    OR NEW.tax_rate_id IS DISTINCT FROM expected_rate_id THEN
    RAISE EXCEPTION 'Invoice tax must match the item tax selection'
      USING ERRCODE = '23514';
  END IF;

  SELECT *
  INTO rate
  FROM public.tax_rates
  WHERE id = expected_rate_id
    AND merchant_id = bill.merchant_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tax rate must belong to the invoice merchant'
      USING ERRCODE = '23503';
  END IF;

  IF NOT rate.active THEN
    RAISE EXCEPTION 'An archived rate cannot create or refresh a tax snapshot'
      USING ERRCODE = '23514';
  END IF;

  discounted_amount := item.line_amount_minor - item.discount_minor;

  expected_tax := public.billing_tax_amount(
    discounted_amount,
    rate.percentage,
    rate.inclusive
  );

  expected_base := CASE
    WHEN rate.inclusive THEN discounted_amount - expected_tax
    ELSE discounted_amount
  END;

  IF (
    NEW.taxable_amount_minor,
    NEW.amount_minor
  ) IS DISTINCT FROM (
    expected_base,
    expected_tax
  ) THEN
    RAISE EXCEPTION 'Invoice tax amounts must match the discounted line'
      USING ERRCODE = '23514';
  END IF;

  -- Snapshot catalogue values instead of trusting supplied labels or rates.
  NEW.display_name := rate.display_name;
  NEW.country := rate.country;
  NEW.percentage := rate.percentage;
  NEW.inclusive := rate.inclusive;

  RETURN NEW;
END;
$$;


--
-- Name: invoice_items_require_draft(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invoice_items_require_draft() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  invoice_key UUID;
  invoice_status TEXT;
  price_amount BIGINT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    invoice_key := OLD.invoice_id;
  ELSE
    invoice_key := NEW.invoice_id;
  END IF;

  IF TG_OP = 'UPDATE' AND (
    NEW.id, NEW.invoice_id, NEW.merchant_id,
    NEW.currency, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id, OLD.invoice_id, OLD.merchant_id,
    OLD.currency, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Invoice item identity is immutable'
      USING ERRCODE = '23514';
  END IF;

  SELECT status INTO invoice_status
  FROM public.invoices
  WHERE id = invoice_key
  FOR UPDATE;

  IF NOT FOUND OR invoice_status <> 'draft' THEN
    RAISE EXCEPTION 'Invoice items require a draft invoice'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  IF NEW.price_id IS NOT NULL THEN
    SELECT unit_amount_minor INTO price_amount
    FROM public.product_prices
    WHERE id = NEW.price_id;

    IF NOT FOUND OR price_amount IS DISTINCT FROM NEW.unit_amount_minor THEN
      RAISE EXCEPTION 'Invoice item must snapshot the referenced price amount'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: invoice_payments_require_capture(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invoice_payments_require_capture() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  bill public.invoices%ROWTYPE;
  receipt public.payments%ROWTYPE;
  existing public.invoice_payments%ROWTYPE;
BEGIN
  -- Repositories use the same lock order: invoice, then payment.
  SELECT * INTO bill
  FROM public.invoices
  WHERE id = NEW.invoice_id
  FOR UPDATE;

  IF NOT FOUND OR bill.issued_at IS NULL THEN
    RAISE EXCEPTION 'Payment receipts require an issued invoice'
      USING ERRCODE = '23514';
  END IF;

  -- Matching replays remain valid after the original payment is refunded.
  SELECT * INTO existing
  FROM public.invoice_payments
  WHERE payment_id = NEW.payment_id;

  IF FOUND THEN
    IF (
      existing.invoice_id, existing.merchant_id,
      existing.currency, existing.amount_minor
    ) IS DISTINCT FROM (
      NEW.invoice_id, NEW.merchant_id,
      NEW.currency, NEW.amount_minor
    ) THEN
      RAISE EXCEPTION 'Payment receipt conflicts with its original invoice'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  SELECT * INTO receipt
  FROM public.payments
  WHERE id = NEW.payment_id
  FOR UPDATE;

  IF NOT FOUND
    OR receipt.status::text <> 'succeeded'
    OR receipt.amount_refunded_minor <> 0
    OR receipt.request_hash IS NULL
    OR receipt.capture_transaction_id IS NULL
    OR receipt.succeeded_at IS NULL
    OR receipt.invoice_id IS DISTINCT FROM NEW.invoice_id
    OR receipt.amount_minor IS DISTINCT FROM NEW.amount_minor
    OR receipt.customer_id IS DISTINCT FROM bill.customer_id THEN
    RAISE EXCEPTION 'Invoice receipt requires a matching unrefunded managed capture'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: invoice_payments_settle_invoice(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invoice_payments_settle_invoice() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE public.invoices AS bill
  SET status = 'paid'
  WHERE bill.id = NEW.invoice_id
    AND bill.status IN ('open', 'uncollectible')
    AND bill.total_minor <= (
      SELECT COALESCE(SUM(amount_minor), 0)
      FROM public.invoice_payments
      WHERE invoice_id = bill.id
    );

  RETURN NULL;
END;
$$;


--
-- Name: invoices_check_totals(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invoices_check_totals() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  invoice_key UUID;
  bill public.invoices%ROWTYPE;

  item_total NUMERIC;
  item_discount NUMERIC;
  item_count BIGINT;

  tax_total NUMERIC;
  inclusive_tax_total NUMERIC;
  tax_count BIGINT;

  collected NUMERIC;
BEGIN
  IF TG_TABLE_NAME = 'invoices' THEN
    invoice_key := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    invoice_key := OLD.invoice_id;
  ELSE
    invoice_key := NEW.invoice_id;
  END IF;

  SELECT *
  INTO bill
  FROM public.invoices
  WHERE id = invoice_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT
    COALESCE(SUM(line_amount_minor), 0),
    COALESCE(SUM(discount_minor), 0),
    COUNT(*)
  INTO item_total, item_discount, item_count
  FROM public.invoice_items
  WHERE invoice_id = invoice_key;

  SELECT
    COALESCE(SUM(amount_minor), 0),
    COALESCE(SUM(amount_minor) FILTER (WHERE inclusive), 0),
    COUNT(*)
  INTO tax_total, inclusive_tax_total, tax_count
  FROM public.invoice_item_taxes
  WHERE invoice_id = invoice_key;

  SELECT COALESCE(SUM(amount_minor), 0)
  INTO collected
  FROM public.invoice_payments
  WHERE invoice_id = invoice_key;

  IF item_total <> bill.subtotal_minor THEN
    RAISE EXCEPTION 'Invoice subtotal must equal its line snapshots'
      USING ERRCODE = '23514';
  END IF;

  IF bill.issued_at IS NOT NULL AND item_count = 0 THEN
    RAISE EXCEPTION 'Issued invoices require at least one line'
      USING ERRCODE = '23514';
  END IF;

  IF bill.tax_calculation = 'manual' THEN
    -- Preserve legacy invoice-level discounts and manually supplied tax.
    IF item_discount <> 0
      OR tax_count <> 0
      OR EXISTS (
        SELECT 1
        FROM public.invoice_items
        WHERE invoice_id = invoice_key
          AND (
            tax_rate_override
            OR tax_rate_id IS NOT NULL
          )
      ) THEN
      RAISE EXCEPTION
        'Manual invoices cannot contain calculated line tax settings or allocations'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    IF item_discount <> bill.discount_minor THEN
      RAISE EXCEPTION
        'Invoice discount must equal its line discount allocations'
        USING ERRCODE = '23514';
    END IF;

    IF tax_total <> bill.tax_minor
      OR inclusive_tax_total <> bill.inclusive_tax_minor THEN
      RAISE EXCEPTION
        'Invoice tax totals must equal their line snapshots'
        USING ERRCODE = '23514';
    END IF;

    IF bill.issuer_vat_status IS DISTINCT FROM 'registered' THEN
      IF tax_count <> 0
        OR bill.default_tax_rate_id IS NOT NULL
        OR EXISTS (
          SELECT 1
          FROM public.invoice_items
          WHERE invoice_id = invoice_key
            AND tax_rate_id IS NOT NULL
        ) THEN
        RAISE EXCEPTION
          'Only registered issuers can select VAT rates or contain tax snapshots'
          USING ERRCODE = '23514';
      END IF;
    ELSE
      -- Validate frozen values without consulting current rate activity
      -- or mutable catalogue labels.
      IF EXISTS (
        SELECT 1
        FROM public.invoice_items AS item
        LEFT JOIN public.invoice_item_taxes AS tax
          ON tax.invoice_item_id = item.id
        WHERE item.invoice_id = invoice_key
          AND (
            tax.tax_rate_id IS DISTINCT FROM (
              CASE
                WHEN item.tax_rate_override THEN item.tax_rate_id
                ELSE bill.default_tax_rate_id
              END
            )
            OR (
              tax.invoice_item_id IS NOT NULL
              AND (
                tax.amount_minor IS DISTINCT FROM
                  public.billing_tax_amount(
                    item.line_amount_minor - item.discount_minor,
                    tax.percentage,
                    tax.inclusive
                  )
                OR tax.taxable_amount_minor IS DISTINCT FROM (
                  CASE
                    WHEN tax.inclusive THEN
                      item.line_amount_minor
                        - item.discount_minor
                        - tax.amount_minor
                    ELSE
                      item.line_amount_minor - item.discount_minor
                  END
                )
              )
            )
          )
      ) THEN
        RAISE EXCEPTION
          'Invoice tax snapshots must match their line selections and discounted amounts'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  IF bill.issued_at IS NULL AND collected <> 0 THEN
    RAISE EXCEPTION 'Unissued invoices cannot have receipts'
      USING ERRCODE = '23514';
  END IF;

  IF (bill.status = 'paid' AND collected < bill.total_minor)
    OR (
      bill.status IN ('open', 'uncollectible')
      AND collected >= bill.total_minor
    ) THEN
    RAISE EXCEPTION
      'Invoice payment status must match captured receipts'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$$;


--
-- Name: invoices_guard_collection_void(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invoices_guard_collection_void() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.status = 'void' AND OLD.status <> 'void' AND EXISTS (
    SELECT 1 FROM public.payments AS payment
    WHERE payment.invoice_id = OLD.id AND (
      payment.status::text IN ('created', 'pending') OR (
        payment.status::text IN ('succeeded', 'partially_refunded', 'refunded') AND NOT EXISTS (
          SELECT 1 FROM public.invoice_payments AS receipt WHERE receipt.payment_id = payment.id
        )
      )
    )
  ) THEN
    RAISE EXCEPTION 'Invoice cannot be voided while a payment may still succeed'
      USING ERRCODE = '23514', CONSTRAINT = 'billing_invoice_payment_in_progress';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: invoices_preserve_document(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invoices_preserve_document() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  merchant_vat_status TEXT;
  selected_rate RECORD;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' OR NEW.issued_at IS NOT NULL
      OR NEW.paid_at IS NOT NULL OR NEW.voided_at IS NOT NULL THEN
      RAISE EXCEPTION 'Invoices must start as drafts'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF (
    NEW.id, NEW.merchant_id, NEW.customer_id, NEW.currency, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id, OLD.merchant_id, OLD.customer_id, OLD.currency, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Invoice identity and customer scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status <> 'draft' AND (
    NEW.number, NEW.billing_details_encrypted,
    NEW.subtotal_minor, NEW.discount_minor, NEW.tax_minor,
    NEW.inclusive_tax_minor, NEW.tax_calculation,
    NEW.default_tax_rate_id, NEW.issuer_vat_status,
    NEW.period_start, NEW.period_end, NEW.due_at, NEW.issued_at
  ) IS DISTINCT FROM (
    OLD.number, OLD.billing_details_encrypted,
    OLD.subtotal_minor, OLD.discount_minor, OLD.tax_minor,
    OLD.inclusive_tax_minor, OLD.tax_calculation,
    OLD.default_tax_rate_id, OLD.issuer_vat_status,
    OLD.period_start, OLD.period_end, OLD.due_at, OLD.issued_at
  ) THEN
    RAISE EXCEPTION 'Issued invoice contents are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.tax_calculation = 'rates'
    AND NEW.tax_calculation <> 'rates' THEN
    RAISE EXCEPTION
      'Rate-based invoices cannot revert to manual tax calculation'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'draft' AND NEW.status IN ('open', 'paid', 'void'))
      OR
      (OLD.status = 'open' AND NEW.status IN ('paid', 'void', 'uncollectible'))
      OR
      (OLD.status = 'uncollectible' AND NEW.status IN ('paid', 'void'))
    ) THEN
      RAISE EXCEPTION 'Invalid invoice status transition'
        USING ERRCODE = '23514';
    END IF;

    IF OLD.status = 'draft' AND NEW.status IN ('open', 'paid') THEN
      IF NEW.tax_calculation = 'rates' THEN
        SELECT merchant.vat_status
        INTO merchant_vat_status
        FROM public.merchants AS merchant
        WHERE merchant.id = NEW.merchant_id
        FOR SHARE;

        IF NOT FOUND
          OR merchant_vat_status = 'unknown'
          OR NEW.issuer_vat_status
             IS DISTINCT FROM merchant_vat_status THEN
          RAISE EXCEPTION
            'Invoice VAT snapshot must match the configured merchant VAT status'
            USING ERRCODE = '23514';
        END IF;

        IF NEW.issuer_vat_status <> 'registered' AND (
          NEW.default_tax_rate_id IS NOT NULL
          OR NEW.tax_minor <> 0
          OR NEW.inclusive_tax_minor <> 0
        ) THEN
          RAISE EXCEPTION
            'Exempt and out-of-scope issuers cannot charge VAT'
            USING ERRCODE = '23514';
        END IF;

        -- Lock selected rates in a consistent order until commit.
        FOR selected_rate IN
          SELECT rate.id, rate.active
          FROM public.tax_rates AS rate
          WHERE rate.merchant_id = NEW.merchant_id
            AND (
              rate.id = NEW.default_tax_rate_id
              OR EXISTS (
                SELECT 1
                FROM public.invoice_items AS item
                WHERE item.invoice_id = NEW.id
                  AND item.tax_rate_override
                  AND item.tax_rate_id = rate.id
              )
            )
          ORDER BY rate.id
          FOR SHARE OF rate
        LOOP
          IF NOT selected_rate.active THEN
            RAISE EXCEPTION
              'Invoice tax selections must be active when issued'
              USING ERRCODE = '23514';
          END IF;
        END LOOP;
      END IF;

      NEW.issued_at := clock_timestamp();

      -- Generated columns are not available in BEFORE triggers.
      IF (
        NEW.subtotal_minor - NEW.discount_minor
          + (NEW.tax_minor - NEW.inclusive_tax_minor)
      ) = 0 THEN
        NEW.status := 'paid';
      END IF;
    END IF;

    IF NEW.status = 'paid' THEN
      NEW.paid_at := clock_timestamp();
    END IF;

    IF NEW.status = 'void' THEN
      IF EXISTS (
        SELECT 1
        FROM public.invoice_payments
        WHERE invoice_id = OLD.id
      ) THEN
        RAISE EXCEPTION 'An invoice with receipts cannot be voided'
          USING ERRCODE = '23514';
      END IF;

      IF OLD.status = 'draft' THEN
        NEW.issued_at := NULL;
      END IF;

      NEW.voided_at := clock_timestamp();
    END IF;
  ELSIF (
    NEW.issued_at,
    NEW.paid_at,
    NEW.voided_at
  ) IS DISTINCT FROM (
    OLD.issued_at,
    OLD.paid_at,
    OLD.voided_at
  ) THEN
    RAISE EXCEPTION 'Invoice timestamps are managed by the database'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    clock_timestamp()
  );

  RETURN NEW;
END;
$$;


--
-- Name: invoices_preserve_subscription_source(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invoices_preserve_subscription_source() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  subscription public.subscriptions%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.subscription_id,
      NEW.subscription_price_id,
      NEW.subscription_quantity
    ) IS DISTINCT FROM (
      OLD.subscription_id,
      OLD.subscription_price_id,
      OLD.subscription_quantity
    ) OR (
      OLD.subscription_id IS NOT NULL AND
      (NEW.period_start, NEW.period_end)
        IS DISTINCT FROM
      (OLD.period_start, OLD.period_end)
    ) THEN
      RAISE EXCEPTION 'Invoice subscription source and period are immutable'
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.subscription_id IS NOT NULL THEN
    SELECT * INTO subscription
    FROM public.subscriptions
    WHERE id = NEW.subscription_id
    FOR SHARE;

    IF NOT FOUND
      OR subscription.status IN ('paused', 'canceled')
      OR (NEW.period_start, NEW.period_end)
        IS DISTINCT FROM
        (subscription.current_period_start, subscription.current_period_end) THEN
      RAISE EXCEPTION 'Subscription invoice must match its current billable period'
        USING ERRCODE = '23514';
    END IF;

    NEW.subscription_price_id := subscription.price_id;
    NEW.subscription_quantity := subscription.quantity;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: kyb_decisions_reject_mutation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.kyb_decisions_reject_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'KYB decisions are append-only'
    USING ERRCODE = '23514';
END;
$$;


--
-- Name: ledger_apply_entry(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ledger_apply_entry() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    account          public.ledger_accounts%ROWTYPE;
    delta            BIGINT;
    new_balance      BIGINT;
BEGIN
    -- Serialize postings to the same transaction without conflicting with
    -- the KEY SHARE lock acquired by the entry's foreign key.
    PERFORM 1
    FROM public.ledger_transactions
    WHERE id = NEW.transaction_id
    FOR NO KEY UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ledger transaction does not exist'
            USING ERRCODE = '23503';
    END IF;

    SELECT * INTO account
    FROM public.ledger_accounts
    WHERE id = NEW.account_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ledger account does not exist'
            USING ERRCODE = '23503';
    END IF;

    IF NEW.currency <> account.currency THEN
        RAISE EXCEPTION 'Ledger entry and account currencies must match'
            USING ERRCODE = '23514';
    END IF;

    delta := CASE
        WHEN account.normal_balance::text = NEW.direction::text THEN NEW.amount_minor
        ELSE -NEW.amount_minor
    END;

    INSERT INTO public.account_balances (account_id, balance_minor, updated_at)
    VALUES (NEW.account_id, delta, now())
    ON CONFLICT (account_id) DO UPDATE
        SET balance_minor = account_balances.balance_minor + EXCLUDED.balance_minor,
            updated_at = now()
    RETURNING balance_minor INTO new_balance;

    IF new_balance < 0 AND NOT account.allow_negative THEN
        RAISE EXCEPTION 'Ledger entry would cause insufficient balance'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END $$;


--
-- Name: ledger_check_balanced(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ledger_check_balanced() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    target_transaction_id UUID;
    entry_count           BIGINT;
BEGIN
    IF TG_TABLE_NAME = 'ledger_transactions' THEN
        target_transaction_id := NEW.id;
    ELSE
        target_transaction_id := NEW.transaction_id;
    END IF;

    SELECT COUNT(*) INTO entry_count
    FROM public.ledger_entries
    WHERE transaction_id = target_transaction_id;

    IF entry_count < 2 THEN
        RAISE EXCEPTION 'Ledger transactions require at least two entries'
            USING ERRCODE = '23514';
    END IF;

    -- SUM(bigint) returns numeric, avoiding overflow of the aggregate.
    IF EXISTS (
        SELECT 1
        FROM public.ledger_entries
        WHERE transaction_id = target_transaction_id
        GROUP BY currency
        HAVING SUM(CASE WHEN direction = 'debit' THEN amount_minor ELSE -amount_minor END) <> 0
    ) THEN
        RAISE EXCEPTION 'Ledger transactions must balance per currency'
            USING ERRCODE = '23514';
    END IF;

    RETURN NULL;
END $$;


--
-- Name: ledger_check_payment_provider_context(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ledger_check_payment_provider_context() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    journal public.ledger_transactions%ROWTYPE;
    payment_provider SMALLINT;
    payment_provider_count BIGINT;
BEGIN
    SELECT * INTO journal FROM public.ledger_transactions WHERE id = NEW.transaction_id;
    IF EXISTS (
        SELECT 1 FROM public.ledger_entries e
        JOIN public.ledger_accounts a ON a.id = e.account_id
        WHERE e.transaction_id = journal.id AND a.type IN ('safeguarding_asset', 'payment_provider_receivable') AND a.payment_provider_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Pooled payment_provider asset accounts are historical; new postings require payment_provider accounts'
            USING ERRCODE = '23514';
    END IF;
    SELECT MIN(a.payment_provider_id), COUNT(DISTINCT a.payment_provider_id) INTO payment_provider, payment_provider_count
    FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id = e.account_id
    WHERE e.transaction_id = journal.id AND a.payment_provider_id IS NOT NULL;
    IF payment_provider_count = 0 THEN RETURN NULL; END IF;
    IF payment_provider_count <> 1 OR journal.merchant_id IS NULL THEN
        RAISE EXCEPTION 'Safeguarding journal requires one payment_provider and an owning merchant'
            USING ERRCODE = '23514';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.ledger_entries e
        JOIN public.ledger_accounts a ON a.id = e.account_id
        JOIN public.wallets w ON w.id = a.wallet_id
        WHERE e.transaction_id = journal.id AND w.payment_provider_id IS DISTINCT FROM payment_provider
    ) THEN
        RAISE EXCEPTION 'Safeguarding payment_provider does not match the journal wallet'
            USING ERRCODE = '23514';
    END IF;
    IF (journal.payment_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.payments WHERE id = journal.payment_id AND payment_provider_id IS DISTINCT FROM payment_provider
    )) OR (journal.payout_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.payouts WHERE id = journal.payout_id AND payment_provider_id IS DISTINCT FROM payment_provider
    )) OR (journal.refund_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.refunds r JOIN public.payments p ON p.id = r.payment_id
        WHERE r.id = journal.refund_id AND p.payment_provider_id IS DISTINCT FROM payment_provider
    )) THEN
        RAISE EXCEPTION 'Safeguarding payment_provider does not match the journal business reference'
            USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $$;


--
-- Name: ledger_check_reversal(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ledger_check_reversal() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    target_id UUID;
    reversal RECORD;
BEGIN
    IF TG_TABLE_NAME = 'ledger_transactions' THEN
        target_id := NEW.id;
    ELSE
        target_id := NEW.transaction_id;
    END IF;

    -- Also validate a target's reversal when entries are appended to the target
    -- within its creating transaction, including SET CONSTRAINTS IMMEDIATE.
    FOR reversal IN
        SELECT id, reversal_of FROM public.ledger_transactions
        WHERE (id = target_id AND reversal_of IS NOT NULL) OR reversal_of = target_id
    LOOP
        IF EXISTS (
            WITH expected AS (
                SELECT account_id, currency,
                    (CASE WHEN direction = 'debit' THEN 'credit' ELSE 'debit' END)::public.entry_direction AS direction,
                    amount_minor, COUNT(*) AS copies
                FROM public.ledger_entries WHERE transaction_id = reversal.reversal_of
                GROUP BY 1, 2, 3, 4
            ), actual AS (
                SELECT account_id, currency, direction, amount_minor, COUNT(*) AS copies
                FROM public.ledger_entries WHERE transaction_id = reversal.id
                GROUP BY 1, 2, 3, 4
            )
            SELECT 1 FROM expected FULL JOIN actual
                USING (account_id, currency, direction, amount_minor)
            WHERE expected.copies IS DISTINCT FROM actual.copies
        ) THEN
            RAISE EXCEPTION 'Ledger reversal must exactly invert the original entries'
                USING ERRCODE = '23514';
        END IF;
    END LOOP;
    RETURN NULL;
END $$;


--
-- Name: ledger_entries_immutable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ledger_entries_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    RAISE EXCEPTION 'ledger_entries are append-only (use a reversing transaction)';
END $$;


--
-- Name: ledger_guard_entry_posting(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ledger_guard_entry_posting() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    posting public.ledger_transactions%ROWTYPE;
    account_wallet UUID;
    wallet_merchant UUID;
BEGIN
    SELECT * INTO posting FROM public.ledger_transactions
    WHERE id = NEW.transaction_id FOR KEY SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ledger transaction does not exist' USING ERRCODE = '23503';
    END IF;
    IF posting.posting_xid IS DISTINCT FROM pg_current_xact_id() THEN
        RAISE EXCEPTION 'Ledger posting is sealed; create a new transaction'
            USING ERRCODE = '23514';
    END IF;

    SELECT wallet_id INTO account_wallet FROM public.ledger_accounts WHERE id = NEW.account_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ledger account does not exist' USING ERRCODE = '23503';
    END IF;
    IF account_wallet IS NOT NULL THEN
        SELECT merchant_id INTO wallet_merchant FROM public.wallets WHERE id = account_wallet;
        IF posting.merchant_id IS DISTINCT FROM wallet_merchant THEN
            RAISE EXCEPTION 'Ledger entry account belongs to another merchant'
                USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END $$;


--
-- Name: ledger_prepare_posting(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ledger_prepare_posting() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    original public.ledger_transactions%ROWTYPE;
BEGIN
    IF NEW.request_hash IS NULL THEN
        RAISE EXCEPTION 'New ledger postings require a request fingerprint'
            USING ERRCODE = '23514';
    END IF;

    NEW.posting_xid := pg_current_xact_id();
    NEW.posted_at := clock_timestamp();

    IF NEW.payment_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.payments
        WHERE id = NEW.payment_id AND merchant_id = NEW.merchant_id
    ) THEN
        RAISE EXCEPTION 'Ledger payment reference does not match the posting context'
            USING ERRCODE = '23514';
    END IF;
    IF NEW.payout_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.payouts
        WHERE id = NEW.payout_id AND merchant_id = NEW.merchant_id
    ) THEN
        RAISE EXCEPTION 'Ledger payout reference does not match the posting context'
            USING ERRCODE = '23514';
    END IF;
    IF NEW.refund_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.refunds AS r
        JOIN public.payments AS p ON p.id = r.payment_id
        WHERE r.id = NEW.refund_id AND p.merchant_id = NEW.merchant_id
          AND (NEW.payment_id IS NULL OR NEW.payment_id = r.payment_id)
    ) THEN
        RAISE EXCEPTION 'Ledger refund reference does not match the posting context'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.reversal_of IS NOT NULL THEN
        SELECT * INTO original FROM public.ledger_transactions
        WHERE id = NEW.reversal_of FOR NO KEY UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Original ledger transaction does not exist'
                USING ERRCODE = '23503';
        END IF;
        IF NEW.merchant_id IS DISTINCT FROM original.merchant_id THEN
            RAISE EXCEPTION 'Ledger reversal must match the original posting context'
                USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END $$;


--
-- Name: ledger_reject_mutation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ledger_reject_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    RAISE EXCEPTION 'Ledger records are immutable; use a reversing transaction'
        USING ERRCODE = '23514';
END $$;


--
-- Name: ledger_require_safeguard_payment_provider(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ledger_require_safeguard_payment_provider() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.type IN ('safeguarding_asset', 'payment_provider_receivable') AND NEW.payment_provider_id IS NULL THEN
        RAISE EXCEPTION 'New payment_provider asset accounts require an explicit payment_provider'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;


--
-- Name: main_account_openings_guard_lifecycle(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.main_account_openings_guard_lifecycle() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  application public.account_applications%ROWTYPE;
  wallet public.wallets%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.limit_profile_id IS NULL THEN
      RAISE EXCEPTION 'Main account openings require a configured limit profile'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.status <> 'opening'
      OR NEW.wallet_id IS NOT NULL
      OR NEW.provider_account_reference IS NOT NULL
      OR NEW.rib_last4 IS NOT NULL
      OR NEW.opening_started_at IS NOT NULL
      OR NEW.activated_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New Main account openings must start as unsent openings'
        USING ERRCODE = '23514';
    END IF;

    -- Only a partner-approved application can initiate an opening.
    SELECT * INTO application
    FROM public.account_applications
    WHERE id = NEW.application_id
      AND merchant_id = NEW.merchant_id
    FOR SHARE;

    IF NOT FOUND OR application.status <> 'approved' THEN
      RAISE EXCEPTION 'Main account openings require an approved application'
        USING ERRCODE = '23514';
    END IF;

    NEW.created_at := statement_timestamp();
    NEW.updated_at := NEW.created_at;
    RETURN NEW;
  END IF;

  -- Backfill an existing account without changing its lifecycle or timestamps.
  IF OLD.limit_profile_id IS NULL
    AND NEW.limit_profile_id IS NOT NULL
    AND (to_jsonb(NEW) - 'limit_profile_id')
      IS NOT DISTINCT FROM (to_jsonb(OLD) - 'limit_profile_id')
  THEN
    RETURN NEW;
  END IF;

  IF NEW.limit_profile_id IS DISTINCT FROM OLD.limit_profile_id THEN
    RAISE EXCEPTION 'Main account limit profile is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF ROW(
    NEW.id, NEW.merchant_id, NEW.application_id, NEW.payment_provider_id,
    NEW.currency, NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id, OLD.merchant_id, OLD.application_id, OLD.payment_provider_id,
    OLD.currency, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Main account identity is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status IN ('active', 'failed') THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Completed Main account openings are immutable'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
    AND NEW.status NOT IN ('active', 'failed')
  THEN
    RAISE EXCEPTION 'Invalid Main account status transition'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, statement_timestamp());

  IF NEW.opening_started_at IS DISTINCT FROM OLD.opening_started_at THEN
    IF OLD.opening_started_at IS NOT NULL
      OR NEW.opening_started_at IS NULL
      OR NEW.status <> 'opening'
    THEN
      RAISE EXCEPTION 'Main account opening can only be claimed once'
        USING ERRCODE = '23514';
    END IF;
    NEW.opening_started_at := NEW.updated_at;
  END IF;

  IF OLD.provider_account_reference IS NOT NULL
    AND NEW.provider_account_reference IS DISTINCT FROM OLD.provider_account_reference
  THEN
    RAISE EXCEPTION 'Main account provider reference is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.provider_account_reference IS NOT NULL
    AND OLD.opening_started_at IS NULL
  THEN
    RAISE EXCEPTION 'Main account provider results require a prior opening claim'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'active' THEN
    IF OLD.opening_started_at IS NULL THEN
      RAISE EXCEPTION 'Main account activation requires a recorded provider outcome'
        USING ERRCODE = '23514';
    END IF;

    SELECT * INTO wallet
    FROM public.wallets
    WHERE id = NEW.wallet_id
      AND merchant_id = NEW.merchant_id
    FOR SHARE;

    IF NOT FOUND OR wallet.status <> 'active' THEN
      RAISE EXCEPTION 'An active Main account requires an active wallet'
        USING ERRCODE = '23514';
    END IF;

    NEW.activated_at := NEW.updated_at;
  ELSIF NEW.activated_at IS DISTINCT FROM OLD.activated_at THEN
    RAISE EXCEPTION 'Main account activation time requires activation'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: merchant_tax_settings_validate(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.merchant_tax_settings_validate() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  rate_active BOOLEAN;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.merchant_id,
      NEW.created_at
    ) IS DISTINCT FROM (
      OLD.merchant_id,
      OLD.created_at
    ) THEN
      RAISE EXCEPTION
        'Merchant tax settings identity and scope are immutable'
        USING ERRCODE = '23514';
    END IF;

    NEW.updated_at := GREATEST(
      OLD.updated_at,
      statement_timestamp()
    );

    IF NEW.default_tax_rate_id
       IS NOT DISTINCT FROM OLD.default_tax_rate_id THEN
      RETURN NEW;
    END IF;
  END IF;

  IF NEW.default_tax_rate_id IS NOT NULL THEN
    SELECT rate.active
    INTO rate_active
    FROM public.tax_rates AS rate
    WHERE rate.id = NEW.default_tax_rate_id
      AND rate.merchant_id = NEW.merchant_id
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'Default tax rate must belong to the same merchant'
        USING ERRCODE = '23503';
    END IF;

    IF NOT rate_active THEN
      RAISE EXCEPTION
        'An archived tax rate cannot be assigned as the default'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: notify_invoice_payment_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.notify_invoice_payment_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'resource_changes',
    pg_catalog.json_build_object(
      'version', 1,
      'resource', 'invoice',
      'merchantId', NEW.merchant_id,
      'resourceId', NEW.invoice_id
    )::text
  );

  RETURN NULL;
END;
$$;


--
-- Name: FUNCTION notify_invoice_payment_change(); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.notify_invoice_payment_change() IS 'ID-only invoice wakeups for committed capture receipts. Consumers must authorize and reload current invoice and balance.';


--
-- Name: notify_payout_return_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.notify_payout_return_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'resource_changes',
    pg_catalog.json_build_object(
      'version', 1,
      'resource', 'payout',
      'merchantId', NEW.merchant_id,
      'resourceId', NEW.payout_id
    )::text
  );

  RETURN NULL;
END;
$$;


--
-- Name: FUNCTION notify_payout_return_change(); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.notify_payout_return_change() IS 'Commit-bound, ID-only payout wakeups after a bank return. Consumers must reauthorize and reload current state.';


--
-- Name: notify_resource_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.notify_resource_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'resource_changes',
    pg_catalog.json_build_object(
      'version', 1,
      'resource', TG_ARGV[0],
      'merchantId', NEW.merchant_id,
      'resourceId', NEW.id
    )::text
  );

  RETURN NULL;
END;
$$;


--
-- Name: FUNCTION notify_resource_change(); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.notify_resource_change() IS 'ID-only, transaction-bound wakeups. Consumers must reread and authorize current state; notifications are not durable events.';


--
-- Name: notify_transaction_feed_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.notify_transaction_feed_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE
  target_merchant_id UUID;
BEGIN
  IF TG_TABLE_NAME = 'refunds' THEN
    -- The recorded payment owns the refund's merchant.
    SELECT payment.merchant_id
      INTO target_merchant_id
    FROM public.payments AS payment
    WHERE payment.id = NEW.payment_id;
  ELSE
    target_merchant_id := NEW.merchant_id;
  END IF;

  IF target_merchant_id IS NULL THEN
    RETURN NULL;
  END IF;

  PERFORM pg_catalog.pg_notify(
    'resource_changes',
    pg_catalog.json_build_object(
      'version', 1,
      'resource', 'transaction_feed',
      'merchantId', target_merchant_id,
      'resourceId', target_merchant_id
    )::text
  );

  RETURN NULL;
END;
$$;


--
-- Name: FUNCTION notify_transaction_feed_change(); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.notify_transaction_feed_change() IS 'Commit-bound, ID-only transaction-feed wakeups. Consumers must reauthorize access and reload current state.';


--
-- Name: notify_verification_case_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.notify_verification_case_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'resource_changes',
    pg_catalog.json_build_object(
      'version', 1,
      'resource', 'verification_case',
      'merchantId', NEW.merchant_id,
      'providerEnvironment', NEW.provider_environment,
      'resourceId', NEW.id
    )::text
  );

  RETURN NULL;
END;
$$;


--
-- Name: FUNCTION notify_verification_case_change(); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.notify_verification_case_change() IS 'ID-only, transaction-bound verification wakeups. Consumers must authorize and reload current state.';


--
-- Name: payment_capacity_error(uuid, uuid, bigint, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.payment_capacity_error(wallet_key uuid, excluded_payment uuid, incoming bigint, include_admissions boolean) RETURNS text
    LANGUAGE plpgsql
    AS $$
DECLARE
  wallet public.wallets%ROWTYPE;
  limits public.wallet_tier_limits%ROWTYPE;

  core_account_count BIGINT;
  account_count BIGINT;
  valid_account_count BIGINT;

  balances NUMERIC;
  admissions NUMERIC;
  monthly NUMERIC;
  month_start TIMESTAMPTZ;
BEGIN
  SELECT * INTO wallet
  FROM public.wallets
  WHERE id = wallet_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 'account_configuration';
  END IF;

  SELECT * INTO limits
  FROM public.wallet_effective_limits(wallet.id);

  IF NOT FOUND
    OR limits.max_balance_minor <= 0
    OR limits.max_monthly_in_minor <= 0
    OR limits.max_single_txn_minor <= 0
  THEN
    RETURN 'limits_invalid';
  END IF;

  -- Count every wallet balance once, including pot accounts.
  -- Funds held for pot transfers are already in merchant_reserved.
  SELECT
    COUNT(*) FILTER (
      WHERE account.type IN (
        'merchant_pending',
        'merchant_available',
        'merchant_reserved'
      )
    ),
    COUNT(*),
    COUNT(*) FILTER (
      WHERE balance.account_id IS NOT NULL
        AND balance.balance_minor >= 0
        AND account.currency = wallet.currency
        AND account.normal_balance = 'credit'
        AND NOT account.allow_negative
        AND (
          account.type::text <> 'merchant_pot'
          OR pot.id IS NOT NULL
        )
    ),
    COALESCE(SUM(balance.balance_minor), 0)
  INTO
    core_account_count,
    account_count,
    valid_account_count,
    balances
  FROM public.ledger_accounts AS account
  LEFT JOIN public.account_balances AS balance
    ON balance.account_id = account.id
  LEFT JOIN public.pots AS pot
    ON pot.ledger_account_id = account.id
  WHERE account.wallet_id = wallet.id
    AND account.type::text IN (
      'merchant_pending',
      'merchant_available',
      'merchant_reserved',
      'merchant_pot'
    );

  IF core_account_count <> 3
    OR valid_account_count <> account_count
  THEN
    RETURN 'account_configuration';
  END IF;

  admissions := 0;

  IF include_admissions THEN
    SELECT COALESCE(SUM(amount_minor), 0)
    INTO admissions
    FROM public.payments
    WHERE wallet_id = wallet.id
      AND currency = wallet.currency
      AND status = 'pending'
      AND id IS DISTINCT FROM excluded_payment;
  END IF;

  month_start := date_trunc(
    'month',
    statement_timestamp() AT TIME ZONE 'UTC'
  ) AT TIME ZONE 'UTC';

  -- Monthly incoming volume comes from payments.
  SELECT COALESCE(SUM(amount_minor), 0)
  INTO monthly
  FROM public.payments
  WHERE wallet_id = wallet.id
    AND currency = wallet.currency
    AND succeeded_at IS NOT NULL
    AND confirmed_at >= month_start
    AND confirmed_at < (
      (month_start AT TIME ZONE 'UTC') + INTERVAL '1 month'
    ) AT TIME ZONE 'UTC';

  IF incoming > limits.max_single_txn_minor THEN
    RETURN 'single_transaction_limit';
  END IF;

  IF balances + admissions + incoming > limits.max_balance_minor THEN
    RETURN 'wallet_balance_limit';
  END IF;

  IF monthly + admissions + incoming > limits.max_monthly_in_minor THEN
    RETURN 'monthly_incoming_limit';
  END IF;

  RETURN NULL;
END;
$$;


--
-- Name: payment_reject_history_mutation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.payment_reject_history_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    RAISE EXCEPTION 'Payment history is append-only' USING ERRCODE = '23514';
END $$;


--
-- Name: payments_check_capture(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.payments_check_capture() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  payment_key UUID;
  payment_row public.payments%ROWTYPE;
  journal public.ledger_transactions%ROWTYPE;
  entry_count BIGINT;
  pending_count BIGINT;
  receivable_count BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'payments' THEN
    payment_key := NEW.id;
  ELSE
    IF TG_TABLE_NAME = 'ledger_entries' THEN
      SELECT *
      INTO journal
      FROM public.ledger_transactions
      WHERE id = NEW.transaction_id;
    ELSE
      journal := NEW;
    END IF;

    IF journal.type = 'payment_captured' AND (
      journal.payment_id IS NULL
      OR journal.payout_id IS NOT NULL
      OR journal.refund_id IS NOT NULL
      OR journal.reversal_of IS NOT NULL
    ) THEN
      RAISE EXCEPTION
        'Capture journal requires only its original payment reference'
        USING ERRCODE = '23514';
    END IF;

    -- Resolve reversals through their original journal first.
    -- Changing or omitting the reversal's payment reference must
    -- never bypass validation of the original capture.
    IF journal.reversal_of IS NOT NULL THEN
      SELECT original.payment_id
      INTO payment_key
      FROM public.ledger_transactions original
      WHERE original.id = journal.reversal_of;
    END IF;

    IF payment_key IS NULL THEN
      payment_key := journal.payment_id;
    END IF;
  END IF;

  IF payment_key IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT *
  INTO payment_row
  FROM public.payments
  WHERE id = payment_key
  FOR NO KEY UPDATE;

  IF NOT FOUND OR payment_row.request_hash IS NULL THEN
    RETURN NULL;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ledger_transactions t
    WHERE t.payment_id = payment_key
      AND t.type = 'payment_captured'
      AND t.id IS DISTINCT FROM payment_row.capture_transaction_id
  ) THEN
    RAISE EXCEPTION
      'Capture journal must link to its confirmed payment'
      USING ERRCODE = '23514';
  END IF;

  IF payment_row.status NOT IN (
    'succeeded',
    'partially_refunded',
    'refunded'
  ) THEN
    IF payment_row.capture_transaction_id IS NOT NULL THEN
      RAISE EXCEPTION
        'Uncaptured payment cannot reference a capture journal'
        USING ERRCODE = '23514';
    END IF;

    RETURN NULL;
  END IF;

  IF payment_row.capture_transaction_id IS NULL
    OR NOT EXISTS (
      SELECT 1
      FROM public.ledger_transactions t
      WHERE t.id = payment_row.capture_transaction_id
        AND t.payment_id = payment_key
        AND t.merchant_id = payment_row.merchant_id
        AND t.type = 'payment_captured'
        AND t.reversal_of IS NULL
        AND t.payout_id IS NULL
        AND t.refund_id IS NULL
    )
    OR EXISTS (
      SELECT 1
      FROM public.ledger_transactions t
      WHERE t.reversal_of = payment_row.capture_transaction_id
    )
  THEN
    RAISE EXCEPTION
      'Captured payment requires its immutable original capture journal'
      USING ERRCODE = '23514';
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (
      WHERE a.type = 'merchant_pending'
        AND a.wallet_id = payment_row.wallet_id
        AND a.currency = payment_row.currency
        AND a.normal_balance = 'credit'
        AND NOT a.allow_negative
        AND e.direction = 'credit'
        AND e.currency = payment_row.currency
        AND e.amount_minor = payment_row.amount_minor
    ),
    COUNT(*) FILTER (
      WHERE a.type = 'payment_provider_receivable'
        AND a.payment_provider_id = payment_row.payment_provider_id
        AND a.wallet_id IS NULL
        AND a.currency = payment_row.currency
        AND a.normal_balance = 'debit'
        AND NOT a.allow_negative
        AND e.direction = 'debit'
        AND e.currency = payment_row.currency
        AND e.amount_minor = payment_row.amount_minor
    )
  INTO entry_count, pending_count, receivable_count
  FROM public.ledger_entries e
  JOIN public.ledger_accounts a ON a.id = e.account_id
  WHERE e.transaction_id = payment_row.capture_transaction_id;

  IF entry_count <> 2
    OR pending_count <> 1
    OR receivable_count <> 1
  THEN
    RAISE EXCEPTION
      'Capture must debit the original provider receivable and credit the original wallet pending account for the full principal'
      USING ERRCODE = '23514';
  END IF;

  IF payment_row.status = 'succeeded' THEN
    PERFORM public.review_payment_capture(payment_key);
  END IF;

  RETURN NULL;
END;
$$;


--
-- Name: payments_check_history(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.payments_check_history() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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
$$;


--
-- Name: payments_preserve_request(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.payments_preserve_request() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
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
      OR NEW.provider_account_id IS NULL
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
      NEW.amount_minor,
      NEW.currency,
      NEW.order_ref,
      NEW.wallet_id,
      NEW.provider_account_id,
      NEW.idempotency_key,
      NEW.request_hash,
      NEW.created_at
    ) IS DISTINCT FROM ROW(
      OLD.id,
      OLD.merchant_id,
      OLD.payment_provider_id,
      OLD.payment_link_id,
      OLD.customer_id,
      OLD.amount_minor,
      OLD.currency,
      OLD.order_ref,
      OLD.wallet_id,
      OLD.provider_account_id,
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
$_$;


--
-- Name: payout_returns_check_journal(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.payout_returns_check_journal() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM public.payout_returns_validate_journal(NEW.payout_id);
  RETURN NULL;
END;
$$;


--
-- Name: payout_returns_guard_insert(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.payout_returns_guard_insert() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  payout public.payouts%ROWTYPE;
  source_pot public.pots%ROWTYPE;
  expected_pot_id UUID;
BEGIN
  -- Match the account workflows: merchant, wallet, source pot, then payout.
  PERFORM 1 FROM public.merchants
  WHERE id = NEW.merchant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payout return merchant is unavailable'
      USING ERRCODE = '23514';
  END IF;

  PERFORM 1 FROM public.wallets
  WHERE id = NEW.wallet_id
    AND merchant_id = NEW.merchant_id
    AND currency = NEW.currency
    AND payment_provider_id = NEW.payment_provider_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payout return wallet context is invalid'
      USING ERRCODE = '23514';
  END IF;

  -- Routing is immutable; preview it before taking the source-pot lock.
  SELECT * INTO payout
  FROM public.payouts
  WHERE id = NEW.payout_id
    AND merchant_id = NEW.merchant_id
    AND wallet_id = NEW.wallet_id
    AND payment_provider_id = NEW.payment_provider_id
    AND currency = NEW.currency;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payout return does not match its payout'
      USING ERRCODE = '23514';
  END IF;

  IF payout.source_pot_id IS NOT NULL THEN
    SELECT * INTO source_pot
    FROM public.pots
    WHERE id = payout.source_pot_id
      AND merchant_id = payout.merchant_id
      AND wallet_id = payout.wallet_id
      AND payment_provider_id = payout.payment_provider_id
      AND currency = payout.currency
    FOR NO KEY UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Payout return source pot is unavailable'
        USING ERRCODE = '23514';
    END IF;

    IF source_pot.status::text = 'active' THEN
      expected_pot_id := source_pot.id;
    ELSIF source_pot.status::text NOT IN ('closing', 'closed') THEN
      RAISE EXCEPTION 'Payout return source pot state is invalid'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT * INTO payout FROM public.payouts
  WHERE id = NEW.payout_id
  FOR UPDATE;

  IF payout.status IS DISTINCT FROM 'paid'
    OR payout.paid_at IS NULL
    OR payout.request_hash IS NULL
    OR payout.reservation_transaction_id IS NULL
    OR payout.completion_transaction_id IS NULL
    OR payout.provider_transfer_reference IS NULL
  THEN
    RAISE EXCEPTION 'Only a confirmed paid payout can be returned'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.amount_minor IS DISTINCT FROM payout.amount_minor THEN
    RAISE EXCEPTION 'Payout return must credit the full principal without its fee'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.credited_pot_id IS DISTINCT FROM expected_pot_id THEN
    RAISE EXCEPTION 'Payout return must credit its active source pot or Main fallback'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.return_transaction_id IS NULL
    OR NEW.return_transaction_id IN (
      payout.reservation_transaction_id,
      payout.completion_transaction_id
    )
  THEN
    RAISE EXCEPTION 'Payout return requires a distinct return journal'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.returned_at IS NULL
    OR NOT isfinite(NEW.returned_at)
    OR NEW.returned_at < payout.paid_at
  THEN
    RAISE EXCEPTION 'Payout return timestamp must follow its paid timestamp'
      USING ERRCODE = '23514';
  END IF;

  -- Actual bank outcomes remain recordable for frozen wallets or inactive providers.
  NEW.created_at := statement_timestamp();
  RETURN NEW;
END;
$$;


--
-- Name: payout_returns_reject_mutation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.payout_returns_reject_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Payout return records are append-only'
    USING ERRCODE = '23514';
END;
$$;


--
-- Name: payout_returns_validate_journal(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.payout_returns_validate_journal(payout_key uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  bank_return public.payout_returns%ROWTYPE;
  payout public.payouts%ROWTYPE;
  journal public.ledger_transactions%ROWTYPE;
  credited_account_id UUID;
  entry_count BIGINT;
  asset_count BIGINT;
  credit_count BIGINT;
BEGIN
  SELECT * INTO bank_return FROM public.payout_returns
  WHERE payout_id = payout_key;

  IF NOT FOUND THEN
    IF EXISTS (
      SELECT 1 FROM public.ledger_transactions
      WHERE payout_id = payout_key AND type::text = 'payout_returned'
    ) THEN
      RAISE EXCEPTION 'Payout return journal requires its return record'
        USING ERRCODE = '23514';
    END IF;
    RETURN;
  END IF;

  SELECT * INTO payout FROM public.payouts WHERE id = payout_key;
  IF NOT FOUND
    OR payout.status IS DISTINCT FROM 'paid'
    OR payout.request_hash IS NULL
    OR bank_return.merchant_id IS DISTINCT FROM payout.merchant_id
    OR bank_return.wallet_id IS DISTINCT FROM payout.wallet_id
    OR bank_return.payment_provider_id IS DISTINCT FROM payout.payment_provider_id
    OR bank_return.currency IS DISTINCT FROM payout.currency
    OR bank_return.amount_minor IS DISTINCT FROM payout.amount_minor
  THEN
    RAISE EXCEPTION 'Payout return must match a paid payout and its full principal'
      USING ERRCODE = '23514';
  END IF;

  SELECT * INTO journal FROM public.ledger_transactions
  WHERE id = bank_return.return_transaction_id;

  IF NOT FOUND
    OR journal.type::text <> 'payout_returned'
    OR journal.merchant_id IS DISTINCT FROM payout.merchant_id
    OR journal.payout_id IS DISTINCT FROM payout.id
    OR journal.request_hash IS NULL
    OR journal.reversal_of IS NOT NULL
    OR journal.payment_id IS NOT NULL
    OR journal.refund_id IS NOT NULL
    OR journal.pot_transfer_id IS NOT NULL
    OR journal.id IN (payout.reservation_transaction_id, payout.completion_transaction_id)
  THEN
    RAISE EXCEPTION 'Payout return requires its own principal-only return journal'
      USING ERRCODE = '23514';
  END IF;

  IF bank_return.credited_pot_id IS NULL THEN
    SELECT id INTO credited_account_id FROM public.ledger_accounts
    WHERE wallet_id = payout.wallet_id
      AND type = 'merchant_available'
      AND currency = payout.currency;
  ELSE
    -- Validate the pinned historical destination, not its later lifecycle state.
    SELECT ledger_account_id INTO credited_account_id FROM public.pots
    WHERE id = bank_return.credited_pot_id
      AND id = payout.source_pot_id
      AND merchant_id = payout.merchant_id
      AND wallet_id = payout.wallet_id
      AND currency = payout.currency
      AND payment_provider_id = payout.payment_provider_id;
  END IF;

  IF credited_account_id IS NULL THEN
    RAISE EXCEPTION 'Payout return credited account is unavailable'
      USING ERRCODE = '23514';
  END IF;

  SELECT COUNT(*),
    COUNT(*) FILTER (
      WHERE account.type = 'safeguarding_asset'
        AND account.payment_provider_id = payout.payment_provider_id
        AND account.wallet_id IS NULL
        AND account.normal_balance = 'debit' AND NOT account.allow_negative
        AND account.currency = payout.currency
        AND entry.currency = payout.currency
        AND entry.direction = 'debit' AND entry.amount_minor = payout.amount_minor
    ),
    COUNT(*) FILTER (
      WHERE account.id = credited_account_id
        AND account.wallet_id = payout.wallet_id
        AND account.payment_provider_id IS NULL
        AND account.normal_balance = 'credit' AND NOT account.allow_negative
        AND account.currency = payout.currency
        AND entry.currency = payout.currency
        AND entry.direction = 'credit' AND entry.amount_minor = payout.amount_minor
        AND (
          (bank_return.credited_pot_id IS NULL AND account.type = 'merchant_available')
          OR (bank_return.credited_pot_id IS NOT NULL AND account.type::text = 'merchant_pot')
        )
    )
  INTO entry_count, asset_count, credit_count
  FROM public.ledger_entries AS entry
  JOIN public.ledger_accounts AS account ON account.id = entry.account_id
  WHERE entry.transaction_id = journal.id;

  IF entry_count <> 2 OR asset_count <> 1 OR credit_count <> 1 THEN
    RAISE EXCEPTION 'Payout return journal must credit exactly the principal and retain the fee'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.ledger_transactions
    WHERE reversal_of = journal.id
  ) THEN
    RAISE EXCEPTION 'Payout return journal cannot be reversed independently'
      USING ERRCODE = '23514';
  END IF;
END;
$$;


--
-- Name: payouts_check_completion(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.payouts_check_completion() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    target_id UUID;
    journal public.ledger_transactions%ROWTYPE;
    payout public.payouts%ROWTYPE;
    entry_count BIGINT;
    reserved_count BIGINT;
    asset_count BIGINT;
    fee_count BIGINT;
BEGIN
    IF TG_TABLE_NAME = 'payouts' THEN target_id := NEW.id;
    ELSE
        IF TG_TABLE_NAME = 'ledger_entries' THEN
            SELECT * INTO journal FROM public.ledger_transactions WHERE id = NEW.transaction_id;
        ELSE journal := NEW; END IF;
        target_id := journal.payout_id;
        IF target_id IS NULL AND journal.reversal_of IS NOT NULL THEN
            SELECT payout_id INTO target_id FROM public.ledger_transactions WHERE id = journal.reversal_of;
        END IF;
    END IF;
    IF target_id IS NULL THEN RETURN NULL; END IF;
    SELECT * INTO payout FROM public.payouts WHERE id = target_id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    -- Ledger and entry triggers also reject orphaned or malformed return journals.
    PERFORM public.payout_returns_validate_journal(payout.id);
    IF payout.request_hash IS NULL THEN RETURN NULL; END IF;

    IF payout.status IN ('processing', 'paid', 'failed') AND payout.processing_started_at IS NULL THEN
        RAISE EXCEPTION 'Payout must be claimed before processing or confirmation' USING ERRCODE = '23514';
    END IF;
    IF payout.status IN ('requested', 'canceled') AND payout.processing_started_at IS NOT NULL THEN
        RAISE EXCEPTION 'Unsent payout cannot have processing history' USING ERRCODE = '23514';
    END IF;
    IF payout.status = 'failed' AND (payout.provider_transfer_reference IS NULL OR payout.failure_reason IS NULL
        OR payout.failure_reason NOT IN ('rejected', 'invalid_destination', 'account_closed',
            'compliance_rejected', 'insufficient_partner_funds',
            'insufficient_payment_provider_funds', 'transfer_failed')) THEN
        RAISE EXCEPTION 'Failed payout requires a definitive normalized payment_provider result' USING ERRCODE = '23514';
    END IF;

    -- Keep the reservation and completion checks, allowing only the one
    -- additional journal pinned by a fully validated bank-return record.
    IF EXISTS (
        SELECT 1 FROM public.ledger_transactions t WHERE t.payout_id = payout.id
          AND t.id IS DISTINCT FROM payout.reservation_transaction_id
          AND t.id IS DISTINCT FROM payout.completion_transaction_id
          AND NOT EXISTS (
            SELECT 1 FROM public.payout_returns AS bank_return
            WHERE bank_return.payout_id = payout.id
              AND bank_return.return_transaction_id = t.id
          )
    ) THEN
        RAISE EXCEPTION 'Payout journal is not linked to its reservation or completion' USING ERRCODE = '23514';
    END IF;
    IF payout.status <> 'paid' THEN RETURN NULL; END IF;

    SELECT COUNT(*),
      COUNT(*) FILTER (WHERE a.type = 'merchant_reserved' AND a.wallet_id = payout.wallet_id
        AND a.normal_balance = 'credit' AND NOT a.allow_negative AND e.direction = 'debit'
        AND e.amount_minor::numeric = payout.amount_minor::numeric + payout.fee_minor::numeric
        AND e.currency = payout.currency AND a.currency = payout.currency),
      COUNT(*) FILTER (WHERE a.type = 'safeguarding_asset' AND a.payment_provider_id = payout.payment_provider_id
        AND a.wallet_id IS NULL AND a.normal_balance = 'debit' AND NOT a.allow_negative
        AND e.direction = 'credit' AND e.amount_minor = payout.amount_minor
        AND e.currency = payout.currency AND a.currency = payout.currency),
      COUNT(*) FILTER (WHERE a.type = 'fees_revenue' AND a.wallet_id IS NULL AND a.payment_provider_id IS NULL
        AND a.normal_balance = 'credit' AND NOT a.allow_negative
        AND e.direction = 'credit' AND e.amount_minor = payout.fee_minor
        AND e.currency = payout.currency AND a.currency = payout.currency)
      INTO entry_count, reserved_count, asset_count, fee_count
    FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id = e.account_id
    WHERE e.transaction_id = payout.completion_transaction_id;
    IF reserved_count <> 1 OR asset_count <> 1 OR
        (payout.fee_minor = 0 AND (entry_count <> 2 OR fee_count <> 0)) OR
        (payout.fee_minor > 0 AND (entry_count <> 3 OR fee_count <> 1)) THEN
        RAISE EXCEPTION 'Paid payout journal must consume its exact hold, payment_provider principal and fee'
            USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $$;


--
-- Name: payouts_check_reservation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.payouts_check_reservation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  target_id UUID;
  journal public.ledger_transactions%ROWTYPE;
  payout public.payouts%ROWTYPE;
  source_account_id UUID;
  total NUMERIC;
  matching_entries BIGINT;
  entry_count BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'payouts' THEN
    target_id := NEW.id;
  ELSE
    IF TG_TABLE_NAME = 'ledger_entries' THEN
      SELECT * INTO journal FROM public.ledger_transactions WHERE id = NEW.transaction_id;
    ELSE
      journal := NEW;
    END IF;
    target_id := journal.payout_id;
    IF target_id IS NULL AND journal.reversal_of IS NOT NULL THEN
      SELECT payout_id INTO target_id FROM public.ledger_transactions WHERE id = journal.reversal_of;
    END IF;
  END IF;
  IF target_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO payout FROM public.payouts WHERE id = target_id;
  IF NOT FOUND OR payout.request_hash IS NULL THEN RETURN NULL; END IF;

  IF payout.reservation_transaction_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.ledger_transactions
    WHERE id = payout.reservation_transaction_id AND payout_id = payout.id
      AND merchant_id = payout.merchant_id AND type = 'payout_requested'
  ) THEN
    RAISE EXCEPTION 'Payout requires its own reservation journal' USING ERRCODE = '23514';
  END IF;

  IF payout.source_pot_id IS NOT NULL THEN
    SELECT ledger_account_id INTO source_account_id
    FROM public.pots
    WHERE id = payout.source_pot_id AND merchant_id = payout.merchant_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Payout source pot account is unavailable' USING ERRCODE = '23514';
    END IF;
  END IF;

  total := payout.amount_minor::numeric + payout.fee_minor::numeric;
  SELECT COUNT(*), COUNT(*) FILTER (
    WHERE e.currency = payout.currency AND e.amount_minor::numeric = total
      AND a.wallet_id = payout.wallet_id AND a.currency = payout.currency
      AND a.normal_balance = 'credit' AND NOT a.allow_negative
      AND (
        (e.direction = 'debit' AND (
          (payout.source_pot_id IS NULL AND a.type = 'merchant_available') OR
          (payout.source_pot_id IS NOT NULL AND a.type::text = 'merchant_pot'
            AND a.id = source_account_id)
        ))
        OR (a.type = 'merchant_reserved' AND e.direction = 'credit')
      )
  ) INTO entry_count, matching_entries
  FROM public.ledger_entries AS e JOIN public.ledger_accounts AS a ON a.id = e.account_id
  WHERE e.transaction_id = payout.reservation_transaction_id;
  IF entry_count <> 2 OR matching_entries <> 2 THEN
    RAISE EXCEPTION 'Payout reservation must move the exact total from its source account to reserved'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.ledger_transactions
    WHERE payout_id = payout.id AND type = 'payout_requested'
      AND id <> payout.reservation_transaction_id
  ) THEN
    RAISE EXCEPTION 'Payout cannot have another reservation journal' USING ERRCODE = '23514';
  END IF;

  IF payout.status IN ('requested', 'processing') THEN
    IF payout.completion_transaction_id IS NOT NULL OR EXISTS (
      SELECT 1 FROM public.ledger_transactions WHERE reversal_of = payout.reservation_transaction_id
    ) THEN
      RAISE EXCEPTION 'Active payout reservation cannot be released' USING ERRCODE = '23514';
    END IF;
  ELSIF payout.status IN ('failed', 'canceled') THEN
    IF payout.completion_transaction_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.ledger_transactions
      WHERE id = payout.completion_transaction_id AND payout_id = payout.id
        AND reversal_of = payout.reservation_transaction_id
    ) THEN
      RAISE EXCEPTION 'Released payout requires an exact reversal of its reservation'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    IF payout.paid_at IS NULL OR payout.provider_transfer_reference IS NULL
      OR payout.completion_transaction_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.ledger_transactions
        WHERE id = payout.completion_transaction_id AND payout_id = payout.id
          AND type = 'payout_paid'
      )
    THEN
      RAISE EXCEPTION 'Paid payout requires payment_provider confirmation and a completion journal'
        USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM public.ledger_transactions WHERE reversal_of = payout.reservation_transaction_id) THEN
      RAISE EXCEPTION 'Paid payout reservation cannot also be reversed' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF payout.completion_transaction_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.ledger_transactions WHERE reversal_of = payout.completion_transaction_id
  ) THEN
    RAISE EXCEPTION 'Payout completion cannot be reversed independently' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;


--
-- Name: payouts_guard_eligibility(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.payouts_guard_eligibility() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  merchant_status public.merchant_status;
  wallet_status public.wallet_status;
  pot_status_text TEXT;
  recipient_status public.recipient_status;
  limits public.wallet_tier_limits%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' AND NOT (
    OLD.status = 'requested' AND NEW.status = 'processing'
  ) THEN
    RETURN NEW;
  END IF;

  SELECT status INTO merchant_status
  FROM public.merchants
  WHERE id = NEW.merchant_id;

  IF merchant_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'Payouts require an approved merchant'
      USING ERRCODE = '23514';
  END IF;

  SELECT status INTO wallet_status
  FROM public.wallets
  WHERE id = NEW.wallet_id
    AND merchant_id = NEW.merchant_id;

  IF wallet_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Payout source wallet must be active'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.source_pot_id IS NOT NULL THEN
    SELECT status::text INTO pot_status_text
    FROM public.pots
    WHERE id = NEW.source_pot_id
      AND merchant_id = NEW.merchant_id
      AND wallet_id = NEW.wallet_id;

    IF pot_status_text IS DISTINCT FROM 'active' THEN
      RAISE EXCEPTION 'Payout source pot account must be active'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT a.recipient_status INTO recipient_status
  FROM public.recipients AS a
  WHERE a.id = NEW.recipient_id
    AND a.merchant_id = NEW.merchant_id
  FOR SHARE;

  IF recipient_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Payouts require an active confirmed recipient'
      USING ERRCODE = '23514';
  END IF;

  SELECT * INTO limits
  FROM public.wallet_effective_limits(NEW.wallet_id);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payout limits are missing or invalid'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.amount_minor::NUMERIC + NEW.fee_minor::NUMERIC
    > limits.max_single_txn_minor
  THEN
    RAISE EXCEPTION 'Payout exceeds the single-transaction limit'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: payouts_guard_processing(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.payouts_guard_processing() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
BEGIN
    IF NEW.request_hash IS NULL THEN RETURN NEW; END IF;
    IF TG_OP = 'INSERT' THEN
        IF NEW.processing_started_at IS NOT NULL OR NEW.failure_reason IS NOT NULL THEN
            RAISE EXCEPTION 'New payout cannot contain processing or failure history' USING ERRCODE = '23514';
        END IF;
    ELSE
        IF OLD.status = 'requested' AND NEW.status = 'processing' THEN
            NEW.processing_started_at := statement_timestamp();
        ELSIF NEW.processing_started_at IS DISTINCT FROM OLD.processing_started_at THEN
            RAISE EXCEPTION 'Payout processing timestamp is immutable' USING ERRCODE = '23514';
        END IF;
        IF OLD.status IN ('paid', 'failed', 'canceled') AND
            ROW(NEW.provider_transfer_reference, NEW.paid_at, NEW.failure_reason, NEW.completion_transaction_id)
            IS DISTINCT FROM ROW(OLD.provider_transfer_reference, OLD.paid_at, OLD.failure_reason, OLD.completion_transaction_id) THEN
            RAISE EXCEPTION 'Payout terminal outcome is immutable' USING ERRCODE = '23514';
        END IF;
    END IF;
    IF (NEW.provider_transfer_reference IS NOT NULL AND (NEW.provider_transfer_reference !~ '^[!-~]{1,255}$' OR NEW.status NOT IN ('processing', 'paid', 'failed')))
        OR (NEW.paid_at IS NOT NULL AND NEW.status <> 'paid')
        OR (NEW.failure_reason IS NOT NULL AND NEW.status <> 'failed') THEN
        RAISE EXCEPTION 'Payout outcome metadata does not match its state' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $_$;


--
-- Name: payouts_preserve_intent(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.payouts_preserve_intent() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.request_hash IS NULL
      OR NEW.payment_provider_id IS NULL
      OR NEW.provider_account_id IS NULL
    THEN
      RAISE EXCEPTION 'New payouts require routing and request metadata'
        USING ERRCODE = '23514';
    END IF;

    -- Ownership verification no longer establishes payout eligibility.
    IF NEW.recipient_verification_id IS NOT NULL THEN
      RAISE EXCEPTION 'New payouts use active-recipient eligibility'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.status <> 'requested'
      OR NEW.provider_transfer_reference IS NOT NULL
      OR NEW.paid_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New payouts must start as unsent requests'
        USING ERRCODE = '23514';
    END IF;

    NEW.requested_at := statement_timestamp();
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id, NEW.merchant_id, NEW.wallet_id, NEW.source_pot_id, NEW.recipient_id,
    NEW.currency, NEW.amount_minor, NEW.fee_minor, NEW.idempotency_key,
    NEW.payment_provider_id, NEW.provider_account_id,
    NEW.recipient_verification_id, NEW.request_hash, NEW.requested_at
  ) IS DISTINCT FROM ROW(
    OLD.id, OLD.merchant_id, OLD.wallet_id, OLD.source_pot_id, OLD.recipient_id,
    OLD.currency, OLD.amount_minor, OLD.fee_minor, OLD.idempotency_key,
    OLD.payment_provider_id, OLD.provider_account_id,
    OLD.recipient_verification_id, OLD.request_hash, OLD.requested_at
  ) THEN
    RAISE EXCEPTION 'Payout intent, source and destination are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.reservation_transaction_id IS NOT NULL
    AND NEW.reservation_transaction_id IS DISTINCT FROM OLD.reservation_transaction_id
  THEN
    RAISE EXCEPTION 'Payout reservation reference is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.completion_transaction_id IS NOT NULL
    AND NEW.completion_transaction_id IS DISTINCT FROM OLD.completion_transaction_id
  THEN
    RAISE EXCEPTION 'Payout completion reference is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.provider_transfer_reference IS NOT NULL
    AND NEW.provider_transfer_reference IS DISTINCT FROM OLD.provider_transfer_reference
  THEN
    RAISE EXCEPTION 'Payout payment_provider reference is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status = 'requested' AND NEW.status IN ('processing', 'failed', 'canceled')) OR
    (OLD.status = 'processing' AND NEW.status IN ('paid', 'failed'))
  ) THEN
    RAISE EXCEPTION 'Invalid payout status transition'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := statement_timestamp();
  RETURN NEW;
END;
$$;


--
-- Name: plans_preserve_identity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.plans_preserve_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (NEW.id, NEW.product_id, NEW.merchant_id, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.product_id, OLD.merchant_id, OLD.created_at) THEN
    RAISE EXCEPTION 'Plan identity and product scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, statement_timestamp());
  RETURN NEW;
END;
$$;


--
-- Name: pot_transfers_check_completion(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pot_transfers_check_completion() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  target_transfer_id UUID;
  destination_account_id UUID;

  transfer public.pot_transfers%ROWTYPE;
  completion public.ledger_transactions%ROWTYPE;

  entry_count BIGINT;
  matching_entries BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'pot_transfers' THEN
    target_transfer_id := NEW.id;
  ELSIF TG_TABLE_NAME = 'ledger_entries' THEN
    SELECT pot_transfer_id INTO target_transfer_id
    FROM public.ledger_transactions
    WHERE id = NEW.transaction_id;
  ELSE
    target_transfer_id := NEW.pot_transfer_id;
  END IF;

  IF target_transfer_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO transfer
  FROM public.pot_transfers
  WHERE id = target_transfer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pot transfer is unavailable'
      USING ERRCODE = '23514';
  END IF;

  IF transfer.status IN ('pending', 'processing') THEN
    IF transfer.completion_transaction_id IS NOT NULL OR EXISTS (
      SELECT 1
      FROM public.ledger_transactions
      WHERE reversal_of = transfer.reservation_transaction_id
    ) THEN
      RAISE EXCEPTION 'Unfinished pot transfer holds cannot be released'
        USING ERRCODE = '23514';
    END IF;

    RETURN NULL;
  END IF;

  SELECT * INTO completion
  FROM public.ledger_transactions
  WHERE id = transfer.completion_transaction_id
    AND merchant_id = transfer.merchant_id
    AND pot_transfer_id = transfer.id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Completed pot transfers require their own completion journal'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ledger_transactions
    WHERE reversal_of = completion.id
  ) THEN
    RAISE EXCEPTION 'Pot transfer completions cannot be reversed independently'
      USING ERRCODE = '23514';
  END IF;

  IF transfer.status IN ('failed', 'canceled') THEN
    IF completion.type <> 'adjustment'
      OR completion.reversal_of
        IS DISTINCT FROM transfer.reservation_transaction_id
    THEN
      RAISE EXCEPTION 'Released pot transfers require a reversal of their hold'
        USING ERRCODE = '23514';
    END IF;

    -- ledger_check_reversal() verifies the exact inversion of the hold.
    RETURN NULL;
  END IF;

  IF completion.type::text <> 'pot_transfer'
    OR completion.reversal_of IS NOT NULL
  THEN
    RAISE EXCEPTION 'Successful pot transfers require a transfer completion journal'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ledger_transactions
    WHERE reversal_of = transfer.reservation_transaction_id
  ) THEN
    RAISE EXCEPTION 'Successful pot transfer holds cannot also be reversed'
      USING ERRCODE = '23514';
  END IF;

  IF transfer.destination_pot_id IS NOT NULL THEN
    SELECT ledger_account_id INTO destination_account_id
    FROM public.pots
    WHERE id = transfer.destination_pot_id
      AND merchant_id = transfer.merchant_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pot transfer destination account is unavailable'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (
      WHERE entry.amount_minor = transfer.amount_minor
        AND entry.currency = transfer.currency
        AND account.currency = transfer.currency
        AND account.wallet_id = transfer.wallet_id
        AND account.normal_balance = 'credit'
        AND NOT account.allow_negative
        AND account.payment_provider_id IS NULL
        AND (
          (
            entry.direction = 'debit' AND
            account.type = 'merchant_reserved'
          ) OR (
            entry.direction = 'credit' AND (
              (
                transfer.destination_pot_id IS NULL AND
                account.type = 'merchant_available'
              ) OR (
                transfer.destination_pot_id IS NOT NULL AND
                account.type::text = 'merchant_pot' AND
                account.id = destination_account_id
              )
            )
          )
        )
    )
  INTO entry_count, matching_entries
  FROM public.ledger_entries AS entry
  JOIN public.ledger_accounts AS account
    ON account.id = entry.account_id
  WHERE entry.transaction_id = completion.id;

  IF entry_count <> 2 OR matching_entries <> 2 THEN
    RAISE EXCEPTION
      'Pot completion must move the exact amount from reserved to its destination'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$$;


--
-- Name: pot_transfers_check_earmark_conversion(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pot_transfers_check_earmark_conversion() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  target_earmark_id UUID;
  conversion public.pot_transfers%ROWTYPE;
  source_earmark public.earmarks%ROWTYPE;
BEGIN
  IF TG_TABLE_NAME = 'earmarks' THEN
    target_earmark_id := NEW.id;
  ELSE
    target_earmark_id := NEW.source_earmark_id;
  END IF;

  IF target_earmark_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Read the final state, including later changes in this transaction.
  SELECT * INTO conversion
  FROM public.pot_transfers
  WHERE source_earmark_id = target_earmark_id
    AND status IN ('pending', 'processing', 'succeeded');

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO source_earmark
  FROM public.earmarks
  WHERE id = target_earmark_id
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversion source earmark is unavailable'
      USING ERRCODE = '23514';
  END IF;

  IF source_earmark.amount_minor IS DISTINCT FROM conversion.amount_minor THEN
    RAISE EXCEPTION 'Conversion must preserve the full source allocation'
      USING ERRCODE = '23514';
  END IF;

  IF conversion.status = 'succeeded' THEN
    IF source_earmark.archived_at IS NULL THEN
      RAISE EXCEPTION 'Successful conversion must archive its source earmark'
        USING ERRCODE = '23514';
    END IF;
  ELSIF source_earmark.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Unfinished conversion requires an active source earmark'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$$;


--
-- Name: pot_transfers_check_reservation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pot_transfers_check_reservation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  target_transfer_id UUID;
  journal_id UUID;
  original_transfer_id UUID;
  payout_reference UUID;
  source_account_id UUID;

  journal public.ledger_transactions%ROWTYPE;
  transfer public.pot_transfers%ROWTYPE;

  entry_count BIGINT;
  matching_entries BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'pot_transfers' THEN
    target_transfer_id := NEW.id;
  ELSE
    IF TG_TABLE_NAME = 'ledger_entries' THEN
      journal_id := NEW.transaction_id;
    ELSE
      journal_id := NEW.id;
    END IF;

    SELECT * INTO journal
    FROM public.ledger_transactions
    WHERE id = journal_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pot transfer journal is unavailable'
        USING ERRCODE = '23514';
    END IF;

    -- A reversal must preserve the original transfer association.
    IF journal.reversal_of IS NOT NULL THEN
      SELECT pot_transfer_id INTO original_transfer_id
      FROM public.ledger_transactions
      WHERE id = journal.reversal_of;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Original ledger journal is unavailable'
          USING ERRCODE = '23514';
      END IF;

      IF journal.pot_transfer_id
        IS DISTINCT FROM original_transfer_id
      THEN
        RAISE EXCEPTION 'Reversals must preserve their pot transfer'
          USING ERRCODE = '23514';
      END IF;
    END IF;

    target_transfer_id := journal.pot_transfer_id;

    IF target_transfer_id IS NULL THEN
      payout_reference := journal.payout_id;

      IF payout_reference IS NULL AND journal.reversal_of IS NOT NULL THEN
        SELECT payout_id INTO payout_reference
        FROM public.ledger_transactions
        WHERE id = journal.reversal_of;
      END IF;

      IF EXISTS (
        SELECT 1
        FROM public.ledger_entries AS entry
        JOIN public.ledger_accounts AS account
          ON account.id = entry.account_id
        WHERE entry.transaction_id = journal.id
          AND account.type::text = 'merchant_pot'
          AND NOT EXISTS (
            SELECT 1
            FROM public.payouts AS payout
            JOIN public.pots AS pot
              ON pot.id = payout.source_pot_id
             AND pot.merchant_id = payout.merchant_id
            WHERE payout.id = payout_reference
              AND pot.ledger_account_id = account.id
          )
      ) THEN
        RAISE EXCEPTION 'Pot ledger entries require a linked transfer or pot-funded payout'
          USING ERRCODE = '23514';
      END IF;

      RETURN NULL;
    END IF;
  END IF;

  -- Reload the final row: the reservation is attached after insertion.
  SELECT * INTO transfer
  FROM public.pot_transfers
  WHERE id = target_transfer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pot transfer is unavailable'
      USING ERRCODE = '23514';
  END IF;

  IF transfer.reservation_transaction_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.ledger_transactions
    WHERE id = transfer.reservation_transaction_id
      AND merchant_id = transfer.merchant_id
      AND pot_transfer_id = transfer.id
      AND type = 'hold'
      AND reversal_of IS NULL
  ) THEN
    RAISE EXCEPTION 'Pot transfer requires its own reservation journal'
      USING ERRCODE = '23514';
  END IF;

  IF transfer.source_pot_id IS NOT NULL THEN
    SELECT ledger_account_id INTO source_account_id
    FROM public.pots
    WHERE id = transfer.source_pot_id
      AND merchant_id = transfer.merchant_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pot transfer source account is unavailable'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (
      WHERE entry.amount_minor = transfer.amount_minor
        AND entry.currency = transfer.currency
        AND account.currency = transfer.currency
        AND account.wallet_id = transfer.wallet_id
        AND account.normal_balance = 'credit'
        AND NOT account.allow_negative
        AND account.payment_provider_id IS NULL
        AND (
          (
            entry.direction = 'debit' AND (
              (
                transfer.source_pot_id IS NULL AND
                account.type = 'merchant_available'
              ) OR (
                transfer.source_pot_id IS NOT NULL AND
                account.type::text = 'merchant_pot' AND
                account.id = source_account_id
              )
            )
          ) OR (
            entry.direction = 'credit' AND
            account.type = 'merchant_reserved'
          )
        )
    )
  INTO entry_count, matching_entries
  FROM public.ledger_entries AS entry
  JOIN public.ledger_accounts AS account
    ON account.id = entry.account_id
  WHERE entry.transaction_id = transfer.reservation_transaction_id;

  IF entry_count <> 2 OR matching_entries <> 2 THEN
    RAISE EXCEPTION
      'Pot reservation must move the exact amount from its source to reserved'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ledger_transactions
    WHERE pot_transfer_id = transfer.id
      AND id IS DISTINCT FROM transfer.reservation_transaction_id
      AND id IS DISTINCT FROM transfer.completion_transaction_id
  ) THEN
    RAISE EXCEPTION
      'Pot transfers may only have reservation and completion journals'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$$;


--
-- Name: pot_transfers_guard_earmark_source(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pot_transfers_guard_earmark_source() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  source_earmark public.earmarks%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.source_earmark_id IS DISTINCT FROM OLD.source_earmark_id THEN
      RAISE EXCEPTION 'Pot transfer earmark source is immutable'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.source_earmark_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO source_earmark
  FROM public.earmarks
  WHERE id = NEW.source_earmark_id
    AND merchant_id = NEW.merchant_id
    AND wallet_id = NEW.wallet_id
    AND currency = NEW.currency
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversion source must belong to the transfer wallet'
      USING ERRCODE = '23514';
  END IF;

  IF source_earmark.archived_at IS NOT NULL
    OR source_earmark.amount_minor IS DISTINCT FROM NEW.amount_minor
  THEN
    RAISE EXCEPTION 'Conversion requires the full active earmark allocation'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: pot_transfers_preserve_intent(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pot_transfers_preserve_intent() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  limits public.wallet_tier_limits%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' OR (
    TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status = 'processing'
  ) THEN
    SELECT * INTO limits
    FROM public.wallet_effective_limits(NEW.wallet_id);

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pot transfer limits are missing or invalid'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.amount_minor > limits.max_single_txn_minor THEN
      RAISE EXCEPTION 'Pot transfer exceeds the single-transaction limit'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending'
      OR NEW.provider_transfer_reference IS NOT NULL
      OR NEW.completion_transaction_id IS NOT NULL
      OR NEW.failure_code IS NOT NULL
      OR NEW.started_at IS NOT NULL
      OR NEW.completed_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New pot transfers must start as unsent requests'
        USING ERRCODE = '23514';
    END IF;

    NEW.created_at := statement_timestamp();
    NEW.updated_at := NEW.created_at;

    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id,
    NEW.merchant_id,
    NEW.source_pot_id,
    NEW.destination_pot_id,
    NEW.wallet_id,
    NEW.payment_provider_id,
    NEW.currency,
    NEW.amount_minor,
    NEW.idempotency_key,
    NEW.request_hash,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id,
    OLD.merchant_id,
    OLD.source_pot_id,
    OLD.destination_pot_id,
    OLD.wallet_id,
    OLD.payment_provider_id,
    OLD.currency,
    OLD.amount_minor,
    OLD.idempotency_key,
    OLD.request_hash,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Pot transfer intent and routing are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status IN ('succeeded', 'failed', 'canceled') THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Completed pot transfers are immutable'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (
      OLD.status = 'pending' AND
      NEW.status IN ('processing', 'failed', 'canceled')
    ) OR (
      OLD.status = 'processing' AND
      NEW.status IN ('succeeded', 'failed')
    )
  ) THEN
    RAISE EXCEPTION 'Invalid pot transfer status transition'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.reservation_transaction_id IS NOT NULL
    AND NEW.reservation_transaction_id
      IS DISTINCT FROM OLD.reservation_transaction_id
  THEN
    RAISE EXCEPTION 'Pot transfer reservation is immutable once recorded'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status <> 'pending'
    AND OLD.reservation_transaction_id IS NULL
  THEN
    RAISE EXCEPTION 'Pot transfer processing requires a recorded reservation'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    statement_timestamp()
  );

  IF OLD.status = 'pending' AND NEW.status = 'processing' THEN
    NEW.started_at := NEW.updated_at;
  ELSIF NEW.started_at IS DISTINCT FROM OLD.started_at THEN
    RAISE EXCEPTION 'Pot transfer processing timestamp is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.provider_transfer_reference IS NOT NULL
    AND NEW.provider_transfer_reference
      IS DISTINCT FROM OLD.provider_transfer_reference
  THEN
    RAISE EXCEPTION 'Pot transfer provider reference is immutable once recorded'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.provider_transfer_reference IS NULL
    AND NEW.provider_transfer_reference IS NOT NULL
    AND OLD.status <> 'processing'
  THEN
    RAISE EXCEPTION 'Pot transfer provider results require a prior processing claim'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'failed' AND (
    (
      NEW.started_at IS NULL AND
      NEW.failure_code NOT IN (
        'wallet_not_eligible',
        'pot_not_eligible',
        'limits_exceeded'
      )
    ) OR (
      NEW.started_at IS NOT NULL AND
      NEW.failure_code NOT IN (
        'provider_rejected',
        'transfer_failed'
      )
    )
  ) THEN
    RAISE EXCEPTION 'Pot transfer failure code does not match its processing phase'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IN ('succeeded', 'failed', 'canceled') THEN
    NEW.completed_at := NEW.updated_at;
  ELSIF NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN
    RAISE EXCEPTION 'Pot transfer completion timestamp requires a terminal outcome'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: pot_transfers_reject_delete(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pot_transfers_reject_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Pot transfer history cannot be deleted'
    USING ERRCODE = '23514';
END;
$$;


--
-- Name: pots_check_ledger_state(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pots_check_ledger_state() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  target_pot_ids UUID[];
  target_pot_id UUID;
  target_account_id UUID;
  pot public.pots%ROWTYPE;
  account public.ledger_accounts%ROWTYPE;
  pot_balance BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'pots' THEN
    target_pot_ids := ARRAY[NEW.id];

  ELSIF TG_TABLE_NAME = 'pot_transfers' THEN
    SELECT array_agg(id ORDER BY id) INTO target_pot_ids
    FROM unnest(ARRAY[NEW.source_pot_id, NEW.destination_pot_id]) AS id
    WHERE id IS NOT NULL;

  ELSIF TG_TABLE_NAME = 'ledger_accounts' THEN
    SELECT array_agg(id) INTO target_pot_ids
    FROM public.pots
    WHERE ledger_account_id = NEW.id;

    IF target_pot_ids IS NULL THEN
      RAISE EXCEPTION 'Pot ledger accounts require an owning pot'
        USING ERRCODE = '23514';
    END IF;

  ELSE
    IF TG_OP = 'DELETE' THEN
      target_account_id := OLD.account_id;
    ELSE
      target_account_id := NEW.account_id;
    END IF;

    SELECT array_agg(id) INTO target_pot_ids
    FROM public.pots
    WHERE ledger_account_id = target_account_id;

    IF target_pot_ids IS NULL THEN
      RETURN NULL;
    END IF;
  END IF;

  FOREACH target_pot_id IN ARRAY target_pot_ids LOOP
    -- Serialize with lifecycle changes while allowing foreign-key checks.
    SELECT * INTO pot
    FROM public.pots
    WHERE id = target_pot_id
    FOR NO KEY UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pot ledger context is unavailable'
        USING ERRCODE = '23514';
    END IF;

    SELECT * INTO account
    FROM public.ledger_accounts
    WHERE id = pot.ledger_account_id;

    IF NOT FOUND
      OR account.type::text <> 'merchant_pot'
      OR account.code IS DISTINCT FROM ('pot:' || pot.id::text)
    THEN
      RAISE EXCEPTION 'Pot ledger account type or code is invalid'
        USING ERRCODE = '23514';
    END IF;

    SELECT balance_minor INTO pot_balance
    FROM public.account_balances
    WHERE account_id = pot.ledger_account_id;

    IF NOT FOUND OR pot_balance < 0 THEN
      RAISE EXCEPTION 'Pot ledger balance is missing or invalid'
        USING ERRCODE = '23514';
    END IF;

    IF pot.status::text <> 'active' AND (
      pot_balance <> 0
      OR EXISTS (
        SELECT 1
        FROM public.pot_transfers AS transfer
        WHERE transfer.merchant_id = pot.merchant_id
          AND (
            transfer.source_pot_id = pot.id OR
            transfer.destination_pot_id = pot.id
          )
          AND transfer.status IN ('pending', 'processing')
      )
      OR EXISTS (
        SELECT 1
        FROM public.payouts AS payout
        WHERE payout.merchant_id = pot.merchant_id
          AND payout.source_pot_id = pot.id
          AND payout.status IN ('requested', 'processing')
      )
    ) THEN
      RAISE EXCEPTION 'Inactive pots must be empty with no unfinished money movements'
        USING ERRCODE = '23514';
    END IF;
  END LOOP;

  RETURN NULL;
END;
$$;


--
-- Name: pots_guard_closure_attempt(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pots_guard_closure_attempt() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.closure_attempt_id IS NOT NULL THEN
      RAISE EXCEPTION 'A new pot cannot have a closure attempt'
        USING ERRCODE = '23514';
    END IF;
  ELSIF OLD.status::text = 'active' AND NEW.status::text = 'closing' THEN
    -- New attempts get a new identity; claims and recovery keep that identity.
    NEW.closure_attempt_id := gen_random_uuid();
  ELSIF NEW.closure_attempt_id IS DISTINCT FROM OLD.closure_attempt_id THEN
    RAISE EXCEPTION 'Closure identity can only change when requesting a new closure'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: pots_preserve_identity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pots_preserve_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status::text <> 'opening'
      OR NEW.provider_pot_reference IS NOT NULL
      OR NEW.opening_started_at IS NOT NULL
      OR NEW.rib_last4 IS NOT NULL
      OR NEW.closing_started_at IS NOT NULL
      OR NEW.closed_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New pots must start with an unsent opening request'
        USING ERRCODE = '23514';
    END IF;

    NEW.created_at := statement_timestamp();
    NEW.updated_at := NEW.created_at;

    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id,
    NEW.merchant_id,
    NEW.wallet_id,
    NEW.payment_provider_id,
    NEW.ledger_account_id,
    NEW.currency,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id,
    OLD.merchant_id,
    OLD.wallet_id,
    OLD.payment_provider_id,
    OLD.ledger_account_id,
    OLD.currency,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Pot identity, ownership and ledger account are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status::text = 'closed' THEN
    IF NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'Closed pots are immutable'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status::text = 'opening' AND NEW.status::text IN ('active', 'failed')) OR
    (OLD.status::text = 'active' AND NEW.status::text = 'closing') OR
    (OLD.status::text = 'closing' AND NEW.status::text IN ('closed', 'active')) OR
    (OLD.status::text = 'failed' AND NEW.status::text = 'closed')
  ) THEN
    RAISE EXCEPTION 'Invalid pot status transition'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    statement_timestamp()
  );

  IF NEW.opening_started_at IS DISTINCT FROM OLD.opening_started_at THEN
    IF OLD.opening_started_at IS NOT NULL
      OR NEW.opening_started_at IS NULL
      OR OLD.status::text <> 'opening'
      OR NEW.status::text <> 'opening'
    THEN
      RAISE EXCEPTION 'Pot opening can only be claimed once'
        USING ERRCODE = '23514';
    END IF;

    NEW.opening_started_at := NEW.updated_at;
  END IF;

  IF OLD.provider_pot_reference IS NOT NULL
    AND NEW.provider_pot_reference IS DISTINCT FROM OLD.provider_pot_reference
  THEN
    RAISE EXCEPTION 'Pot provider reference is immutable once recorded'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.provider_pot_reference IS NULL
    AND NEW.provider_pot_reference IS NOT NULL
    AND (
      OLD.status::text <> 'opening' OR
      OLD.opening_started_at IS NULL
    )
  THEN
    RAISE EXCEPTION 'Pot provider results require a prior opening claim'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status::text = 'active' AND OLD.opening_started_at IS NULL THEN
    RAISE EXCEPTION 'Pot activation requires a prior opening claim'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.rib_last4 IS DISTINCT FROM OLD.rib_last4 AND NOT (
    OLD.rib_last4 IS NULL AND
    OLD.status::text = 'opening' AND
    NEW.status::text = 'active'
  ) THEN
    RAISE EXCEPTION 'Pot account identifier is recorded once with activation'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status::text = 'opening'
    AND NEW.status::text = 'active'
    AND NEW.rib_last4 IS NULL
  THEN
    RAISE EXCEPTION 'Pot activation requires the partner account identifier'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.closing_started_at IS DISTINCT FROM OLD.closing_started_at THEN
    IF OLD.status::text = 'closing'
      AND NEW.status::text = 'closing'
      AND OLD.closing_started_at IS NULL
      AND NEW.closing_started_at IS NOT NULL
    THEN
      NEW.closing_started_at := NEW.updated_at;
    ELSIF NOT (
      OLD.status::text = 'closing' AND
      NEW.status::text = 'active' AND
      NEW.closing_started_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Pot closure can only be claimed once'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF OLD.status::text = 'closing'
    AND NEW.status::text = 'closed'
    AND OLD.closing_started_at IS NULL
  THEN
    RAISE EXCEPTION 'Pot closure requires a recorded provider outcome'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status::text = 'closed' THEN
    NEW.closed_at := NEW.updated_at;
  ELSIF NEW.closed_at IS DISTINCT FROM OLD.closed_at THEN
    RAISE EXCEPTION 'Pot closure timestamp must match its status'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: pots_reject_delete(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.pots_reject_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Pots must be closed instead of deleted'
    USING ERRCODE = '23514';
END;
$$;


--
-- Name: product_catalog_reject_delete(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.product_catalog_reject_delete() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Product catalogue records must be archived instead of deleted'
    USING ERRCODE = '23514';
END;
$$;


--
-- Name: product_prices_preserve_identity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.product_prices_preserve_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (
    NEW.id, NEW.product_id, NEW.merchant_id, NEW.currency,
    NEW.unit_amount_minor, NEW.plan_id, NEW.pricing_type,
    NEW.billing_interval, NEW.interval_count, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id, OLD.product_id, OLD.merchant_id, OLD.currency,
    OLD.unit_amount_minor, OLD.plan_id, OLD.pricing_type,
    OLD.billing_interval, OLD.interval_count, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Price identity, amount and billing terms are immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, statement_timestamp());
  RETURN NEW;
END;
$$;


--
-- Name: products_preserve_identity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.products_preserve_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (NEW.id, NEW.merchant_id, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.merchant_id, OLD.created_at) THEN
    RAISE EXCEPTION 'Product identity and scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, statement_timestamp());
  RETURN NEW;
END;
$$;


--
-- Name: recipient_challenges_check_confirmation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recipient_challenges_check_confirmation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  confirmation public.recipient_confirmation_challenges%ROWTYPE;
  recipient public.recipients%ROWTYPE;
BEGIN
  -- Check the final state after all statements in the transaction.
  SELECT * INTO confirmation
  FROM public.recipient_confirmation_challenges
  WHERE id = NEW.id
    AND consumed_at IS NOT NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Consumed recipient challenge is unavailable'
      USING ERRCODE = '23514';
  END IF;

  SELECT * INTO recipient
  FROM public.recipients AS a
  WHERE a.id = confirmation.recipient_id
    AND a.merchant_id = confirmation.merchant_id
  FOR NO KEY UPDATE;

  IF NOT FOUND
    OR ROW(
      recipient.recipient_confirmation_id,
      recipient.recipient_confirmed_by,
      recipient.recipient_confirmed_at
    ) IS DISTINCT FROM ROW(
      confirmation.id,
      confirmation.user_id,
      confirmation.consumed_at
    )
    OR confirmation.recipient_hash IS DISTINCT FROM
      public.recipient_confirmation_hash(recipient)
  THEN
    RAISE EXCEPTION 'Consumed challenge must confirm its recipient in the same transaction'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$$;


--
-- Name: recipient_challenges_guard_lifecycle(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recipient_challenges_guard_lifecycle() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  recipient public.recipients%ROWTYPE;
  checked_at TIMESTAMPTZ;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW IS NOT DISTINCT FROM OLD THEN
      RETURN NEW;
    END IF;

    IF ROW(
      NEW.id, NEW.merchant_id, NEW.recipient_id, NEW.user_id,
      NEW.token_hash, NEW.recipient_hash, NEW.created_at, NEW.expires_at
    ) IS DISTINCT FROM ROW(
      OLD.id, OLD.merchant_id, OLD.recipient_id, OLD.user_id,
      OLD.token_hash, OLD.recipient_hash, OLD.created_at, OLD.expires_at
    ) THEN
      RAISE EXCEPTION 'Recipient challenge identity and binding are immutable'
        USING ERRCODE = '23514';
    END IF;

    IF OLD.consumed_at IS NOT NULL OR OLD.revoked_at IS NOT NULL THEN
      RAISE EXCEPTION 'Completed recipient challenges are immutable'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.revoked_at IS NOT NULL THEN
      IF NEW.consumed_at IS NOT NULL THEN
        RAISE EXCEPTION 'A recipient challenge cannot be both revoked and consumed'
          USING ERRCODE = '23514';
      END IF;

      -- Revocation is always allowed, including after expiry or disabling.
      NEW.revoked_at := clock_timestamp();
      RETURN NEW;
    END IF;

    IF NEW.consumed_at IS NULL THEN
      RAISE EXCEPTION 'Recipient challenges can only be consumed or revoked'
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.consumed_at IS NOT NULL OR NEW.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'New recipient challenges must be unused'
      USING ERRCODE = '23514';
  END IF;

  -- Repositories lock merchant, recipient, then challenge before this write.
  SELECT * INTO recipient
  FROM public.recipients AS a
  WHERE a.id = NEW.recipient_id
    AND a.merchant_id = NEW.merchant_id
  FOR NO KEY UPDATE;

  IF NOT FOUND OR recipient.recipient_status <> 'pending_confirmation' THEN
    RAISE EXCEPTION 'Recipient is unavailable for confirmation'
      USING ERRCODE = '23514';
  END IF;

  checked_at := clock_timestamp();

  IF TG_OP = 'INSERT' THEN
    NEW.created_at := checked_at;
  END IF;

  IF NEW.expires_at IS NULL
    OR NOT isfinite(NEW.expires_at)
    OR NEW.expires_at <= checked_at
  THEN
    RAISE EXCEPTION 'Recipient challenge has expired'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.recipient_hash IS DISTINCT FROM
    public.recipient_confirmation_hash(recipient)
  THEN
    RAISE EXCEPTION 'Recipient details no longer match the challenge'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Record the database time of the explicit confirmation.
    NEW.consumed_at := checked_at;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: recipient_challenges_reject_removal(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recipient_challenges_reject_removal() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Recipient challenge history cannot be removed'
    USING ERRCODE = '23514';
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: recipients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recipients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    holder_name text NOT NULL,
    bank_name text,
    rib_encrypted bytea NOT NULL,
    rib_last4 character(4) NOT NULL,
    verified boolean DEFAULT false NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    disabled_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    display_name text DEFAULT ''::text NOT NULL,
    recipient_confirmed_at timestamp with time zone,
    recipient_confirmed_by uuid,
    recipient_status public.recipient_status GENERATED ALWAYS AS (
CASE
    WHEN (disabled_at IS NOT NULL) THEN 'disabled'::public.recipient_status
    WHEN (recipient_confirmed_at IS NOT NULL) THEN 'active'::public.recipient_status
    ELSE 'pending_confirmation'::public.recipient_status
END) STORED NOT NULL,
    recipient_confirmation_id uuid,
    CONSTRAINT recipients_ciphertext_check CHECK (((octet_length(rib_encrypted) >= 1) AND (octet_length(rib_encrypted) <= 65536))),
    CONSTRAINT recipients_confirmation_check CHECK ((((recipient_confirmed_at IS NULL) AND (recipient_confirmed_by IS NULL)) OR ((recipient_confirmed_at IS NOT NULL) AND (recipient_confirmed_by IS NOT NULL) AND isfinite(recipient_confirmed_at) AND (recipient_confirmed_at >= created_at) AND (recipient_confirmed_at <= updated_at) AND ((disabled_at IS NULL) OR (recipient_confirmed_at <= disabled_at))))),
    CONSTRAINT recipients_confirmation_reference_check CHECK ((((recipient_confirmation_id IS NULL) AND (recipient_confirmed_at IS NULL) AND (recipient_confirmed_by IS NULL)) OR ((recipient_confirmation_id IS NOT NULL) AND (recipient_confirmed_at IS NOT NULL) AND (recipient_confirmed_by IS NOT NULL)))),
    CONSTRAINT recipients_default_requires_active CHECK (((NOT is_default) OR (disabled_at IS NULL))),
    CONSTRAINT recipients_display_name_check CHECK ((((char_length(display_name) >= 1) AND (char_length(display_name) <= 200)) AND (display_name ~ '[^[:space:]]'::text) AND (display_name !~ '[[:cntrl:]]'::text))),
    CONSTRAINT recipients_rib_suffix_check CHECK ((rib_last4 ~ '^[0-9]{4}$'::text)),
    CONSTRAINT recipients_timestamps_check CHECK ((isfinite(created_at) AND isfinite(updated_at) AND (updated_at >= created_at) AND ((disabled_at IS NULL) OR (isfinite(disabled_at) AND (disabled_at >= created_at) AND (disabled_at <= updated_at)))))
);


--
-- Name: COLUMN recipients.verified; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.recipients.verified IS '@deprecated Legacy flag only. Payout eligibility requires a matching payment provider account_verifications result and an active account.';


--
-- Name: COLUMN recipients.recipient_confirmed_by; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.recipients.recipient_confirmed_by IS 'Owner or admin who explicitly confirmed the recipient; legacy verified flags are unrelated.';


--
-- Name: COLUMN recipients.recipient_status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.recipients.recipient_status IS 'Recipient confirmation lifecycle; legacy ownership verification does not activate a recipient.';


--
-- Name: COLUMN recipients.recipient_confirmation_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.recipients.recipient_confirmation_id IS 'Consumed challenge matching this recipient, merchant, confirming user and exact confirmation timestamp.';


--
-- Name: recipient_confirmation_hash(public.recipients); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recipient_confirmation_hash(source_row public.recipients) RETURNS bytea
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
  SELECT sha256(
    convert_to(
      jsonb_build_object(
        'id', (source_row).id,
        'merchant_id', (source_row).merchant_id,
        'display_name', (source_row).display_name,
        'holder_name', (source_row).holder_name,
        'bank_name', (source_row).bank_name,
        'rib_encrypted', encode((source_row).rib_encrypted, 'hex'),
        'rib_last4', (source_row).rib_last4
      )::text,
      'UTF8'
    )
  );
$$;


--
-- Name: FUNCTION recipient_confirmation_hash(source_row public.recipients); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.recipient_confirmation_hash(source_row public.recipients) IS 'Canonical SHA-256 fingerprint of recipient identity and destination details; excludes lifecycle timestamps and confirmation metadata.';


--
-- Name: recipient_verifications_preserve_dispatch(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recipient_verifications_preserve_dispatch() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF ROW(
        NEW.id,
        NEW.recipient_id,
        NEW.merchant_id,
        NEW.payment_provider_id,
        NEW.method,
        NEW.provider_account_id,
        NEW.created_at
    ) IS DISTINCT FROM ROW(
        OLD.id,
        OLD.recipient_id,
        OLD.merchant_id,
        OLD.payment_provider_id,
        OLD.method,
        OLD.provider_account_id,
        OLD.created_at
    ) THEN
        RAISE EXCEPTION
            'Bank verification identity and routing are immutable'
            USING ERRCODE = '23514';
    END IF;

    IF OLD.provider_reference IS NOT NULL
        AND NEW.provider_reference
            IS DISTINCT FROM OLD.provider_reference
    THEN
        RAISE EXCEPTION
            'Partner verification reference is immutable'
            USING ERRCODE = '23514';
    END IF;

    IF OLD.dispatch_started_at IS NOT NULL THEN
        IF NEW.dispatch_started_at
            IS DISTINCT FROM OLD.dispatch_started_at
        THEN
            RAISE EXCEPTION
                'Bank verification dispatch cannot be reset'
                USING ERRCODE = '23514';
        END IF;
    ELSIF NEW.dispatch_started_at IS NOT NULL THEN
        IF OLD.provider_account_id IS NULL
            OR OLD.provider_reference IS NOT NULL
            OR NEW.provider_reference IS NOT NULL
        THEN
            RAISE EXCEPTION
                'Dispatch must be claimed before binding a payment_provider reference'
                USING ERRCODE = '23514';
        END IF;

        NEW.dispatch_started_at := statement_timestamp();
    END IF;

    IF OLD.provider_reference IS NULL
        AND NEW.provider_reference IS NOT NULL
        AND OLD.dispatch_started_at IS NULL
    THEN
        RAISE EXCEPTION
            'Bank verification has not been claimed for dispatch'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;


--
-- Name: recipients_guard_lifecycle(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.recipients_guard_lifecycle() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  confirmation public.recipient_confirmation_challenges%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.recipient_confirmation_id IS NOT NULL
      OR NEW.recipient_confirmed_at IS NOT NULL
      OR NEW.recipient_confirmed_by IS NOT NULL
      OR NEW.disabled_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'New recipients must await confirmation'
        USING ERRCODE = '23514';
    END IF;

    NEW.display_name := COALESCE(
      NULLIF(NEW.display_name, ''),
      NEW.holder_name
    );
    NEW.created_at := clock_timestamp();
    NEW.updated_at := NEW.created_at;
    RETURN NEW;
  END IF;

  IF ROW(
    NEW.id, NEW.merchant_id, NEW.holder_name,
    NEW.rib_encrypted, NEW.rib_last4, NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id, OLD.merchant_id, OLD.holder_name,
    OLD.rib_encrypted, OLD.rib_last4, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Recipient identity and creation time are immutable'
      USING ERRCODE = '23514';
  END IF;

  -- Compare input fields; recipient_status is generated after this trigger.
  IF ROW(
    NEW.display_name, NEW.bank_name, NEW.verified, NEW.is_default,
    NEW.disabled_at, NEW.recipient_confirmation_id,
    NEW.recipient_confirmed_at, NEW.recipient_confirmed_by
  ) IS NOT DISTINCT FROM ROW(
    OLD.display_name, OLD.bank_name, OLD.verified, OLD.is_default,
    OLD.disabled_at, OLD.recipient_confirmation_id,
    OLD.recipient_confirmed_at, OLD.recipient_confirmed_by
  ) THEN
    NEW.updated_at := OLD.updated_at;
    RETURN NEW;
  END IF;

  IF OLD.disabled_at IS NOT NULL THEN
    RAISE EXCEPTION 'Disabled recipients are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.recipient_confirmation_id IS NOT NULL THEN
    IF ROW(
      NEW.recipient_confirmation_id,
      NEW.recipient_confirmed_at,
      NEW.recipient_confirmed_by
    ) IS DISTINCT FROM ROW(
      OLD.recipient_confirmation_id,
      OLD.recipient_confirmed_at,
      OLD.recipient_confirmed_by
    ) THEN
      RAISE EXCEPTION 'Recipient confirmation is immutable'
        USING ERRCODE = '23514';
    END IF;

    IF public.recipient_confirmation_hash(NEW) IS DISTINCT FROM
      public.recipient_confirmation_hash(OLD)
    THEN
      RAISE EXCEPTION 'Confirmed recipient details are immutable'
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.recipient_confirmation_id IS NOT NULL THEN
    IF NEW.disabled_at IS NOT NULL THEN
      RAISE EXCEPTION 'A disabled recipient cannot be confirmed'
        USING ERRCODE = '23514';
    END IF;

    SELECT * INTO confirmation
    FROM public.recipient_confirmation_challenges AS c
    WHERE c.id = NEW.recipient_confirmation_id
      AND c.recipient_id = OLD.id
      AND c.merchant_id = OLD.merchant_id
      AND c.consumed_at IS NOT NULL
      AND c.revoked_at IS NULL
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Recipient confirmation requires its consumed challenge'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.recipient_confirmed_by IS NOT NULL
      AND NEW.recipient_confirmed_by IS DISTINCT FROM confirmation.user_id
    THEN
      RAISE EXCEPTION 'Confirming user does not match the challenge'
        USING ERRCODE = '23514';
    END IF;

    IF confirmation.recipient_hash IS DISTINCT FROM
      public.recipient_confirmation_hash(NEW)
    THEN
      RAISE EXCEPTION 'Recipient details no longer match the confirmation'
        USING ERRCODE = '23514';
    END IF;

    NEW.recipient_confirmed_by := confirmation.user_id;
    NEW.recipient_confirmed_at := confirmation.consumed_at;
  ELSIF NEW.recipient_confirmed_at IS NOT NULL
    OR NEW.recipient_confirmed_by IS NOT NULL
  THEN
    RAISE EXCEPTION 'Recipient confirmation requires a challenge reference'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    clock_timestamp(),
    NEW.recipient_confirmed_at
  );

  IF NEW.disabled_at IS NOT NULL THEN
    NEW.disabled_at := NEW.updated_at;
    NEW.is_default := false;
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: reconciliation_preserve_snapshot(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reconciliation_preserve_snapshot() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
BEGIN
    IF TG_OP <> 'INSERT' THEN
      RAISE EXCEPTION 'Reconciliation snapshots are immutable; record a new run for review' USING ERRCODE = '23514';
    END IF;
    IF NEW.request_hash IS NULL OR NEW.currency IS NULL OR NEW.currency !~ '^[A-Z]{3}$'
      OR NEW.run_key IS NULL OR NEW.run_key !~ '^[!-~]{1,255}$'
      OR NEW.statement_reference IS NULL OR NEW.statement_reference !~ '^[!-~]{1,255}$'
      OR NEW.statement_as_of IS NULL OR NOT isfinite(NEW.statement_as_of)
      OR NEW.snapshot_at IS NULL OR NOT isfinite(NEW.snapshot_at) OR NEW.statement_as_of > NEW.snapshot_at
      OR NEW.run_date IS DISTINCT FROM (NEW.statement_as_of AT TIME ZONE 'UTC')::date
      OR NEW.ledger_receivable_minor IS NULL OR NEW.ledger_receivable_minor < 0
      OR NEW.ledger_safeguard_minor < 0 OR NEW.ledger_liabilities_minor < 0 OR NEW.provider_reported_minor < 0
      OR NEW.cache_issue_count IS NULL OR NEW.cache_issue_count < 0
      OR NEW.configuration_issue_count IS NULL OR NEW.configuration_issue_count < 0
      OR NEW.unallocated_asset_minor IS NULL OR NEW.unallocated_asset_minor < 0
      OR NEW.unallocated_liabilities_minor IS NULL OR NEW.unallocated_liabilities_minor < 0
      OR NEW.journal_entry_count IS NULL OR NEW.journal_entry_count < 0
      OR NEW.high_water_entry_id IS NULL OR NEW.high_water_entry_id < 0 OR NEW.report <> '{}'::jsonb THEN
      RAISE EXCEPTION 'Reconciliation run requires a complete normalized snapshot and statement' USING ERRCODE = '23514';
    END IF;
    NEW.created_at := clock_timestamp();
    RETURN NEW;
END $_$;


--
-- Name: refunds_check_reservation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.refunds_check_reservation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  payment_key UUID;
  payment_row public.payments%ROWTYPE;
  refund_row public.refunds%ROWTYPE;
  journal public.ledger_transactions%ROWTYPE;
  committed_amount NUMERIC;
  succeeded_amount NUMERIC;
  expected_status public.payment_status;
  entry_count BIGINT;
  available_count BIGINT;
  reserved_count BIGINT;
  safeguard_count BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'refunds' THEN
    payment_key := NEW.payment_id;
  ELSIF TG_TABLE_NAME = 'payments' THEN
    payment_key := NEW.id;
  ELSE
    IF TG_TABLE_NAME = 'ledger_entries' THEN
      SELECT *
      INTO journal
      FROM public.ledger_transactions
      WHERE id = NEW.transaction_id;
    ELSE
      journal := NEW;
    END IF;

    IF journal.type = 'refund' AND journal.refund_id IS NULL THEN
      RAISE EXCEPTION 'Refund journal requires its refund reference'
        USING ERRCODE = '23514';
    END IF;

    -- Resolve reversals through their original journal first.
    -- This also detects reversals that omit or change refund references.
    IF journal.reversal_of IS NOT NULL THEN
      SELECT r.payment_id
      INTO payment_key
      FROM public.ledger_transactions original
      JOIN public.refunds r ON r.id = original.refund_id
      WHERE original.id = journal.reversal_of;
    END IF;

    IF payment_key IS NULL AND journal.refund_id IS NOT NULL THEN
      SELECT r.payment_id
      INTO payment_key
      FROM public.refunds r
      WHERE r.id = journal.refund_id;
    END IF;

    IF payment_key IS NULL THEN
      payment_key := journal.payment_id;
    END IF;
  END IF;

  IF payment_key IS NULL THEN
    RETURN NULL;
  END IF;

  -- Serialize accounting checks on the owning payment.
  SELECT *
  INTO payment_row
  FROM public.payments
  WHERE id = payment_key
  FOR NO KEY UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.refunds r
    WHERE r.payment_id = payment_key
      AND r.request_hash IS NOT NULL
  ) THEN
    RETURN NULL;
  END IF;

  IF payment_row.request_hash IS NULL
    OR payment_row.capture_transaction_id IS NULL
  THEN
    RAISE EXCEPTION 'Managed refunds require a managed captured payment'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.refunds r
    WHERE r.payment_id = payment_key
      AND r.request_hash IS NULL
  ) THEN
    RAISE EXCEPTION
      'Historical refunds require reconciliation before managed refunds'
      USING ERRCODE = '23514';
  END IF;

  SELECT
    COALESCE(
      SUM(r.amount_minor) FILTER (
        WHERE r.status IN (
          'requested',
          'processing',
          'pending',
          'succeeded'
        )
      ),
      0
    ),
    COALESCE(
      SUM(r.amount_minor) FILTER (
        WHERE r.status = 'succeeded'
      ),
      0
    )
  INTO committed_amount, succeeded_amount
  FROM public.refunds r
  WHERE r.payment_id = payment_key;

  IF committed_amount > payment_row.amount_minor::numeric THEN
    RAISE EXCEPTION 'Refund obligations exceed the original payment principal'
      USING ERRCODE = '23514';
  END IF;

  expected_status := (
    CASE
      WHEN succeeded_amount = 0 THEN 'succeeded'
      WHEN succeeded_amount = payment_row.amount_minor::numeric
        THEN 'refunded'
      ELSE 'partially_refunded'
    END
  )::public.payment_status;

  IF payment_row.amount_refunded_minor::numeric
      IS DISTINCT FROM succeeded_amount
    OR payment_row.status IS DISTINCT FROM expected_status
  THEN
    RAISE EXCEPTION
      'Payment refund total and status must match successful refunds'
      USING ERRCODE = '23514';
  END IF;

  FOR refund_row IN
    SELECT r.*
    FROM public.refunds r
    WHERE r.payment_id = payment_key
      AND r.request_hash IS NOT NULL
    ORDER BY r.id
  LOOP
    IF ROW(
      refund_row.merchant_id,
      refund_row.currency,
      refund_row.payment_provider_id,
      refund_row.wallet_id,
      refund_row.provider_account_id
    ) IS DISTINCT FROM ROW(
      payment_row.merchant_id,
      payment_row.currency,
      payment_row.payment_provider_id,
      payment_row.wallet_id,
      payment_row.provider_account_id
    ) THEN
      RAISE EXCEPTION 'Refund routing must match its original payment'
        USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.settlement_lines line
      JOIN public.settlements header
        ON header.id = line.settlement_id
      WHERE line.payment_id = payment_key
        AND line.posting_transaction_id IS NOT NULL
        AND line.matched
        AND line.amount_minor = payment_row.amount_minor
        AND line.provider_transaction_reference
          IS NOT DISTINCT FROM payment_row.provider_transaction_reference
        AND header.request_hash IS NOT NULL
        AND header.merchant_id = refund_row.merchant_id
        AND header.currency = refund_row.currency
        AND header.payment_provider_id = refund_row.payment_provider_id
        AND header.wallet_id = refund_row.wallet_id
        AND header.provider_account_id
          = refund_row.provider_account_id
    ) THEN
      RAISE EXCEPTION 'Refund requires its original fully settled payment'
        USING ERRCODE = '23514';
    END IF;

    IF refund_row.reservation_transaction_id IS NULL
      OR NOT EXISTS (
        SELECT 1
        FROM public.ledger_transactions t
        WHERE t.id = refund_row.reservation_transaction_id
          AND t.refund_id = refund_row.id
          AND t.payment_id = payment_key
          AND t.merchant_id = refund_row.merchant_id
          AND t.type = 'hold'
          AND t.reversal_of IS NULL
          AND t.payout_id IS NULL
      )
    THEN
      RAISE EXCEPTION 'Refund requires its own reservation journal'
        USING ERRCODE = '23514';
    END IF;

    SELECT
      COUNT(*),
      COUNT(*) FILTER (
        WHERE a.type = 'merchant_available'
          AND a.wallet_id = refund_row.wallet_id
          AND a.currency = refund_row.currency
          AND a.normal_balance = 'credit'
          AND NOT a.allow_negative
          AND e.currency = refund_row.currency
          AND e.direction = 'debit'
          AND e.amount_minor = refund_row.amount_minor
      ),
      COUNT(*) FILTER (
        WHERE a.type = 'merchant_reserved'
          AND a.wallet_id = refund_row.wallet_id
          AND a.currency = refund_row.currency
          AND a.normal_balance = 'credit'
          AND NOT a.allow_negative
          AND e.currency = refund_row.currency
          AND e.direction = 'credit'
          AND e.amount_minor = refund_row.amount_minor
      )
    INTO entry_count, available_count, reserved_count
    FROM public.ledger_entries e
    JOIN public.ledger_accounts a ON a.id = e.account_id
    WHERE e.transaction_id = refund_row.reservation_transaction_id;

    IF entry_count <> 2
      OR available_count <> 1
      OR reserved_count <> 1
    THEN
      RAISE EXCEPTION
        'Refund reservation must move its exact principal from available to reserved'
        USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.ledger_transactions t
      WHERE t.refund_id = refund_row.id
        AND t.id IS DISTINCT FROM refund_row.reservation_transaction_id
        AND t.id IS DISTINCT FROM refund_row.completion_transaction_id
    ) OR EXISTS (
      SELECT 1
      FROM public.ledger_transactions t
      WHERE t.reversal_of = refund_row.reservation_transaction_id
        AND t.id IS DISTINCT FROM refund_row.completion_transaction_id
    ) THEN
      RAISE EXCEPTION
        'Refund journals must link to their reservation or completion'
        USING ERRCODE = '23514';
    END IF;

    IF refund_row.status IN ('requested', 'processing', 'pending') THEN
      IF refund_row.completion_transaction_id IS NOT NULL
        OR EXISTS (
          SELECT 1
          FROM public.ledger_transactions t
          WHERE t.reversal_of = refund_row.reservation_transaction_id
        )
      THEN
        RAISE EXCEPTION 'Unfinished refund must retain its reservation'
          USING ERRCODE = '23514';
      END IF;

    ELSIF refund_row.status IN ('failed', 'canceled') THEN
      IF refund_row.completion_transaction_id IS NULL
        OR NOT EXISTS (
          SELECT 1
          FROM public.ledger_transactions t
          WHERE t.id = refund_row.completion_transaction_id
            AND t.refund_id = refund_row.id
            AND t.payment_id = payment_key
            AND t.merchant_id = refund_row.merchant_id
            AND t.type = 'adjustment'
            AND t.reversal_of = refund_row.reservation_transaction_id
            AND t.payout_id IS NULL
        )
      THEN
        RAISE EXCEPTION
          'Failed or canceled refund requires its exact reservation reversal'
          USING ERRCODE = '23514';
      END IF;

      -- Existing ledger_check_reversal() independently verifies that
      -- every reversal entry exactly inverts the original hold.

    ELSIF refund_row.status = 'succeeded' THEN
      IF refund_row.completion_transaction_id IS NULL
        OR NOT EXISTS (
          SELECT 1
          FROM public.ledger_transactions t
          WHERE t.id = refund_row.completion_transaction_id
            AND t.refund_id = refund_row.id
            AND t.payment_id = payment_key
            AND t.merchant_id = refund_row.merchant_id
            AND t.type = 'refund'
            AND t.reversal_of IS NULL
            AND t.payout_id IS NULL
        )
        OR EXISTS (
          SELECT 1
          FROM public.ledger_transactions t
          WHERE t.reversal_of = refund_row.reservation_transaction_id
        )
      THEN
        RAISE EXCEPTION
          'Successful refund requires its completion journal and an unreversed hold'
          USING ERRCODE = '23514';
      END IF;

      SELECT
        COUNT(*),
        COUNT(*) FILTER (
          WHERE a.type = 'merchant_reserved'
            AND a.wallet_id = refund_row.wallet_id
            AND a.currency = refund_row.currency
            AND a.normal_balance = 'credit'
            AND NOT a.allow_negative
            AND e.currency = refund_row.currency
            AND e.direction = 'debit'
            AND e.amount_minor = refund_row.amount_minor
        ),
        COUNT(*) FILTER (
          WHERE a.type = 'safeguarding_asset'
            AND a.payment_provider_id = refund_row.payment_provider_id
            AND a.wallet_id IS NULL
            AND a.currency = refund_row.currency
            AND a.normal_balance = 'debit'
            AND NOT a.allow_negative
            AND e.currency = refund_row.currency
            AND e.direction = 'credit'
            AND e.amount_minor = refund_row.amount_minor
        )
      INTO entry_count, reserved_count, safeguard_count
      FROM public.ledger_entries e
      JOIN public.ledger_accounts a ON a.id = e.account_id
      WHERE e.transaction_id = refund_row.completion_transaction_id;

      IF entry_count <> 2
        OR reserved_count <> 1
        OR safeguard_count <> 1
      THEN
        RAISE EXCEPTION
          'Successful refund must debit reserved principal and credit the original provider safeguard'
          USING ERRCODE = '23514';
      END IF;

    ELSE
      RAISE EXCEPTION 'Unsupported managed refund status'
        USING ERRCODE = '23514';
    END IF;

    IF refund_row.completion_transaction_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.ledger_transactions t
        WHERE t.reversal_of = refund_row.completion_transaction_id
      )
    THEN
      RAISE EXCEPTION
        'Refund completion cannot be reversed independently'
        USING ERRCODE = '23514';
    END IF;
  END LOOP;

  RETURN NULL;
END;
$$;


--
-- Name: refunds_preserve_request(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.refunds_preserve_request() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Refund history cannot be deleted'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.request_hash IS NULL
      OR NEW.idempotency_key IS NULL
      OR NEW.merchant_id IS NULL
      OR NEW.currency IS NULL
      OR NEW.payment_provider_id IS NULL
      OR NEW.wallet_id IS NULL
      OR NEW.provider_account_id IS NULL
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
    NEW.currency,
    NEW.payment_provider_id,
    NEW.wallet_id,
    NEW.provider_account_id,
    NEW.amount_minor,
    NEW.reason,
    NEW.idempotency_key,
    NEW.request_hash,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id,
    OLD.payment_id,
    OLD.merchant_id,
    OLD.currency,
    OLD.payment_provider_id,
    OLD.wallet_id,
    OLD.provider_account_id,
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
$$;


--
-- Name: review_payment_capture(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.review_payment_capture(payment_key uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  payment public.payments%ROWTYPE;
  limits public.wallet_tier_limits%ROWTYPE;
  review_reason TEXT;
  wallet_key UUID;
BEGIN
  SELECT * INTO payment
  FROM public.payments
  WHERE id = payment_key;

  IF NOT FOUND
    OR payment.request_hash IS NULL
    OR payment.status <> 'succeeded'
  THEN
    RETURN;
  END IF;

  -- Confirmed funds remain recorded; a limit breach freezes the wallet for review.
  review_reason := public.payment_capacity_error(payment.wallet_id, NULL, 0, FALSE);

  IF review_reason IS NULL THEN
    SELECT * INTO limits
    FROM public.wallet_effective_limits(payment.wallet_id);

    IF NOT FOUND THEN
      review_reason := 'limits_invalid';
    ELSIF payment.amount_minor > limits.max_single_txn_minor THEN
      review_reason := 'single_transaction_limit';
    END IF;
  END IF;

  IF review_reason IS NOT NULL THEN
    UPDATE public.wallets
    SET status = 'frozen',
      frozen_reason = 'payment_limit_review',
      updated_at = statement_timestamp()
    WHERE id = payment.wallet_id
      AND status = 'active'
    RETURNING id INTO wallet_key;

    IF FOUND THEN
      INSERT INTO public.audit_logs (merchant_id, actor, action, target, data)
      VALUES (
        payment.merchant_id,
        'system:api',
        'wallet.limit_review_required',
        'wallet:' || wallet_key::TEXT,
        jsonb_build_object()
      );
    END IF;
  END IF;
END;
$$;


--
-- Name: settlements_check_posting(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.settlements_check_posting() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  settlement_key UUID;
  settlement_row public.settlements%ROWTYPE;
  line_row public.settlement_lines%ROWTYPE;
  payment_row public.payments%ROWTYPE;
  journal public.ledger_transactions%ROWTYPE;
  line_count BIGINT;
  gross_amount NUMERIC;
  fee_amount NUMERIC;
  entry_count BIGINT;
  receivable_count BIGINT;
  safeguard_count BIGINT;
  pending_count BIGINT;
  available_count BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'settlements' THEN
    settlement_key := NEW.id;
  ELSIF TG_TABLE_NAME = 'settlement_lines' THEN
    settlement_key := NEW.settlement_id;
  ELSE
    IF TG_TABLE_NAME = 'ledger_entries' THEN
      SELECT *
      INTO journal
      FROM public.ledger_transactions
      WHERE id = NEW.transaction_id;
    ELSE
      journal := NEW;
    END IF;

    IF journal.type = 'payment_settled' AND (
      journal.payment_id IS NULL
      OR journal.refund_id IS NOT NULL
      OR journal.payout_id IS NOT NULL
      OR journal.reversal_of IS NOT NULL
    ) THEN
      RAISE EXCEPTION
        'Settlement journal requires only its original payment reference'
        USING ERRCODE = '23514';
    END IF;

    -- Resolve reversals through the original settlement journal.
    IF journal.reversal_of IS NOT NULL THEN
      SELECT line.settlement_id
      INTO settlement_key
      FROM public.settlement_lines line
      WHERE line.posting_transaction_id = journal.reversal_of;
    END IF;

    IF settlement_key IS NULL THEN
      SELECT line.settlement_id
      INTO settlement_key
      FROM public.settlement_lines line
      WHERE line.posting_transaction_id = journal.id;
    END IF;

    IF settlement_key IS NULL AND journal.type = 'payment_settled' THEN
      RAISE EXCEPTION
        'Settlement journal must link to one confirmed settlement line'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF settlement_key IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT *
  INTO settlement_row
  FROM public.settlements
  WHERE id = settlement_key;

  IF NOT FOUND OR settlement_row.request_hash IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT
    COUNT(*),
    COALESCE(SUM(line.amount_minor), 0),
    COALESCE(SUM(line.fee_minor), 0)
  INTO line_count, gross_amount, fee_amount
  FROM public.settlement_lines line
  WHERE line.settlement_id = settlement_key;

  IF line_count < 1
    OR line_count > 50
    OR gross_amount <> settlement_row.gross_minor
    OR fee_amount <> settlement_row.fees_minor
    OR gross_amount - fee_amount <> settlement_row.net_minor
  THEN
    RAISE EXCEPTION
      'Settlement totals must exactly match 1-50 full payment lines'
      USING ERRCODE = '23514';
  END IF;

  FOR line_row IN
    SELECT line.*
    FROM public.settlement_lines line
    WHERE line.settlement_id = settlement_key
    ORDER BY line.payment_id
  LOOP
    SELECT *
    INTO payment_row
    FROM public.payments
    WHERE id = line_row.payment_id;

    IF NOT FOUND
      OR payment_row.request_hash IS NULL
      OR payment_row.capture_transaction_id IS NULL
      OR payment_row.status NOT IN (
        'succeeded',
        'partially_refunded',
        'refunded'
      )
      OR ROW(
        payment_row.merchant_id,
        payment_row.payment_provider_id,
        payment_row.currency,
        payment_row.wallet_id,
        payment_row.provider_account_id,
        payment_row.provider_transaction_reference,
        payment_row.amount_minor
      ) IS DISTINCT FROM ROW(
        settlement_row.merchant_id,
        settlement_row.payment_provider_id,
        settlement_row.currency,
        settlement_row.wallet_id,
        settlement_row.provider_account_id,
        line_row.provider_transaction_reference,
        line_row.amount_minor
      )
    THEN
      RAISE EXCEPTION
        'Settlement line must match its original captured payment and routing'
        USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.settlement_lines other_line
      WHERE other_line.payment_id = line_row.payment_id
        AND other_line.id <> line_row.id
    ) THEN
      RAISE EXCEPTION
        'Payment already appears in settlement history'
        USING ERRCODE = '23514';
    END IF;

    IF line_row.posting_transaction_id IS NULL
      OR NOT EXISTS (
        SELECT 1
        FROM public.ledger_transactions t
        WHERE t.id = line_row.posting_transaction_id
          AND t.type = 'payment_settled'
          AND t.payment_id = line_row.payment_id
          AND t.merchant_id = settlement_row.merchant_id
          AND t.reversal_of IS NULL
          AND t.refund_id IS NULL
          AND t.payout_id IS NULL
      )
      OR EXISTS (
        SELECT 1
        FROM public.ledger_transactions t
        WHERE t.reversal_of = line_row.posting_transaction_id
      )
    THEN
      RAISE EXCEPTION
        'Settlement requires its immutable original posting journal'
        USING ERRCODE = '23514';
    END IF;

    SELECT
      COUNT(*),
      COUNT(*) FILTER (
        WHERE a.type = 'payment_provider_receivable'
          AND a.payment_provider_id = settlement_row.payment_provider_id
          AND a.wallet_id IS NULL
          AND a.currency = settlement_row.currency
          AND a.normal_balance = 'debit'
          AND NOT a.allow_negative
          AND e.direction = 'credit'
          AND e.currency = settlement_row.currency
          AND e.amount_minor = line_row.amount_minor
      ),
      COUNT(*) FILTER (
        WHERE a.type = 'safeguarding_asset'
          AND a.payment_provider_id = settlement_row.payment_provider_id
          AND a.wallet_id IS NULL
          AND a.currency = settlement_row.currency
          AND a.normal_balance = 'debit'
          AND NOT a.allow_negative
          AND e.direction = 'debit'
          AND e.currency = settlement_row.currency
          AND e.amount_minor = line_row.amount_minor - line_row.fee_minor
      ),
      COUNT(*) FILTER (
        WHERE a.type = 'merchant_pending'
          AND a.wallet_id = settlement_row.wallet_id
          AND a.currency = settlement_row.currency
          AND a.normal_balance = 'credit'
          AND NOT a.allow_negative
          AND e.direction = 'debit'
          AND e.currency = settlement_row.currency
          AND e.amount_minor = line_row.amount_minor
      ),
      COUNT(*) FILTER (
        WHERE a.type = 'merchant_available'
          AND a.wallet_id = settlement_row.wallet_id
          AND a.currency = settlement_row.currency
          AND a.normal_balance = 'credit'
          AND NOT a.allow_negative
          AND e.direction = 'credit'
          AND e.currency = settlement_row.currency
          AND e.amount_minor = line_row.amount_minor - line_row.fee_minor
      )
    INTO
      entry_count,
      receivable_count,
      safeguard_count,
      pending_count,
      available_count
    FROM public.ledger_entries e
    JOIN public.ledger_accounts a ON a.id = e.account_id
    WHERE e.transaction_id = line_row.posting_transaction_id;

    IF entry_count <> 4
      OR receivable_count <> 1
      OR safeguard_count <> 1
      OR pending_count <> 1
      OR available_count <> 1
    THEN
      RAISE EXCEPTION
        'Settlement must preserve its exact gross receivable/pending and net safeguard/available postings'
        USING ERRCODE = '23514';
    END IF;
  END LOOP;

  RETURN NULL;
END;
$$;


--
-- Name: settlements_guard_confirmation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.settlements_guard_confirmation() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
DECLARE
    header public.settlements%ROWTYPE;
BEGIN
    IF TG_OP <> 'INSERT' THEN
      RAISE EXCEPTION 'Settlement history is immutable; corrections require a separate accounting workflow' USING ERRCODE = '23514';
    END IF;
    IF TG_TABLE_NAME = 'settlements' THEN
      IF NEW.request_hash IS NULL OR NEW.wallet_id IS NULL OR NEW.provider_account_id IS NULL
        OR NEW.provider_reference IS NULL OR NEW.provider_reference !~ '^[!-~]{1,255}$'
        OR NEW.confirmation_source IS NULL OR NEW.confirmation_source NOT IN ('provider_report', 'partner_report', 'reconciliation')
        OR NEW.settled_at IS NULL OR NOT isfinite(NEW.settled_at)
        OR NOT isfinite(NEW.period_start) OR NOT isfinite(NEW.period_end) OR NEW.period_start > NEW.period_end
        OR NEW.gross_minor <= 0 OR NEW.fees_minor < 0 OR NEW.net_minor <= 0 OR NEW.report_file_key IS NOT NULL THEN
        RAISE EXCEPTION 'New settlements require normalized confirmed totals, routing and references' USING ERRCODE = '23514';
      END IF;
      NEW.created_at := statement_timestamp();
    ELSE
      SELECT * INTO header FROM public.settlements WHERE id = NEW.settlement_id FOR KEY SHARE;
      IF NOT FOUND OR header.request_hash IS NULL OR NEW.payment_id IS NULL OR NOT NEW.matched
        OR NEW.posting_transaction_id IS NULL OR NEW.amount_minor <= 0 OR NEW.fee_minor < 0
        OR NEW.fee_minor >= NEW.amount_minor THEN
        RAISE EXCEPTION 'Settlement lines require a matched full payment and its journal' USING ERRCODE = '23514';
      END IF;
    END IF;
    RETURN NEW;
END $_$;


--
-- Name: storage_files_preserve_identity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.storage_files_preserve_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(
    NEW.id, NEW.merchant_id, NEW.created_by_user_id, NEW.purpose,
    NEW.object_key, NEW.filename, NEW.content_type, NEW.size_bytes, NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id, OLD.merchant_id, OLD.created_by_user_id, OLD.purpose,
    OLD.object_key, OLD.filename, OLD.content_type, OLD.size_bytes, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'File identity, ownership and upload metadata are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.status <> 'pending' AND
    ROW(NEW.status, NEW.etag) IS DISTINCT FROM ROW(OLD.status, OLD.etag) THEN
    RAISE EXCEPTION 'Completed file status and ETag are immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := statement_timestamp();
  RETURN NEW;
END;
$$;


--
-- Name: subscription_invoices_check_items(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.subscription_invoices_check_items() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  invoice_key UUID;
  bill public.invoices%ROWTYPE;
  billed_quantity BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'invoices' THEN
    invoice_key := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    invoice_key := OLD.invoice_id;
  ELSE
    invoice_key := NEW.invoice_id;
  END IF;

  SELECT * INTO bill
  FROM public.invoices
  WHERE id = invoice_key;

  IF NOT FOUND OR bill.subscription_id IS NULL OR bill.issued_at IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(SUM(quantity), 0)
  INTO billed_quantity
  FROM public.invoice_items
  WHERE invoice_id = invoice_key
    AND price_id = bill.subscription_price_id;

  IF billed_quantity <> bill.subscription_quantity THEN
    RAISE EXCEPTION 'Subscription invoice must include its agreed quantity and price'
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$$;


--
-- Name: subscriptions_preserve_contract(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.subscriptions_preserve_contract() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.canceled_at IS NOT NULL THEN
      RAISE EXCEPTION 'Subscriptions must start pending'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  END IF;

  IF (
    NEW.id, NEW.merchant_id, NEW.customer_id, NEW.currency, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id, OLD.merchant_id, OLD.customer_id, OLD.currency, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Subscription identity and customer scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF (NEW.price_id, NEW.quantity, NEW.billing_anchor_at)
     IS DISTINCT FROM
     (OLD.price_id, OLD.quantity, OLD.billing_anchor_at)
     AND NEW.current_period_start = OLD.current_period_start THEN
    RAISE EXCEPTION 'Price changes require a new billing period'
      USING ERRCODE = '23514';
  END IF;

  IF (NEW.current_period_start, NEW.current_period_end)
     IS DISTINCT FROM
     (OLD.current_period_start, OLD.current_period_end) THEN
    IF OLD.status = 'canceled'
      OR OLD.cancel_at_period_end
      OR NEW.current_period_start < OLD.current_period_end THEN
      RAISE EXCEPTION 'Subscription periods cannot overlap or advance after cancellation'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    (OLD.status = 'pending' AND NEW.status IN ('active', 'canceled'))
    OR
    (OLD.status = 'active' AND NEW.status IN ('past_due', 'paused', 'canceled'))
    OR
    (OLD.status = 'past_due' AND NEW.status IN ('active', 'paused', 'canceled'))
    OR
    (OLD.status = 'paused' AND NEW.status IN ('active', 'canceled'))
  ) THEN
    RAISE EXCEPTION 'Invalid subscription status transition'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status = 'canceled' AND OLD.status <> 'canceled' THEN
    NEW.canceled_at := clock_timestamp();
    NEW.cancel_at_period_end := false;
    NEW.next_invoice_at := NULL;
  ELSIF NEW.canceled_at IS DISTINCT FROM OLD.canceled_at THEN
    RAISE EXCEPTION 'Subscription cancellation timestamp is managed by the database'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(OLD.updated_at, clock_timestamp());
  RETURN NEW;
END;
$$;


--
-- Name: subscriptions_require_recurring_price(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.subscriptions_require_recurring_price() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  price public.product_prices%ROWTYPE;
BEGIN
  SELECT * INTO price
  FROM public.product_prices
  WHERE id = NEW.price_id;

  IF NOT FOUND OR price.pricing_type <> 'recurring' THEN
    RAISE EXCEPTION 'Subscriptions require a recurring price'
      USING ERRCODE = '23514';
  END IF;

  PERFORM 1
  FROM public.products
  WHERE id = price.product_id AND active
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subscriptions require an active product'
      USING ERRCODE = '23514';
  END IF;

  IF price.plan_id IS NOT NULL THEN
    PERFORM 1
    FROM public.plans
    WHERE id = price.plan_id AND active
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Subscriptions require an active plan'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  PERFORM 1
  FROM public.product_prices
  WHERE id = price.id AND active
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subscriptions require an active price'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


--
-- Name: tax_rates_preserve_definition(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tax_rates_preserve_definition() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (
    NEW.id,
    NEW.merchant_id,
    NEW.percentage,
    NEW.inclusive,
    NEW.country,
    NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id,
    OLD.merchant_id,
    OLD.percentage,
    OLD.inclusive,
    OLD.country,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION
      'Tax rate identity, scope, percentage, inclusion and country are immutable'
      USING ERRCODE = '23514';
  END IF;

  NEW.updated_at := GREATEST(
    OLD.updated_at,
    statement_timestamp()
  );

  RETURN NEW;
END;
$$;


--
-- Name: verification_cases_bind_subject(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.verification_cases_bind_subject() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.kind = 'kyc' AND NEW.subject_user_id IS NULL THEN
    RAISE EXCEPTION 'Personal verification requires a subject' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.subject_user_id IS DISTINCT FROM OLD.subject_user_id THEN
    RAISE EXCEPTION 'Verification subject is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;


--
-- Name: verification_cases_preserve_identity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.verification_cases_preserve_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF ROW(
    NEW.id,
    NEW.sequence_number,
    NEW.merchant_id,
    NEW.provider_environment,
    NEW.kind,
    NEW.provider_code,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.id,
    OLD.sequence_number,
    OLD.merchant_id,
    OLD.provider_environment,
    OLD.kind,
    OLD.provider_code,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Verification case identity and scope are immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.version IS DISTINCT FROM OLD.version THEN
    RAISE EXCEPTION 'Verification case version is managed by the database'
      USING ERRCODE = '23514';
  END IF;

  NEW.version := OLD.version + 1;
  NEW.updated_at := statement_timestamp();

  RETURN NEW;
END;
$$;


--
-- Name: verification_cases_reject_removal(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.verification_cases_reject_removal() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'Verification case history cannot be removed'
    USING ERRCODE = '23514';
END;
$$;


--
-- Name: wallet_effective_limits(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.wallet_effective_limits(wallet_key uuid) RETURNS TABLE(tier public.wallet_tier, max_balance_minor bigint, max_monthly_in_minor bigint, max_single_txn_minor bigint, requires_verified_rib boolean, description text)
    LANGUAGE plpgsql
    AS $$
DECLARE
  wallet public.wallets%ROWTYPE;
  business public.main_account_openings%ROWTYPE;
  lock_policy BOOLEAN := NOT current_setting('transaction_read_only')::BOOLEAN;
BEGIN
  SELECT * INTO wallet
  FROM public.wallets
  WHERE id = wallet_key;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT * INTO business
  FROM public.main_account_openings
  WHERE wallet_id = wallet.id;

  IF FOUND THEN
    -- Money writes hold the policy until commit; read-only transactions use
    -- their snapshot and cannot modify money.
    IF lock_policy THEN
      PERFORM 1
      FROM public.account_limit_profiles AS profile
      WHERE profile.id = business.limit_profile_id
      FOR SHARE OF profile;
    END IF;

    RETURN QUERY
    SELECT
      wallet.tier,
      profile.max_balance_minor,
      profile.max_monthly_in_minor,
      profile.max_single_txn_minor,
      FALSE,
      'Main account limits'::TEXT
    FROM public.account_limit_profiles AS profile
    WHERE profile.id = business.limit_profile_id
      AND profile.payment_provider_id = wallet.payment_provider_id
      AND profile.currency = wallet.currency
      AND business.merchant_id = wallet.merchant_id
      AND business.payment_provider_id = wallet.payment_provider_id
      AND business.currency = wallet.currency
      AND business.status = 'active'
      AND profile.max_balance_minor > 0
      AND profile.max_monthly_in_minor > 0
      AND profile.max_single_txn_minor > 0;

    RETURN;
  END IF;

  IF lock_policy THEN
    PERFORM 1
    FROM public.wallet_tier_limits AS limits
    WHERE limits.tier = wallet.tier
    FOR SHARE OF limits;
  END IF;

  RETURN QUERY
  SELECT
    limits.tier,
    limits.max_balance_minor,
    limits.max_monthly_in_minor,
    limits.max_single_txn_minor,
    limits.requires_verified_rib,
    limits.description
  FROM public.wallet_tier_limits AS limits
  WHERE limits.tier = wallet.tier
    AND limits.max_balance_minor > 0
    AND limits.max_monthly_in_minor > 0
    AND limits.max_single_txn_minor > 0;
END;
$$;


--
-- Name: FUNCTION wallet_effective_limits(wallet_key uuid); Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON FUNCTION public.wallet_effective_limits(wallet_key uuid) IS 'Resolves business-profile or legacy wallet-tier limits; locks the policy row in read-write transactions and supports read-only snapshots.';


--
-- Name: wallet_preserve_identity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.wallet_preserve_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF ROW(NEW.id, NEW.merchant_id, NEW.currency)
        IS DISTINCT FROM ROW(OLD.id, OLD.merchant_id, OLD.currency)
    THEN
        RAISE EXCEPTION 'Wallet identity, owner and currency are immutable'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END $$;


--
-- Name: wallet_preserve_payment_provider(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.wallet_preserve_payment_provider() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.payment_provider_id IS DISTINCT FROM OLD.payment_provider_id THEN
        RAISE EXCEPTION 'Wallet safeguarding payment_provider is immutable'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;


--
-- Name: account_applications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_applications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    payment_provider_id smallint NOT NULL,
    currency character(3) DEFAULT 'MAD'::bpchar NOT NULL,
    status public.account_application_status DEFAULT 'draft'::public.account_application_status NOT NULL,
    business_type public.merchant_type NOT NULL,
    legal_name text NOT NULL,
    registration_number text NOT NULL,
    tax_identifier text,
    activity text NOT NULL,
    address_line text NOT NULL,
    city text NOT NULL,
    expected_monthly_volume_minor bigint NOT NULL,
    provider_application_reference text,
    created_by uuid NOT NULL,
    submitted_by uuid,
    submitted_at timestamp with time zone,
    submission_started_at timestamp with time zone,
    under_review_at timestamp with time zone,
    decided_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT account_applications_currency_check CHECK ((currency = 'MAD'::bpchar)),
    CONSTRAINT account_applications_provider_reference_check CHECK (((provider_application_reference IS NULL) OR ((provider_application_reference ~ '^[!-~]{1,255}$'::text) AND (submission_started_at IS NOT NULL)))),
    CONSTRAINT account_applications_state_check CHECK ((((status = 'draft'::public.account_application_status) AND (submitted_by IS NULL) AND (submitted_at IS NULL) AND (submission_started_at IS NULL) AND (under_review_at IS NULL) AND (decided_at IS NULL)) OR ((status = 'submitted'::public.account_application_status) AND (submitted_by IS NOT NULL) AND (submitted_at IS NOT NULL) AND (under_review_at IS NULL) AND (decided_at IS NULL)) OR ((status = 'under_review'::public.account_application_status) AND (submitted_by IS NOT NULL) AND (submitted_at IS NOT NULL) AND (submission_started_at IS NOT NULL) AND (provider_application_reference IS NOT NULL) AND (under_review_at IS NOT NULL) AND (decided_at IS NULL)) OR ((status = ANY (ARRAY['approved'::public.account_application_status, 'rejected'::public.account_application_status])) AND (submitted_by IS NOT NULL) AND (submitted_at IS NOT NULL) AND (submission_started_at IS NOT NULL) AND (provider_application_reference IS NOT NULL) AND (decided_at IS NOT NULL)))),
    CONSTRAINT account_applications_text_check CHECK ((((char_length(legal_name) >= 1) AND (char_length(legal_name) <= 200)) AND (legal_name ~ '[^[:space:]]'::text) AND (legal_name !~ '[[:cntrl:]]'::text) AND ((char_length(registration_number) >= 1) AND (char_length(registration_number) <= 64)) AND (registration_number ~ '[^[:space:]]'::text) AND (registration_number !~ '[[:cntrl:]]'::text) AND ((tax_identifier IS NULL) OR (((char_length(tax_identifier) >= 1) AND (char_length(tax_identifier) <= 64)) AND (tax_identifier ~ '[^[:space:]]'::text) AND (tax_identifier !~ '[[:cntrl:]]'::text))) AND ((char_length(activity) >= 1) AND (char_length(activity) <= 200)) AND (activity ~ '[^[:space:]]'::text) AND (activity !~ '[[:cntrl:]]'::text) AND ((char_length(address_line) >= 1) AND (char_length(address_line) <= 300)) AND (address_line ~ '[^[:space:]]'::text) AND (address_line !~ '[[:cntrl:]]'::text) AND ((char_length(city) >= 1) AND (char_length(city) <= 100)) AND (city ~ '[^[:space:]]'::text) AND (city !~ '[[:cntrl:]]'::text))),
    CONSTRAINT account_applications_timestamps_check CHECK ((isfinite(created_at) AND isfinite(updated_at) AND (updated_at >= created_at) AND ((submitted_at IS NULL) OR (isfinite(submitted_at) AND (submitted_at >= created_at) AND (submitted_at <= updated_at))) AND ((submission_started_at IS NULL) OR (isfinite(submission_started_at) AND (submission_started_at >= submitted_at) AND (submission_started_at <= updated_at))) AND ((under_review_at IS NULL) OR (isfinite(under_review_at) AND (under_review_at >= submission_started_at) AND (under_review_at <= updated_at))) AND ((decided_at IS NULL) OR (isfinite(decided_at) AND (decided_at >= submission_started_at) AND (decided_at <= updated_at))))),
    CONSTRAINT account_applications_volume_check CHECK ((expected_monthly_volume_minor > 0))
);


--
-- Name: TABLE account_applications; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.account_applications IS 'Account onboarding attempts with a partner. No identity documents, scans or raw provider payloads are stored.';


--
-- Name: account_balances; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_balances (
    account_id uuid NOT NULL,
    balance_minor bigint DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: account_limit_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_limit_profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    payment_provider_id smallint NOT NULL,
    currency character(3) DEFAULT 'MAD'::bpchar NOT NULL,
    max_balance_minor bigint NOT NULL,
    max_monthly_in_minor bigint NOT NULL,
    max_single_txn_minor bigint NOT NULL,
    CONSTRAINT account_limit_profiles_balance_positive CHECK ((max_balance_minor > 0)),
    CONSTRAINT account_limit_profiles_currency_check CHECK ((currency = 'MAD'::bpchar)),
    CONSTRAINT account_limit_profiles_monthly_incoming_positive CHECK ((max_monthly_in_minor > 0)),
    CONSTRAINT account_limit_profiles_single_transaction_positive CHECK ((max_single_txn_minor > 0))
);


--
-- Name: TABLE account_limit_profiles; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.account_limit_profiles IS 'Provider-specific account limits shared by Main and its pots.';


--
-- Name: COLUMN account_limit_profiles.max_monthly_in_minor; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.account_limit_profiles.max_monthly_in_minor IS 'Maximum incoming volume per UTC calendar month; internal account transfers do not count.';


--
-- Name: account_reconciliations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_reconciliations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    wallet_id uuid NOT NULL,
    pot_id uuid,
    payment_provider_id smallint NOT NULL,
    currency character(3) NOT NULL,
    provider_account_reference text NOT NULL,
    run_key text NOT NULL,
    request_hash text NOT NULL,
    statement_reference text NOT NULL,
    statement_as_of timestamp with time zone NOT NULL,
    snapshot_at timestamp with time zone NOT NULL,
    provider_reported_minor bigint NOT NULL,
    ledger_balance_minor bigint NOT NULL,
    in_flight_minor bigint NOT NULL,
    difference_minor numeric GENERATED ALWAYS AS ((((provider_reported_minor)::numeric - (ledger_balance_minor)::numeric) - (in_flight_minor)::numeric)) STORED,
    status text GENERATED ALWAYS AS (
CASE
    WHEN ((provider_reported_minor)::numeric = ((ledger_balance_minor)::numeric + (in_flight_minor)::numeric)) THEN 'reconciled'::text
    ELSE 'mismatch'::text
END) STORED,
    high_water_entry_id bigint NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT account_reconciliations_amounts_check CHECK (((provider_reported_minor >= 0) AND (ledger_balance_minor >= 0) AND (in_flight_minor >= 0) AND (high_water_entry_id >= 0))),
    CONSTRAINT account_reconciliations_cutoff_check CHECK ((isfinite(statement_as_of) AND isfinite(snapshot_at) AND (statement_as_of <= snapshot_at) AND (snapshot_at <= created_at))),
    CONSTRAINT account_reconciliations_references_check CHECK (((provider_account_reference ~ '^[!-~]{1,255}$'::text) AND (run_key ~ '^[!-~]{1,255}$'::text) AND (statement_reference ~ '^[!-~]{1,255}$'::text) AND (request_hash ~ '^[a-f0-9]{64}$'::text)))
);


--
-- Name: payment_provider_callbacks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_provider_callbacks (
    id bigint NOT NULL,
    payment_provider_id smallint NOT NULL,
    dedupe_key text NOT NULL,
    payment_id uuid,
    raw_body text DEFAULT ''::text NOT NULL,
    headers jsonb DEFAULT '{}'::jsonb NOT NULL,
    signature_valid boolean NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    processed_at timestamp with time zone,
    process_error text,
    attempts integer DEFAULT 0 NOT NULL,
    next_attempt_at timestamp with time zone,
    normalized_payload jsonb,
    body_sha256 text,
    body_bytes integer,
    CONSTRAINT payment_provider_callbacks_attempts_nonnegative CHECK ((attempts >= 0)),
    CONSTRAINT payment_provider_callbacks_body_metadata_check CHECK ((((body_sha256 IS NULL) AND (body_bytes IS NULL)) OR ((body_sha256 IS NOT NULL) AND (body_bytes IS NOT NULL) AND (body_sha256 ~ '^[0-9a-f]{64}$'::text) AND (body_bytes >= 0)))),
    CONSTRAINT payment_provider_callbacks_body_storage_check CHECK (((body_sha256 IS NULL) OR (((raw_body = ''::text) AND (headers = '{}'::jsonb) AND ((normalized_payload IS NOT NULL) OR (processed_at IS NOT NULL))) IS TRUE))),
    CONSTRAINT payment_provider_callbacks_normalized_payload_check CHECK (((normalized_payload IS NULL) OR ((signature_valid AND (body_sha256 IS NOT NULL) AND (jsonb_typeof(normalized_payload) = 'object'::text)) IS TRUE)))
);


--
-- Name: COLUMN payment_provider_callbacks.raw_body; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.payment_provider_callbacks.raw_body IS 'Legacy callback storage. New-format records use an empty string.';


--
-- Name: COLUMN payment_provider_callbacks.normalized_payload; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.payment_provider_callbacks.normalized_payload IS 'Authenticated normalized payment callback. Validated against the shared callback contract.';


--
-- Name: COLUMN payment_provider_callbacks.body_sha256; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.payment_provider_callbacks.body_sha256 IS 'SHA-256 of the original request body; request content is not retained for new-format records.';


--
-- Name: COLUMN payment_provider_callbacks.body_bytes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.payment_provider_callbacks.body_bytes IS 'Original request body size in bytes.';


--
-- Name: acquirer_callbacks_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.acquirer_callbacks_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: acquirer_callbacks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.acquirer_callbacks_id_seq OWNED BY public.payment_provider_callbacks.id;


--
-- Name: api_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.api_keys (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    prefix text NOT NULL,
    key_hash text NOT NULL,
    last_used_at timestamp with time zone,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    label text DEFAULT 'API key'::text NOT NULL,
    permissions public.api_key_permission[] DEFAULT ARRAY[]::public.api_key_permission[] NOT NULL,
    expires_at timestamp with time zone,
    CONSTRAINT api_keys_expiry_after_creation CHECK (((expires_at IS NULL) OR (expires_at > created_at))),
    CONSTRAINT api_keys_granted_permissions_require_expiry CHECK (((cardinality(permissions) = 0) OR (expires_at IS NOT NULL))),
    CONSTRAINT api_keys_label_present CHECK ((length(btrim(label)) > 0)),
    CONSTRAINT api_keys_permissions_no_null_elements CHECK ((array_position(permissions, NULL::public.api_key_permission) IS NULL)),
    CONSTRAINT api_keys_withdrawn_permissions_check CHECK ((NOT ((permissions)::text[] && ARRAY['pots:read'::text, 'pots:write'::text])))
);


--
-- Name: COLUMN api_keys.permissions; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.api_keys.permissions IS 'Explicit permissions. Empty means no access; write does not implicitly grant read.';


--
-- Name: COLUMN api_keys.expires_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.api_keys.expires_at IS 'Required for granted permissions. Authentication must reject expired, revoked or unscoped keys.';


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id bigint NOT NULL,
    actor text NOT NULL,
    merchant_id uuid,
    action text NOT NULL,
    target text,
    ip inet,
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: audit_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.audit_logs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: audit_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.audit_logs_id_seq OWNED BY public.audit_logs.id;


--
-- Name: auth_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    token_hash bytea NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    idle_expires_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    CONSTRAINT auth_sessions_expiry_order CHECK (((expires_at > created_at) AND (idle_expires_at > created_at) AND (idle_expires_at <= expires_at))),
    CONSTRAINT auth_sessions_token_hash_length CHECK ((octet_length(token_hash) = 32))
);


--
-- Name: auth_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    purpose public.auth_token_purpose NOT NULL,
    token_hash bytea NOT NULL,
    email public.citext NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    consumed_at timestamp with time zone,
    revoked_at timestamp with time zone,
    CONSTRAINT auth_tokens_expiry_order CHECK ((expires_at > created_at)),
    CONSTRAINT auth_tokens_token_hash_length CHECK ((octet_length(token_hash) = 32))
);


--
-- Name: chat_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.chat_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    user_id uuid NOT NULL,
    session_id uuid NOT NULL,
    request_encrypted text NOT NULL,
    result_encrypted text,
    status text DEFAULT 'queued'::text NOT NULL,
    failure_code text,
    attempts integer DEFAULT 0 NOT NULL,
    lease_token uuid,
    lease_expires_at timestamp with time zone,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    next_attempt_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT chat_runs_attempts_check CHECK (((attempts >= 0) AND (attempts <= 3))),
    CONSTRAINT chat_runs_failure_code CHECK ((failure_code = ANY (ARRAY['access_denied'::text, 'chat_unavailable'::text, 'internal_error'::text]))),
    CONSTRAINT chat_runs_state CHECK ((((status = 'queued'::text) AND (started_at IS NULL) AND (completed_at IS NULL) AND (result_encrypted IS NULL) AND (failure_code IS NULL) AND (lease_token IS NULL) AND (lease_expires_at IS NULL)) OR ((status = 'running'::text) AND (started_at IS NOT NULL) AND (completed_at IS NULL) AND (result_encrypted IS NULL) AND (failure_code IS NULL) AND (lease_token IS NOT NULL) AND (lease_expires_at IS NOT NULL)) OR ((status = 'succeeded'::text) AND (started_at IS NOT NULL) AND (completed_at IS NOT NULL) AND (result_encrypted IS NOT NULL) AND (failure_code IS NULL) AND (lease_token IS NULL) AND (lease_expires_at IS NULL)) OR ((status = 'failed'::text) AND (completed_at IS NOT NULL) AND (result_encrypted IS NULL) AND (failure_code IS NOT NULL) AND (lease_token IS NULL) AND (lease_expires_at IS NULL))))
);


--
-- Name: TABLE chat_runs; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.chat_runs IS 'Private user-requested chat runs. Request/result are encrypted; the shared job queue carries IDs only.';


--
-- Name: checkout_line_item_taxes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.checkout_line_item_taxes (
    checkout_line_item_id bigint NOT NULL,
    checkout_session_id uuid NOT NULL,
    merchant_id uuid NOT NULL,
    currency character(3) NOT NULL,
    tax_rate_id uuid NOT NULL,
    display_name text NOT NULL,
    country text NOT NULL,
    percentage numeric NOT NULL,
    inclusive boolean NOT NULL,
    taxable_amount_minor bigint NOT NULL,
    amount_minor bigint NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT checkout_line_item_taxes_amounts CHECK (((taxable_amount_minor >= 0) AND (amount_minor >= 0))),
    CONSTRAINT checkout_line_item_taxes_country CHECK ((country ~ '^[A-Z]{2}$'::text)),
    CONSTRAINT checkout_line_item_taxes_created_at CHECK (isfinite(created_at)),
    CONSTRAINT checkout_line_item_taxes_display_name CHECK ((((length(display_name) >= 1) AND (length(display_name) <= 200)) AND (display_name ~ '[^[:space:]]'::text) AND (display_name !~ '[[:cntrl:]]'::text))),
    CONSTRAINT checkout_line_item_taxes_percentage CHECK ((((percentage >= (0)::numeric) AND (percentage <= (100)::numeric)) AND (percentage = round(percentage, 2))))
);


--
-- Name: TABLE checkout_line_item_taxes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.checkout_line_item_taxes IS 'One frozen VAT snapshot per taxed checkout line. Zero-percent selections also require a snapshot.';


--
-- Name: COLUMN checkout_line_item_taxes.taxable_amount_minor; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.checkout_line_item_taxes.taxable_amount_minor IS 'Discounted line amount excluding included VAT, expressed in currency minor units.';


--
-- Name: checkout_line_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.checkout_line_items (
    id bigint NOT NULL,
    checkout_session_id uuid NOT NULL,
    name text NOT NULL,
    quantity integer DEFAULT 1 NOT NULL,
    unit_amount_minor bigint NOT NULL,
    image_url text,
    merchant_id uuid NOT NULL,
    currency character(3) NOT NULL,
    line_amount_minor bigint GENERATED ALWAYS AS (((quantity)::bigint * unit_amount_minor)) STORED,
    discount_minor bigint DEFAULT 0 NOT NULL,
    tax_rate_override boolean DEFAULT false NOT NULL,
    tax_rate_id uuid,
    CONSTRAINT checkout_line_items_discount CHECK (((discount_minor >= 0) AND (discount_minor <= line_amount_minor))),
    CONSTRAINT checkout_line_items_quantity_check CHECK ((quantity > 0)),
    CONSTRAINT checkout_line_items_tax_selection CHECK ((tax_rate_override OR (tax_rate_id IS NULL))),
    CONSTRAINT checkout_line_items_unit_amount_minor_check CHECK ((unit_amount_minor >= 0))
);


--
-- Name: COLUMN checkout_line_items.tax_rate_override; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.checkout_line_items.tax_rate_override IS 'False inherits the checkout default. True uses tax_rate_id; true with null explicitly selects no tax.';


--
-- Name: checkout_line_items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.checkout_line_items_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: checkout_line_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.checkout_line_items_id_seq OWNED BY public.checkout_line_items.id;


--
-- Name: checkout_origins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.checkout_origins (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    origin text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT checkout_origins_https CHECK ((origin ~~ 'https://%'::text)),
    CONSTRAINT checkout_origins_origin_format CHECK ((((octet_length(origin) >= 1) AND (octet_length(origin) <= 2048)) AND (origin = lower(origin)) AND (origin ~ '^https?://[^/?#@*[:space:][:cntrl:]]+$'::text))),
    CONSTRAINT checkout_origins_timestamps CHECK ((updated_at >= created_at))
);


--
-- Name: TABLE checkout_origins; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.checkout_origins IS 'Approved HTTPS checkout return origins, scoped to the merchant.';


--
-- Name: COLUMN checkout_origins.origin; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.checkout_origins.origin IS 'Canonical URL.origin: scheme, host and optional port. Application code validates and canonicalizes the URL before writing.';


--
-- Name: COLUMN checkout_origins.active; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.checkout_origins.active IS 'Only active rows may authorize checkout success and cancel destinations.';


--
-- Name: checkout_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.checkout_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    status public.checkout_status DEFAULT 'open'::public.checkout_status NOT NULL,
    payment_link_id uuid,
    payment_id uuid,
    public_token text NOT NULL,
    amount_minor bigint NOT NULL,
    currency character(3) DEFAULT 'MAD'::bpchar NOT NULL,
    locale text DEFAULT 'fr'::text NOT NULL,
    customer_email text,
    customer_phone text,
    customer_name text,
    success_url text,
    cancel_url text,
    branding jsonb DEFAULT '{}'::jsonb NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '24:00:00'::interval) NOT NULL,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    wallet_id uuid,
    payment_redirect_encrypted text,
    customer_id uuid,
    invoice_id uuid,
    tax_calculation text DEFAULT 'manual'::text NOT NULL,
    default_tax_rate_id uuid,
    subtotal_minor bigint NOT NULL,
    discount_minor bigint DEFAULT 0 NOT NULL,
    tax_minor bigint DEFAULT 0 NOT NULL,
    inclusive_tax_minor bigint DEFAULT 0 NOT NULL,
    issuer_vat_status text,
    quote_xid xid8 DEFAULT pg_current_xact_id(),
    CONSTRAINT checkout_sessions_amount_minor_check CHECK ((amount_minor > 0)),
    CONSTRAINT checkout_sessions_calculated_issuer CHECK (((tax_calculation = 'manual'::text) OR (issuer_vat_status IS NOT NULL))),
    CONSTRAINT checkout_sessions_issuer_vat_status CHECK ((issuer_vat_status = ANY (ARRAY['registered'::text, 'exempt'::text, 'out_of_scope'::text]))),
    CONSTRAINT checkout_sessions_manual_quote CHECK (((tax_calculation = 'rates'::text) OR ((discount_minor = 0) AND (tax_minor = 0) AND (inclusive_tax_minor = 0) AND (issuer_vat_status IS NULL)))),
    CONSTRAINT checkout_sessions_manual_tax_fields CHECK (((tax_calculation = 'rates'::text) OR (default_tax_rate_id IS NULL))),
    CONSTRAINT checkout_sessions_quote_amounts CHECK (((subtotal_minor >= 0) AND (discount_minor >= 0) AND (discount_minor <= subtotal_minor) AND (tax_minor >= 0) AND (inclusive_tax_minor >= 0) AND (inclusive_tax_minor <= tax_minor))),
    CONSTRAINT checkout_sessions_quote_total CHECK (((amount_minor)::numeric = ((((subtotal_minor)::numeric - (discount_minor)::numeric) + (tax_minor)::numeric) - (inclusive_tax_minor)::numeric))),
    CONSTRAINT checkout_sessions_redirect_payment_check CHECK (((payment_redirect_encrypted IS NULL) OR ((payment_id IS NOT NULL) AND ((octet_length(payment_redirect_encrypted) >= 1) AND (octet_length(payment_redirect_encrypted) <= 524288))))),
    CONSTRAINT checkout_sessions_registered_tax CHECK (((NOT (issuer_vat_status IS DISTINCT FROM 'registered'::text)) OR ((default_tax_rate_id IS NULL) AND (tax_minor = 0) AND (inclusive_tax_minor = 0)))),
    CONSTRAINT checkout_sessions_tax_calculation CHECK ((tax_calculation = ANY (ARRAY['manual'::text, 'rates'::text])))
);


--
-- Name: COLUMN checkout_sessions.amount_minor; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.checkout_sessions.amount_minor IS 'Frozen payable amount. Inclusive VAT is already contained in quoted prices and must not be added again.';


--
-- Name: COLUMN checkout_sessions.wallet_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.checkout_sessions.wallet_id IS 'Pinned destination wallet. Legacy unbound sessions must not submit payments.';


--
-- Name: COLUMN checkout_sessions.payment_redirect_encrypted; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.checkout_sessions.payment_redirect_encrypted IS 'Encrypted hosted-payment redirect, authenticated to merchant, checkout and payment. Never expose in default projections.';


--
-- Name: COLUMN checkout_sessions.default_tax_rate_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.checkout_sessions.default_tax_rate_id IS 'Resolved tax selection for this checkout quote, independent of subsequent merchant default changes.';


--
-- Name: COLUMN checkout_sessions.tax_minor; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.checkout_sessions.tax_minor IS 'Total quoted VAT, including both inclusive and exclusive amounts.';


--
-- Name: COLUMN checkout_sessions.issuer_vat_status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.checkout_sessions.issuer_vat_status IS 'Merchant VAT treatment frozen when the checkout quote is created.';


--
-- Name: COLUMN checkout_sessions.quote_xid; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.checkout_sessions.quote_xid IS 'Database-managed creation transaction. Line and tax assembly is restricted to this transaction; null seals historical quotes.';


--
-- Name: customers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    name_encrypted text,
    email_encrypted text,
    email_index text,
    phone_encrypted text,
    phone_index text,
    external_reference text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    anonymized_at timestamp with time zone,
    CONSTRAINT customers_anonymized_fields_cleared CHECK (((anonymized_at IS NULL) OR ((name_encrypted IS NULL) AND (email_encrypted IS NULL) AND (email_index IS NULL) AND (phone_encrypted IS NULL) AND (phone_index IS NULL) AND (external_reference IS NULL) AND (metadata = '{}'::jsonb)))),
    CONSTRAINT customers_ciphertexts_nonempty CHECK ((((name_encrypted IS NULL) OR (length(name_encrypted) > 0)) AND ((email_encrypted IS NULL) OR (length(email_encrypted) > 0)) AND ((phone_encrypted IS NULL) OR (length(phone_encrypted) > 0)))),
    CONSTRAINT customers_email_index_format CHECK (((email_index IS NULL) OR (email_index ~ '^[a-z0-9]{1,8}_[A-Za-z0-9_-]{43}$'::text))),
    CONSTRAINT customers_email_pair CHECK (((email_encrypted IS NULL) = (email_index IS NULL))),
    CONSTRAINT customers_external_reference_length CHECK (((external_reference IS NULL) OR ((length(external_reference) >= 1) AND (length(external_reference) <= 255)))),
    CONSTRAINT customers_metadata_shape CHECK (((jsonb_typeof(metadata) = 'object'::text) AND (octet_length((metadata)::text) <= 16384))),
    CONSTRAINT customers_phone_index_format CHECK (((phone_index IS NULL) OR (phone_index ~ '^[a-z0-9]{1,8}_[A-Za-z0-9_-]{43}$'::text))),
    CONSTRAINT customers_phone_pair CHECK (((phone_encrypted IS NULL) = (phone_index IS NULL))),
    CONSTRAINT customers_timestamps CHECK (((updated_at >= created_at) AND ((anonymized_at IS NULL) OR ((anonymized_at >= created_at) AND (updated_at >= anonymized_at)))))
);


--
-- Name: document_chunks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.document_chunks (
    merchant_id uuid NOT NULL,
    file_id uuid NOT NULL,
    page_number smallint NOT NULL,
    start_offset integer NOT NULL,
    end_offset integer NOT NULL,
    content text NOT NULL,
    search_vector tsvector GENERATED ALWAYS AS (to_tsvector('simple'::regconfig, content)) STORED,
    embedding public.vector(1024),
    embedding_model text,
    CONSTRAINT document_chunks_content_check CHECK (((char_length(content) >= 1) AND (char_length(content) <= 1200))),
    CONSTRAINT document_chunks_embedding_check CHECK ((((embedding IS NULL) AND (embedding_model IS NULL)) OR ((embedding IS NOT NULL) AND (embedding_model IS NOT NULL) AND ((char_length(embedding_model) >= 1) AND (char_length(embedding_model) <= 256)) AND (btrim(embedding_model) = embedding_model) AND (public.vector_norm(embedding) > (0)::double precision)))),
    CONSTRAINT document_chunks_offsets_check CHECK (((start_offset >= 0) AND ((end_offset)::bigint = ((start_offset)::bigint + char_length(content))))),
    CONSTRAINT document_chunks_page_check CHECK (((page_number >= 1) AND (page_number <= 30)))
);


--
-- Name: document_indexes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.document_indexes (
    merchant_id uuid NOT NULL,
    file_id uuid NOT NULL,
    status text DEFAULT 'queued'::text NOT NULL,
    page_count smallint,
    failure_code text,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT document_indexes_failure_code_check CHECK (((failure_code IS NULL) OR (failure_code = ANY (ARRAY['unsupported_pdf'::text, 'retry_exhausted'::text])))),
    CONSTRAINT document_indexes_state_check CHECK ((((status = 'queued'::text) AND (page_count IS NULL) AND (failure_code IS NULL)) OR ((status = 'ready'::text) AND (page_count IS NOT NULL) AND ((page_count >= 1) AND (page_count <= 30)) AND (failure_code IS NULL)) OR ((status = 'failed'::text) AND (page_count IS NULL) AND (failure_code IS NOT NULL)))),
    CONSTRAINT document_indexes_timestamps_check CHECK ((isfinite(created_at) AND isfinite(updated_at) AND (updated_at >= created_at)))
);


--
-- Name: earmark_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.earmark_events (
    id bigint NOT NULL,
    merchant_id uuid NOT NULL,
    earmark_id uuid NOT NULL,
    event_type text NOT NULL,
    actor text NOT NULL,
    name text NOT NULL,
    amount_minor bigint NOT NULL,
    target_amount_minor bigint,
    archived_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT earmark_events_actor_check CHECK ((((octet_length(actor) >= 1) AND (octet_length(actor) <= 200)) AND (actor !~ '[[:space:][:cntrl:]]'::text))),
    CONSTRAINT earmark_events_amount_check CHECK ((amount_minor >= 0)),
    CONSTRAINT earmark_events_archive_check CHECK (((event_type = 'archived'::text) = (archived_at IS NOT NULL))),
    CONSTRAINT earmark_events_name_check CHECK ((((char_length(name) >= 1) AND (char_length(name) <= 200)) AND (name ~ '[^[:space:]]'::text) AND (name !~ '[[:cntrl:]]'::text))),
    CONSTRAINT earmark_events_target_amount_check CHECK (((target_amount_minor IS NULL) OR (target_amount_minor > 0))),
    CONSTRAINT earmark_events_timestamps_check CHECK ((isfinite(created_at) AND ((archived_at IS NULL) OR isfinite(archived_at)))),
    CONSTRAINT earmark_events_type_check CHECK ((event_type = ANY (ARRAY['created'::text, 'updated'::text, 'archived'::text])))
);


--
-- Name: TABLE earmark_events; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.earmark_events IS 'Append-only earmark snapshots, written by repositories in the same transaction as each change.';


--
-- Name: COLUMN earmark_events.actor; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.earmark_events.actor IS 'Trusted actor serialized using the existing audit actor serializer.';


--
-- Name: earmark_events_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.earmark_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: earmark_events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.earmark_events_id_seq OWNED BY public.earmark_events.id;


--
-- Name: earmarks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.earmarks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    wallet_id uuid NOT NULL,
    currency character(3) DEFAULT 'MAD'::bpchar NOT NULL,
    name text NOT NULL,
    amount_minor bigint NOT NULL,
    target_amount_minor bigint,
    archived_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT earmarks_amount_check CHECK ((amount_minor >= 0)),
    CONSTRAINT earmarks_archive_timestamp_check CHECK (((archived_at IS NULL) OR (isfinite(archived_at) AND (archived_at >= created_at) AND (archived_at <= updated_at)))),
    CONSTRAINT earmarks_currency_check CHECK ((currency = 'MAD'::bpchar)),
    CONSTRAINT earmarks_name_check CHECK ((((char_length(name) >= 1) AND (char_length(name) <= 200)) AND (name ~ '[^[:space:]]'::text) AND (name !~ '[[:cntrl:]]'::text))),
    CONSTRAINT earmarks_target_amount_check CHECK (((target_amount_minor IS NULL) OR (target_amount_minor > 0))),
    CONSTRAINT earmarks_timestamps_check CHECK ((isfinite(created_at) AND isfinite(updated_at) AND (updated_at >= created_at)))
);


--
-- Name: TABLE earmarks; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.earmarks IS 'Merchant bookkeeping allocations against a wallet; no ledger movement.';


--
-- Name: COLUMN earmarks.amount_minor; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.earmarks.amount_minor IS 'Allocated integer centimes; may exceed the available wallet balance.';


--
-- Name: COLUMN earmarks.target_amount_minor; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.earmarks.target_amount_minor IS 'Optional positive savings goal, independent of the allocated amount.';


--
-- Name: events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    type text NOT NULL,
    data jsonb NOT NULL,
    published_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    relayed_at timestamp with time zone,
    source_occurred_at timestamp with time zone,
    CONSTRAINT events_source_occurred_at_check CHECK (((source_occurred_at IS NULL) OR isfinite(source_occurred_at)))
);


--
-- Name: COLUMN events.relayed_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.events.relayed_at IS 'When the event bus accepted this event; NULL = not relayed yet. Independent of published_at (webhook fan-out). Consumers de-duplicate on the event id.';


--
-- Name: COLUMN events.source_occurred_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.events.source_occurred_at IS 'Verified source occurrence time when supplied by the originating system. NULL means the source time is unknown.';


--
-- Name: idempotency_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.idempotency_keys (
    merchant_id uuid,
    key text NOT NULL,
    request_method text NOT NULL,
    request_path text NOT NULL,
    request_hash text NOT NULL,
    locked_at timestamp with time zone,
    response_code integer,
    response_body jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    lock_token uuid,
    id bigint NOT NULL,
    user_id uuid,
    CONSTRAINT idempotency_keys_owner_check CHECK ((num_nonnulls(merchant_id, user_id) = 1))
);


--
-- Name: idempotency_keys_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.idempotency_keys ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.idempotency_keys_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: invoice_item_taxes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_item_taxes (
    invoice_item_id uuid NOT NULL,
    invoice_id uuid NOT NULL,
    merchant_id uuid NOT NULL,
    currency character(3) NOT NULL,
    tax_rate_id uuid NOT NULL,
    display_name text NOT NULL,
    country text NOT NULL,
    percentage numeric NOT NULL,
    inclusive boolean NOT NULL,
    taxable_amount_minor bigint NOT NULL,
    amount_minor bigint NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT invoice_item_taxes_amounts CHECK (((taxable_amount_minor >= 0) AND (amount_minor >= 0))),
    CONSTRAINT invoice_item_taxes_country_format CHECK ((country ~ '^[A-Z]{2}$'::text)),
    CONSTRAINT invoice_item_taxes_created_at CHECK (isfinite(created_at)),
    CONSTRAINT invoice_item_taxes_display_name_format CHECK ((((length(display_name) >= 1) AND (length(display_name) <= 200)) AND (display_name ~ '[^[:space:]]'::text) AND (display_name !~ '[[:cntrl:]]'::text))),
    CONSTRAINT invoice_item_taxes_percentage CHECK ((((percentage >= (0)::numeric) AND (percentage <= (100)::numeric)) AND (percentage = round(percentage, 2))))
);


--
-- Name: TABLE invoice_item_taxes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.invoice_item_taxes IS 'One VAT snapshot per taxed invoice item. Application and database guards reconcile amounts and freeze issued documents.';


--
-- Name: COLUMN invoice_item_taxes.taxable_amount_minor; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoice_item_taxes.taxable_amount_minor IS 'Discounted taxable base excluding VAT, expressed in currency minor units.';


--
-- Name: invoice_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid NOT NULL,
    merchant_id uuid NOT NULL,
    currency character(3) NOT NULL,
    price_id uuid,
    "position" integer NOT NULL,
    description text NOT NULL,
    quantity integer NOT NULL,
    unit_amount_minor bigint NOT NULL,
    line_amount_minor bigint GENERATED ALWAYS AS (((quantity)::bigint * unit_amount_minor)) STORED,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    discount_minor bigint DEFAULT 0 NOT NULL,
    tax_rate_override boolean DEFAULT false NOT NULL,
    tax_rate_id uuid,
    CONSTRAINT invoice_items_description_check CHECK ((((length(description) >= 1) AND (length(description) <= 4000)) AND (description ~ '[^[:space:]]'::text))),
    CONSTRAINT invoice_items_discount CHECK (((discount_minor >= 0) AND (discount_minor <= line_amount_minor))),
    CONSTRAINT invoice_items_position_check CHECK (("position" > 0)),
    CONSTRAINT invoice_items_quantity_check CHECK ((quantity > 0)),
    CONSTRAINT invoice_items_tax_selection CHECK ((tax_rate_override OR (tax_rate_id IS NULL))),
    CONSTRAINT invoice_items_unit_amount_minor_check CHECK ((unit_amount_minor >= 0))
);


--
-- Name: COLUMN invoice_items.discount_minor; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoice_items.discount_minor IS 'Allocated line discount. Rate-based invoices must reconcile these allocations with the invoice discount.';


--
-- Name: COLUMN invoice_items.tax_rate_override; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoice_items.tax_rate_override IS 'False inherits the invoice default. True uses tax_rate_id; true with a null rate explicitly selects no tax.';


--
-- Name: invoice_number_counters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_number_counters (
    merchant_id uuid NOT NULL,
    last_value bigint DEFAULT 0 NOT NULL,
    CONSTRAINT invoice_number_counters_value CHECK ((last_value >= 0))
);


--
-- Name: TABLE invoice_number_counters; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.invoice_number_counters IS 'Automatic invoice numbering per merchant. Allocate within the invoice transaction.';


--
-- Name: invoice_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    merchant_id uuid NOT NULL,
    currency character(3) NOT NULL,
    amount_minor bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT invoice_payments_amount_minor_check CHECK ((amount_minor > 0))
);


--
-- Name: TABLE invoice_payments; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.invoice_payments IS 'Append-only original capture receipts. Refunds remain separate; overpayments and late receipts on void invoices remain visible for reconciliation.';


--
-- Name: invoices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    currency character(3) NOT NULL,
    number text,
    status text DEFAULT 'draft'::text NOT NULL,
    billing_details_encrypted text,
    subtotal_minor bigint DEFAULT 0 NOT NULL,
    discount_minor bigint DEFAULT 0 NOT NULL,
    tax_minor bigint DEFAULT 0 NOT NULL,
    period_start timestamp with time zone,
    period_end timestamp with time zone,
    due_at timestamp with time zone,
    issued_at timestamp with time zone,
    paid_at timestamp with time zone,
    voided_at timestamp with time zone,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    subscription_id uuid,
    subscription_price_id uuid,
    subscription_quantity integer,
    tax_calculation text DEFAULT 'manual'::text NOT NULL,
    default_tax_rate_id uuid,
    issuer_vat_status text,
    inclusive_tax_minor bigint DEFAULT 0 NOT NULL,
    total_minor bigint GENERATED ALWAYS AS (((subtotal_minor - discount_minor) + (tax_minor - inclusive_tax_minor))) STORED,
    CONSTRAINT invoices_billing_details CHECK (((billing_details_encrypted IS NULL) OR ((octet_length(billing_details_encrypted) >= 1) AND (octet_length(billing_details_encrypted) <= 65536)))),
    CONSTRAINT invoices_currency_check CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT invoices_discount CHECK ((discount_minor <= subtotal_minor)),
    CONSTRAINT invoices_discount_minor_check CHECK ((discount_minor >= 0)),
    CONSTRAINT invoices_inclusive_tax CHECK (((inclusive_tax_minor >= 0) AND (inclusive_tax_minor <= tax_minor))),
    CONSTRAINT invoices_issued_details CHECK (((issued_at IS NULL) OR ((number IS NOT NULL) AND (billing_details_encrypted IS NOT NULL)))),
    CONSTRAINT invoices_issued_tax_snapshot CHECK (((tax_calculation = 'manual'::text) OR (issued_at IS NULL) OR (issuer_vat_status IS NOT NULL))),
    CONSTRAINT invoices_issuer_vat_status CHECK ((issuer_vat_status = ANY (ARRAY['registered'::text, 'exempt'::text, 'out_of_scope'::text]))),
    CONSTRAINT invoices_manual_tax_fields CHECK (((tax_calculation = 'rates'::text) OR ((default_tax_rate_id IS NULL) AND (issuer_vat_status IS NULL) AND (inclusive_tax_minor = 0)))),
    CONSTRAINT invoices_metadata CHECK (((jsonb_typeof(metadata) = 'object'::text) AND (octet_length((metadata)::text) <= 16384))),
    CONSTRAINT invoices_number CHECK (((number IS NULL) OR (((length(number) >= 1) AND (length(number) <= 64)) AND (number ~ '[^[:space:]]'::text) AND (number !~ '[[:cntrl:]]'::text)))),
    CONSTRAINT invoices_period CHECK ((((period_start IS NULL) AND (period_end IS NULL)) OR ((period_start IS NOT NULL) AND (period_end IS NOT NULL) AND isfinite(period_start) AND isfinite(period_end) AND (period_end > period_start)))),
    CONSTRAINT invoices_state CHECK ((((status = 'draft'::text) AND (issued_at IS NULL) AND (paid_at IS NULL) AND (voided_at IS NULL)) OR ((status = ANY (ARRAY['open'::text, 'uncollectible'::text])) AND (issued_at IS NOT NULL) AND (paid_at IS NULL) AND (voided_at IS NULL)) OR ((status = 'paid'::text) AND (issued_at IS NOT NULL) AND (paid_at IS NOT NULL) AND (voided_at IS NULL)) OR ((status = 'void'::text) AND (paid_at IS NULL) AND (voided_at IS NOT NULL)))),
    CONSTRAINT invoices_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'open'::text, 'paid'::text, 'void'::text, 'uncollectible'::text]))),
    CONSTRAINT invoices_subscription_period CHECK ((((subscription_id IS NULL) AND (subscription_price_id IS NULL) AND (subscription_quantity IS NULL)) OR ((subscription_id IS NOT NULL) AND (subscription_price_id IS NOT NULL) AND (subscription_quantity IS NOT NULL) AND (subscription_quantity > 0) AND (period_start IS NOT NULL) AND (period_end IS NOT NULL)))),
    CONSTRAINT invoices_subtotal_minor_check CHECK ((subtotal_minor >= 0)),
    CONSTRAINT invoices_tax_calculation CHECK ((tax_calculation = ANY (ARRAY['manual'::text, 'rates'::text]))),
    CONSTRAINT invoices_tax_minor_check CHECK ((tax_minor >= 0)),
    CONSTRAINT invoices_timestamps CHECK ((isfinite(created_at) AND isfinite(updated_at) AND (updated_at >= created_at) AND ((issued_at IS NULL) OR (isfinite(issued_at) AND (issued_at >= created_at))) AND ((paid_at IS NULL) OR (isfinite(paid_at) AND (paid_at >= issued_at))) AND ((voided_at IS NULL) OR (isfinite(voided_at) AND (voided_at >= created_at))) AND ((due_at IS NULL) OR (isfinite(due_at) AND ((issued_at IS NULL) OR (due_at >= issued_at))))))
);


--
-- Name: COLUMN invoices.billing_details_encrypted; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoices.billing_details_encrypted IS 'Encrypted issuer and recipient snapshot. Validate its plaintext schema in the API and freeze it when issued.';


--
-- Name: COLUMN invoices.tax_minor; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoices.tax_minor IS 'Total tax, including both inclusive and exclusive tax amounts.';


--
-- Name: COLUMN invoices.subscription_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoices.subscription_id IS 'Optional origin. One-time purchases and manual invoices do not require a subscription.';


--
-- Name: COLUMN invoices.tax_calculation; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoices.tax_calculation IS 'Manual preserves existing amount-based taxation; rates requires reconciled line tax snapshots.';


--
-- Name: COLUMN invoices.default_tax_rate_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoices.default_tax_rate_id IS 'Document-level tax selection. Subsequent merchant default changes do not change this selection.';


--
-- Name: COLUMN invoices.issuer_vat_status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoices.issuer_vat_status IS 'Issuer VAT treatment snapshot. Fiscal identifiers and exemption text belong in billing_details_encrypted.';


--
-- Name: COLUMN invoices.inclusive_tax_minor; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.invoices.inclusive_tax_minor IS 'Tax already included in quoted line amounts; excluded from the additional amount charged.';


--
-- Name: kyb_decisions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.kyb_decisions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sequence_number bigint NOT NULL,
    verification_id uuid NOT NULL,
    merchant_id uuid NOT NULL,
    provider_environment text NOT NULL,
    kind text DEFAULT 'kyb'::text NOT NULL,
    source_version integer NOT NULL,
    decision text NOT NULL,
    reasons jsonb NOT NULL,
    facts_snapshot jsonb NOT NULL,
    ruleset_version text NOT NULL,
    policy_version text NOT NULL,
    policy_snapshot jsonb NOT NULL,
    policy_hash text GENERATED ALWAYS AS (encode(public.digest((policy_snapshot)::text, 'sha256'::text), 'hex'::text)) STORED,
    decided_by text DEFAULT 'system'::text NOT NULL,
    note text,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    merchant_fixable_reasons jsonb DEFAULT '[]'::jsonb NOT NULL,
    CONSTRAINT kyb_decisions_actor_check CHECK ((((decided_by = 'system'::text) AND (note IS NULL)) OR ((decided_by ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) AND (note IS NOT NULL) AND ((length(btrim(note)) >= 1) AND (length(btrim(note)) <= 2000))))),
    CONSTRAINT kyb_decisions_decision_check CHECK ((decision = ANY (ARRAY['approved'::text, 'rejected'::text, 'action_required'::text]))),
    CONSTRAINT kyb_decisions_environment_check CHECK ((provider_environment = ANY (ARRAY['sandbox'::text, 'production'::text]))),
    CONSTRAINT kyb_decisions_facts_check CHECK ((jsonb_typeof(facts_snapshot) = 'object'::text)),
    CONSTRAINT kyb_decisions_kind_check CHECK ((kind = 'kyb'::text)),
    CONSTRAINT kyb_decisions_merchant_fixable_reasons_check CHECK ((jsonb_typeof(merchant_fixable_reasons) = 'array'::text)),
    CONSTRAINT kyb_decisions_policy_check CHECK (((jsonb_typeof(policy_snapshot) = 'object'::text) AND (NOT ((policy_snapshot ->> 'policyVersion'::text) IS DISTINCT FROM policy_version)) AND (NOT (policy_snapshot ? 'mode'::text)) AND (NOT ((policy_snapshot ->> 'providerEnvironment'::text) IS DISTINCT FROM provider_environment)))),
    CONSTRAINT kyb_decisions_reasons_check CHECK (((jsonb_typeof(reasons) = 'array'::text) AND (((decision = 'approved'::text) AND (reasons = '[]'::jsonb)) OR ((decision = ANY (ARRAY['rejected'::text, 'action_required'::text])) AND (reasons <> '[]'::jsonb))))),
    CONSTRAINT kyb_decisions_source_version_check CHECK ((source_version >= 0)),
    CONSTRAINT kyb_decisions_versions_check CHECK ((((length(btrim(ruleset_version)) >= 1) AND (length(btrim(ruleset_version)) <= 128)) AND ((length(btrim(policy_version)) >= 1) AND (length(btrim(policy_version)) <= 128))))
);


--
-- Name: TABLE kyb_decisions; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.kyb_decisions IS 'Private KYB evaluation history. Current-state application requires case/version checks in the owning transaction.';


--
-- Name: COLUMN kyb_decisions.provider_environment; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.kyb_decisions.provider_environment IS 'Provider provenance (sandbox or production) bound to the evidence case. Sandbox evidence never establishes production approval.';


--
-- Name: COLUMN kyb_decisions.facts_snapshot; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.kyb_decisions.facts_snapshot IS 'Validated, normalized KYB facts. Never store raw provider payloads or documents.';


--
-- Name: kyb_decisions_sequence_number_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.kyb_decisions ALTER COLUMN sequence_number ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.kyb_decisions_sequence_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: ledger_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ledger_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code text NOT NULL,
    type public.ledger_account_type NOT NULL,
    normal_balance public.normal_side NOT NULL,
    wallet_id uuid,
    currency character(3) DEFAULT 'MAD'::bpchar NOT NULL,
    allow_negative boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    payment_provider_id smallint,
    CONSTRAINT ledger_accounts_payment_provider_scope CHECK (((payment_provider_id IS NULL) OR ((type = ANY (ARRAY['safeguarding_asset'::public.ledger_account_type, 'payment_provider_receivable'::public.ledger_account_type])) AND (wallet_id IS NULL) AND (normal_balance = 'debit'::public.normal_side) AND (NOT allow_negative) AND starts_with(code, (((('partner:'::text || (payment_provider_id)::text) || ':'::text) ||
CASE
    WHEN (type = 'safeguarding_asset'::public.ledger_account_type) THEN 'safeguard'::text
    ELSE 'receivable'::text
END) || ':'::text)) AND ("right"(code, 4) = (':'::text || (currency)::text))))),
    CONSTRAINT ledger_accounts_pot_shape_check CHECK ((((type)::text <> 'merchant_pot'::text) OR ((normal_balance = 'credit'::public.normal_side) AND (NOT allow_negative) AND (payment_provider_id IS NULL) AND (currency = 'MAD'::bpchar)))),
    CONSTRAINT ledger_accounts_wallet_scope_check CHECK ((((type)::text = ANY (ARRAY['merchant_available'::text, 'merchant_pending'::text, 'merchant_reserved'::text, 'merchant_pot'::text])) = (wallet_id IS NOT NULL)))
);


--
-- Name: ledger_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ledger_entries (
    id bigint NOT NULL,
    transaction_id uuid NOT NULL,
    account_id uuid NOT NULL,
    direction public.entry_direction NOT NULL,
    amount_minor bigint NOT NULL,
    currency character(3) DEFAULT 'MAD'::bpchar NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ledger_entries_amount_minor_check CHECK ((amount_minor > 0))
);


--
-- Name: ledger_entries_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ledger_entries_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ledger_entries_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ledger_entries_id_seq OWNED BY public.ledger_entries.id;


--
-- Name: ledger_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ledger_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    type public.ledger_txn_type NOT NULL,
    idempotency_key text NOT NULL,
    payment_id uuid,
    payout_id uuid,
    refund_id uuid,
    description text,
    created_by text NOT NULL,
    posted_at timestamp with time zone DEFAULT now() NOT NULL,
    merchant_id uuid,
    request_hash text,
    reversal_of uuid,
    posting_xid xid8 DEFAULT pg_current_xact_id(),
    pot_transfer_id uuid,
    CONSTRAINT ledger_transactions_payout_return_binding_check CHECK ((((type)::text <> 'payout_returned'::text) OR ((payout_id IS NOT NULL) AND (merchant_id IS NOT NULL) AND (payment_id IS NULL) AND (refund_id IS NULL) AND (pot_transfer_id IS NULL) AND (reversal_of IS NULL)))),
    CONSTRAINT ledger_transactions_pot_transfer_binding_check CHECK ((((pot_transfer_id IS NULL) AND ((type)::text <> 'pot_transfer'::text)) OR ((pot_transfer_id IS NOT NULL) AND (merchant_id IS NOT NULL) AND ((type)::text = ANY (ARRAY['hold'::text, 'pot_transfer'::text, 'adjustment'::text])) AND (payment_id IS NULL) AND (payout_id IS NULL) AND (refund_id IS NULL)))),
    CONSTRAINT ledger_transactions_request_hash_format CHECK (((request_hash IS NULL) OR (request_hash ~ '^[a-f0-9]{64}$'::text))),
    CONSTRAINT ledger_transactions_reversal_not_self CHECK (((reversal_of IS NULL) OR (reversal_of <> id))),
    CONSTRAINT ledger_transactions_reversal_type CHECK (((reversal_of IS NULL) OR (type = 'adjustment'::public.ledger_txn_type)))
);


--
-- Name: main_account_openings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.main_account_openings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    application_id uuid NOT NULL,
    payment_provider_id smallint NOT NULL,
    currency character(3) DEFAULT 'MAD'::bpchar NOT NULL,
    status public.main_account_opening_status DEFAULT 'opening'::public.main_account_opening_status NOT NULL,
    wallet_id uuid,
    provider_account_reference text,
    rib_last4 character(4),
    opening_started_at timestamp with time zone,
    activated_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    limit_profile_id uuid NOT NULL,
    CONSTRAINT main_account_openings_currency_check CHECK ((currency = 'MAD'::bpchar)),
    CONSTRAINT main_account_openings_provider_reference_check CHECK (((provider_account_reference IS NULL) OR ((provider_account_reference ~ '^[!-~]{1,255}$'::text) AND (opening_started_at IS NOT NULL)))),
    CONSTRAINT main_account_openings_rib_suffix_check CHECK (((rib_last4 IS NULL) OR (rib_last4 ~ '^[0-9]{4}$'::text))),
    CONSTRAINT main_account_openings_state_check CHECK ((((status = 'opening'::public.main_account_opening_status) AND (wallet_id IS NULL) AND (rib_last4 IS NULL) AND (activated_at IS NULL)) OR ((status = 'active'::public.main_account_opening_status) AND (wallet_id IS NOT NULL) AND (provider_account_reference IS NOT NULL) AND (rib_last4 IS NOT NULL) AND (opening_started_at IS NOT NULL) AND (activated_at IS NOT NULL)) OR ((status = 'failed'::public.main_account_opening_status) AND (wallet_id IS NULL) AND (rib_last4 IS NULL) AND (activated_at IS NULL)))),
    CONSTRAINT main_account_openings_timestamps_check CHECK ((isfinite(created_at) AND isfinite(updated_at) AND (updated_at >= created_at) AND ((opening_started_at IS NULL) OR (isfinite(opening_started_at) AND (opening_started_at >= created_at) AND (opening_started_at <= updated_at))) AND ((activated_at IS NULL) OR (isfinite(activated_at) AND (activated_at >= opening_started_at) AND (activated_at <= updated_at)))))
);


--
-- Name: TABLE main_account_openings; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.main_account_openings IS 'Merchant relationship with the partner opened from an approved application; its Main account is the bound wallet.';


--
-- Name: COLUMN main_account_openings.limit_profile_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.main_account_openings.limit_profile_id IS 'Provider and currency-scoped limit profile shared by Main and its pots.';


--
-- Name: merchant_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.merchant_members (
    merchant_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role public.member_role DEFAULT 'owner'::public.member_role NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: merchant_tax_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.merchant_tax_settings (
    merchant_id uuid NOT NULL,
    default_tax_rate_id uuid,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT merchant_tax_settings_timestamps CHECK ((isfinite(created_at) AND isfinite(updated_at) AND (updated_at >= created_at)))
);


--
-- Name: TABLE merchant_tax_settings; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.merchant_tax_settings IS 'Merchant tax defaults.';


--
-- Name: COLUMN merchant_tax_settings.default_tax_rate_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.merchant_tax_settings.default_tax_rate_id IS 'Only active rates may be newly assigned. Billing must revalidate eligibility when resolving this default.';


--
-- Name: merchant_verifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.merchant_verifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    payment_provider_id smallint NOT NULL,
    method public.verification_method NOT NULL,
    provider_reference text NOT NULL,
    status public.verification_status DEFAULT 'pending'::public.verification_status NOT NULL,
    level public.wallet_tier,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT merchant_verifications_level_matches_status CHECK (((status = 'verified'::public.verification_status) = (level IS NOT NULL))),
    CONSTRAINT merchant_verifications_provider_reference_present CHECK ((length(btrim(provider_reference)) > 0))
);


--
-- Name: merchants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.merchants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    type public.merchant_type NOT NULL,
    status public.merchant_status DEFAULT 'draft'::public.merchant_status NOT NULL,
    legal_name text NOT NULL,
    display_name text NOT NULL,
    ice text,
    rc_number text,
    ae_number text,
    activity text,
    city text,
    logo_url text,
    approved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    identifiant_fiscal text,
    vat_status text DEFAULT 'unknown'::text NOT NULL,
    vat_exemption_reason text,
    vat_exemption_reference text,
    CONSTRAINT legal_id_present CHECK ((((type = 'company'::public.merchant_type) AND (rc_number IS NOT NULL)) OR ((type = 'auto_entrepreneur'::public.merchant_type) AND (ae_number IS NOT NULL)) OR (status = 'draft'::public.merchant_status))),
    CONSTRAINT merchants_identifiant_fiscal_format CHECK (((identifiant_fiscal IS NULL) OR (((length(identifiant_fiscal) >= 1) AND (length(identifiant_fiscal) <= 64)) AND (identifiant_fiscal ~ '[^[:space:]]'::text) AND (identifiant_fiscal !~ '[[:cntrl:]]'::text)))),
    CONSTRAINT merchants_vat_exemption_details CHECK ((((vat_status = ANY (ARRAY['exempt'::text, 'out_of_scope'::text])) AND (vat_exemption_reason IS NOT NULL)) OR ((vat_status = ANY (ARRAY['unknown'::text, 'registered'::text])) AND (vat_exemption_reason IS NULL) AND (vat_exemption_reference IS NULL)))),
    CONSTRAINT merchants_vat_exemption_reason_format CHECK (((vat_exemption_reason IS NULL) OR (((length(vat_exemption_reason) >= 1) AND (length(vat_exemption_reason) <= 1000)) AND (vat_exemption_reason ~ '[^[:space:]]'::text) AND (vat_exemption_reason !~ '[[:cntrl:]]'::text)))),
    CONSTRAINT merchants_vat_exemption_reference_format CHECK (((vat_exemption_reference IS NULL) OR (((length(vat_exemption_reference) >= 1) AND (length(vat_exemption_reference) <= 255)) AND (vat_exemption_reference ~ '[^[:space:]]'::text) AND (vat_exemption_reference !~ '[[:cntrl:]]'::text)))),
    CONSTRAINT merchants_vat_registration CHECK (((vat_status <> 'registered'::text) OR (identifiant_fiscal IS NOT NULL))),
    CONSTRAINT merchants_vat_status CHECK ((vat_status = ANY (ARRAY['unknown'::text, 'registered'::text, 'exempt'::text, 'out_of_scope'::text])))
);


--
-- Name: COLUMN merchants.vat_status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.merchants.vat_status IS 'Explicit merchant VAT treatment. Unknown requires configuration before automatic tax calculation.';


--
-- Name: COLUMN merchants.vat_exemption_reason; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.merchants.vat_exemption_reason IS 'Merchant-declared reason for exemption or treatment outside the scope of VAT.';


--
-- Name: COLUMN merchants.vat_exemption_reference; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.merchants.vat_exemption_reference IS 'Optional legal reference supporting the declared VAT treatment.';


--
-- Name: money_rule_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.money_rule_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    rule_id uuid NOT NULL,
    source_event_id uuid NOT NULL,
    definition jsonb NOT NULL,
    status text DEFAULT 'queued'::text NOT NULL,
    result jsonb,
    skip_reason text,
    failure_code text,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT money_rule_runs_definition_object CHECK ((jsonb_typeof(definition) = 'object'::text)),
    CONSTRAINT money_rule_runs_result_object CHECK (((result IS NULL) OR (jsonb_typeof(result) = 'object'::text))),
    CONSTRAINT money_rule_runs_state_check CHECK ((((status <> 'queued'::text) OR (started_at IS NULL)) AND ((status <> ALL (ARRAY['running'::text, 'succeeded'::text])) OR (started_at IS NOT NULL)) AND ((completed_at IS NOT NULL) = (status = ANY (ARRAY['succeeded'::text, 'skipped'::text, 'failed'::text]))) AND ((result IS NOT NULL) = (status = 'succeeded'::text)) AND ((skip_reason IS NOT NULL) = (status = 'skipped'::text)) AND ((failure_code IS NOT NULL) = (status = 'failed'::text)))),
    CONSTRAINT money_rule_runs_status_check CHECK ((status = ANY (ARRAY['queued'::text, 'running'::text, 'succeeded'::text, 'skipped'::text, 'failed'::text]))),
    CONSTRAINT money_rule_runs_timestamps_check CHECK ((isfinite(created_at) AND isfinite(updated_at) AND (updated_at >= created_at) AND ((started_at IS NULL) OR ((started_at >= created_at) AND (started_at <= updated_at))) AND ((completed_at IS NULL) OR ((completed_at >= COALESCE(started_at, created_at)) AND (completed_at <= updated_at)))))
);


--
-- Name: money_rules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.money_rules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    definition jsonb NOT NULL,
    enabled boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    activated_at timestamp with time zone,
    CONSTRAINT money_rules_activation_check CHECK ((((NOT enabled) OR (activated_at IS NOT NULL)) AND ((activated_at IS NULL) OR (isfinite(activated_at) AND ((activated_at >= created_at) AND (activated_at <= updated_at)))))),
    CONSTRAINT money_rules_definition_object CHECK ((jsonb_typeof(definition) = 'object'::text)),
    CONSTRAINT money_rules_timestamps_check CHECK ((isfinite(created_at) AND isfinite(updated_at) AND (updated_at >= created_at)))
);


--
-- Name: COLUMN money_rules.activated_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.money_rules.activated_at IS 'Start of the current activation period. Set when the rule is enabled and kept after it is disabled. Payments captured before it never trigger the rule.';


--
-- Name: monitoring_alerts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.monitoring_alerts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    wallet_id uuid,
    rule_code text NOT NULL,
    severity smallint NOT NULL,
    status public.alert_status DEFAULT 'open'::public.alert_status NOT NULL,
    ledger_transaction_id uuid,
    payment_id uuid,
    payout_id uuid,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    reviewed_by text,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT monitoring_alerts_severity_check CHECK (((severity >= 1) AND (severity <= 5)))
);


--
-- Name: oauth_access_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.oauth_access_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    client_id uuid NOT NULL,
    grant_id uuid NOT NULL,
    resource text NOT NULL COLLATE pg_catalog."C",
    token_hash bytea NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT oauth_access_tokens_hash_check CHECK ((octet_length(token_hash) = 32)),
    CONSTRAINT oauth_access_tokens_resource_check CHECK ((((octet_length(resource) >= 1) AND (octet_length(resource) <= 2048)) AND (resource !~ '[[:space:][:cntrl:]#]'::text))),
    CONSTRAINT oauth_access_tokens_timestamps_check CHECK ((isfinite(created_at) AND (expires_at > created_at) AND (expires_at <= (created_at + '01:00:00'::interval))))
);


--
-- Name: oauth_authorization_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.oauth_authorization_codes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    client_id uuid NOT NULL,
    grant_id uuid NOT NULL,
    redirect_uri text NOT NULL COLLATE pg_catalog."C",
    resource text NOT NULL COLLATE pg_catalog."C",
    code_hash bytea NOT NULL,
    pkce_s256 bytea NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    consumed_at timestamp with time zone,
    CONSTRAINT oauth_authorization_codes_hashes_check CHECK (((octet_length(code_hash) = 32) AND (octet_length(pkce_s256) = 32))),
    CONSTRAINT oauth_authorization_codes_redirect_uri_check CHECK ((((octet_length(redirect_uri) >= 1) AND (octet_length(redirect_uri) <= 2048)) AND (redirect_uri !~ '[[:space:][:cntrl:]#]'::text))),
    CONSTRAINT oauth_authorization_codes_resource_check CHECK ((((octet_length(resource) >= 1) AND (octet_length(resource) <= 2048)) AND (resource !~ '[[:space:][:cntrl:]#]'::text))),
    CONSTRAINT oauth_authorization_codes_timestamps_check CHECK ((isfinite(created_at) AND (expires_at > created_at) AND (expires_at <= (created_at + '00:05:00'::interval)) AND ((consumed_at IS NULL) OR ((consumed_at >= created_at) AND (consumed_at < expires_at)))))
);


--
-- Name: oauth_client_redirect_uris; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.oauth_client_redirect_uris (
    client_id uuid NOT NULL,
    redirect_uri text NOT NULL COLLATE pg_catalog."C",
    CONSTRAINT oauth_client_redirect_uris_format_check CHECK ((((octet_length(redirect_uri) >= 1) AND (octet_length(redirect_uri) <= 2048)) AND (redirect_uri !~ '[[:space:][:cntrl:]#*]'::text) AND ((redirect_uri ~ '^https://[^/?@]+([/?]|$)'::text) OR (redirect_uri ~ '^http://(127[.]0[.]0[.]1|\[::1\]|localhost)(:[0-9]+)?([/?]|$)'::text))))
);


--
-- Name: oauth_clients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.oauth_clients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    disabled_at timestamp with time zone,
    CONSTRAINT oauth_clients_name_check CHECK ((((char_length(name) >= 1) AND (char_length(name) <= 120)) AND (name = btrim(name)) AND (name !~ '[[:cntrl:]]'::text))),
    CONSTRAINT oauth_clients_timestamps_check CHECK ((isfinite(created_at) AND ((disabled_at IS NULL) OR (isfinite(disabled_at) AND (disabled_at >= created_at)))))
);


--
-- Name: oauth_grants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.oauth_grants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    client_id uuid NOT NULL,
    merchant_id uuid NOT NULL,
    user_id uuid NOT NULL,
    scopes text[] NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    revoked_at timestamp with time zone,
    CONSTRAINT oauth_grants_scopes_check CHECK ((scopes = ARRAY['accounts:read'::text])),
    CONSTRAINT oauth_grants_timestamps_check CHECK ((isfinite(created_at) AND ((revoked_at IS NULL) OR (isfinite(revoked_at) AND (revoked_at >= created_at)))))
);


--
-- Name: oauth_refresh_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.oauth_refresh_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    client_id uuid NOT NULL,
    grant_id uuid NOT NULL,
    resource text NOT NULL COLLATE pg_catalog."C",
    token_hash bytea NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    consumed_at timestamp with time zone,
    CONSTRAINT oauth_refresh_tokens_hash_check CHECK ((octet_length(token_hash) = 32)),
    CONSTRAINT oauth_refresh_tokens_resource_check CHECK ((((octet_length(resource) >= 1) AND (octet_length(resource) <= 2048)) AND (resource !~ '[[:space:][:cntrl:]#]'::text))),
    CONSTRAINT oauth_refresh_tokens_timestamps_check CHECK ((isfinite(created_at) AND (expires_at > created_at) AND (expires_at <= (created_at + '30 days'::interval)) AND ((consumed_at IS NULL) OR ((consumed_at >= created_at) AND (consumed_at < expires_at)))))
);


--
-- Name: COLUMN oauth_refresh_tokens.consumed_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.oauth_refresh_tokens.consumed_at IS 'Set when the token is rotated. Presenting a consumed token again must revoke its grant.';


--
-- Name: onboarding_decisions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.onboarding_decisions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    decision public.merchant_status NOT NULL,
    decided_by text NOT NULL,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT onboarding_decisions_decision_check CHECK ((decision = ANY (ARRAY['approved'::public.merchant_status, 'rejected'::public.merchant_status, 'suspended'::public.merchant_status])))
);


--
-- Name: payment_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_events (
    id bigint NOT NULL,
    payment_id uuid NOT NULL,
    from_status public.payment_status,
    to_status public.payment_status NOT NULL,
    source text NOT NULL,
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    payment_version integer,
    CONSTRAINT payment_events_version_nonnegative CHECK (((payment_version IS NULL) OR (payment_version >= 0)))
);


--
-- Name: payment_events_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payment_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payment_events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payment_events_id_seq OWNED BY public.payment_events.id;


--
-- Name: payment_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    slug text NOT NULL,
    title text NOT NULL,
    amount_minor bigint,
    currency character(3) DEFAULT 'MAD'::bpchar NOT NULL,
    active boolean DEFAULT true NOT NULL,
    expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    tax_calculation text DEFAULT 'manual'::text NOT NULL,
    default_tax_rate_id uuid,
    CONSTRAINT payment_links_amount_minor_check CHECK ((amount_minor > 0)),
    CONSTRAINT payment_links_manual_tax_fields CHECK (((tax_calculation = 'rates'::text) OR (default_tax_rate_id IS NULL))),
    CONSTRAINT payment_links_tax_calculation CHECK ((tax_calculation = ANY (ARRAY['manual'::text, 'rates'::text])))
);


--
-- Name: COLUMN payment_links.default_tax_rate_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.payment_links.default_tax_rate_id IS 'Resolved tax selection for future checkouts. Null in rates mode explicitly selects no default tax.';


--
-- Name: payment_providers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_providers (
    id smallint NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    active boolean DEFAULT true NOT NULL
);


--
-- Name: payment_providers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payment_providers_id_seq
    AS smallint
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payment_providers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payment_providers_id_seq OWNED BY public.payment_providers.id;


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    payment_provider_id smallint NOT NULL,
    payment_link_id uuid,
    status public.payment_status DEFAULT 'created'::public.payment_status NOT NULL,
    amount_minor bigint NOT NULL,
    amount_refunded_minor bigint DEFAULT 0 NOT NULL,
    currency character(3) DEFAULT 'MAD'::bpchar NOT NULL,
    order_ref text NOT NULL,
    provider_transaction_reference text,
    provider_authorization_code text,
    failure_code text,
    failure_message text,
    customer_email text,
    customer_phone text,
    description text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    succeeded_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 0 NOT NULL,
    wallet_id uuid,
    provider_account_id uuid,
    idempotency_key text,
    request_hash text,
    pending_at timestamp with time zone,
    capture_transaction_id uuid,
    confirmed_at timestamp with time zone,
    outcome_source text,
    customer_id uuid,
    invoice_id uuid,
    CONSTRAINT payments_amount_minor_check CHECK ((amount_minor > 0)),
    CONSTRAINT payments_amount_refunded_minor_check CHECK ((amount_refunded_minor >= 0)),
    CONSTRAINT payments_check CHECK ((amount_refunded_minor <= amount_minor)),
    CONSTRAINT payments_outcome_source CHECK (((outcome_source IS NULL) OR (outcome_source = ANY (ARRAY['payment_provider_callback'::text, 'acquirer_callback'::text, 'reconciliation'::text])))),
    CONSTRAINT payments_request_hash_format CHECK (((request_hash IS NULL) OR (request_hash ~ '^[a-f0-9]{64}$'::text)))
);


--
-- Name: payout_returns; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payout_returns (
    payout_id uuid NOT NULL,
    merchant_id uuid NOT NULL,
    wallet_id uuid NOT NULL,
    payment_provider_id smallint NOT NULL,
    currency character(3) NOT NULL,
    credited_pot_id uuid,
    amount_minor bigint NOT NULL,
    provider_return_reference text NOT NULL,
    reason_code text NOT NULL,
    return_transaction_id uuid NOT NULL,
    returned_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT payout_returns_amount_check CHECK ((amount_minor > 0)),
    CONSTRAINT payout_returns_currency_check CHECK ((currency = 'MAD'::bpchar)),
    CONSTRAINT payout_returns_provider_reference_check CHECK ((provider_return_reference ~ '^[!-~]{1,255}$'::text)),
    CONSTRAINT payout_returns_reason_check CHECK ((reason_code = ANY (ARRAY['account_closed'::text, 'invalid_destination'::text, 'compliance_rejected'::text, 'bank_returned'::text]))),
    CONSTRAINT payout_returns_timestamps_check CHECK ((isfinite(returned_at) AND isfinite(created_at) AND (returned_at <= created_at)))
);


--
-- Name: TABLE payout_returns; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.payout_returns IS 'One full bank return per paid payout. Only principal is credited; Atlas retains the fee.';


--
-- Name: COLUMN payout_returns.credited_pot_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.payout_returns.credited_pot_id IS 'Pot actually credited by the return journal; NULL means Main, including fallback from a closed source pot.';


--
-- Name: payouts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payouts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    wallet_id uuid NOT NULL,
    recipient_id uuid NOT NULL,
    status public.payout_status DEFAULT 'requested'::public.payout_status NOT NULL,
    amount_minor bigint NOT NULL,
    fee_minor bigint DEFAULT 0 NOT NULL,
    currency character(3) DEFAULT 'MAD'::bpchar NOT NULL,
    idempotency_key text NOT NULL,
    provider_transfer_reference text,
    failure_reason text,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    paid_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    payment_provider_id smallint,
    provider_account_id uuid,
    recipient_verification_id uuid,
    reservation_transaction_id uuid,
    completion_transaction_id uuid,
    request_hash text,
    processing_started_at timestamp with time zone,
    source_pot_id uuid,
    CONSTRAINT payouts_amount_minor_check CHECK ((amount_minor > 0)),
    CONSTRAINT payouts_fee_minor_check CHECK ((fee_minor >= 0)),
    CONSTRAINT payouts_request_hash_format CHECK (((request_hash IS NULL) OR (request_hash ~ '^[a-f0-9]{64}$'::text))),
    CONSTRAINT payouts_total_within_bigint CHECK ((((amount_minor)::numeric + (fee_minor)::numeric) <= ('9223372036854775807'::bigint)::numeric))
);


--
-- Name: COLUMN payouts.recipient_verification_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.payouts.recipient_verification_id IS 'Historical ownership verification pinned by payouts requested before recipient confirmation. New payouts require an active recipient instead.';


--
-- Name: COLUMN payouts.source_pot_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.payouts.source_pot_id IS 'Pot account funding the payout; NULL means the wallet''s Main account.';


--
-- Name: plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.plans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    merchant_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    active boolean DEFAULT true NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT plans_description CHECK (((description IS NULL) OR ((length(description) >= 1) AND (length(description) <= 4000)))),
    CONSTRAINT plans_metadata CHECK (((jsonb_typeof(metadata) = 'object'::text) AND (octet_length((metadata)::text) <= 16384))),
    CONSTRAINT plans_name CHECK ((((length(name) >= 1) AND (length(name) <= 200)) AND (name ~ '[^[:space:]]'::text) AND (name !~ '[[:cntrl:]]'::text))),
    CONSTRAINT plans_timestamps CHECK ((updated_at >= created_at))
);


--
-- Name: pot_transfers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pot_transfers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    wallet_id uuid NOT NULL,
    payment_provider_id smallint NOT NULL,
    currency character(3) DEFAULT 'MAD'::bpchar NOT NULL,
    amount_minor bigint NOT NULL,
    status public.pot_transfer_status DEFAULT 'pending'::public.pot_transfer_status NOT NULL,
    idempotency_key text NOT NULL,
    request_hash text NOT NULL,
    provider_transfer_reference text,
    reservation_transaction_id uuid,
    completion_transaction_id uuid,
    failure_code public.pot_transfer_failure_code,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    source_earmark_id uuid,
    source_pot_id uuid,
    destination_pot_id uuid,
    CONSTRAINT pot_transfers_amount_check CHECK ((amount_minor > 0)),
    CONSTRAINT pot_transfers_completed_timestamp_check CHECK (((completed_at IS NULL) OR (isfinite(completed_at) AND (completed_at >= COALESCE(started_at, created_at)) AND (completed_at <= updated_at)))),
    CONSTRAINT pot_transfers_completion_check CHECK (((status = ANY (ARRAY['succeeded'::public.pot_transfer_status, 'failed'::public.pot_transfer_status, 'canceled'::public.pot_transfer_status])) = (completion_transaction_id IS NOT NULL))),
    CONSTRAINT pot_transfers_currency_check CHECK ((currency = 'MAD'::bpchar)),
    CONSTRAINT pot_transfers_distinct_journals_check CHECK (((completion_transaction_id IS NULL) OR (completion_transaction_id <> reservation_transaction_id))),
    CONSTRAINT pot_transfers_failure_check CHECK (((status = 'failed'::public.pot_transfer_status) = (failure_code IS NOT NULL))),
    CONSTRAINT pot_transfers_idempotency_key_check CHECK ((((char_length(idempotency_key) >= 1) AND (char_length(idempotency_key) <= 512)) AND (idempotency_key ~ '^[!-~]+$'::text))),
    CONSTRAINT pot_transfers_provider_reference_check CHECK (((provider_transfer_reference IS NULL) OR ((provider_transfer_reference ~ '^[!-~]{1,255}$'::text) AND (started_at IS NOT NULL)))),
    CONSTRAINT pot_transfers_request_hash_check CHECK ((request_hash ~ '^[a-f0-9]{64}$'::text)),
    CONSTRAINT pot_transfers_reservation_check CHECK (((status = 'pending'::public.pot_transfer_status) OR (reservation_transaction_id IS NOT NULL))),
    CONSTRAINT pot_transfers_route_check CHECK ((((source_pot_id IS NOT NULL) OR (destination_pot_id IS NOT NULL)) AND (source_pot_id IS DISTINCT FROM destination_pot_id))),
    CONSTRAINT pot_transfers_source_earmark_route_check CHECK (((source_earmark_id IS NULL) OR ((source_pot_id IS NULL) AND (destination_pot_id IS NOT NULL)))),
    CONSTRAINT pot_transfers_started_timestamp_check CHECK (((started_at IS NULL) OR (isfinite(started_at) AND (started_at >= created_at) AND (started_at <= updated_at)))),
    CONSTRAINT pot_transfers_state_check CHECK ((((status = 'pending'::public.pot_transfer_status) AND (started_at IS NULL) AND (completed_at IS NULL)) OR ((status = 'processing'::public.pot_transfer_status) AND (started_at IS NOT NULL) AND (completed_at IS NULL)) OR ((status = 'succeeded'::public.pot_transfer_status) AND (started_at IS NOT NULL) AND (completed_at IS NOT NULL)) OR ((status = 'failed'::public.pot_transfer_status) AND (completed_at IS NOT NULL)) OR ((status = 'canceled'::public.pot_transfer_status) AND (started_at IS NULL) AND (completed_at IS NOT NULL)))),
    CONSTRAINT pot_transfers_success_reference_check CHECK (((status <> 'succeeded'::public.pot_transfer_status) OR (provider_transfer_reference IS NOT NULL))),
    CONSTRAINT pot_transfers_timestamps_check CHECK ((isfinite(created_at) AND isfinite(updated_at) AND (updated_at >= created_at)))
);


--
-- Name: COLUMN pot_transfers.source_earmark_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.pot_transfers.source_earmark_id IS 'Source bookkeeping allocation for a full earmark-to-pot conversion.';


--
-- Name: COLUMN pot_transfers.source_pot_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.pot_transfers.source_pot_id IS 'Source pot account; NULL means the wallet''s Main account.';


--
-- Name: COLUMN pot_transfers.destination_pot_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.pot_transfers.destination_pot_id IS 'Destination pot account; NULL means the wallet''s Main account.';


--
-- Name: pots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    wallet_id uuid NOT NULL,
    payment_provider_id smallint NOT NULL,
    ledger_account_id uuid NOT NULL,
    currency character(3) DEFAULT 'MAD'::bpchar NOT NULL,
    name text NOT NULL,
    target_amount_minor bigint,
    status public.pot_status DEFAULT 'opening'::public.pot_status NOT NULL,
    provider_pot_reference text,
    opening_started_at timestamp with time zone,
    closed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    rib_last4 character(4),
    closing_started_at timestamp with time zone,
    closure_attempt_id uuid,
    CONSTRAINT pots_active_provider_check CHECK ((((status)::text <> ALL (ARRAY['active'::text, 'closing'::text])) OR ((provider_pot_reference IS NOT NULL) AND (opening_started_at IS NOT NULL)))),
    CONSTRAINT pots_closed_state_check CHECK (((status = 'closed'::public.pot_status) = (closed_at IS NOT NULL))),
    CONSTRAINT pots_closed_timestamp_check CHECK (((closed_at IS NULL) OR (isfinite(closed_at) AND (closed_at >= created_at) AND (closed_at <= updated_at)))),
    CONSTRAINT pots_closing_state_check CHECK (((closing_started_at IS NULL) OR (((status)::text = ANY (ARRAY['closing'::text, 'closed'::text])) AND isfinite(closing_started_at) AND (closing_started_at >= created_at) AND (closing_started_at <= updated_at)))),
    CONSTRAINT pots_currency_check CHECK ((currency = 'MAD'::bpchar)),
    CONSTRAINT pots_name_check CHECK ((((char_length(name) >= 1) AND (char_length(name) <= 200)) AND (name ~ '[^[:space:]]'::text) AND (name !~ '[[:cntrl:]]'::text))),
    CONSTRAINT pots_opening_timestamp_check CHECK (((opening_started_at IS NULL) OR (isfinite(opening_started_at) AND (opening_started_at >= created_at) AND (opening_started_at <= updated_at)))),
    CONSTRAINT pots_provider_reference_check CHECK (((provider_pot_reference IS NULL) OR (provider_pot_reference ~ '^[!-~]{1,255}$'::text))),
    CONSTRAINT pots_rib_suffix_check CHECK (((rib_last4 IS NULL) OR ((rib_last4 ~ '^[0-9]{4}$'::text) AND (provider_pot_reference IS NOT NULL)))),
    CONSTRAINT pots_target_amount_check CHECK (((target_amount_minor IS NULL) OR (target_amount_minor > 0))),
    CONSTRAINT pots_timestamps_check CHECK ((isfinite(created_at) AND isfinite(updated_at) AND (updated_at >= created_at)))
);


--
-- Name: COLUMN pots.rib_last4; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.pots.rib_last4 IS 'Last four digits of the partner account identifier; recorded with a provider-confirmed activation.';


--
-- Name: COLUMN pots.closing_started_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.pots.closing_started_at IS 'Claim time of the provider closure request; cleared only when the partner definitively refuses closure.';


--
-- Name: COLUMN pots.closure_attempt_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.pots.closure_attempt_id IS 'Identity of the latest closure attempt. NULL preserves the original provider retry key for closures already in flight.';


--
-- Name: product_prices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_prices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    merchant_id uuid NOT NULL,
    currency character(3) NOT NULL,
    unit_amount_minor bigint NOT NULL,
    active boolean DEFAULT true NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    plan_id uuid,
    pricing_type text DEFAULT 'one_time'::text NOT NULL,
    billing_interval text,
    interval_count integer,
    CONSTRAINT product_prices_amount_positive CHECK ((unit_amount_minor > 0)),
    CONSTRAINT product_prices_billing_terms CHECK ((((pricing_type = 'one_time'::text) AND (billing_interval IS NULL) AND (interval_count IS NULL)) OR ((pricing_type = 'recurring'::text) AND (billing_interval IS NOT NULL) AND (interval_count IS NOT NULL) AND (billing_interval = ANY (ARRAY['day'::text, 'week'::text, 'month'::text, 'year'::text])) AND ((interval_count >= 1) AND (interval_count <= 365))))),
    CONSTRAINT product_prices_currency_format CHECK ((currency ~ '^[A-Z]{3}$'::text)),
    CONSTRAINT product_prices_metadata_shape CHECK (((jsonb_typeof(metadata) = 'object'::text) AND (octet_length((metadata)::text) <= 16384))),
    CONSTRAINT product_prices_timestamps CHECK ((updated_at >= created_at))
);


--
-- Name: TABLE product_prices; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.product_prices IS 'Immutable one-time or recurring unit prices. Plan references are optional, including for lifetime tier offers.';


--
-- Name: COLUMN product_prices.unit_amount_minor; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.product_prices.unit_amount_minor IS 'Positive integer minor units. JSON APIs serialize amounts as decimal integer strings.';


--
-- Name: COLUMN product_prices.active; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.product_prices.active IS 'Archive by setting false. An active price is usable only while its product is also active.';


--
-- Name: products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    image_url text,
    active boolean DEFAULT true NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT products_description_length CHECK (((description IS NULL) OR ((length(description) >= 1) AND (length(description) <= 4000)))),
    CONSTRAINT products_image_url_format CHECK (((image_url IS NULL) OR ((length(image_url) <= 2048) AND (image_url ~ '^https://[^/?#@[:space:][:cntrl:]]+([/?#][^[:space:][:cntrl:]]*)?$'::text)))),
    CONSTRAINT products_metadata_shape CHECK (((jsonb_typeof(metadata) = 'object'::text) AND (octet_length((metadata)::text) <= 16384))),
    CONSTRAINT products_name_format CHECK ((((length(name) >= 1) AND (length(name) <= 200)) AND (name ~ '[^[:space:]]'::text) AND (name !~ '[[:cntrl:]]'::text))),
    CONSTRAINT products_timestamps CHECK ((updated_at >= created_at))
);


--
-- Name: TABLE products; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.products IS 'Merchant product catalogue, isolated by merchant.';


--
-- Name: COLUMN products.image_url; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.products.image_url IS 'Optional HTTPS display asset without URL credentials. Application code performs full URL validation.';


--
-- Name: COLUMN products.active; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.products.active IS 'Archive by setting false. Checkout eligibility requires both an active product and an active price.';


--
-- Name: provider_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.provider_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    payment_provider_id smallint NOT NULL,
    external_merchant_id text NOT NULL,
    credentials_encrypted bytea,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: recipient_confirmation_challenges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recipient_confirmation_challenges (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    recipient_id uuid NOT NULL,
    user_id uuid NOT NULL,
    token_hash bytea NOT NULL,
    recipient_hash bytea NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    consumed_at timestamp with time zone,
    revoked_at timestamp with time zone,
    CONSTRAINT recipient_challenges_consumption_check CHECK (((consumed_at IS NULL) OR (isfinite(consumed_at) AND (consumed_at >= created_at) AND (consumed_at < expires_at) AND (revoked_at IS NULL)))),
    CONSTRAINT recipient_challenges_expiry_check CHECK ((isfinite(created_at) AND isfinite(expires_at) AND (expires_at > created_at))),
    CONSTRAINT recipient_challenges_recipient_hash_check CHECK ((octet_length(recipient_hash) = 32)),
    CONSTRAINT recipient_challenges_revocation_check CHECK (((revoked_at IS NULL) OR (isfinite(revoked_at) AND (revoked_at >= created_at)))),
    CONSTRAINT recipient_challenges_token_hash_check CHECK ((octet_length(token_hash) = 32))
);


--
-- Name: TABLE recipient_confirmation_challenges; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.recipient_confirmation_challenges IS 'Single-use recipient approval issued to one owner or admin session; this is explicit user approval, not a second authentication factor.';


--
-- Name: COLUMN recipient_confirmation_challenges.token_hash; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.recipient_confirmation_challenges.token_hash IS '32-byte SHA-256 digest of a high-entropy challenge token; never store the raw token.';


--
-- Name: COLUMN recipient_confirmation_challenges.recipient_hash; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.recipient_confirmation_challenges.recipient_hash IS 'SHA-256 fingerprint binding the challenge to the current recipient details and encrypted destination.';


--
-- Name: recipient_verifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.recipient_verifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    recipient_id uuid NOT NULL,
    merchant_id uuid NOT NULL,
    payment_provider_id smallint NOT NULL,
    method public.recipient_verification_method NOT NULL,
    provider_reference text,
    status public.verification_status DEFAULT 'pending'::public.verification_status NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    provider_account_id uuid,
    dispatch_started_at timestamp with time zone,
    CONSTRAINT recipient_verifications_dispatch_context_check CHECK ((((provider_account_id IS NULL) AND (provider_reference IS NOT NULL) AND (dispatch_started_at IS NULL)) OR ((provider_account_id IS NOT NULL) AND (((provider_reference IS NULL) AND (status = 'pending'::public.verification_status)) OR ((provider_reference IS NOT NULL) AND (dispatch_started_at IS NOT NULL)))))),
    CONSTRAINT recipient_verifications_reference_present CHECK ((length(btrim(provider_reference)) > 0))
);


--
-- Name: reconciliation_runs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reconciliation_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    run_date date NOT NULL,
    payment_provider_id smallint NOT NULL,
    ledger_liabilities_minor bigint NOT NULL,
    ledger_safeguard_minor bigint NOT NULL,
    provider_reported_minor bigint NOT NULL,
    difference_minor bigint GENERATED ALWAYS AS ((provider_reported_minor - ledger_safeguard_minor)) STORED,
    status text GENERATED ALWAYS AS (
CASE
    WHEN (provider_reported_minor = ledger_safeguard_minor) THEN 'ok'::text
    ELSE 'mismatch'::text
END) STORED,
    report jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    currency character(3),
    run_key text,
    request_hash text,
    statement_reference text,
    statement_as_of timestamp with time zone,
    snapshot_at timestamp with time zone,
    ledger_receivable_minor bigint,
    cache_issue_count bigint,
    configuration_issue_count bigint,
    unallocated_asset_minor bigint,
    unallocated_liabilities_minor bigint,
    journal_entry_count bigint,
    high_water_entry_id bigint,
    overall_status text GENERATED ALWAYS AS (
CASE
    WHEN (request_hash IS NULL) THEN NULL::text
    WHEN ((cache_issue_count > 0) OR (configuration_issue_count > 0) OR (unallocated_asset_minor > 0) OR (unallocated_liabilities_minor > 0)) THEN 'integrity_error'::text
    WHEN ((provider_reported_minor <> ledger_safeguard_minor) OR ((ledger_liabilities_minor)::numeric > ((ledger_safeguard_minor)::numeric + (ledger_receivable_minor)::numeric))) THEN 'mismatch'::text
    ELSE 'ok'::text
END) STORED,
    CONSTRAINT reconciliation_runs_fingerprint CHECK (((request_hash IS NULL) OR (request_hash ~ '^[a-f0-9]{64}$'::text)))
);


--
-- Name: refunds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.refunds (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    payment_id uuid NOT NULL,
    amount_minor bigint NOT NULL,
    status public.refund_status DEFAULT 'pending'::public.refund_status NOT NULL,
    reason text,
    provider_refund_reference text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    merchant_id uuid,
    currency character(3),
    payment_provider_id smallint,
    wallet_id uuid,
    provider_account_id uuid,
    idempotency_key text,
    request_hash text,
    reservation_transaction_id uuid,
    completion_transaction_id uuid,
    processing_started_at timestamp with time zone,
    submitted_at timestamp with time zone,
    succeeded_at timestamp with time zone,
    failed_at timestamp with time zone,
    failure_code text,
    CONSTRAINT refunds_amount_minor_check CHECK ((amount_minor > 0)),
    CONSTRAINT refunds_failure_code CHECK (((request_hash IS NULL) OR (failure_code IS NULL) OR (failure_code = ANY (ARRAY['provider_rejected'::text, 'payment_not_refundable'::text, 'refund_window_expired'::text, 'compliance_rejected'::text])))),
    CONSTRAINT refunds_lifecycle_metadata CHECK (((request_hash IS NULL) OR ((((status)::text = ANY (ARRAY['requested'::text, 'canceled'::text])) AND (processing_started_at IS NULL) AND (submitted_at IS NULL) AND (provider_refund_reference IS NULL) AND (succeeded_at IS NULL) AND (failed_at IS NULL) AND (failure_code IS NULL)) OR (((status)::text = 'processing'::text) AND (processing_started_at IS NOT NULL) AND (succeeded_at IS NULL) AND (failed_at IS NULL) AND (failure_code IS NULL)) OR (((status)::text = 'pending'::text) AND (processing_started_at IS NOT NULL) AND (submitted_at IS NOT NULL) AND (provider_refund_reference IS NOT NULL) AND (succeeded_at IS NULL) AND (failed_at IS NULL) AND (failure_code IS NULL)) OR (((status)::text = 'succeeded'::text) AND (processing_started_at IS NOT NULL) AND (submitted_at IS NOT NULL) AND (provider_refund_reference IS NOT NULL) AND (succeeded_at IS NOT NULL) AND (failed_at IS NULL) AND (failure_code IS NULL)) OR (((status)::text = 'failed'::text) AND (processing_started_at IS NOT NULL) AND (succeeded_at IS NULL) AND (failed_at IS NOT NULL) AND (failure_code IS NOT NULL))))),
    CONSTRAINT refunds_lifecycle_timestamps_finite CHECK (((request_hash IS NULL) OR (((processing_started_at IS NULL) OR isfinite(processing_started_at)) AND ((submitted_at IS NULL) OR isfinite(submitted_at)) AND ((succeeded_at IS NULL) OR isfinite(succeeded_at)) AND ((failed_at IS NULL) OR isfinite(failed_at))))),
    CONSTRAINT refunds_provider_reference_format CHECK (((request_hash IS NULL) OR (provider_refund_reference IS NULL) OR (provider_refund_reference ~ '^[!-~]{1,255}$'::text))),
    CONSTRAINT refunds_request_hash_format CHECK (((request_hash IS NULL) OR (request_hash ~ '^[a-f0-9]{64}$'::text))),
    CONSTRAINT refunds_submission_metadata_pair CHECK (((request_hash IS NULL) OR ((provider_refund_reference IS NULL) = (submitted_at IS NULL))))
);


--
-- Name: settlement_lines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.settlement_lines (
    id bigint NOT NULL,
    settlement_id uuid NOT NULL,
    payment_id uuid,
    provider_transaction_reference text NOT NULL,
    amount_minor bigint NOT NULL,
    fee_minor bigint DEFAULT 0 NOT NULL,
    matched boolean DEFAULT false NOT NULL,
    posting_transaction_id uuid
);


--
-- Name: settlement_lines_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.settlement_lines_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: settlement_lines_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.settlement_lines_id_seq OWNED BY public.settlement_lines.id;


--
-- Name: settlements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.settlements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    payment_provider_id smallint NOT NULL,
    period_start date NOT NULL,
    period_end date NOT NULL,
    gross_minor bigint NOT NULL,
    fees_minor bigint NOT NULL,
    net_minor bigint NOT NULL,
    currency character(3) DEFAULT 'MAD'::bpchar NOT NULL,
    settled_at timestamp with time zone,
    report_file_key text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    wallet_id uuid,
    provider_account_id uuid,
    provider_reference text,
    confirmation_source text,
    request_hash text,
    CONSTRAINT settlements_check CHECK ((net_minor = (gross_minor - fees_minor))),
    CONSTRAINT settlements_request_hash_format CHECK (((request_hash IS NULL) OR (request_hash ~ '^[a-f0-9]{64}$'::text)))
);


--
-- Name: storage_files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.storage_files (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    created_by_user_id uuid,
    purpose text NOT NULL,
    object_key text NOT NULL,
    filename text NOT NULL,
    content_type text NOT NULL,
    size_bytes bigint NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    etag text,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT storage_files_content_type_check CHECK ((((octet_length(content_type) >= 3) AND (octet_length(content_type) <= 255)) AND (content_type ~ '^[A-Za-z0-9][A-Za-z0-9!#$%&''*+.^_`|~-]*/[A-Za-z0-9][A-Za-z0-9!#$%&''*+.^_`|~-]*(;[ -~]+)?$'::text) AND (content_type !~ '[[:space:]]$'::text))),
    CONSTRAINT storage_files_creator_check CHECK (((purpose = 'invoice'::text) OR (created_by_user_id IS NOT NULL))),
    CONSTRAINT storage_files_etag_check CHECK ((((status = 'ready'::text) AND (etag IS NOT NULL) AND ((octet_length(etag) >= 1) AND (octet_length(etag) <= 256))) OR ((status <> 'ready'::text) AND (etag IS NULL)))),
    CONSTRAINT storage_files_filename_check CHECK ((((char_length(filename) >= 1) AND (char_length(filename) <= 255)) AND (filename !~ '^[[:space:]]|[[:space:]]$|[[:cntrl:]]'::text) AND (strpos(filename, '/'::text) = 0) AND (strpos(filename, chr(92)) = 0))),
    CONSTRAINT storage_files_object_key_check CHECK ((((octet_length(object_key) >= 1) AND (octet_length(object_key) <= 1024)) AND (object_key ~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$'::text) AND (object_key !~ '(^|/)\.{1,2}(/|$)|//|/$'::text))),
    CONSTRAINT storage_files_purpose_check CHECK ((purpose = ANY (ARRAY['voice'::text, 'invoice'::text, 'document'::text]))),
    CONSTRAINT storage_files_size_check CHECK (((size_bytes >= 1) AND (size_bytes <= '9007199254740991'::bigint))),
    CONSTRAINT storage_files_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'ready'::text, 'failed'::text]))),
    CONSTRAINT storage_files_timestamps_check CHECK ((updated_at >= created_at))
);


--
-- Name: subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    price_id uuid NOT NULL,
    currency character(3) NOT NULL,
    quantity integer DEFAULT 1 NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    billing_anchor_at timestamp with time zone NOT NULL,
    current_period_start timestamp with time zone NOT NULL,
    current_period_end timestamp with time zone NOT NULL,
    next_invoice_at timestamp with time zone,
    cancel_at_period_end boolean DEFAULT false NOT NULL,
    canceled_at timestamp with time zone,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    tax_calculation text DEFAULT 'manual'::text NOT NULL,
    default_tax_rate_id uuid,
    CONSTRAINT subscriptions_cancellation CHECK ((((status = 'canceled'::text) AND (canceled_at IS NOT NULL) AND (NOT cancel_at_period_end)) OR ((status <> 'canceled'::text) AND (canceled_at IS NULL)))),
    CONSTRAINT subscriptions_manual_tax_fields CHECK (((tax_calculation = 'rates'::text) OR (default_tax_rate_id IS NULL))),
    CONSTRAINT subscriptions_metadata CHECK (((jsonb_typeof(metadata) = 'object'::text) AND (octet_length((metadata)::text) <= 16384))),
    CONSTRAINT subscriptions_period CHECK ((isfinite(billing_anchor_at) AND isfinite(current_period_start) AND isfinite(current_period_end) AND (billing_anchor_at <= current_period_start) AND (current_period_end > current_period_start))),
    CONSTRAINT subscriptions_quantity_check CHECK ((quantity > 0)),
    CONSTRAINT subscriptions_schedule CHECK ((((status = ANY (ARRAY['paused'::text, 'canceled'::text])) AND (next_invoice_at IS NULL)) OR ((status = ANY (ARRAY['pending'::text, 'active'::text, 'past_due'::text])) AND (next_invoice_at IS NOT NULL) AND isfinite(next_invoice_at)))),
    CONSTRAINT subscriptions_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'past_due'::text, 'paused'::text, 'canceled'::text]))),
    CONSTRAINT subscriptions_tax_calculation CHECK ((tax_calculation = ANY (ARRAY['manual'::text, 'rates'::text]))),
    CONSTRAINT subscriptions_timestamps CHECK ((isfinite(created_at) AND isfinite(updated_at) AND (updated_at >= created_at) AND ((canceled_at IS NULL) OR (isfinite(canceled_at) AND (canceled_at >= created_at)))))
);


--
-- Name: TABLE subscriptions; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.subscriptions IS 'Recurring invoice schedules. Payment authorizations, automatic charges and renewal workers are separate integrations.';


--
-- Name: COLUMN subscriptions.billing_anchor_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.subscriptions.billing_anchor_at IS 'Stable UTC anchor for calendar-based billing. Calculate periods from this anchor to avoid month-end drift.';


--
-- Name: COLUMN subscriptions.default_tax_rate_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.subscriptions.default_tax_rate_id IS 'Resolved tax selection for future invoices. Updating it does not change existing invoices.';


--
-- Name: tax_rates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tax_rates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    display_name text NOT NULL,
    description text,
    percentage numeric NOT NULL,
    inclusive boolean DEFAULT false NOT NULL,
    country text DEFAULT 'MA'::text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT tax_rates_country_format CHECK ((country ~ '^[A-Z]{2}$'::text)),
    CONSTRAINT tax_rates_description_length CHECK (((description IS NULL) OR ((length(description) >= 1) AND (length(description) <= 4000)))),
    CONSTRAINT tax_rates_display_name_format CHECK ((((length(display_name) >= 1) AND (length(display_name) <= 200)) AND (display_name ~ '[^[:space:]]'::text) AND (display_name !~ '[[:cntrl:]]'::text))),
    CONSTRAINT tax_rates_percentage CHECK ((((percentage >= (0)::numeric) AND (percentage <= (100)::numeric)) AND (percentage = round(percentage, 2)))),
    CONSTRAINT tax_rates_timestamps CHECK ((isfinite(created_at) AND isfinite(updated_at) AND (updated_at >= created_at)))
);


--
-- Name: TABLE tax_rates; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.tax_rates IS 'Merchant tax rate catalogue, isolated by merchant.';


--
-- Name: COLUMN tax_rates.percentage; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tax_rates.percentage IS 'Exact percentage with at most two fractional decimal places; 20 means 20%.';


--
-- Name: COLUMN tax_rates.inclusive; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tax_rates.inclusive IS 'Whether the configured price already includes this tax.';


--
-- Name: COLUMN tax_rates.active; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.tax_rates.active IS 'Archive by setting false. Historical invoice tax snapshots remain unchanged.';


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email public.citext NOT NULL,
    phone text,
    password_hash text NOT NULL,
    full_name text NOT NULL,
    preferred_lang text DEFAULT 'fr'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    email_verified_at timestamp with time zone,
    disabled_at timestamp with time zone,
    password_changed_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: verification_cases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.verification_cases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    sequence_number bigint NOT NULL,
    merchant_id uuid NOT NULL,
    provider_environment text NOT NULL,
    kind text NOT NULL,
    provider_code text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    version integer DEFAULT 0 NOT NULL,
    dispatch_started_at timestamp with time zone,
    submitted_at timestamp with time zone,
    last_synced_at timestamp with time zone,
    hosted_url_encrypted text,
    hosted_url_expires_at timestamp with time zone,
    lease_token uuid,
    lease_expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    subject_user_id uuid,
    provider_status text,
    link_request_id uuid,
    link_completed_request_id uuid,
    CONSTRAINT verification_cases_environment_check CHECK ((provider_environment = ANY (ARRAY['sandbox'::text, 'production'::text]))),
    CONSTRAINT verification_cases_hosted_url_check CHECK ((((hosted_url_encrypted IS NULL) = (hosted_url_expires_at IS NULL)) AND ((hosted_url_encrypted IS NULL) OR ((octet_length(hosted_url_encrypted) >= 1) AND (octet_length(hosted_url_encrypted) <= 524288))))),
    CONSTRAINT verification_cases_kind_check CHECK ((kind = ANY (ARRAY['kyb'::text, 'kyc'::text]))),
    CONSTRAINT verification_cases_lease_check CHECK (((lease_token IS NULL) = (lease_expires_at IS NULL))),
    CONSTRAINT verification_cases_provider_check CHECK ((provider_code ~ '^[a-z][a-z0-9_]{0,63}$'::text)),
    CONSTRAINT verification_cases_provider_status_check CHECK (((provider_status IS NULL) OR (provider_status ~ '^[A-Za-z0-9_-]{1,64}$'::text))),
    CONSTRAINT verification_cases_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'in_review'::text, 'completed'::text, 'verified'::text, 'rejected'::text, 'expired'::text]))),
    CONSTRAINT verification_cases_subject_check CHECK (((kind = 'kyc'::text) OR (subject_user_id IS NULL))),
    CONSTRAINT verification_cases_submission_check CHECK (((submitted_at IS NULL) OR (dispatch_started_at IS NOT NULL))),
    CONSTRAINT verification_cases_version_check CHECK ((version >= 0))
);


--
-- Name: COLUMN verification_cases.provider_environment; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.verification_cases.provider_environment IS 'Server-configured verification provider environment. Sandbox evidence is not production KYB approval.';


--
-- Name: COLUMN verification_cases.hosted_url_encrypted; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.verification_cases.hosted_url_encrypted IS 'Application-encrypted hosted URL. Bind encryption to case, merchant, provider environment and provider. Exclude from default projections.';


--
-- Name: verification_cases_sequence_number_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.verification_cases ALTER COLUMN sequence_number ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.verification_cases_sequence_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: verification_webhook_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.verification_webhook_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    verification_id uuid NOT NULL,
    merchant_id uuid NOT NULL,
    provider_environment text NOT NULL,
    kind text NOT NULL,
    provider_code text NOT NULL,
    event_id text NOT NULL,
    payload_hash text NOT NULL,
    received_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    processed_at timestamp with time zone,
    CONSTRAINT verification_webhook_events_event_id_check CHECK (((length(event_id) >= 1) AND (length(event_id) <= 255))),
    CONSTRAINT verification_webhook_events_payload_hash_check CHECK ((payload_hash ~ '^[a-f0-9]{64}$'::text))
);


--
-- Name: TABLE verification_webhook_events; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.verification_webhook_events IS 'Verified notification inbox. Stores scoped references and a body fingerprint, never raw identity data.';


--
-- Name: wallet_balances; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.wallet_balances AS
SELECT
    NULL::uuid AS wallet_id,
    NULL::uuid AS merchant_id,
    NULL::character(3) AS currency,
    NULL::public.wallet_tier AS tier,
    NULL::public.wallet_status AS status,
    NULL::bigint AS available_minor,
    NULL::bigint AS pending_minor,
    NULL::bigint AS reserved_minor;


--
-- Name: wallet_tier_limits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wallet_tier_limits (
    tier public.wallet_tier NOT NULL,
    max_balance_minor bigint NOT NULL,
    max_monthly_in_minor bigint NOT NULL,
    max_single_txn_minor bigint NOT NULL,
    requires_verified_rib boolean NOT NULL,
    description text NOT NULL
);


--
-- Name: wallets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wallets (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    currency character(3) DEFAULT 'MAD'::bpchar NOT NULL,
    tier public.wallet_tier DEFAULT 'level_1'::public.wallet_tier NOT NULL,
    status public.wallet_status DEFAULT 'active'::public.wallet_status NOT NULL,
    payment_provider_id smallint,
    frozen_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: webhook_deliveries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.webhook_deliveries (
    id bigint NOT NULL,
    endpoint_id uuid NOT NULL,
    event_id uuid NOT NULL,
    status public.delivery_status DEFAULT 'pending'::public.delivery_status NOT NULL,
    attempt integer DEFAULT 0 NOT NULL,
    next_retry_at timestamp with time zone,
    response_code integer,
    response_ms integer,
    last_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    claim_token uuid
);


--
-- Name: webhook_deliveries_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.webhook_deliveries_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: webhook_deliveries_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.webhook_deliveries_id_seq OWNED BY public.webhook_deliveries.id;


--
-- Name: webhook_endpoints; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.webhook_endpoints (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    merchant_id uuid NOT NULL,
    url text NOT NULL,
    secret_encrypted bytea NOT NULL,
    event_types text[] DEFAULT '{*}'::text[] NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: audit_logs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs ALTER COLUMN id SET DEFAULT nextval('public.audit_logs_id_seq'::regclass);


--
-- Name: checkout_line_items id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_line_items ALTER COLUMN id SET DEFAULT nextval('public.checkout_line_items_id_seq'::regclass);


--
-- Name: earmark_events id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.earmark_events ALTER COLUMN id SET DEFAULT nextval('public.earmark_events_id_seq'::regclass);


--
-- Name: ledger_entries id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_entries ALTER COLUMN id SET DEFAULT nextval('public.ledger_entries_id_seq'::regclass);


--
-- Name: payment_events id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_events ALTER COLUMN id SET DEFAULT nextval('public.payment_events_id_seq'::regclass);


--
-- Name: payment_provider_callbacks id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_provider_callbacks ALTER COLUMN id SET DEFAULT nextval('public.acquirer_callbacks_id_seq'::regclass);


--
-- Name: payment_providers id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_providers ALTER COLUMN id SET DEFAULT nextval('public.payment_providers_id_seq'::regclass);


--
-- Name: settlement_lines id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settlement_lines ALTER COLUMN id SET DEFAULT nextval('public.settlement_lines_id_seq'::regclass);


--
-- Name: webhook_deliveries id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webhook_deliveries ALTER COLUMN id SET DEFAULT nextval('public.webhook_deliveries_id_seq'::regclass);


--
-- Name: account_applications account_applications_opening_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_applications
    ADD CONSTRAINT account_applications_opening_context_key UNIQUE (id, merchant_id, payment_provider_id, currency);


--
-- Name: account_applications account_applications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_applications
    ADD CONSTRAINT account_applications_pkey PRIMARY KEY (id);


--
-- Name: account_applications account_applications_provider_reference_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_applications
    ADD CONSTRAINT account_applications_provider_reference_key UNIQUE (payment_provider_id, provider_application_reference);


--
-- Name: account_applications account_applications_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_applications
    ADD CONSTRAINT account_applications_scope_key UNIQUE (id, merchant_id);


--
-- Name: account_balances account_balances_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_balances
    ADD CONSTRAINT account_balances_pkey PRIMARY KEY (account_id);


--
-- Name: account_limit_profiles account_limit_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_limit_profiles
    ADD CONSTRAINT account_limit_profiles_pkey PRIMARY KEY (id);


--
-- Name: account_limit_profiles account_limit_profiles_provider_currency_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_limit_profiles
    ADD CONSTRAINT account_limit_profiles_provider_currency_key UNIQUE (payment_provider_id, currency);


--
-- Name: account_limit_profiles account_limit_profiles_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_limit_profiles
    ADD CONSTRAINT account_limit_profiles_scope_key UNIQUE (id, payment_provider_id, currency);


--
-- Name: account_reconciliations account_reconciliations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_reconciliations
    ADD CONSTRAINT account_reconciliations_pkey PRIMARY KEY (id);


--
-- Name: account_reconciliations account_reconciliations_run_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_reconciliations
    ADD CONSTRAINT account_reconciliations_run_key UNIQUE (merchant_id, run_key);


--
-- Name: api_keys api_keys_key_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_key_hash_key UNIQUE (key_hash);


--
-- Name: api_keys api_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_pkey PRIMARY KEY (id);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: auth_sessions auth_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_pkey PRIMARY KEY (id);


--
-- Name: auth_sessions auth_sessions_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_token_hash_key UNIQUE (token_hash);


--
-- Name: auth_tokens auth_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_tokens
    ADD CONSTRAINT auth_tokens_pkey PRIMARY KEY (id);


--
-- Name: auth_tokens auth_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_tokens
    ADD CONSTRAINT auth_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: chat_runs chat_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_runs
    ADD CONSTRAINT chat_runs_pkey PRIMARY KEY (id);


--
-- Name: checkout_line_item_taxes checkout_line_item_taxes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_line_item_taxes
    ADD CONSTRAINT checkout_line_item_taxes_pkey PRIMARY KEY (checkout_line_item_id);


--
-- Name: checkout_line_items checkout_line_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_line_items
    ADD CONSTRAINT checkout_line_items_pkey PRIMARY KEY (id);


--
-- Name: checkout_line_items checkout_line_items_tax_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_line_items
    ADD CONSTRAINT checkout_line_items_tax_context_key UNIQUE (id, checkout_session_id, merchant_id, currency);


--
-- Name: checkout_origins checkout_origins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_origins
    ADD CONSTRAINT checkout_origins_pkey PRIMARY KEY (id);


--
-- Name: checkout_origins checkout_origins_scope_origin_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_origins
    ADD CONSTRAINT checkout_origins_scope_origin_key UNIQUE (merchant_id, origin);


--
-- Name: checkout_sessions checkout_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_sessions
    ADD CONSTRAINT checkout_sessions_pkey PRIMARY KEY (id);


--
-- Name: checkout_sessions checkout_sessions_public_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_sessions
    ADD CONSTRAINT checkout_sessions_public_token_key UNIQUE (public_token);


--
-- Name: checkout_sessions checkout_sessions_quote_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_sessions
    ADD CONSTRAINT checkout_sessions_quote_context_key UNIQUE (id, merchant_id, currency);


--
-- Name: customers customers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (id);


--
-- Name: customers customers_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_scope_key UNIQUE (id, merchant_id);


--
-- Name: document_chunks document_chunks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_chunks
    ADD CONSTRAINT document_chunks_pkey PRIMARY KEY (merchant_id, file_id, page_number, start_offset);


--
-- Name: document_indexes document_indexes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_indexes
    ADD CONSTRAINT document_indexes_pkey PRIMARY KEY (merchant_id, file_id);


--
-- Name: earmark_events earmark_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.earmark_events
    ADD CONSTRAINT earmark_events_pkey PRIMARY KEY (id);


--
-- Name: earmarks earmarks_conversion_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.earmarks
    ADD CONSTRAINT earmarks_conversion_context_key UNIQUE (id, merchant_id, wallet_id, currency);


--
-- Name: earmarks earmarks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.earmarks
    ADD CONSTRAINT earmarks_pkey PRIMARY KEY (id);


--
-- Name: earmarks earmarks_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.earmarks
    ADD CONSTRAINT earmarks_scope_key UNIQUE (id, merchant_id);


--
-- Name: events events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_pkey PRIMARY KEY (id);


--
-- Name: idempotency_keys idempotency_keys_merchant_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT idempotency_keys_merchant_key UNIQUE (merchant_id, key);


--
-- Name: idempotency_keys idempotency_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT idempotency_keys_pkey PRIMARY KEY (id);


--
-- Name: idempotency_keys idempotency_keys_user_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT idempotency_keys_user_key UNIQUE (user_id, key);


--
-- Name: invoice_item_taxes invoice_item_taxes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_item_taxes
    ADD CONSTRAINT invoice_item_taxes_pkey PRIMARY KEY (invoice_item_id);


--
-- Name: invoice_items invoice_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_items
    ADD CONSTRAINT invoice_items_pkey PRIMARY KEY (id);


--
-- Name: invoice_items invoice_items_position_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_items
    ADD CONSTRAINT invoice_items_position_key UNIQUE (invoice_id, "position");


--
-- Name: invoice_items invoice_items_tax_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_items
    ADD CONSTRAINT invoice_items_tax_context_key UNIQUE (id, invoice_id, merchant_id, currency);


--
-- Name: invoice_number_counters invoice_number_counters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_number_counters
    ADD CONSTRAINT invoice_number_counters_pkey PRIMARY KEY (merchant_id);


--
-- Name: invoice_payments invoice_payments_payment_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_payments
    ADD CONSTRAINT invoice_payments_payment_id_key UNIQUE (payment_id);


--
-- Name: invoice_payments invoice_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_payments
    ADD CONSTRAINT invoice_payments_pkey PRIMARY KEY (id);


--
-- Name: invoices invoices_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_context_key UNIQUE (id, merchant_id, currency);


--
-- Name: invoices invoices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_pkey PRIMARY KEY (id);


--
-- Name: kyb_decisions kyb_decisions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kyb_decisions
    ADD CONSTRAINT kyb_decisions_pkey PRIMARY KEY (id);


--
-- Name: kyb_decisions kyb_decisions_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kyb_decisions
    ADD CONSTRAINT kyb_decisions_scope_key UNIQUE (id, verification_id, merchant_id, provider_environment);


--
-- Name: kyb_decisions kyb_decisions_sequence_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kyb_decisions
    ADD CONSTRAINT kyb_decisions_sequence_number_key UNIQUE (sequence_number);


--
-- Name: ledger_accounts ledger_accounts_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_accounts
    ADD CONSTRAINT ledger_accounts_code_key UNIQUE (code);


--
-- Name: ledger_accounts ledger_accounts_id_wallet_currency_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_accounts
    ADD CONSTRAINT ledger_accounts_id_wallet_currency_key UNIQUE (id, wallet_id, currency);


--
-- Name: ledger_accounts ledger_accounts_payment_provider_code; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.ledger_accounts
    ADD CONSTRAINT ledger_accounts_payment_provider_code CHECK (((payment_provider_id IS NULL) OR (code = ((((('partner:'::text || (payment_provider_id)::text) || ':'::text) ||
CASE
    WHEN (type = 'safeguarding_asset'::public.ledger_account_type) THEN 'safeguard'::text
    ELSE 'receivable'::text
END) || ':'::text) || (currency)::text)))) NOT VALID;


--
-- Name: ledger_accounts ledger_accounts_payment_provider_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_accounts
    ADD CONSTRAINT ledger_accounts_payment_provider_context_key UNIQUE (payment_provider_id, currency, type);


--
-- Name: ledger_accounts ledger_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_accounts
    ADD CONSTRAINT ledger_accounts_pkey PRIMARY KEY (id);


--
-- Name: ledger_entries ledger_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_entries
    ADD CONSTRAINT ledger_entries_pkey PRIMARY KEY (id);


--
-- Name: ledger_transactions ledger_transactions_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_transactions
    ADD CONSTRAINT ledger_transactions_idempotency_key_key UNIQUE (idempotency_key);


--
-- Name: ledger_transactions ledger_transactions_payment_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_transactions
    ADD CONSTRAINT ledger_transactions_payment_context_key UNIQUE (id, merchant_id, payment_id);


--
-- Name: ledger_transactions ledger_transactions_payout_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_transactions
    ADD CONSTRAINT ledger_transactions_payout_context_key UNIQUE (id, merchant_id, payout_id);


--
-- Name: ledger_transactions ledger_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_transactions
    ADD CONSTRAINT ledger_transactions_pkey PRIMARY KEY (id);


--
-- Name: ledger_transactions ledger_transactions_pot_transfer_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_transactions
    ADD CONSTRAINT ledger_transactions_pot_transfer_context_key UNIQUE (id, merchant_id, pot_transfer_id);


--
-- Name: ledger_transactions ledger_transactions_refund_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_transactions
    ADD CONSTRAINT ledger_transactions_refund_context_key UNIQUE (id, merchant_id, payment_id, refund_id);


--
-- Name: ledger_transactions ledger_transactions_reversal_once; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_transactions
    ADD CONSTRAINT ledger_transactions_reversal_once UNIQUE (reversal_of);


--
-- Name: ledger_transactions ledger_transactions_settlement_payment_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_transactions
    ADD CONSTRAINT ledger_transactions_settlement_payment_key UNIQUE (id, payment_id);


--
-- Name: main_account_openings main_account_openings_application_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.main_account_openings
    ADD CONSTRAINT main_account_openings_application_id_key UNIQUE (application_id);


--
-- Name: main_account_openings main_account_openings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.main_account_openings
    ADD CONSTRAINT main_account_openings_pkey PRIMARY KEY (id);


--
-- Name: main_account_openings main_account_openings_provider_reference_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.main_account_openings
    ADD CONSTRAINT main_account_openings_provider_reference_key UNIQUE (payment_provider_id, provider_account_reference);


--
-- Name: main_account_openings main_account_openings_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.main_account_openings
    ADD CONSTRAINT main_account_openings_scope_key UNIQUE (id, merchant_id);


--
-- Name: main_account_openings main_account_openings_wallet_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.main_account_openings
    ADD CONSTRAINT main_account_openings_wallet_id_key UNIQUE (wallet_id);


--
-- Name: merchant_members merchant_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merchant_members
    ADD CONSTRAINT merchant_members_pkey PRIMARY KEY (merchant_id, user_id);


--
-- Name: merchant_tax_settings merchant_tax_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merchant_tax_settings
    ADD CONSTRAINT merchant_tax_settings_pkey PRIMARY KEY (merchant_id);


--
-- Name: merchant_verifications merchant_verifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merchant_verifications
    ADD CONSTRAINT merchant_verifications_pkey PRIMARY KEY (id);


--
-- Name: merchant_verifications merchant_verifications_provider_reference_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merchant_verifications
    ADD CONSTRAINT merchant_verifications_provider_reference_key UNIQUE (payment_provider_id, provider_reference);


--
-- Name: merchants merchants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merchants
    ADD CONSTRAINT merchants_pkey PRIMARY KEY (id);


--
-- Name: money_rule_runs money_rule_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.money_rule_runs
    ADD CONSTRAINT money_rule_runs_pkey PRIMARY KEY (id);


--
-- Name: money_rule_runs money_rule_runs_rule_source_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.money_rule_runs
    ADD CONSTRAINT money_rule_runs_rule_source_key UNIQUE (rule_id, source_event_id);


--
-- Name: money_rules money_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.money_rules
    ADD CONSTRAINT money_rules_pkey PRIMARY KEY (id);


--
-- Name: money_rules money_rules_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.money_rules
    ADD CONSTRAINT money_rules_scope_key UNIQUE (id, merchant_id);


--
-- Name: monitoring_alerts monitoring_alerts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monitoring_alerts
    ADD CONSTRAINT monitoring_alerts_pkey PRIMARY KEY (id);


--
-- Name: oauth_access_tokens oauth_access_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_access_tokens
    ADD CONSTRAINT oauth_access_tokens_pkey PRIMARY KEY (id);


--
-- Name: oauth_access_tokens oauth_access_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_access_tokens
    ADD CONSTRAINT oauth_access_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: oauth_authorization_codes oauth_authorization_codes_code_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_authorization_codes
    ADD CONSTRAINT oauth_authorization_codes_code_hash_key UNIQUE (code_hash);


--
-- Name: oauth_authorization_codes oauth_authorization_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_authorization_codes
    ADD CONSTRAINT oauth_authorization_codes_pkey PRIMARY KEY (id);


--
-- Name: oauth_client_redirect_uris oauth_client_redirect_uris_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_client_redirect_uris
    ADD CONSTRAINT oauth_client_redirect_uris_pkey PRIMARY KEY (client_id, redirect_uri);


--
-- Name: oauth_clients oauth_clients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_clients
    ADD CONSTRAINT oauth_clients_pkey PRIMARY KEY (id);


--
-- Name: oauth_grants oauth_grants_client_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_grants
    ADD CONSTRAINT oauth_grants_client_id_key UNIQUE (client_id, id);


--
-- Name: oauth_grants oauth_grants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_grants
    ADD CONSTRAINT oauth_grants_pkey PRIMARY KEY (id);


--
-- Name: oauth_refresh_tokens oauth_refresh_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_refresh_tokens
    ADD CONSTRAINT oauth_refresh_tokens_pkey PRIMARY KEY (id);


--
-- Name: oauth_refresh_tokens oauth_refresh_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_refresh_tokens
    ADD CONSTRAINT oauth_refresh_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: onboarding_decisions onboarding_decisions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.onboarding_decisions
    ADD CONSTRAINT onboarding_decisions_pkey PRIMARY KEY (id);


--
-- Name: payment_events payment_events_payment_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_events
    ADD CONSTRAINT payment_events_payment_version_key UNIQUE (payment_id, payment_version);


--
-- Name: payment_events payment_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_events
    ADD CONSTRAINT payment_events_pkey PRIMARY KEY (id);


--
-- Name: payment_links payment_links_owner_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_links
    ADD CONSTRAINT payment_links_owner_context_key UNIQUE (id, merchant_id, currency);


--
-- Name: payment_links payment_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_links
    ADD CONSTRAINT payment_links_pkey PRIMARY KEY (id);


--
-- Name: payment_links payment_links_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_links
    ADD CONSTRAINT payment_links_slug_key UNIQUE (slug);


--
-- Name: payment_provider_callbacks payment_provider_callbacks_payment_provider_id_dedupe_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_provider_callbacks
    ADD CONSTRAINT payment_provider_callbacks_payment_provider_id_dedupe_key_key UNIQUE (payment_provider_id, dedupe_key);


--
-- Name: payment_provider_callbacks payment_provider_callbacks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_provider_callbacks
    ADD CONSTRAINT payment_provider_callbacks_pkey PRIMARY KEY (id);


--
-- Name: payment_providers payment_providers_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_providers
    ADD CONSTRAINT payment_providers_code_key UNIQUE (code);


--
-- Name: payment_providers payment_providers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_providers
    ADD CONSTRAINT payment_providers_pkey PRIMARY KEY (id);


--
-- Name: payments payments_capture_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_capture_transaction_id_key UNIQUE (capture_transaction_id);


--
-- Name: payments payments_checkout_wallet_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_checkout_wallet_key UNIQUE (id, merchant_id, currency, wallet_id);


--
-- Name: payments payments_invoice_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_invoice_context_key UNIQUE (id, merchant_id, currency);


--
-- Name: payments payments_payment_provider_id_order_ref_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_payment_provider_id_order_ref_key UNIQUE (payment_provider_id, order_ref);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: payments payments_refund_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_refund_context_key UNIQUE (id, merchant_id, currency, payment_provider_id, wallet_id, provider_account_id);


--
-- Name: payout_returns payout_returns_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payout_returns
    ADD CONSTRAINT payout_returns_pkey PRIMARY KEY (payout_id);


--
-- Name: payout_returns payout_returns_provider_reference_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payout_returns
    ADD CONSTRAINT payout_returns_provider_reference_key UNIQUE (payment_provider_id, provider_return_reference);


--
-- Name: payout_returns payout_returns_return_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payout_returns
    ADD CONSTRAINT payout_returns_return_transaction_id_key UNIQUE (return_transaction_id);


--
-- Name: payouts payouts_completion_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_completion_transaction_id_key UNIQUE (completion_transaction_id);


--
-- Name: payouts payouts_merchant_id_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_merchant_id_idempotency_key_key UNIQUE (merchant_id, idempotency_key);


--
-- Name: payouts payouts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_pkey PRIMARY KEY (id);


--
-- Name: payouts payouts_reservation_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_reservation_transaction_id_key UNIQUE (reservation_transaction_id);


--
-- Name: payouts payouts_return_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_return_context_key UNIQUE (id, merchant_id, wallet_id, currency, payment_provider_id);


--
-- Name: plans plans_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plans
    ADD CONSTRAINT plans_context_key UNIQUE (id, product_id, merchant_id);


--
-- Name: plans plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plans
    ADD CONSTRAINT plans_pkey PRIMARY KEY (id);


--
-- Name: pot_transfers pot_transfers_completion_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pot_transfers
    ADD CONSTRAINT pot_transfers_completion_transaction_id_key UNIQUE (completion_transaction_id);


--
-- Name: pot_transfers pot_transfers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pot_transfers
    ADD CONSTRAINT pot_transfers_pkey PRIMARY KEY (id);


--
-- Name: pot_transfers pot_transfers_provider_reference_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pot_transfers
    ADD CONSTRAINT pot_transfers_provider_reference_key UNIQUE (payment_provider_id, provider_transfer_reference);


--
-- Name: pot_transfers pot_transfers_request_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pot_transfers
    ADD CONSTRAINT pot_transfers_request_key UNIQUE (merchant_id, idempotency_key);


--
-- Name: pot_transfers pot_transfers_reservation_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pot_transfers
    ADD CONSTRAINT pot_transfers_reservation_transaction_id_key UNIQUE (reservation_transaction_id);


--
-- Name: pot_transfers pot_transfers_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pot_transfers
    ADD CONSTRAINT pot_transfers_scope_key UNIQUE (id, merchant_id);


--
-- Name: pots pots_ledger_account_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pots
    ADD CONSTRAINT pots_ledger_account_id_key UNIQUE (ledger_account_id);


--
-- Name: pots pots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pots
    ADD CONSTRAINT pots_pkey PRIMARY KEY (id);


--
-- Name: pots pots_provider_reference_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pots
    ADD CONSTRAINT pots_provider_reference_key UNIQUE (payment_provider_id, provider_pot_reference);


--
-- Name: pots pots_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pots
    ADD CONSTRAINT pots_scope_key UNIQUE (id, merchant_id);


--
-- Name: pots pots_transfer_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pots
    ADD CONSTRAINT pots_transfer_context_key UNIQUE (id, merchant_id, wallet_id, currency, payment_provider_id);


--
-- Name: product_prices product_prices_currency_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_prices
    ADD CONSTRAINT product_prices_currency_context_key UNIQUE (id, merchant_id, currency);


--
-- Name: product_prices product_prices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_prices
    ADD CONSTRAINT product_prices_pkey PRIMARY KEY (id);


--
-- Name: product_prices product_prices_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_prices
    ADD CONSTRAINT product_prices_scope_key UNIQUE (id, merchant_id);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: products products_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_scope_key UNIQUE (id, merchant_id);


--
-- Name: provider_accounts provider_accounts_payout_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_accounts
    ADD CONSTRAINT provider_accounts_payout_context_key UNIQUE (id, merchant_id, payment_provider_id);


--
-- Name: provider_accounts provider_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_accounts
    ADD CONSTRAINT provider_accounts_pkey PRIMARY KEY (id);


--
-- Name: provider_accounts provider_accounts_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_accounts
    ADD CONSTRAINT provider_accounts_scope_key UNIQUE (merchant_id, payment_provider_id);


--
-- Name: recipient_confirmation_challenges recipient_challenges_confirmation_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipient_confirmation_challenges
    ADD CONSTRAINT recipient_challenges_confirmation_key UNIQUE (id, recipient_id, merchant_id, user_id, consumed_at);


--
-- Name: recipient_confirmation_challenges recipient_confirmation_challenges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipient_confirmation_challenges
    ADD CONSTRAINT recipient_confirmation_challenges_pkey PRIMARY KEY (id);


--
-- Name: recipient_confirmation_challenges recipient_confirmation_challenges_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipient_confirmation_challenges
    ADD CONSTRAINT recipient_confirmation_challenges_token_hash_key UNIQUE (token_hash);


--
-- Name: recipient_verifications recipient_verifications_payout_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipient_verifications
    ADD CONSTRAINT recipient_verifications_payout_context_key UNIQUE (id, recipient_id, merchant_id, payment_provider_id);


--
-- Name: recipient_verifications recipient_verifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipient_verifications
    ADD CONSTRAINT recipient_verifications_pkey PRIMARY KEY (id);


--
-- Name: recipient_verifications recipient_verifications_provider_reference_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipient_verifications
    ADD CONSTRAINT recipient_verifications_provider_reference_key UNIQUE (payment_provider_id, provider_reference);


--
-- Name: recipients recipients_id_merchant_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipients
    ADD CONSTRAINT recipients_id_merchant_key UNIQUE (id, merchant_id);


--
-- Name: recipients recipients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipients
    ADD CONSTRAINT recipients_pkey PRIMARY KEY (id);


--
-- Name: reconciliation_runs reconciliation_runs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reconciliation_runs
    ADD CONSTRAINT reconciliation_runs_pkey PRIMARY KEY (id);


--
-- Name: refunds refunds_completion_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refunds
    ADD CONSTRAINT refunds_completion_transaction_id_key UNIQUE (completion_transaction_id);


--
-- Name: refunds refunds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refunds
    ADD CONSTRAINT refunds_pkey PRIMARY KEY (id);


--
-- Name: refunds refunds_reservation_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refunds
    ADD CONSTRAINT refunds_reservation_transaction_id_key UNIQUE (reservation_transaction_id);


--
-- Name: settlement_lines settlement_lines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settlement_lines
    ADD CONSTRAINT settlement_lines_pkey PRIMARY KEY (id);


--
-- Name: settlement_lines settlement_lines_posting_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settlement_lines
    ADD CONSTRAINT settlement_lines_posting_transaction_id_key UNIQUE (posting_transaction_id);


--
-- Name: settlements settlements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settlements
    ADD CONSTRAINT settlements_pkey PRIMARY KEY (id);


--
-- Name: storage_files storage_files_object_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_files
    ADD CONSTRAINT storage_files_object_key_key UNIQUE (object_key);


--
-- Name: storage_files storage_files_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_files
    ADD CONSTRAINT storage_files_pkey PRIMARY KEY (id);


--
-- Name: storage_files storage_files_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_files
    ADD CONSTRAINT storage_files_scope_key UNIQUE (id, merchant_id);


--
-- Name: subscriptions subscriptions_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_context_key UNIQUE (id, merchant_id, customer_id, currency);


--
-- Name: subscriptions subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_pkey PRIMARY KEY (id);


--
-- Name: tax_rates tax_rates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tax_rates
    ADD CONSTRAINT tax_rates_pkey PRIMARY KEY (id);


--
-- Name: tax_rates tax_rates_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tax_rates
    ADD CONSTRAINT tax_rates_scope_key UNIQUE (id, merchant_id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: verification_cases verification_cases_kind_status_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.verification_cases
    ADD CONSTRAINT verification_cases_kind_status_check CHECK ((((kind = 'kyb'::text) AND (status <> 'verified'::text)) OR ((kind = 'kyc'::text) AND (status <> 'completed'::text)))) NOT VALID;


--
-- Name: verification_cases verification_cases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verification_cases
    ADD CONSTRAINT verification_cases_pkey PRIMARY KEY (id);


--
-- Name: verification_cases verification_cases_scope_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verification_cases
    ADD CONSTRAINT verification_cases_scope_key UNIQUE (id, merchant_id, provider_environment, kind);


--
-- Name: verification_cases verification_cases_sequence_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verification_cases
    ADD CONSTRAINT verification_cases_sequence_number_key UNIQUE (sequence_number);


--
-- Name: verification_webhook_events verification_webhook_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verification_webhook_events
    ADD CONSTRAINT verification_webhook_events_pkey PRIMARY KEY (id);


--
-- Name: verification_webhook_events verification_webhook_events_provider_code_provider_environm_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verification_webhook_events
    ADD CONSTRAINT verification_webhook_events_provider_code_provider_environm_key UNIQUE (provider_code, provider_environment, event_id);


--
-- Name: wallet_tier_limits wallet_tier_limits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_tier_limits
    ADD CONSTRAINT wallet_tier_limits_pkey PRIMARY KEY (tier);


--
-- Name: wallets wallets_id_currency_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_id_currency_key UNIQUE (id, currency);


--
-- Name: wallets wallets_id_merchant_currency_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_id_merchant_currency_key UNIQUE (id, merchant_id, currency);


--
-- Name: wallets wallets_merchant_id_currency_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_merchant_id_currency_key UNIQUE (merchant_id, currency);


--
-- Name: wallets wallets_payment_payment_provider_context_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_payment_payment_provider_context_key UNIQUE (id, merchant_id, currency, payment_provider_id);


--
-- Name: wallets wallets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_pkey PRIMARY KEY (id);


--
-- Name: webhook_deliveries webhook_deliveries_endpoint_id_event_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webhook_deliveries
    ADD CONSTRAINT webhook_deliveries_endpoint_id_event_id_key UNIQUE (endpoint_id, event_id);


--
-- Name: webhook_deliveries webhook_deliveries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webhook_deliveries
    ADD CONSTRAINT webhook_deliveries_pkey PRIMARY KEY (id);


--
-- Name: webhook_endpoints webhook_endpoints_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webhook_endpoints
    ADD CONSTRAINT webhook_endpoints_pkey PRIMARY KEY (id);


--
-- Name: account_applications_in_flight_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX account_applications_in_flight_idx ON public.account_applications USING btree (updated_at, id) WHERE (status = ANY (ARRAY['submitted'::public.account_application_status, 'under_review'::public.account_application_status]));


--
-- Name: account_applications_merchant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX account_applications_merchant_idx ON public.account_applications USING btree (merchant_id, created_at DESC, id DESC);


--
-- Name: account_applications_one_open_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX account_applications_one_open_idx ON public.account_applications USING btree (merchant_id) WHERE (status = ANY (ARRAY['draft'::public.account_application_status, 'submitted'::public.account_application_status, 'under_review'::public.account_application_status]));


--
-- Name: account_reconciliations_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX account_reconciliations_account_idx ON public.account_reconciliations USING btree (merchant_id, wallet_id, pot_id, statement_as_of DESC, id DESC);


--
-- Name: api_keys_merchant_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX api_keys_merchant_created_idx ON public.api_keys USING btree (merchant_id, created_at DESC, id DESC);


--
-- Name: api_keys_unrevoked_expiry_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX api_keys_unrevoked_expiry_idx ON public.api_keys USING btree (expires_at) WHERE ((revoked_at IS NULL) AND (expires_at IS NOT NULL));


--
-- Name: audit_merchant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_merchant_idx ON public.audit_logs USING btree (merchant_id, created_at DESC);


--
-- Name: auth_sessions_expiry_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_sessions_expiry_idx ON public.auth_sessions USING btree (expires_at);


--
-- Name: auth_sessions_user_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_sessions_user_active_idx ON public.auth_sessions USING btree (user_id, created_at DESC) WHERE (revoked_at IS NULL);


--
-- Name: auth_tokens_expiry_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_tokens_expiry_idx ON public.auth_tokens USING btree (expires_at);


--
-- Name: auth_tokens_user_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_tokens_user_pending_idx ON public.auth_tokens USING btree (user_id, purpose) WHERE ((consumed_at IS NULL) AND (revoked_at IS NULL));


--
-- Name: chat_runs_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_runs_owner ON public.chat_runs USING btree (merchant_id, user_id, id);


--
-- Name: chat_runs_recovery; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_runs_recovery ON public.chat_runs USING btree (created_at, id) WHERE (status = ANY (ARRAY['queued'::text, 'running'::text]));


--
-- Name: chat_runs_retention; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_runs_retention ON public.chat_runs USING btree (completed_at, id) WHERE (status = ANY (ARRAY['succeeded'::text, 'failed'::text]));


--
-- Name: checkout_line_item_taxes_rate_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX checkout_line_item_taxes_rate_idx ON public.checkout_line_item_taxes USING btree (tax_rate_id, merchant_id);


--
-- Name: checkout_line_item_taxes_session_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX checkout_line_item_taxes_session_idx ON public.checkout_line_item_taxes USING btree (checkout_session_id);


--
-- Name: checkout_line_items_session_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX checkout_line_items_session_idx ON public.checkout_line_items USING btree (checkout_session_id, id);


--
-- Name: checkout_line_items_tax_rate_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX checkout_line_items_tax_rate_idx ON public.checkout_line_items USING btree (tax_rate_id, merchant_id) WHERE (tax_rate_id IS NOT NULL);


--
-- Name: checkout_sessions_customer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX checkout_sessions_customer_idx ON public.checkout_sessions USING btree (merchant_id, customer_id) WHERE (customer_id IS NOT NULL);


--
-- Name: checkout_sessions_default_tax_rate_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX checkout_sessions_default_tax_rate_idx ON public.checkout_sessions USING btree (default_tax_rate_id, merchant_id) WHERE (default_tax_rate_id IS NOT NULL);


--
-- Name: checkout_sessions_invoice_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX checkout_sessions_invoice_idx ON public.checkout_sessions USING btree (invoice_id) WHERE (invoice_id IS NOT NULL);


--
-- Name: checkout_sessions_merchant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX checkout_sessions_merchant_idx ON public.checkout_sessions USING btree (merchant_id, created_at DESC);


--
-- Name: checkout_sessions_payment_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX checkout_sessions_payment_key ON public.checkout_sessions USING btree (payment_id) WHERE (payment_id IS NOT NULL);


--
-- Name: customers_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX customers_created_idx ON public.customers USING btree (merchant_id, created_at DESC, id DESC);


--
-- Name: customers_email_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX customers_email_key ON public.customers USING btree (merchant_id, email_index) WHERE (email_index IS NOT NULL);


--
-- Name: customers_phone_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX customers_phone_idx ON public.customers USING btree (merchant_id, phone_index) WHERE (phone_index IS NOT NULL);


--
-- Name: document_chunks_search_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX document_chunks_search_idx ON public.document_chunks USING gin (search_vector);


--
-- Name: earmark_events_archived_once_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX earmark_events_archived_once_idx ON public.earmark_events USING btree (earmark_id) WHERE (event_type = 'archived'::text);


--
-- Name: earmark_events_created_once_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX earmark_events_created_once_idx ON public.earmark_events USING btree (earmark_id) WHERE (event_type = 'created'::text);


--
-- Name: earmark_events_history_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX earmark_events_history_idx ON public.earmark_events USING btree (merchant_id, earmark_id, id);


--
-- Name: earmarks_active_wallet_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX earmarks_active_wallet_idx ON public.earmarks USING btree (merchant_id, wallet_id, id DESC) WHERE (archived_at IS NULL);


--
-- Name: earmarks_merchant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX earmarks_merchant_idx ON public.earmarks USING btree (merchant_id, id DESC);


--
-- Name: events_outbox_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX events_outbox_idx ON public.events USING btree (created_at) WHERE (published_at IS NULL);


--
-- Name: events_relay_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX events_relay_idx ON public.events USING btree (created_at, id) WHERE (relayed_at IS NULL);


--
-- Name: idempotency_keys_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idempotency_keys_created_at_idx ON public.idempotency_keys USING btree (created_at);


--
-- Name: invoice_item_taxes_invoice_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX invoice_item_taxes_invoice_idx ON public.invoice_item_taxes USING btree (invoice_id);


--
-- Name: invoice_item_taxes_rate_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX invoice_item_taxes_rate_idx ON public.invoice_item_taxes USING btree (tax_rate_id);


--
-- Name: invoice_items_price_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX invoice_items_price_idx ON public.invoice_items USING btree (price_id) WHERE (price_id IS NOT NULL);


--
-- Name: invoice_payments_invoice_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX invoice_payments_invoice_idx ON public.invoice_payments USING btree (invoice_id, created_at, id);


--
-- Name: invoices_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX invoices_created_idx ON public.invoices USING btree (merchant_id, created_at DESC, id DESC);


--
-- Name: invoices_customer_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX invoices_customer_created_idx ON public.invoices USING btree (merchant_id, customer_id, created_at DESC, id DESC);


--
-- Name: invoices_due_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX invoices_due_idx ON public.invoices USING btree (due_at, id) WHERE ((status = ANY (ARRAY['open'::text, 'uncollectible'::text])) AND (due_at IS NOT NULL));


--
-- Name: invoices_number_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX invoices_number_key ON public.invoices USING btree (merchant_id, number) WHERE (number IS NOT NULL);


--
-- Name: invoices_subscription_period_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX invoices_subscription_period_key ON public.invoices USING btree (subscription_id, period_start) WHERE ((subscription_id IS NOT NULL) AND (status <> 'void'::text));


--
-- Name: kyb_decisions_history_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kyb_decisions_history_idx ON public.kyb_decisions USING btree (merchant_id, provider_environment, sequence_number DESC);


--
-- Name: kyb_decisions_system_evaluation_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX kyb_decisions_system_evaluation_key ON public.kyb_decisions USING btree (verification_id, source_version, ruleset_version, policy_hash) WHERE (decided_by = 'system'::text);


--
-- Name: kyb_decisions_verification_history_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kyb_decisions_verification_history_idx ON public.kyb_decisions USING btree (verification_id, sequence_number DESC);


--
-- Name: ledger_accounts_platform_scope_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ledger_accounts_platform_scope_key ON public.ledger_accounts USING btree (type, currency) WHERE ((wallet_id IS NULL) AND (payment_provider_id IS NULL));


--
-- Name: ledger_accounts_wallet_bucket_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ledger_accounts_wallet_bucket_key ON public.ledger_accounts USING btree (wallet_id, type) WHERE (type = ANY (ARRAY['merchant_available'::public.ledger_account_type, 'merchant_pending'::public.ledger_account_type, 'merchant_reserved'::public.ledger_account_type]));


--
-- Name: ledger_entries_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ledger_entries_account_idx ON public.ledger_entries USING btree (account_id, id);


--
-- Name: ledger_entries_txn_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ledger_entries_txn_idx ON public.ledger_entries USING btree (transaction_id);


--
-- Name: ledger_transactions_merchant_posted_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ledger_transactions_merchant_posted_idx ON public.ledger_transactions USING btree (merchant_id, posted_at DESC, id DESC);


--
-- Name: ledger_transactions_payout_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ledger_transactions_payout_idx ON public.ledger_transactions USING btree (payout_id) WHERE (payout_id IS NOT NULL);


--
-- Name: ledger_transactions_pot_transfer_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ledger_transactions_pot_transfer_idx ON public.ledger_transactions USING btree (pot_transfer_id) WHERE (pot_transfer_id IS NOT NULL);


--
-- Name: ledger_transactions_refund_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ledger_transactions_refund_idx ON public.ledger_transactions USING btree (refund_id) WHERE (refund_id IS NOT NULL);


--
-- Name: ledger_txn_payment_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ledger_txn_payment_idx ON public.ledger_transactions USING btree (payment_id);


--
-- Name: main_account_openings_one_current_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX main_account_openings_one_current_idx ON public.main_account_openings USING btree (merchant_id, currency) WHERE (status = ANY (ARRAY['opening'::public.main_account_opening_status, 'active'::public.main_account_opening_status]));


--
-- Name: main_account_openings_opening_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX main_account_openings_opening_idx ON public.main_account_openings USING btree (created_at, id) WHERE (status = 'opening'::public.main_account_opening_status);


--
-- Name: merchant_tax_settings_default_rate_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merchant_tax_settings_default_rate_idx ON public.merchant_tax_settings USING btree (default_tax_rate_id) WHERE (default_tax_rate_id IS NOT NULL);


--
-- Name: merchant_verifications_merchant_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX merchant_verifications_merchant_created_idx ON public.merchant_verifications USING btree (merchant_id, created_at DESC, id DESC);


--
-- Name: money_rules_enabled_trigger_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX money_rules_enabled_trigger_idx ON public.money_rules USING btree (merchant_id, ((definition #>> '{trigger,type}'::text[]))) WHERE enabled;


--
-- Name: monitoring_alerts_open_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX monitoring_alerts_open_idx ON public.monitoring_alerts USING btree (created_at) WHERE (status = ANY (ARRAY['open'::public.alert_status, 'reviewing'::public.alert_status]));


--
-- Name: oauth_access_tokens_expiry_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX oauth_access_tokens_expiry_idx ON public.oauth_access_tokens USING btree (expires_at);


--
-- Name: oauth_access_tokens_grant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX oauth_access_tokens_grant_idx ON public.oauth_access_tokens USING btree (client_id, grant_id);


--
-- Name: oauth_authorization_codes_expiry_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX oauth_authorization_codes_expiry_idx ON public.oauth_authorization_codes USING btree (expires_at);


--
-- Name: oauth_authorization_codes_grant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX oauth_authorization_codes_grant_idx ON public.oauth_authorization_codes USING btree (client_id, grant_id);


--
-- Name: oauth_grants_active_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX oauth_grants_active_idx ON public.oauth_grants USING btree (client_id, merchant_id, user_id) WHERE (revoked_at IS NULL);


--
-- Name: oauth_grants_member_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX oauth_grants_member_idx ON public.oauth_grants USING btree (merchant_id, user_id);


--
-- Name: oauth_refresh_tokens_expiry_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX oauth_refresh_tokens_expiry_idx ON public.oauth_refresh_tokens USING btree (expires_at);


--
-- Name: oauth_refresh_tokens_grant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX oauth_refresh_tokens_grant_idx ON public.oauth_refresh_tokens USING btree (client_id, grant_id);


--
-- Name: payment_events_payment_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_events_payment_idx ON public.payment_events USING btree (payment_id, id);


--
-- Name: payment_links_default_tax_rate_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_links_default_tax_rate_idx ON public.payment_links USING btree (default_tax_rate_id, merchant_id) WHERE (default_tax_rate_id IS NOT NULL);


--
-- Name: payment_provider_callbacks_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payment_provider_callbacks_pending_idx ON public.payment_provider_callbacks USING btree (next_attempt_at, id) WHERE ((processed_at IS NULL) AND signature_valid);


--
-- Name: payments_customer_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payments_customer_created_idx ON public.payments USING btree (merchant_id, customer_id, created_at DESC, id DESC) WHERE (customer_id IS NOT NULL);


--
-- Name: payments_invoice_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payments_invoice_idx ON public.payments USING btree (invoice_id) WHERE (invoice_id IS NOT NULL);


--
-- Name: payments_merchant_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payments_merchant_created_idx ON public.payments USING btree (merchant_id, created_at DESC, id DESC);


--
-- Name: payments_payment_provider_transaction_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX payments_payment_provider_transaction_key ON public.payments USING btree (payment_provider_id, provider_transaction_reference) WHERE ((request_hash IS NOT NULL) AND (provider_transaction_reference IS NOT NULL));


--
-- Name: payments_request_idempotency_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX payments_request_idempotency_key ON public.payments USING btree (merchant_id, idempotency_key) WHERE (idempotency_key IS NOT NULL);


--
-- Name: payments_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payments_status_idx ON public.payments USING btree (status) WHERE (status = ANY (ARRAY['created'::public.payment_status, 'pending'::public.payment_status]));


--
-- Name: payments_wallet_confirmed_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payments_wallet_confirmed_idx ON public.payments USING btree (wallet_id, confirmed_at) WHERE (succeeded_at IS NOT NULL);


--
-- Name: payouts_merchant_requested_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payouts_merchant_requested_idx ON public.payouts USING btree (merchant_id, requested_at DESC, id DESC);


--
-- Name: payouts_payment_provider_transfer_ref_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX payouts_payment_provider_transfer_ref_key ON public.payouts USING btree (payment_provider_id, provider_transfer_reference) WHERE ((request_hash IS NOT NULL) AND (provider_transfer_reference IS NOT NULL));


--
-- Name: payouts_recipient_owner_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payouts_recipient_owner_idx ON public.payouts USING btree (recipient_id, merchant_id);


--
-- Name: payouts_source_pot_unfinished_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payouts_source_pot_unfinished_idx ON public.payouts USING btree (merchant_id, source_pot_id) WHERE ((source_pot_id IS NOT NULL) AND (status = ANY (ARRAY['requested'::public.payout_status, 'processing'::public.payout_status])));


--
-- Name: payouts_wallet_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payouts_wallet_idx ON public.payouts USING btree (wallet_id, requested_at DESC);


--
-- Name: plans_product_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX plans_product_created_idx ON public.plans USING btree (merchant_id, product_id, created_at DESC, id DESC);


--
-- Name: pot_transfers_destination_pot_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pot_transfers_destination_pot_idx ON public.pot_transfers USING btree (merchant_id, destination_pot_id, id DESC) WHERE (destination_pot_id IS NOT NULL);


--
-- Name: pot_transfers_merchant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pot_transfers_merchant_idx ON public.pot_transfers USING btree (merchant_id, id DESC);


--
-- Name: pot_transfers_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pot_transfers_pending_idx ON public.pot_transfers USING btree (created_at, id) WHERE (status = 'pending'::public.pot_transfer_status);


--
-- Name: pot_transfers_processing_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pot_transfers_processing_idx ON public.pot_transfers USING btree (started_at, id) WHERE (status = 'processing'::public.pot_transfer_status);


--
-- Name: pot_transfers_source_earmark_history_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pot_transfers_source_earmark_history_idx ON public.pot_transfers USING btree (merchant_id, source_earmark_id, id DESC) WHERE (source_earmark_id IS NOT NULL);


--
-- Name: pot_transfers_source_earmark_once_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pot_transfers_source_earmark_once_idx ON public.pot_transfers USING btree (source_earmark_id) WHERE ((source_earmark_id IS NOT NULL) AND (status = ANY (ARRAY['pending'::public.pot_transfer_status, 'processing'::public.pot_transfer_status, 'succeeded'::public.pot_transfer_status])));


--
-- Name: pot_transfers_source_pot_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pot_transfers_source_pot_idx ON public.pot_transfers USING btree (merchant_id, source_pot_id, id DESC) WHERE (source_pot_id IS NOT NULL);


--
-- Name: pot_transfers_unfinished_wallet_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pot_transfers_unfinished_wallet_idx ON public.pot_transfers USING btree (merchant_id, wallet_id) WHERE (status = ANY (ARRAY['pending'::public.pot_transfer_status, 'processing'::public.pot_transfer_status]));


--
-- Name: pots_merchant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pots_merchant_idx ON public.pots USING btree (merchant_id, id DESC);


--
-- Name: pots_wallet_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX pots_wallet_status_idx ON public.pots USING btree (merchant_id, wallet_id, status, id DESC);


--
-- Name: product_prices_plan_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_prices_plan_idx ON public.product_prices USING btree (merchant_id, plan_id, created_at DESC, id DESC) WHERE (plan_id IS NOT NULL);


--
-- Name: product_prices_product_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_prices_product_created_idx ON public.product_prices USING btree (merchant_id, product_id, created_at DESC, id DESC);


--
-- Name: products_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_created_idx ON public.products USING btree (merchant_id, created_at DESC, id DESC);


--
-- Name: recipient_challenges_one_open_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX recipient_challenges_one_open_idx ON public.recipient_confirmation_challenges USING btree (merchant_id, recipient_id, user_id) WHERE ((consumed_at IS NULL) AND (revoked_at IS NULL));


--
-- Name: recipient_challenges_open_recipient_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX recipient_challenges_open_recipient_idx ON public.recipient_confirmation_challenges USING btree (merchant_id, recipient_id) WHERE ((consumed_at IS NULL) AND (revoked_at IS NULL));


--
-- Name: recipient_verifications_queued_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX recipient_verifications_queued_idx ON public.recipient_verifications USING btree (created_at, id) WHERE ((provider_reference IS NULL) AND (dispatch_started_at IS NULL));


--
-- Name: recipient_verifications_recipient_context_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX recipient_verifications_recipient_context_idx ON public.recipient_verifications USING btree (recipient_id, merchant_id, payment_provider_id, created_at DESC, id DESC);


--
-- Name: recipient_verifications_recovery_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX recipient_verifications_recovery_idx ON public.recipient_verifications USING btree (dispatch_started_at, id) WHERE ((provider_reference IS NULL) AND (dispatch_started_at IS NOT NULL));


--
-- Name: recipients_list_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX recipients_list_idx ON public.recipients USING btree (merchant_id, recipient_status, created_at DESC, id DESC);


--
-- Name: recipients_merchant_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX recipients_merchant_created_idx ON public.recipients USING btree (merchant_id, created_at DESC, id DESC);


--
-- Name: recipients_one_active_default_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX recipients_one_active_default_idx ON public.recipients USING btree (merchant_id) WHERE (is_default AND (disabled_at IS NULL));


--
-- Name: reconciliation_runs_legacy_day_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX reconciliation_runs_legacy_day_key ON public.reconciliation_runs USING btree (run_date, payment_provider_id) WHERE (request_hash IS NULL);


--
-- Name: reconciliation_runs_payment_provider_scope_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reconciliation_runs_payment_provider_scope_idx ON public.reconciliation_runs USING btree (payment_provider_id, currency, created_at DESC, id DESC);


--
-- Name: reconciliation_runs_request_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX reconciliation_runs_request_key ON public.reconciliation_runs USING btree (payment_provider_id, currency, run_key) WHERE (request_hash IS NOT NULL);


--
-- Name: refunds_merchant_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX refunds_merchant_created_idx ON public.refunds USING btree (merchant_id, created_at DESC, id DESC);


--
-- Name: refunds_payment_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX refunds_payment_idx ON public.refunds USING btree (payment_id);


--
-- Name: refunds_payment_provider_reference_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX refunds_payment_provider_reference_key ON public.refunds USING btree (payment_provider_id, provider_refund_reference) WHERE ((request_hash IS NOT NULL) AND (provider_refund_reference IS NOT NULL));


--
-- Name: refunds_processing_recovery_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX refunds_processing_recovery_idx ON public.refunds USING btree (processing_started_at, id) WHERE ((request_hash IS NOT NULL) AND (processing_started_at IS NOT NULL) AND (completion_transaction_id IS NULL));


--
-- Name: refunds_request_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX refunds_request_key ON public.refunds USING btree (merchant_id, idempotency_key) WHERE (request_hash IS NOT NULL);


--
-- Name: settlement_lines_payment_once_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX settlement_lines_payment_once_key ON public.settlement_lines USING btree (payment_id) WHERE (posting_transaction_id IS NOT NULL);


--
-- Name: settlements_merchant_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX settlements_merchant_created_idx ON public.settlements USING btree (merchant_id, created_at DESC, id DESC);


--
-- Name: settlements_provider_reference_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX settlements_provider_reference_key ON public.settlements USING btree (merchant_id, payment_provider_id, provider_reference) WHERE (request_hash IS NOT NULL);


--
-- Name: storage_files_creator_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX storage_files_creator_idx ON public.storage_files USING btree (merchant_id, created_by_user_id, id DESC);


--
-- Name: storage_files_merchant_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX storage_files_merchant_idx ON public.storage_files USING btree (merchant_id, id DESC);


--
-- Name: subscriptions_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX subscriptions_created_idx ON public.subscriptions USING btree (merchant_id, created_at DESC, id DESC);


--
-- Name: subscriptions_customer_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX subscriptions_customer_created_idx ON public.subscriptions USING btree (merchant_id, customer_id, created_at DESC, id DESC);


--
-- Name: subscriptions_default_tax_rate_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX subscriptions_default_tax_rate_idx ON public.subscriptions USING btree (default_tax_rate_id, merchant_id) WHERE (default_tax_rate_id IS NOT NULL);


--
-- Name: subscriptions_due_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX subscriptions_due_idx ON public.subscriptions USING btree (next_invoice_at, id) WHERE (status = ANY (ARRAY['pending'::text, 'active'::text, 'past_due'::text]));


--
-- Name: subscriptions_price_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX subscriptions_price_idx ON public.subscriptions USING btree (price_id);


--
-- Name: tax_rates_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tax_rates_created_idx ON public.tax_rates USING btree (merchant_id, created_at DESC, id DESC);


--
-- Name: verification_cases_merchant_environment_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX verification_cases_merchant_environment_idx ON public.verification_cases USING btree (merchant_id, provider_environment, kind, sequence_number DESC);


--
-- Name: verification_cases_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX verification_cases_pending_idx ON public.verification_cases USING btree (updated_at, id) WHERE (status = 'pending'::text);


--
-- Name: verification_webhook_events_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX verification_webhook_events_pending_idx ON public.verification_webhook_events USING btree (received_at, id) WHERE (processed_at IS NULL);


--
-- Name: webhook_retry_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX webhook_retry_idx ON public.webhook_deliveries USING btree (next_retry_at) WHERE (status = 'pending'::public.delivery_status);


--
-- Name: wallet_balances _RETURN; Type: RULE; Schema: public; Owner: -
--

CREATE OR REPLACE VIEW public.wallet_balances AS
 SELECT w.id AS wallet_id,
    w.merchant_id,
    w.currency,
    w.tier,
    w.status,
    COALESCE(max(b.balance_minor) FILTER (WHERE (a.type = 'merchant_available'::public.ledger_account_type)), (0)::bigint) AS available_minor,
    COALESCE(max(b.balance_minor) FILTER (WHERE (a.type = 'merchant_pending'::public.ledger_account_type)), (0)::bigint) AS pending_minor,
    COALESCE(max(b.balance_minor) FILTER (WHERE (a.type = 'merchant_reserved'::public.ledger_account_type)), (0)::bigint) AS reserved_minor
   FROM ((public.wallets w
     LEFT JOIN public.ledger_accounts a ON ((a.wallet_id = w.id)))
     LEFT JOIN public.account_balances b ON ((b.account_id = a.id)))
  GROUP BY w.id;


--
-- Name: account_applications account_applications_guard_lifecycle; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER account_applications_guard_lifecycle BEFORE INSERT OR UPDATE ON public.account_applications FOR EACH ROW EXECUTE FUNCTION public.account_applications_guard_lifecycle();


--
-- Name: account_applications account_applications_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER account_applications_no_delete BEFORE DELETE ON public.account_applications FOR EACH ROW EXECUTE FUNCTION public.business_onboarding_reject_removal();


--
-- Name: account_applications account_applications_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER account_applications_no_truncate BEFORE TRUNCATE ON public.account_applications FOR EACH STATEMENT EXECUTE FUNCTION public.business_onboarding_reject_removal();


--
-- Name: account_balances account_balances_pot_ledger_state; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER account_balances_pot_ledger_state AFTER INSERT OR DELETE OR UPDATE ON public.account_balances DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.pots_check_ledger_state();


--
-- Name: account_reconciliations account_reconciliations_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER account_reconciliations_no_truncate BEFORE TRUNCATE ON public.account_reconciliations FOR EACH STATEMENT EXECUTE FUNCTION public.account_reconciliations_append_only();


--
-- Name: account_reconciliations account_reconciliations_no_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER account_reconciliations_no_update BEFORE DELETE OR UPDATE ON public.account_reconciliations FOR EACH ROW EXECUTE FUNCTION public.account_reconciliations_append_only();


--
-- Name: chat_runs chat_runs_notify_resource_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER chat_runs_notify_resource_change AFTER UPDATE ON public.chat_runs FOR EACH ROW WHEN (((((((old.status IS DISTINCT FROM new.status) OR (old.attempts IS DISTINCT FROM new.attempts)) OR (old.result_encrypted IS DISTINCT FROM new.result_encrypted)) OR (old.failure_code IS DISTINCT FROM new.failure_code)) OR (old.started_at IS DISTINCT FROM new.started_at)) OR (old.completed_at IS DISTINCT FROM new.completed_at))) EXECUTE FUNCTION public.notify_resource_change('chat_run');


--
-- Name: checkout_line_item_taxes checkout_line_item_taxes_check_totals; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER checkout_line_item_taxes_check_totals AFTER INSERT OR DELETE OR UPDATE ON public.checkout_line_item_taxes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.checkout_quotes_check_totals();


--
-- Name: checkout_line_item_taxes checkout_line_item_taxes_guard_quote; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER checkout_line_item_taxes_guard_quote BEFORE INSERT OR DELETE OR UPDATE ON public.checkout_line_item_taxes FOR EACH ROW EXECUTE FUNCTION public.checkout_line_item_taxes_guard_quote();


--
-- Name: checkout_line_items checkout_line_items_check_totals; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER checkout_line_items_check_totals AFTER INSERT OR DELETE OR UPDATE ON public.checkout_line_items DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.checkout_quotes_check_totals();


--
-- Name: checkout_line_items checkout_line_items_guard_quote; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER checkout_line_items_guard_quote BEFORE INSERT OR DELETE OR UPDATE ON public.checkout_line_items FOR EACH ROW EXECUTE FUNCTION public.checkout_line_items_guard_quote();


--
-- Name: checkout_sessions checkout_sessions_check_invoice_payment; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER checkout_sessions_check_invoice_payment BEFORE INSERT OR UPDATE ON public.checkout_sessions FOR EACH ROW EXECUTE FUNCTION public.checkout_sessions_check_invoice_payment();


--
-- Name: checkout_sessions checkout_sessions_check_totals; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER checkout_sessions_check_totals AFTER INSERT OR UPDATE ON public.checkout_sessions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.checkout_quotes_check_totals();


--
-- Name: checkout_sessions checkout_sessions_guard_invoice_collection; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER checkout_sessions_guard_invoice_collection BEFORE INSERT ON public.checkout_sessions FOR EACH ROW EXECUTE FUNCTION public.billing_guard_invoice_collection();


--
-- Name: checkout_sessions checkout_sessions_guard_quote; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER checkout_sessions_guard_quote BEFORE INSERT OR UPDATE ON public.checkout_sessions FOR EACH ROW EXECUTE FUNCTION public.checkout_sessions_guard_quote();


--
-- Name: checkout_sessions checkout_sessions_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER checkout_sessions_no_delete BEFORE DELETE ON public.checkout_sessions FOR EACH ROW EXECUTE FUNCTION public.billing_reject_mutation();


--
-- Name: checkout_sessions checkout_sessions_notify_resource_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER checkout_sessions_notify_resource_change AFTER UPDATE ON public.checkout_sessions FOR EACH ROW WHEN (((((old.status IS DISTINCT FROM new.status) OR (old.locale IS DISTINCT FROM new.locale)) OR (old.expires_at IS DISTINCT FROM new.expires_at)) OR (old.completed_at IS DISTINCT FROM new.completed_at))) EXECUTE FUNCTION public.notify_resource_change('checkout_session');


--
-- Name: checkout_sessions checkout_sessions_preserve_invoice_origin; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER checkout_sessions_preserve_invoice_origin BEFORE INSERT OR UPDATE ON public.checkout_sessions FOR EACH ROW EXECUTE FUNCTION public.billing_preserve_invoice_origin();


--
-- Name: checkout_sessions checkout_sessions_preserve_redirect; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER checkout_sessions_preserve_redirect BEFORE UPDATE OF payment_redirect_encrypted, payment_id ON public.checkout_sessions FOR EACH ROW EXECUTE FUNCTION public.checkout_sessions_preserve_redirect();


--
-- Name: checkout_sessions checkout_sessions_preserve_wallet; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER checkout_sessions_preserve_wallet BEFORE UPDATE OF wallet_id ON public.checkout_sessions FOR EACH ROW EXECUTE FUNCTION public.checkout_sessions_preserve_wallet();


--
-- Name: customers customers_preserve_identity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER customers_preserve_identity BEFORE UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION public.customers_preserve_identity();


--
-- Name: earmark_events earmark_events_no_update_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER earmark_events_no_update_delete BEFORE DELETE OR UPDATE ON public.earmark_events FOR EACH ROW EXECUTE FUNCTION public.earmark_events_reject_mutation();


--
-- Name: earmarks earmarks_guard_pot_conversion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER earmarks_guard_pot_conversion BEFORE UPDATE ON public.earmarks FOR EACH ROW EXECUTE FUNCTION public.earmarks_guard_pot_conversion();


--
-- Name: earmarks earmarks_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER earmarks_no_delete BEFORE DELETE ON public.earmarks FOR EACH ROW EXECUTE FUNCTION public.earmarks_reject_delete();


--
-- Name: earmarks earmarks_pot_conversion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER earmarks_pot_conversion AFTER INSERT OR UPDATE ON public.earmarks DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.pot_transfers_check_earmark_conversion();


--
-- Name: earmarks earmarks_preserve_identity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER earmarks_preserve_identity BEFORE INSERT OR UPDATE ON public.earmarks FOR EACH ROW EXECUTE FUNCTION public.earmarks_preserve_identity();


--
-- Name: events events_relayed_at_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER events_relayed_at_guard BEFORE UPDATE OF relayed_at ON public.events FOR EACH ROW EXECUTE FUNCTION public.events_relayed_at_guard();


--
-- Name: invoice_item_taxes invoice_item_taxes_check_totals; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER invoice_item_taxes_check_totals AFTER INSERT OR DELETE OR UPDATE ON public.invoice_item_taxes DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.invoices_check_totals();


--
-- Name: invoice_item_taxes invoice_item_taxes_require_draft; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER invoice_item_taxes_require_draft BEFORE INSERT OR DELETE OR UPDATE ON public.invoice_item_taxes FOR EACH ROW EXECUTE FUNCTION public.invoice_item_taxes_require_draft();


--
-- Name: invoice_items invoice_items_check_totals; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER invoice_items_check_totals AFTER INSERT OR DELETE OR UPDATE ON public.invoice_items DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.invoices_check_totals();


--
-- Name: invoice_items invoice_items_require_draft; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER invoice_items_require_draft BEFORE INSERT OR DELETE OR UPDATE ON public.invoice_items FOR EACH ROW EXECUTE FUNCTION public.invoice_items_require_draft();


--
-- Name: invoice_number_counters invoice_number_counters_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER invoice_number_counters_no_delete BEFORE DELETE ON public.invoice_number_counters FOR EACH ROW EXECUTE FUNCTION public.billing_reject_mutation();


--
-- Name: invoice_payments invoice_payments_check_totals; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER invoice_payments_check_totals AFTER INSERT ON public.invoice_payments DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.invoices_check_totals();


--
-- Name: invoice_payments invoice_payments_no_mutation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER invoice_payments_no_mutation BEFORE DELETE OR UPDATE ON public.invoice_payments FOR EACH ROW EXECUTE FUNCTION public.billing_reject_mutation();


--
-- Name: invoice_payments invoice_payments_notify_resource_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER invoice_payments_notify_resource_change AFTER INSERT ON public.invoice_payments FOR EACH ROW EXECUTE FUNCTION public.notify_invoice_payment_change();


--
-- Name: invoice_payments invoice_payments_require_capture; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER invoice_payments_require_capture BEFORE INSERT ON public.invoice_payments FOR EACH ROW EXECUTE FUNCTION public.invoice_payments_require_capture();


--
-- Name: invoice_payments invoice_payments_settle_invoice; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER invoice_payments_settle_invoice AFTER INSERT ON public.invoice_payments FOR EACH ROW EXECUTE FUNCTION public.invoice_payments_settle_invoice();


--
-- Name: invoices invoices_check_totals; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER invoices_check_totals AFTER INSERT OR UPDATE ON public.invoices DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.invoices_check_totals();


--
-- Name: invoices invoices_guard_collection_void; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER invoices_guard_collection_void BEFORE UPDATE OF status ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.invoices_guard_collection_void();


--
-- Name: invoices invoices_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER invoices_no_delete BEFORE DELETE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.billing_reject_mutation();


--
-- Name: invoices invoices_notify_resource_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER invoices_notify_resource_change AFTER UPDATE ON public.invoices FOR EACH ROW WHEN (((((((((((((((((((((((old.customer_id IS DISTINCT FROM new.customer_id) OR (old.currency IS DISTINCT FROM new.currency)) OR (old.number IS DISTINCT FROM new.number)) OR (old.status IS DISTINCT FROM new.status)) OR (old.subtotal_minor IS DISTINCT FROM new.subtotal_minor)) OR (old.discount_minor IS DISTINCT FROM new.discount_minor)) OR (old.tax_minor IS DISTINCT FROM new.tax_minor)) OR (old.total_minor IS DISTINCT FROM new.total_minor)) OR (old.tax_calculation IS DISTINCT FROM new.tax_calculation)) OR (old.default_tax_rate_id IS DISTINCT FROM new.default_tax_rate_id)) OR (old.issuer_vat_status IS DISTINCT FROM new.issuer_vat_status)) OR (old.inclusive_tax_minor IS DISTINCT FROM new.inclusive_tax_minor)) OR (old.period_start IS DISTINCT FROM new.period_start)) OR (old.period_end IS DISTINCT FROM new.period_end)) OR (old.due_at IS DISTINCT FROM new.due_at)) OR (old.issued_at IS DISTINCT FROM new.issued_at)) OR (old.paid_at IS DISTINCT FROM new.paid_at)) OR (old.voided_at IS DISTINCT FROM new.voided_at)) OR (old.subscription_id IS DISTINCT FROM new.subscription_id)) OR (old.subscription_price_id IS DISTINCT FROM new.subscription_price_id)) OR (old.subscription_quantity IS DISTINCT FROM new.subscription_quantity)) OR (old.metadata IS DISTINCT FROM new.metadata))) EXECUTE FUNCTION public.notify_resource_change('invoice');


--
-- Name: invoices invoices_preserve_document; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER invoices_preserve_document BEFORE INSERT OR UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.invoices_preserve_document();


--
-- Name: invoices invoices_preserve_subscription_source; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER invoices_preserve_subscription_source BEFORE INSERT OR UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.invoices_preserve_subscription_source();


--
-- Name: kyb_decisions kyb_decisions_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER kyb_decisions_no_truncate BEFORE TRUNCATE ON public.kyb_decisions FOR EACH STATEMENT EXECUTE FUNCTION public.kyb_decisions_reject_mutation();


--
-- Name: kyb_decisions kyb_decisions_no_update_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER kyb_decisions_no_update_delete BEFORE DELETE OR UPDATE ON public.kyb_decisions FOR EACH ROW EXECUTE FUNCTION public.kyb_decisions_reject_mutation();


--
-- Name: ledger_accounts ledger_accounts_no_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ledger_accounts_no_update BEFORE UPDATE ON public.ledger_accounts FOR EACH ROW EXECUTE FUNCTION public.ledger_reject_mutation();


--
-- Name: ledger_accounts ledger_accounts_pot_ledger_state; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_accounts_pot_ledger_state AFTER INSERT ON public.ledger_accounts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (((new.type)::text = 'merchant_pot'::text)) EXECUTE FUNCTION public.pots_check_ledger_state();


--
-- Name: ledger_accounts ledger_accounts_require_safeguard_payment_provider; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ledger_accounts_require_safeguard_payment_provider BEFORE INSERT ON public.ledger_accounts FOR EACH ROW EXECUTE FUNCTION public.ledger_require_safeguard_payment_provider();


--
-- Name: ledger_entries ledger_entries_apply; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ledger_entries_apply AFTER INSERT ON public.ledger_entries FOR EACH ROW EXECUTE FUNCTION public.ledger_apply_entry();


--
-- Name: ledger_entries ledger_entries_balanced; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_entries_balanced AFTER INSERT ON public.ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ledger_check_balanced();


--
-- Name: ledger_entries ledger_entries_guard_posting; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ledger_entries_guard_posting BEFORE INSERT ON public.ledger_entries FOR EACH ROW EXECUTE FUNCTION public.ledger_guard_entry_posting();


--
-- Name: ledger_entries ledger_entries_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ledger_entries_no_truncate BEFORE TRUNCATE ON public.ledger_entries FOR EACH STATEMENT EXECUTE FUNCTION public.ledger_reject_mutation();


--
-- Name: ledger_entries ledger_entries_no_update_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ledger_entries_no_update_delete BEFORE DELETE OR UPDATE ON public.ledger_entries FOR EACH ROW EXECUTE FUNCTION public.ledger_entries_immutable();


--
-- Name: ledger_entries ledger_entries_payment_capture_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_entries_payment_capture_consistent AFTER INSERT ON public.ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payments_check_capture();


--
-- Name: ledger_entries ledger_entries_payment_provider_context; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_entries_payment_provider_context AFTER INSERT ON public.ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ledger_check_payment_provider_context();


--
-- Name: ledger_entries ledger_entries_payout_completion_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_entries_payout_completion_consistent AFTER INSERT ON public.ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payouts_check_completion();


--
-- Name: ledger_entries ledger_entries_payout_reservation_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_entries_payout_reservation_consistent AFTER INSERT ON public.ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payouts_check_reservation();


--
-- Name: ledger_entries ledger_entries_refund_reservation_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_entries_refund_reservation_consistent AFTER INSERT ON public.ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.refunds_check_reservation();


--
-- Name: ledger_entries ledger_entries_reversal_exact; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_entries_reversal_exact AFTER INSERT ON public.ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ledger_check_reversal();


--
-- Name: ledger_entries ledger_entries_settlement_posting_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_entries_settlement_posting_consistent AFTER INSERT ON public.ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.settlements_check_posting();


--
-- Name: ledger_transactions ledger_payment_capture_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_payment_capture_consistent AFTER INSERT ON public.ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payments_check_capture();


--
-- Name: ledger_transactions ledger_payout_completion_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_payout_completion_consistent AFTER INSERT ON public.ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payouts_check_completion();


--
-- Name: ledger_transactions ledger_payout_reservation_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_payout_reservation_consistent AFTER INSERT ON public.ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payouts_check_reservation();


--
-- Name: ledger_transactions ledger_refund_reservation_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_refund_reservation_consistent AFTER INSERT ON public.ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.refunds_check_reservation();


--
-- Name: ledger_transactions ledger_settlement_posting_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_settlement_posting_consistent AFTER INSERT ON public.ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.settlements_check_posting();


--
-- Name: ledger_transactions ledger_transactions_balanced; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_transactions_balanced AFTER INSERT ON public.ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ledger_check_balanced();


--
-- Name: ledger_transactions ledger_transactions_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ledger_transactions_no_truncate BEFORE TRUNCATE ON public.ledger_transactions FOR EACH STATEMENT EXECUTE FUNCTION public.ledger_reject_mutation();


--
-- Name: ledger_transactions ledger_transactions_no_update_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ledger_transactions_no_update_delete BEFORE DELETE OR UPDATE ON public.ledger_transactions FOR EACH ROW EXECUTE FUNCTION public.ledger_reject_mutation();


--
-- Name: ledger_transactions ledger_transactions_prepare_posting; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER ledger_transactions_prepare_posting BEFORE INSERT ON public.ledger_transactions FOR EACH ROW EXECUTE FUNCTION public.ledger_prepare_posting();


--
-- Name: ledger_transactions ledger_transactions_reversal_exact; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER ledger_transactions_reversal_exact AFTER INSERT ON public.ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.ledger_check_reversal();


--
-- Name: main_account_openings main_account_openings_guard_lifecycle; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER main_account_openings_guard_lifecycle BEFORE INSERT OR UPDATE ON public.main_account_openings FOR EACH ROW EXECUTE FUNCTION public.main_account_openings_guard_lifecycle();


--
-- Name: main_account_openings main_account_openings_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER main_account_openings_no_delete BEFORE DELETE ON public.main_account_openings FOR EACH ROW EXECUTE FUNCTION public.business_onboarding_reject_removal();


--
-- Name: main_account_openings main_account_openings_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER main_account_openings_no_truncate BEFORE TRUNCATE ON public.main_account_openings FOR EACH STATEMENT EXECUTE FUNCTION public.business_onboarding_reject_removal();


--
-- Name: merchant_tax_settings merchant_tax_settings_validate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER merchant_tax_settings_validate BEFORE INSERT OR UPDATE ON public.merchant_tax_settings FOR EACH ROW EXECUTE FUNCTION public.merchant_tax_settings_validate();


--
-- Name: payment_events payment_events_history_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER payment_events_history_consistent AFTER INSERT ON public.payment_events DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payments_check_history();


--
-- Name: payment_events payment_events_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payment_events_no_truncate BEFORE TRUNCATE ON public.payment_events FOR EACH STATEMENT EXECUTE FUNCTION public.payment_reject_history_mutation();


--
-- Name: payment_events payment_events_no_update_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payment_events_no_update_delete BEFORE DELETE OR UPDATE ON public.payment_events FOR EACH ROW EXECUTE FUNCTION public.payment_reject_history_mutation();


--
-- Name: payment_links payment_links_guard_tax_configuration; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payment_links_guard_tax_configuration BEFORE INSERT OR UPDATE ON public.payment_links FOR EACH ROW EXECUTE FUNCTION public.billing_guard_tax_configuration();


--
-- Name: payments payments_capture_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER payments_capture_consistent AFTER INSERT OR UPDATE ON public.payments DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payments_check_capture();


--
-- Name: payments payments_guard_invoice_collection; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payments_guard_invoice_collection BEFORE INSERT OR UPDATE OF status ON public.payments FOR EACH ROW EXECUTE FUNCTION public.billing_guard_invoice_collection();


--
-- Name: payments payments_history_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER payments_history_consistent AFTER INSERT OR UPDATE ON public.payments DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payments_check_history();


--
-- Name: payments payments_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payments_no_truncate BEFORE TRUNCATE ON public.payments FOR EACH STATEMENT EXECUTE FUNCTION public.payment_reject_history_mutation();


--
-- Name: payments payments_notify_resource_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payments_notify_resource_change AFTER UPDATE ON public.payments FOR EACH ROW WHEN ((((((((old.status IS DISTINCT FROM new.status) OR (old.amount_refunded_minor IS DISTINCT FROM new.amount_refunded_minor)) OR (old.failure_code IS DISTINCT FROM new.failure_code)) OR (old.succeeded_at IS DISTINCT FROM new.succeeded_at)) OR (old.customer_id IS DISTINCT FROM new.customer_id)) OR (old.invoice_id IS DISTINCT FROM new.invoice_id)) OR (old.version IS DISTINCT FROM new.version))) EXECUTE FUNCTION public.notify_resource_change('payment');


--
-- Name: payments payments_notify_transaction_feed_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payments_notify_transaction_feed_insert AFTER INSERT ON public.payments FOR EACH ROW EXECUTE FUNCTION public.notify_transaction_feed_change();


--
-- Name: payments payments_notify_transaction_feed_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payments_notify_transaction_feed_update AFTER UPDATE ON public.payments FOR EACH ROW WHEN (((old.status IS DISTINCT FROM new.status) OR (old.amount_refunded_minor IS DISTINCT FROM new.amount_refunded_minor))) EXECUTE FUNCTION public.notify_transaction_feed_change();


--
-- Name: payments payments_preserve_invoice_origin; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payments_preserve_invoice_origin BEFORE INSERT OR UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.billing_preserve_invoice_origin();


--
-- Name: payments payments_preserve_request; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payments_preserve_request BEFORE INSERT OR DELETE OR UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.payments_preserve_request();


--
-- Name: payments payments_refund_reservation_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER payments_refund_reservation_consistent AFTER UPDATE ON public.payments DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.refunds_check_reservation();


--
-- Name: payout_returns payout_returns_guard_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payout_returns_guard_insert BEFORE INSERT ON public.payout_returns FOR EACH ROW EXECUTE FUNCTION public.payout_returns_guard_insert();


--
-- Name: payout_returns payout_returns_journal_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER payout_returns_journal_consistent AFTER INSERT ON public.payout_returns DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payout_returns_check_journal();


--
-- Name: payout_returns payout_returns_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payout_returns_no_truncate BEFORE TRUNCATE ON public.payout_returns FOR EACH STATEMENT EXECUTE FUNCTION public.payout_returns_reject_mutation();


--
-- Name: payout_returns payout_returns_no_update_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payout_returns_no_update_delete BEFORE DELETE OR UPDATE ON public.payout_returns FOR EACH ROW EXECUTE FUNCTION public.payout_returns_reject_mutation();


--
-- Name: payout_returns payout_returns_notify_resource_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payout_returns_notify_resource_change AFTER INSERT ON public.payout_returns FOR EACH ROW EXECUTE FUNCTION public.notify_payout_return_change();


--
-- Name: payout_returns payout_returns_notify_transaction_feed_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payout_returns_notify_transaction_feed_insert AFTER INSERT ON public.payout_returns FOR EACH ROW EXECUTE FUNCTION public.notify_transaction_feed_change();


--
-- Name: payouts payouts_completion_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER payouts_completion_consistent AFTER INSERT OR UPDATE ON public.payouts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payouts_check_completion();


--
-- Name: payouts payouts_guard_eligibility; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payouts_guard_eligibility BEFORE INSERT OR UPDATE OF status ON public.payouts FOR EACH ROW EXECUTE FUNCTION public.payouts_guard_eligibility();


--
-- Name: payouts payouts_guard_processing; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payouts_guard_processing BEFORE INSERT OR UPDATE ON public.payouts FOR EACH ROW EXECUTE FUNCTION public.payouts_guard_processing();


--
-- Name: payouts payouts_notify_resource_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payouts_notify_resource_change AFTER UPDATE ON public.payouts FOR EACH ROW WHEN (((old.status IS DISTINCT FROM new.status) OR (old.paid_at IS DISTINCT FROM new.paid_at))) EXECUTE FUNCTION public.notify_resource_change('payout');


--
-- Name: payouts payouts_notify_transaction_feed_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payouts_notify_transaction_feed_insert AFTER INSERT ON public.payouts FOR EACH ROW EXECUTE FUNCTION public.notify_transaction_feed_change();


--
-- Name: payouts payouts_notify_transaction_feed_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payouts_notify_transaction_feed_update AFTER UPDATE ON public.payouts FOR EACH ROW WHEN (((old.status IS DISTINCT FROM new.status) OR (old.paid_at IS DISTINCT FROM new.paid_at))) EXECUTE FUNCTION public.notify_transaction_feed_change();


--
-- Name: payouts payouts_preserve_intent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payouts_preserve_intent BEFORE INSERT OR UPDATE ON public.payouts FOR EACH ROW EXECUTE FUNCTION public.payouts_preserve_intent();


--
-- Name: payouts payouts_reservation_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER payouts_reservation_consistent AFTER INSERT OR UPDATE ON public.payouts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.payouts_check_reservation();


--
-- Name: plans plans_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER plans_no_delete BEFORE DELETE ON public.plans FOR EACH ROW EXECUTE FUNCTION public.product_catalog_reject_delete();


--
-- Name: plans plans_preserve_identity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER plans_preserve_identity BEFORE UPDATE ON public.plans FOR EACH ROW EXECUTE FUNCTION public.plans_preserve_identity();


--
-- Name: ledger_entries pot_entries_completion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER pot_entries_completion AFTER INSERT ON public.ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.pot_transfers_check_completion();


--
-- Name: ledger_entries pot_entries_reservation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER pot_entries_reservation AFTER INSERT ON public.ledger_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.pot_transfers_check_reservation();


--
-- Name: ledger_transactions pot_journals_completion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER pot_journals_completion AFTER INSERT ON public.ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.pot_transfers_check_completion();


--
-- Name: ledger_transactions pot_journals_reservation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER pot_journals_reservation AFTER INSERT ON public.ledger_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.pot_transfers_check_reservation();


--
-- Name: pot_transfers pot_transfers_completion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER pot_transfers_completion AFTER INSERT OR UPDATE ON public.pot_transfers DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.pot_transfers_check_completion();


--
-- Name: pot_transfers pot_transfers_earmark_conversion; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER pot_transfers_earmark_conversion AFTER INSERT OR UPDATE ON public.pot_transfers DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.pot_transfers_check_earmark_conversion();


--
-- Name: pot_transfers pot_transfers_guard_earmark_source; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER pot_transfers_guard_earmark_source BEFORE INSERT OR UPDATE ON public.pot_transfers FOR EACH ROW EXECUTE FUNCTION public.pot_transfers_guard_earmark_source();


--
-- Name: pot_transfers pot_transfers_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER pot_transfers_no_delete BEFORE DELETE ON public.pot_transfers FOR EACH ROW EXECUTE FUNCTION public.pot_transfers_reject_delete();


--
-- Name: pot_transfers pot_transfers_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER pot_transfers_no_truncate BEFORE TRUNCATE ON public.pot_transfers FOR EACH STATEMENT EXECUTE FUNCTION public.pot_transfers_reject_delete();


--
-- Name: pot_transfers pot_transfers_pot_ledger_state; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER pot_transfers_pot_ledger_state AFTER INSERT OR UPDATE ON public.pot_transfers DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.pots_check_ledger_state();


--
-- Name: pot_transfers pot_transfers_preserve_intent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER pot_transfers_preserve_intent BEFORE INSERT OR UPDATE ON public.pot_transfers FOR EACH ROW EXECUTE FUNCTION public.pot_transfers_preserve_intent();


--
-- Name: pot_transfers pot_transfers_reservation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER pot_transfers_reservation AFTER INSERT OR UPDATE ON public.pot_transfers DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.pot_transfers_check_reservation();


--
-- Name: pots pots_guard_closure_attempt; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER pots_guard_closure_attempt BEFORE INSERT OR UPDATE ON public.pots FOR EACH ROW EXECUTE FUNCTION public.pots_guard_closure_attempt();


--
-- Name: pots pots_ledger_state; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER pots_ledger_state AFTER INSERT OR UPDATE ON public.pots DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.pots_check_ledger_state();


--
-- Name: pots pots_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER pots_no_delete BEFORE DELETE ON public.pots FOR EACH ROW EXECUTE FUNCTION public.pots_reject_delete();


--
-- Name: pots pots_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER pots_no_truncate BEFORE TRUNCATE ON public.pots FOR EACH STATEMENT EXECUTE FUNCTION public.pots_reject_delete();


--
-- Name: pots pots_preserve_identity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER pots_preserve_identity BEFORE INSERT OR UPDATE ON public.pots FOR EACH ROW EXECUTE FUNCTION public.pots_preserve_identity();


--
-- Name: product_prices product_prices_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER product_prices_no_delete BEFORE DELETE ON public.product_prices FOR EACH ROW EXECUTE FUNCTION public.product_catalog_reject_delete();


--
-- Name: product_prices product_prices_preserve_identity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER product_prices_preserve_identity BEFORE UPDATE ON public.product_prices FOR EACH ROW EXECUTE FUNCTION public.product_prices_preserve_identity();


--
-- Name: products products_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER products_no_delete BEFORE DELETE ON public.products FOR EACH ROW EXECUTE FUNCTION public.product_catalog_reject_delete();


--
-- Name: products products_preserve_identity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER products_preserve_identity BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.products_preserve_identity();


--
-- Name: recipient_confirmation_challenges recipient_challenges_guard_lifecycle; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER recipient_challenges_guard_lifecycle BEFORE INSERT OR UPDATE ON public.recipient_confirmation_challenges FOR EACH ROW EXECUTE FUNCTION public.recipient_challenges_guard_lifecycle();


--
-- Name: recipient_confirmation_challenges recipient_challenges_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER recipient_challenges_no_delete BEFORE DELETE ON public.recipient_confirmation_challenges FOR EACH ROW EXECUTE FUNCTION public.recipient_challenges_reject_removal();


--
-- Name: recipient_confirmation_challenges recipient_challenges_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER recipient_challenges_no_truncate BEFORE TRUNCATE ON public.recipient_confirmation_challenges FOR EACH STATEMENT EXECUTE FUNCTION public.recipient_challenges_reject_removal();


--
-- Name: recipient_confirmation_challenges recipient_challenges_require_confirmation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER recipient_challenges_require_confirmation AFTER INSERT OR UPDATE ON public.recipient_confirmation_challenges DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN ((new.consumed_at IS NOT NULL)) EXECUTE FUNCTION public.recipient_challenges_check_confirmation();


--
-- Name: recipient_verifications recipient_verifications_preserve_dispatch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER recipient_verifications_preserve_dispatch BEFORE UPDATE ON public.recipient_verifications FOR EACH ROW EXECUTE FUNCTION public.recipient_verifications_preserve_dispatch();


--
-- Name: recipients recipients_guard_lifecycle; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER recipients_guard_lifecycle BEFORE INSERT OR UPDATE ON public.recipients FOR EACH ROW EXECUTE FUNCTION public.recipients_guard_lifecycle();


--
-- Name: reconciliation_runs reconciliation_runs_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER reconciliation_runs_no_truncate BEFORE TRUNCATE ON public.reconciliation_runs FOR EACH STATEMENT EXECUTE FUNCTION public.payment_reject_history_mutation();


--
-- Name: reconciliation_runs reconciliation_runs_preserve_snapshot; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER reconciliation_runs_preserve_snapshot BEFORE INSERT OR DELETE OR UPDATE ON public.reconciliation_runs FOR EACH ROW EXECUTE FUNCTION public.reconciliation_preserve_snapshot();


--
-- Name: refunds refunds_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER refunds_no_truncate BEFORE TRUNCATE ON public.refunds FOR EACH STATEMENT EXECUTE FUNCTION public.payment_reject_history_mutation();


--
-- Name: refunds refunds_notify_resource_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER refunds_notify_resource_change AFTER UPDATE ON public.refunds FOR EACH ROW WHEN ((old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION public.notify_resource_change('refund');


--
-- Name: refunds refunds_notify_transaction_feed_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER refunds_notify_transaction_feed_insert AFTER INSERT ON public.refunds FOR EACH ROW EXECUTE FUNCTION public.notify_transaction_feed_change();


--
-- Name: refunds refunds_notify_transaction_feed_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER refunds_notify_transaction_feed_update AFTER UPDATE ON public.refunds FOR EACH ROW WHEN ((old.status IS DISTINCT FROM new.status)) EXECUTE FUNCTION public.notify_transaction_feed_change();


--
-- Name: refunds refunds_preserve_request; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER refunds_preserve_request BEFORE INSERT OR DELETE OR UPDATE ON public.refunds FOR EACH ROW EXECUTE FUNCTION public.refunds_preserve_request();


--
-- Name: refunds refunds_reservation_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER refunds_reservation_consistent AFTER INSERT OR UPDATE ON public.refunds DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.refunds_check_reservation();


--
-- Name: settlement_lines settlement_lines_guard_confirmation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER settlement_lines_guard_confirmation BEFORE INSERT OR DELETE OR UPDATE ON public.settlement_lines FOR EACH ROW EXECUTE FUNCTION public.settlements_guard_confirmation();


--
-- Name: settlement_lines settlement_lines_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER settlement_lines_no_truncate BEFORE TRUNCATE ON public.settlement_lines FOR EACH STATEMENT EXECUTE FUNCTION public.payment_reject_history_mutation();


--
-- Name: settlement_lines settlement_lines_posting_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER settlement_lines_posting_consistent AFTER INSERT ON public.settlement_lines DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.settlements_check_posting();


--
-- Name: settlements settlements_guard_confirmation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER settlements_guard_confirmation BEFORE INSERT OR DELETE OR UPDATE ON public.settlements FOR EACH ROW EXECUTE FUNCTION public.settlements_guard_confirmation();


--
-- Name: settlements settlements_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER settlements_no_truncate BEFORE TRUNCATE ON public.settlements FOR EACH STATEMENT EXECUTE FUNCTION public.payment_reject_history_mutation();


--
-- Name: settlements settlements_posting_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER settlements_posting_consistent AFTER INSERT ON public.settlements DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.settlements_check_posting();


--
-- Name: storage_files storage_files_preserve_identity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER storage_files_preserve_identity BEFORE UPDATE ON public.storage_files FOR EACH ROW EXECUTE FUNCTION public.storage_files_preserve_identity();


--
-- Name: invoice_items subscription_invoice_items_check_terms; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER subscription_invoice_items_check_terms AFTER INSERT OR DELETE OR UPDATE ON public.invoice_items DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.subscription_invoices_check_items();


--
-- Name: invoices subscription_invoices_check_items; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER subscription_invoices_check_items AFTER INSERT OR UPDATE ON public.invoices DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.subscription_invoices_check_items();


--
-- Name: subscriptions subscriptions_guard_tax_configuration; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER subscriptions_guard_tax_configuration BEFORE INSERT OR UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.billing_guard_tax_configuration();


--
-- Name: subscriptions subscriptions_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER subscriptions_no_delete BEFORE DELETE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.billing_reject_mutation();


--
-- Name: subscriptions subscriptions_notify_resource_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER subscriptions_notify_resource_change AFTER UPDATE ON public.subscriptions FOR EACH ROW WHEN (((((((((((((old.price_id IS DISTINCT FROM new.price_id) OR (old.quantity IS DISTINCT FROM new.quantity)) OR (old.status IS DISTINCT FROM new.status)) OR (old.billing_anchor_at IS DISTINCT FROM new.billing_anchor_at)) OR (old.current_period_start IS DISTINCT FROM new.current_period_start)) OR (old.current_period_end IS DISTINCT FROM new.current_period_end)) OR (old.next_invoice_at IS DISTINCT FROM new.next_invoice_at)) OR (old.cancel_at_period_end IS DISTINCT FROM new.cancel_at_period_end)) OR (old.canceled_at IS DISTINCT FROM new.canceled_at)) OR (old.tax_calculation IS DISTINCT FROM new.tax_calculation)) OR (old.default_tax_rate_id IS DISTINCT FROM new.default_tax_rate_id)) OR (old.metadata IS DISTINCT FROM new.metadata))) EXECUTE FUNCTION public.notify_resource_change('subscription');


--
-- Name: subscriptions subscriptions_preserve_contract; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER subscriptions_preserve_contract BEFORE INSERT OR UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.subscriptions_preserve_contract();


--
-- Name: subscriptions subscriptions_require_recurring_price; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER subscriptions_require_recurring_price BEFORE INSERT OR UPDATE OF price_id ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION public.subscriptions_require_recurring_price();


--
-- Name: tax_rates tax_rates_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tax_rates_no_delete BEFORE DELETE ON public.tax_rates FOR EACH ROW EXECUTE FUNCTION public.billing_reject_mutation();


--
-- Name: tax_rates tax_rates_preserve_definition; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER tax_rates_preserve_definition BEFORE UPDATE ON public.tax_rates FOR EACH ROW EXECUTE FUNCTION public.tax_rates_preserve_definition();


--
-- Name: verification_cases verification_cases_bind_subject; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER verification_cases_bind_subject BEFORE INSERT OR UPDATE ON public.verification_cases FOR EACH ROW EXECUTE FUNCTION public.verification_cases_bind_subject();


--
-- Name: verification_cases verification_cases_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER verification_cases_no_delete BEFORE DELETE ON public.verification_cases FOR EACH ROW EXECUTE FUNCTION public.verification_cases_reject_removal();


--
-- Name: verification_cases verification_cases_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER verification_cases_no_truncate BEFORE TRUNCATE ON public.verification_cases FOR EACH STATEMENT EXECUTE FUNCTION public.verification_cases_reject_removal();


--
-- Name: verification_cases verification_cases_notify_resource_change; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER verification_cases_notify_resource_change AFTER UPDATE ON public.verification_cases FOR EACH ROW WHEN ((((old.status IS DISTINCT FROM new.status) OR (old.hosted_url_encrypted IS DISTINCT FROM new.hosted_url_encrypted)) OR (old.hosted_url_expires_at IS DISTINCT FROM new.hosted_url_expires_at))) EXECUTE FUNCTION public.notify_verification_case_change();


--
-- Name: verification_cases verification_cases_preserve_identity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER verification_cases_preserve_identity BEFORE UPDATE ON public.verification_cases FOR EACH ROW EXECUTE FUNCTION public.verification_cases_preserve_identity();


--
-- Name: wallets wallets_preserve_identity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER wallets_preserve_identity BEFORE UPDATE ON public.wallets FOR EACH ROW EXECUTE FUNCTION public.wallet_preserve_identity();


--
-- Name: wallets wallets_preserve_payment_provider; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER wallets_preserve_payment_provider BEFORE UPDATE OF payment_provider_id ON public.wallets FOR EACH ROW EXECUTE FUNCTION public.wallet_preserve_payment_provider();


--
-- Name: account_applications account_applications_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_applications
    ADD CONSTRAINT account_applications_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: account_applications account_applications_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_applications
    ADD CONSTRAINT account_applications_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: account_applications account_applications_payment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_applications
    ADD CONSTRAINT account_applications_payment_provider_id_fkey FOREIGN KEY (payment_provider_id) REFERENCES public.payment_providers(id) ON DELETE RESTRICT;


--
-- Name: account_applications account_applications_submitted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_applications
    ADD CONSTRAINT account_applications_submitted_by_fkey FOREIGN KEY (submitted_by) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: account_balances account_balances_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_balances
    ADD CONSTRAINT account_balances_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.ledger_accounts(id);


--
-- Name: account_limit_profiles account_limit_profiles_payment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_limit_profiles
    ADD CONSTRAINT account_limit_profiles_payment_provider_id_fkey FOREIGN KEY (payment_provider_id) REFERENCES public.payment_providers(id) ON DELETE RESTRICT;


--
-- Name: account_reconciliations account_reconciliations_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_reconciliations
    ADD CONSTRAINT account_reconciliations_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: account_reconciliations account_reconciliations_payment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_reconciliations
    ADD CONSTRAINT account_reconciliations_payment_provider_id_fkey FOREIGN KEY (payment_provider_id) REFERENCES public.payment_providers(id) ON DELETE RESTRICT;


--
-- Name: account_reconciliations account_reconciliations_pot_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_reconciliations
    ADD CONSTRAINT account_reconciliations_pot_fk FOREIGN KEY (pot_id, merchant_id, wallet_id, currency, payment_provider_id) REFERENCES public.pots(id, merchant_id, wallet_id, currency, payment_provider_id) ON DELETE RESTRICT;


--
-- Name: account_reconciliations account_reconciliations_wallet_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_reconciliations
    ADD CONSTRAINT account_reconciliations_wallet_fk FOREIGN KEY (wallet_id, merchant_id, currency, payment_provider_id) REFERENCES public.wallets(id, merchant_id, currency, payment_provider_id) ON DELETE RESTRICT;


--
-- Name: api_keys api_keys_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE CASCADE;


--
-- Name: auth_sessions auth_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_sessions
    ADD CONSTRAINT auth_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: auth_tokens auth_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_tokens
    ADD CONSTRAINT auth_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: chat_runs chat_runs_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_runs
    ADD CONSTRAINT chat_runs_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: chat_runs chat_runs_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.chat_runs
    ADD CONSTRAINT chat_runs_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: checkout_line_item_taxes checkout_line_item_taxes_item_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_line_item_taxes
    ADD CONSTRAINT checkout_line_item_taxes_item_fk FOREIGN KEY (checkout_line_item_id, checkout_session_id, merchant_id, currency) REFERENCES public.checkout_line_items(id, checkout_session_id, merchant_id, currency) ON DELETE RESTRICT;


--
-- Name: checkout_line_item_taxes checkout_line_item_taxes_rate_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_line_item_taxes
    ADD CONSTRAINT checkout_line_item_taxes_rate_fk FOREIGN KEY (tax_rate_id, merchant_id) REFERENCES public.tax_rates(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: checkout_line_items checkout_line_items_checkout_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_line_items
    ADD CONSTRAINT checkout_line_items_checkout_session_id_fkey FOREIGN KEY (checkout_session_id) REFERENCES public.checkout_sessions(id) ON DELETE CASCADE;


--
-- Name: checkout_line_items checkout_line_items_quote_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_line_items
    ADD CONSTRAINT checkout_line_items_quote_fk FOREIGN KEY (checkout_session_id, merchant_id, currency) REFERENCES public.checkout_sessions(id, merchant_id, currency) ON DELETE CASCADE;


--
-- Name: checkout_line_items checkout_line_items_tax_rate_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_line_items
    ADD CONSTRAINT checkout_line_items_tax_rate_fk FOREIGN KEY (tax_rate_id, merchant_id) REFERENCES public.tax_rates(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: checkout_origins checkout_origins_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_origins
    ADD CONSTRAINT checkout_origins_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id);


--
-- Name: checkout_sessions checkout_sessions_customer_scope_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_sessions
    ADD CONSTRAINT checkout_sessions_customer_scope_fk FOREIGN KEY (customer_id, merchant_id) REFERENCES public.customers(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: checkout_sessions checkout_sessions_default_tax_rate_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_sessions
    ADD CONSTRAINT checkout_sessions_default_tax_rate_fk FOREIGN KEY (default_tax_rate_id, merchant_id) REFERENCES public.tax_rates(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: checkout_sessions checkout_sessions_invoice_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_sessions
    ADD CONSTRAINT checkout_sessions_invoice_fk FOREIGN KEY (invoice_id, merchant_id, currency) REFERENCES public.invoices(id, merchant_id, currency) ON DELETE RESTRICT;


--
-- Name: checkout_sessions checkout_sessions_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_sessions
    ADD CONSTRAINT checkout_sessions_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id);


--
-- Name: checkout_sessions checkout_sessions_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_sessions
    ADD CONSTRAINT checkout_sessions_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payments(id);


--
-- Name: checkout_sessions checkout_sessions_payment_link_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_sessions
    ADD CONSTRAINT checkout_sessions_payment_link_id_fkey FOREIGN KEY (payment_link_id) REFERENCES public.payment_links(id);


--
-- Name: checkout_sessions checkout_sessions_payment_wallet_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_sessions
    ADD CONSTRAINT checkout_sessions_payment_wallet_fk FOREIGN KEY (payment_id, merchant_id, currency, wallet_id) REFERENCES public.payments(id, merchant_id, currency, wallet_id);


--
-- Name: checkout_sessions checkout_sessions_wallet_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.checkout_sessions
    ADD CONSTRAINT checkout_sessions_wallet_context_fk FOREIGN KEY (wallet_id, merchant_id, currency) REFERENCES public.wallets(id, merchant_id, currency);


--
-- Name: customers customers_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id);


--
-- Name: document_chunks document_chunks_index_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_chunks
    ADD CONSTRAINT document_chunks_index_fk FOREIGN KEY (merchant_id, file_id) REFERENCES public.document_indexes(merchant_id, file_id) ON DELETE CASCADE;


--
-- Name: document_indexes document_indexes_file_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_indexes
    ADD CONSTRAINT document_indexes_file_fk FOREIGN KEY (file_id, merchant_id) REFERENCES public.storage_files(id, merchant_id) ON DELETE CASCADE;


--
-- Name: earmark_events earmark_events_scope_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.earmark_events
    ADD CONSTRAINT earmark_events_scope_fk FOREIGN KEY (earmark_id, merchant_id) REFERENCES public.earmarks(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: earmarks earmarks_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.earmarks
    ADD CONSTRAINT earmarks_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: earmarks earmarks_wallet_scope_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.earmarks
    ADD CONSTRAINT earmarks_wallet_scope_fk FOREIGN KEY (wallet_id, merchant_id, currency) REFERENCES public.wallets(id, merchant_id, currency) ON DELETE RESTRICT;


--
-- Name: events events_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id);


--
-- Name: idempotency_keys idempotency_keys_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT idempotency_keys_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE CASCADE;


--
-- Name: idempotency_keys idempotency_keys_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT idempotency_keys_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: invoice_item_taxes invoice_item_taxes_item_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_item_taxes
    ADD CONSTRAINT invoice_item_taxes_item_fk FOREIGN KEY (invoice_item_id, invoice_id, merchant_id, currency) REFERENCES public.invoice_items(id, invoice_id, merchant_id, currency) ON DELETE RESTRICT;


--
-- Name: invoice_item_taxes invoice_item_taxes_rate_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_item_taxes
    ADD CONSTRAINT invoice_item_taxes_rate_fk FOREIGN KEY (tax_rate_id, merchant_id) REFERENCES public.tax_rates(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: invoice_items invoice_items_invoice_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_items
    ADD CONSTRAINT invoice_items_invoice_fk FOREIGN KEY (invoice_id, merchant_id, currency) REFERENCES public.invoices(id, merchant_id, currency) ON DELETE RESTRICT;


--
-- Name: invoice_items invoice_items_price_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_items
    ADD CONSTRAINT invoice_items_price_fk FOREIGN KEY (price_id, merchant_id, currency) REFERENCES public.product_prices(id, merchant_id, currency) ON DELETE RESTRICT;


--
-- Name: invoice_items invoice_items_tax_rate_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_items
    ADD CONSTRAINT invoice_items_tax_rate_fk FOREIGN KEY (tax_rate_id, merchant_id) REFERENCES public.tax_rates(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: invoice_number_counters invoice_number_counters_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_number_counters
    ADD CONSTRAINT invoice_number_counters_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: invoice_payments invoice_payments_invoice_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_payments
    ADD CONSTRAINT invoice_payments_invoice_fk FOREIGN KEY (invoice_id, merchant_id, currency) REFERENCES public.invoices(id, merchant_id, currency) ON DELETE RESTRICT;


--
-- Name: invoice_payments invoice_payments_payment_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_payments
    ADD CONSTRAINT invoice_payments_payment_fk FOREIGN KEY (payment_id, merchant_id, currency) REFERENCES public.payments(id, merchant_id, currency) ON DELETE RESTRICT;


--
-- Name: invoices invoices_customer_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_customer_fk FOREIGN KEY (customer_id, merchant_id) REFERENCES public.customers(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: invoices invoices_default_tax_rate_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_default_tax_rate_fk FOREIGN KEY (default_tax_rate_id, merchant_id) REFERENCES public.tax_rates(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: invoices invoices_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: invoices invoices_subscription_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_subscription_fk FOREIGN KEY (subscription_id, merchant_id, customer_id, currency) REFERENCES public.subscriptions(id, merchant_id, customer_id, currency) ON DELETE RESTRICT;


--
-- Name: invoices invoices_subscription_price_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_subscription_price_fk FOREIGN KEY (subscription_price_id, merchant_id, currency) REFERENCES public.product_prices(id, merchant_id, currency) ON DELETE RESTRICT;


--
-- Name: kyb_decisions kyb_decisions_verification_scope_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.kyb_decisions
    ADD CONSTRAINT kyb_decisions_verification_scope_fk FOREIGN KEY (verification_id, merchant_id, provider_environment, kind) REFERENCES public.verification_cases(id, merchant_id, provider_environment, kind) ON DELETE RESTRICT;


--
-- Name: ledger_accounts ledger_accounts_payment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_accounts
    ADD CONSTRAINT ledger_accounts_payment_provider_id_fkey FOREIGN KEY (payment_provider_id) REFERENCES public.payment_providers(id);


--
-- Name: ledger_accounts ledger_accounts_wallet_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_accounts
    ADD CONSTRAINT ledger_accounts_wallet_context_fk FOREIGN KEY (wallet_id, currency) REFERENCES public.wallets(id, currency);


--
-- Name: ledger_accounts ledger_accounts_wallet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_accounts
    ADD CONSTRAINT ledger_accounts_wallet_id_fkey FOREIGN KEY (wallet_id) REFERENCES public.wallets(id);


--
-- Name: ledger_entries ledger_entries_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_entries
    ADD CONSTRAINT ledger_entries_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.ledger_accounts(id);


--
-- Name: ledger_entries ledger_entries_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_entries
    ADD CONSTRAINT ledger_entries_transaction_id_fkey FOREIGN KEY (transaction_id) REFERENCES public.ledger_transactions(id);


--
-- Name: ledger_transactions ledger_transactions_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_transactions
    ADD CONSTRAINT ledger_transactions_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id);


--
-- Name: ledger_transactions ledger_transactions_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_transactions
    ADD CONSTRAINT ledger_transactions_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payments(id);


--
-- Name: ledger_transactions ledger_transactions_payout_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_transactions
    ADD CONSTRAINT ledger_transactions_payout_fk FOREIGN KEY (payout_id) REFERENCES public.payouts(id);


--
-- Name: ledger_transactions ledger_transactions_pot_transfer_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_transactions
    ADD CONSTRAINT ledger_transactions_pot_transfer_fk FOREIGN KEY (pot_transfer_id, merchant_id) REFERENCES public.pot_transfers(id, merchant_id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;


--
-- Name: ledger_transactions ledger_transactions_refund_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_transactions
    ADD CONSTRAINT ledger_transactions_refund_id_fkey FOREIGN KEY (refund_id) REFERENCES public.refunds(id);


--
-- Name: ledger_transactions ledger_transactions_reversal_of_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ledger_transactions
    ADD CONSTRAINT ledger_transactions_reversal_of_fkey FOREIGN KEY (reversal_of) REFERENCES public.ledger_transactions(id);


--
-- Name: main_account_openings main_account_openings_application_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.main_account_openings
    ADD CONSTRAINT main_account_openings_application_fk FOREIGN KEY (application_id, merchant_id, payment_provider_id, currency) REFERENCES public.account_applications(id, merchant_id, payment_provider_id, currency) ON DELETE RESTRICT;


--
-- Name: main_account_openings main_account_openings_limit_profile_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.main_account_openings
    ADD CONSTRAINT main_account_openings_limit_profile_fk FOREIGN KEY (limit_profile_id, payment_provider_id, currency) REFERENCES public.account_limit_profiles(id, payment_provider_id, currency) ON DELETE RESTRICT;


--
-- Name: main_account_openings main_account_openings_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.main_account_openings
    ADD CONSTRAINT main_account_openings_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: main_account_openings main_account_openings_payment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.main_account_openings
    ADD CONSTRAINT main_account_openings_payment_provider_id_fkey FOREIGN KEY (payment_provider_id) REFERENCES public.payment_providers(id) ON DELETE RESTRICT;


--
-- Name: main_account_openings main_account_openings_wallet_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.main_account_openings
    ADD CONSTRAINT main_account_openings_wallet_fk FOREIGN KEY (wallet_id, merchant_id, currency, payment_provider_id) REFERENCES public.wallets(id, merchant_id, currency, payment_provider_id) ON DELETE RESTRICT;


--
-- Name: merchant_members merchant_members_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merchant_members
    ADD CONSTRAINT merchant_members_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE CASCADE;


--
-- Name: merchant_members merchant_members_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merchant_members
    ADD CONSTRAINT merchant_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: merchant_tax_settings merchant_tax_settings_default_rate_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merchant_tax_settings
    ADD CONSTRAINT merchant_tax_settings_default_rate_fk FOREIGN KEY (default_tax_rate_id, merchant_id) REFERENCES public.tax_rates(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: merchant_tax_settings merchant_tax_settings_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merchant_tax_settings
    ADD CONSTRAINT merchant_tax_settings_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: merchant_verifications merchant_verifications_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merchant_verifications
    ADD CONSTRAINT merchant_verifications_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id);


--
-- Name: merchant_verifications merchant_verifications_payment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.merchant_verifications
    ADD CONSTRAINT merchant_verifications_payment_provider_id_fkey FOREIGN KEY (payment_provider_id) REFERENCES public.payment_providers(id);


--
-- Name: money_rule_runs money_rule_runs_scope_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.money_rule_runs
    ADD CONSTRAINT money_rule_runs_scope_fk FOREIGN KEY (rule_id, merchant_id) REFERENCES public.money_rules(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: money_rules money_rules_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.money_rules
    ADD CONSTRAINT money_rules_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: monitoring_alerts monitoring_alerts_ledger_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monitoring_alerts
    ADD CONSTRAINT monitoring_alerts_ledger_transaction_id_fkey FOREIGN KEY (ledger_transaction_id) REFERENCES public.ledger_transactions(id);


--
-- Name: monitoring_alerts monitoring_alerts_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monitoring_alerts
    ADD CONSTRAINT monitoring_alerts_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id);


--
-- Name: monitoring_alerts monitoring_alerts_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monitoring_alerts
    ADD CONSTRAINT monitoring_alerts_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payments(id);


--
-- Name: monitoring_alerts monitoring_alerts_payout_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monitoring_alerts
    ADD CONSTRAINT monitoring_alerts_payout_id_fkey FOREIGN KEY (payout_id) REFERENCES public.payouts(id);


--
-- Name: monitoring_alerts monitoring_alerts_wallet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.monitoring_alerts
    ADD CONSTRAINT monitoring_alerts_wallet_id_fkey FOREIGN KEY (wallet_id) REFERENCES public.wallets(id);


--
-- Name: oauth_access_tokens oauth_access_tokens_grant_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_access_tokens
    ADD CONSTRAINT oauth_access_tokens_grant_fk FOREIGN KEY (client_id, grant_id) REFERENCES public.oauth_grants(client_id, id) ON DELETE CASCADE;


--
-- Name: oauth_authorization_codes oauth_authorization_codes_grant_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_authorization_codes
    ADD CONSTRAINT oauth_authorization_codes_grant_fk FOREIGN KEY (client_id, grant_id) REFERENCES public.oauth_grants(client_id, id) ON DELETE CASCADE;


--
-- Name: oauth_client_redirect_uris oauth_client_redirect_uris_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_client_redirect_uris
    ADD CONSTRAINT oauth_client_redirect_uris_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.oauth_clients(id) ON DELETE CASCADE;


--
-- Name: oauth_grants oauth_grants_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_grants
    ADD CONSTRAINT oauth_grants_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.oauth_clients(id) ON DELETE RESTRICT;


--
-- Name: oauth_grants oauth_grants_member_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_grants
    ADD CONSTRAINT oauth_grants_member_fk FOREIGN KEY (merchant_id, user_id) REFERENCES public.merchant_members(merchant_id, user_id) ON DELETE CASCADE;


--
-- Name: oauth_refresh_tokens oauth_refresh_tokens_grant_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oauth_refresh_tokens
    ADD CONSTRAINT oauth_refresh_tokens_grant_fk FOREIGN KEY (client_id, grant_id) REFERENCES public.oauth_grants(client_id, id) ON DELETE CASCADE;


--
-- Name: onboarding_decisions onboarding_decisions_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.onboarding_decisions
    ADD CONSTRAINT onboarding_decisions_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE CASCADE;


--
-- Name: payment_events payment_events_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_events
    ADD CONSTRAINT payment_events_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payments(id);


--
-- Name: payment_links payment_links_default_tax_rate_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_links
    ADD CONSTRAINT payment_links_default_tax_rate_fk FOREIGN KEY (default_tax_rate_id, merchant_id) REFERENCES public.tax_rates(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: payment_links payment_links_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_links
    ADD CONSTRAINT payment_links_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE CASCADE;


--
-- Name: payment_provider_callbacks payment_provider_callbacks_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_provider_callbacks
    ADD CONSTRAINT payment_provider_callbacks_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payments(id);


--
-- Name: payment_provider_callbacks payment_provider_callbacks_payment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_provider_callbacks
    ADD CONSTRAINT payment_provider_callbacks_payment_provider_id_fkey FOREIGN KEY (payment_provider_id) REFERENCES public.payment_providers(id);


--
-- Name: payments payments_capture_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_capture_context_fk FOREIGN KEY (capture_transaction_id, merchant_id, id) REFERENCES public.ledger_transactions(id, merchant_id, payment_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: payments payments_customer_scope_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_customer_scope_fk FOREIGN KEY (customer_id, merchant_id) REFERENCES public.customers(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: payments payments_invoice_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_invoice_fk FOREIGN KEY (invoice_id, merchant_id, currency) REFERENCES public.invoices(id, merchant_id, currency) ON DELETE RESTRICT;


--
-- Name: payments payments_link_owner_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_link_owner_context_fk FOREIGN KEY (payment_link_id, merchant_id, currency) REFERENCES public.payment_links(id, merchant_id, currency);


--
-- Name: payments payments_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id);


--
-- Name: payments payments_payment_link_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_payment_link_id_fkey FOREIGN KEY (payment_link_id) REFERENCES public.payment_links(id);


--
-- Name: payments payments_payment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_payment_provider_id_fkey FOREIGN KEY (payment_provider_id) REFERENCES public.payment_providers(id);


--
-- Name: payments payments_provider_account_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_provider_account_context_fk FOREIGN KEY (provider_account_id, merchant_id, payment_provider_id) REFERENCES public.provider_accounts(id, merchant_id, payment_provider_id);


--
-- Name: payments payments_wallet_payment_provider_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_wallet_payment_provider_context_fk FOREIGN KEY (wallet_id, merchant_id, currency, payment_provider_id) REFERENCES public.wallets(id, merchant_id, currency, payment_provider_id);


--
-- Name: payout_returns payout_returns_credited_pot_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payout_returns
    ADD CONSTRAINT payout_returns_credited_pot_fk FOREIGN KEY (credited_pot_id, merchant_id, wallet_id, currency, payment_provider_id) REFERENCES public.pots(id, merchant_id, wallet_id, currency, payment_provider_id) ON DELETE RESTRICT;


--
-- Name: payout_returns payout_returns_journal_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payout_returns
    ADD CONSTRAINT payout_returns_journal_fk FOREIGN KEY (return_transaction_id, merchant_id, payout_id) REFERENCES public.ledger_transactions(id, merchant_id, payout_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: payout_returns payout_returns_payout_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payout_returns
    ADD CONSTRAINT payout_returns_payout_fk FOREIGN KEY (payout_id, merchant_id, wallet_id, currency, payment_provider_id) REFERENCES public.payouts(id, merchant_id, wallet_id, currency, payment_provider_id) ON DELETE RESTRICT;


--
-- Name: payouts payouts_completion_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_completion_context_fk FOREIGN KEY (completion_transaction_id, merchant_id, id) REFERENCES public.ledger_transactions(id, merchant_id, payout_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: payouts payouts_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id);


--
-- Name: payouts payouts_payment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_payment_provider_id_fkey FOREIGN KEY (payment_provider_id) REFERENCES public.payment_providers(id);


--
-- Name: payouts payouts_provider_account_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_provider_account_context_fk FOREIGN KEY (provider_account_id, merchant_id, payment_provider_id) REFERENCES public.provider_accounts(id, merchant_id, payment_provider_id);


--
-- Name: payouts payouts_recipient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES public.recipients(id);


--
-- Name: payouts payouts_recipient_owner_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_recipient_owner_fk FOREIGN KEY (recipient_id, merchant_id) REFERENCES public.recipients(id, merchant_id);


--
-- Name: payouts payouts_recipient_verification_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_recipient_verification_context_fk FOREIGN KEY (recipient_verification_id, recipient_id, merchant_id, payment_provider_id) REFERENCES public.recipient_verifications(id, recipient_id, merchant_id, payment_provider_id);


--
-- Name: payouts payouts_reservation_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_reservation_context_fk FOREIGN KEY (reservation_transaction_id, merchant_id, id) REFERENCES public.ledger_transactions(id, merchant_id, payout_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: payouts payouts_source_pot_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_source_pot_fk FOREIGN KEY (source_pot_id, merchant_id, wallet_id, currency, payment_provider_id) REFERENCES public.pots(id, merchant_id, wallet_id, currency, payment_provider_id) ON DELETE RESTRICT;


--
-- Name: payouts payouts_wallet_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_wallet_context_fk FOREIGN KEY (wallet_id, merchant_id, currency) REFERENCES public.wallets(id, merchant_id, currency);


--
-- Name: payouts payouts_wallet_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payouts
    ADD CONSTRAINT payouts_wallet_id_fkey FOREIGN KEY (wallet_id) REFERENCES public.wallets(id);


--
-- Name: plans plans_product_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plans
    ADD CONSTRAINT plans_product_fk FOREIGN KEY (product_id, merchant_id) REFERENCES public.products(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: pot_transfers pot_transfers_completion_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pot_transfers
    ADD CONSTRAINT pot_transfers_completion_context_fk FOREIGN KEY (completion_transaction_id, merchant_id, id) REFERENCES public.ledger_transactions(id, merchant_id, pot_transfer_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: pot_transfers pot_transfers_destination_pot_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pot_transfers
    ADD CONSTRAINT pot_transfers_destination_pot_fk FOREIGN KEY (destination_pot_id, merchant_id, wallet_id, currency, payment_provider_id) REFERENCES public.pots(id, merchant_id, wallet_id, currency, payment_provider_id) ON DELETE RESTRICT;


--
-- Name: pot_transfers pot_transfers_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pot_transfers
    ADD CONSTRAINT pot_transfers_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: pot_transfers pot_transfers_reservation_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pot_transfers
    ADD CONSTRAINT pot_transfers_reservation_context_fk FOREIGN KEY (reservation_transaction_id, merchant_id, id) REFERENCES public.ledger_transactions(id, merchant_id, pot_transfer_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: pot_transfers pot_transfers_source_earmark_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pot_transfers
    ADD CONSTRAINT pot_transfers_source_earmark_context_fk FOREIGN KEY (source_earmark_id, merchant_id, wallet_id, currency) REFERENCES public.earmarks(id, merchant_id, wallet_id, currency) ON DELETE RESTRICT;


--
-- Name: pot_transfers pot_transfers_source_pot_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pot_transfers
    ADD CONSTRAINT pot_transfers_source_pot_fk FOREIGN KEY (source_pot_id, merchant_id, wallet_id, currency, payment_provider_id) REFERENCES public.pots(id, merchant_id, wallet_id, currency, payment_provider_id) ON DELETE RESTRICT;


--
-- Name: pots pots_ledger_account_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pots
    ADD CONSTRAINT pots_ledger_account_context_fk FOREIGN KEY (ledger_account_id, wallet_id, currency) REFERENCES public.ledger_accounts(id, wallet_id, currency) ON DELETE RESTRICT;


--
-- Name: pots pots_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pots
    ADD CONSTRAINT pots_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: pots pots_payment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pots
    ADD CONSTRAINT pots_payment_provider_id_fkey FOREIGN KEY (payment_provider_id) REFERENCES public.payment_providers(id) ON DELETE RESTRICT;


--
-- Name: pots pots_wallet_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pots
    ADD CONSTRAINT pots_wallet_context_fk FOREIGN KEY (wallet_id, merchant_id, currency, payment_provider_id) REFERENCES public.wallets(id, merchant_id, currency, payment_provider_id) ON DELETE RESTRICT;


--
-- Name: product_prices product_prices_plan_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_prices
    ADD CONSTRAINT product_prices_plan_fk FOREIGN KEY (plan_id, product_id, merchant_id) REFERENCES public.plans(id, product_id, merchant_id) ON DELETE RESTRICT;


--
-- Name: product_prices product_prices_product_scope_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_prices
    ADD CONSTRAINT product_prices_product_scope_fk FOREIGN KEY (product_id, merchant_id) REFERENCES public.products(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: products products_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: provider_accounts provider_accounts_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_accounts
    ADD CONSTRAINT provider_accounts_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE CASCADE;


--
-- Name: provider_accounts provider_accounts_payment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_accounts
    ADD CONSTRAINT provider_accounts_payment_provider_id_fkey FOREIGN KEY (payment_provider_id) REFERENCES public.payment_providers(id);


--
-- Name: recipient_confirmation_challenges recipient_challenges_recipient_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipient_confirmation_challenges
    ADD CONSTRAINT recipient_challenges_recipient_fk FOREIGN KEY (recipient_id, merchant_id) REFERENCES public.recipients(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: recipient_confirmation_challenges recipient_confirmation_challenges_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipient_confirmation_challenges
    ADD CONSTRAINT recipient_confirmation_challenges_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: recipient_verifications recipient_verifications_dispatch_payment_provider_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipient_verifications
    ADD CONSTRAINT recipient_verifications_dispatch_payment_provider_fk FOREIGN KEY (provider_account_id, merchant_id, payment_provider_id) REFERENCES public.provider_accounts(id, merchant_id, payment_provider_id);


--
-- Name: recipient_verifications recipient_verifications_payment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipient_verifications
    ADD CONSTRAINT recipient_verifications_payment_provider_id_fkey FOREIGN KEY (payment_provider_id) REFERENCES public.payment_providers(id);


--
-- Name: recipient_verifications recipient_verifications_recipient_owner_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipient_verifications
    ADD CONSTRAINT recipient_verifications_recipient_owner_fk FOREIGN KEY (recipient_id, merchant_id) REFERENCES public.recipients(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: recipients recipients_confirmation_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipients
    ADD CONSTRAINT recipients_confirmation_fk FOREIGN KEY (recipient_confirmation_id, id, merchant_id, recipient_confirmed_by, recipient_confirmed_at) REFERENCES public.recipient_confirmation_challenges(id, recipient_id, merchant_id, user_id, consumed_at) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;


--
-- Name: recipients recipients_confirmed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipients
    ADD CONSTRAINT recipients_confirmed_by_fkey FOREIGN KEY (recipient_confirmed_by) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: recipients recipients_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.recipients
    ADD CONSTRAINT recipients_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE CASCADE;


--
-- Name: reconciliation_runs reconciliation_runs_payment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reconciliation_runs
    ADD CONSTRAINT reconciliation_runs_payment_provider_id_fkey FOREIGN KEY (payment_provider_id) REFERENCES public.payment_providers(id);


--
-- Name: refunds refunds_completion_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refunds
    ADD CONSTRAINT refunds_completion_context_fk FOREIGN KEY (completion_transaction_id, merchant_id, payment_id, id) REFERENCES public.ledger_transactions(id, merchant_id, payment_id, refund_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: refunds refunds_payment_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refunds
    ADD CONSTRAINT refunds_payment_context_fk FOREIGN KEY (payment_id, merchant_id, currency, payment_provider_id, wallet_id, provider_account_id) REFERENCES public.payments(id, merchant_id, currency, payment_provider_id, wallet_id, provider_account_id);


--
-- Name: refunds refunds_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refunds
    ADD CONSTRAINT refunds_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payments(id);


--
-- Name: refunds refunds_reservation_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.refunds
    ADD CONSTRAINT refunds_reservation_context_fk FOREIGN KEY (reservation_transaction_id, merchant_id, payment_id, id) REFERENCES public.ledger_transactions(id, merchant_id, payment_id, refund_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: settlement_lines settlement_lines_journal_payment_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settlement_lines
    ADD CONSTRAINT settlement_lines_journal_payment_fk FOREIGN KEY (posting_transaction_id, payment_id) REFERENCES public.ledger_transactions(id, payment_id) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: settlement_lines settlement_lines_payment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settlement_lines
    ADD CONSTRAINT settlement_lines_payment_id_fkey FOREIGN KEY (payment_id) REFERENCES public.payments(id);


--
-- Name: settlement_lines settlement_lines_settlement_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settlement_lines
    ADD CONSTRAINT settlement_lines_settlement_id_fkey FOREIGN KEY (settlement_id) REFERENCES public.settlements(id) ON DELETE CASCADE;


--
-- Name: settlements settlements_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settlements
    ADD CONSTRAINT settlements_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id);


--
-- Name: settlements settlements_payment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settlements
    ADD CONSTRAINT settlements_payment_provider_id_fkey FOREIGN KEY (payment_provider_id) REFERENCES public.payment_providers(id);


--
-- Name: settlements settlements_provider_account_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settlements
    ADD CONSTRAINT settlements_provider_account_context_fk FOREIGN KEY (provider_account_id, merchant_id, payment_provider_id) REFERENCES public.provider_accounts(id, merchant_id, payment_provider_id);


--
-- Name: settlements settlements_wallet_payment_provider_context_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.settlements
    ADD CONSTRAINT settlements_wallet_payment_provider_context_fk FOREIGN KEY (wallet_id, merchant_id, currency, payment_provider_id) REFERENCES public.wallets(id, merchant_id, currency, payment_provider_id);


--
-- Name: storage_files storage_files_created_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_files
    ADD CONSTRAINT storage_files_created_by_user_id_fkey FOREIGN KEY (created_by_user_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: storage_files storage_files_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.storage_files
    ADD CONSTRAINT storage_files_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: subscriptions subscriptions_customer_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_customer_fk FOREIGN KEY (customer_id, merchant_id) REFERENCES public.customers(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: subscriptions subscriptions_default_tax_rate_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_default_tax_rate_fk FOREIGN KEY (default_tax_rate_id, merchant_id) REFERENCES public.tax_rates(id, merchant_id) ON DELETE RESTRICT;


--
-- Name: subscriptions subscriptions_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: subscriptions subscriptions_price_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_price_fk FOREIGN KEY (price_id, merchant_id, currency) REFERENCES public.product_prices(id, merchant_id, currency) ON DELETE RESTRICT;


--
-- Name: tax_rates tax_rates_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tax_rates
    ADD CONSTRAINT tax_rates_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: verification_cases verification_cases_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verification_cases
    ADD CONSTRAINT verification_cases_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE RESTRICT;


--
-- Name: verification_cases verification_cases_subject_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verification_cases
    ADD CONSTRAINT verification_cases_subject_user_id_fkey FOREIGN KEY (subject_user_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: verification_webhook_events verification_webhook_events_verification_id_merchant_id_pr_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verification_webhook_events
    ADD CONSTRAINT verification_webhook_events_verification_id_merchant_id_pr_fkey FOREIGN KEY (verification_id, merchant_id, provider_environment, kind) REFERENCES public.verification_cases(id, merchant_id, provider_environment, kind) ON DELETE RESTRICT;


--
-- Name: wallets wallets_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id);


--
-- Name: wallets wallets_payment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_payment_provider_id_fkey FOREIGN KEY (payment_provider_id) REFERENCES public.payment_providers(id);


--
-- Name: webhook_deliveries webhook_deliveries_endpoint_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webhook_deliveries
    ADD CONSTRAINT webhook_deliveries_endpoint_id_fkey FOREIGN KEY (endpoint_id) REFERENCES public.webhook_endpoints(id) ON DELETE CASCADE;


--
-- Name: webhook_deliveries webhook_deliveries_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webhook_deliveries
    ADD CONSTRAINT webhook_deliveries_event_id_fkey FOREIGN KEY (event_id) REFERENCES public.events(id);


--
-- Name: webhook_endpoints webhook_endpoints_merchant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.webhook_endpoints
    ADD CONSTRAINT webhook_endpoints_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES public.merchants(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict AtlasSchemaSnapshot

