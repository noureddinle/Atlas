CREATE TABLE public.invoice_number_counters (
  merchant_id UUID NOT NULL
    REFERENCES public.merchants(id) ON DELETE RESTRICT,
  mode public.env_mode NOT NULL,
  last_value BIGINT NOT NULL DEFAULT 0,

  PRIMARY KEY (merchant_id, mode),

  CONSTRAINT invoice_number_counters_value CHECK (
    last_value >= 0
  )
);

CREATE TRIGGER invoice_number_counters_no_delete
BEFORE DELETE ON public.invoice_number_counters
FOR EACH ROW EXECUTE FUNCTION public.billing_reject_mutation();

COMMENT ON TABLE public.invoice_number_counters IS
  'Automatic invoice numbering per merchant and mode. Allocate within the invoice transaction.';