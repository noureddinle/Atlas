CREATE TYPE public.account_application_status AS ENUM (
  'draft',
  'submitted',
  'under_review',
  'approved',
  'rejected'
);

CREATE TYPE public.business_account_status AS ENUM (
  'opening',
  'active',
  'failed'
);
