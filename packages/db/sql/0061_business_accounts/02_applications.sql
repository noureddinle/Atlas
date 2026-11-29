CREATE TABLE public.account_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL
    REFERENCES public.merchants(id) ON DELETE RESTRICT,
  payment_provider_id SMALLINT NOT NULL
    REFERENCES public.payment_providers(id) ON DELETE RESTRICT,
  currency CHAR(3) NOT NULL DEFAULT 'MAD',
  status public.account_application_status NOT NULL DEFAULT 'draft',

  -- Legal identity is copied from the approved merchant record.
  business_type public.merchant_type NOT NULL,
  legal_name TEXT NOT NULL,
  registration_number TEXT NOT NULL,
  tax_identifier TEXT,

  -- Operating details supplied by the merchant for the partner review.
  activity TEXT NOT NULL,
  address_line TEXT NOT NULL,
  city TEXT NOT NULL,
  expected_monthly_volume_minor BIGINT NOT NULL,

  provider_application_reference TEXT,

  created_by UUID NOT NULL
    REFERENCES public.users(id) ON DELETE RESTRICT,
  submitted_by UUID
    REFERENCES public.users(id) ON DELETE RESTRICT,

  submitted_at TIMESTAMPTZ,
  submission_started_at TIMESTAMPTZ,
  under_review_at TIMESTAMPTZ,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT account_applications_scope_key
    UNIQUE (id, merchant_id),

  CONSTRAINT account_applications_opening_context_key
    UNIQUE (id, merchant_id, payment_provider_id, currency),

  CONSTRAINT account_applications_provider_reference_key
    UNIQUE (payment_provider_id, provider_application_reference),

  CONSTRAINT account_applications_currency_check
    CHECK (currency = 'MAD'),

  CONSTRAINT account_applications_text_check CHECK (
    char_length(legal_name) BETWEEN 1 AND 200
    AND legal_name ~ '[^[:space:]]' AND legal_name !~ '[[:cntrl:]]'
    AND char_length(registration_number) BETWEEN 1 AND 64
    AND registration_number ~ '[^[:space:]]' AND registration_number !~ '[[:cntrl:]]'
    AND (
      tax_identifier IS NULL OR (
        char_length(tax_identifier) BETWEEN 1 AND 64
        AND tax_identifier ~ '[^[:space:]]' AND tax_identifier !~ '[[:cntrl:]]'
      )
    )
    AND char_length(activity) BETWEEN 1 AND 200
    AND activity ~ '[^[:space:]]' AND activity !~ '[[:cntrl:]]'
    AND char_length(address_line) BETWEEN 1 AND 300
    AND address_line ~ '[^[:space:]]' AND address_line !~ '[[:cntrl:]]'
    AND char_length(city) BETWEEN 1 AND 100
    AND city ~ '[^[:space:]]' AND city !~ '[[:cntrl:]]'
  ),

  CONSTRAINT account_applications_volume_check
    CHECK (expected_monthly_volume_minor > 0),

  CONSTRAINT account_applications_provider_reference_check CHECK (
    provider_application_reference IS NULL OR (
      provider_application_reference ~ '^[!-~]{1,255}$'
      AND submission_started_at IS NOT NULL
    )
  ),

  CONSTRAINT account_applications_state_check CHECK (
    (
      status = 'draft'
      AND submitted_by IS NULL AND submitted_at IS NULL
      AND submission_started_at IS NULL AND under_review_at IS NULL
      AND decided_at IS NULL
    ) OR (
      status = 'submitted'
      AND submitted_by IS NOT NULL AND submitted_at IS NOT NULL
      AND under_review_at IS NULL AND decided_at IS NULL
    ) OR (
      status = 'under_review'
      AND submitted_by IS NOT NULL AND submitted_at IS NOT NULL
      AND submission_started_at IS NOT NULL
      AND provider_application_reference IS NOT NULL
      AND under_review_at IS NOT NULL AND decided_at IS NULL
    ) OR (
      status IN ('approved', 'rejected')
      AND submitted_by IS NOT NULL AND submitted_at IS NOT NULL
      AND submission_started_at IS NOT NULL
      AND provider_application_reference IS NOT NULL
      AND decided_at IS NOT NULL
    )
  ),

  CONSTRAINT account_applications_timestamps_check CHECK (
    isfinite(created_at) AND isfinite(updated_at) AND updated_at >= created_at
    AND (submitted_at IS NULL OR (
      isfinite(submitted_at) AND submitted_at >= created_at AND submitted_at <= updated_at
    ))
    AND (submission_started_at IS NULL OR (
      isfinite(submission_started_at) AND submission_started_at >= submitted_at
      AND submission_started_at <= updated_at
    ))
    AND (under_review_at IS NULL OR (
      isfinite(under_review_at) AND under_review_at >= submission_started_at
      AND under_review_at <= updated_at
    ))
    AND (decided_at IS NULL OR (
      isfinite(decided_at) AND decided_at >= submission_started_at
      AND decided_at <= updated_at
    ))
  )
);

-- At most one draft or in-flight application per merchant.
CREATE UNIQUE INDEX account_applications_one_open_idx
  ON public.account_applications (merchant_id)
  WHERE status IN ('draft', 'submitted', 'under_review');

CREATE INDEX account_applications_merchant_idx
  ON public.account_applications (merchant_id, created_at DESC, id DESC);

CREATE INDEX account_applications_in_flight_idx
  ON public.account_applications (updated_at, id)
  WHERE status IN ('submitted', 'under_review');

COMMENT ON TABLE public.account_applications IS
  'Business account onboarding attempts with a partner. No identity documents, scans or raw provider payloads are stored.';
