-- Apply through the migration runner inside one transaction.

ALTER TABLE public.idempotency_keys
    ADD COLUMN id BIGINT GENERATED ALWAYS AS IDENTITY,
    ADD COLUMN user_id UUID
        REFERENCES public.users(id) ON DELETE CASCADE;

-- A surrogate primary key supports rows owned by either kind of principal.
ALTER TABLE public.idempotency_keys
    DROP CONSTRAINT idempotency_keys_pkey;

ALTER TABLE public.idempotency_keys
    ALTER COLUMN merchant_id DROP NOT NULL,

    ADD CONSTRAINT idempotency_keys_pkey
        PRIMARY KEY (id),

    ADD CONSTRAINT idempotency_keys_owner_check
        CHECK (num_nonnulls(merchant_id, user_id) = 1),

    ADD CONSTRAINT idempotency_keys_merchant_key
        UNIQUE (merchant_id, key),

    ADD CONSTRAINT idempotency_keys_user_key
        UNIQUE (user_id, key);

CREATE INDEX idempotency_keys_created_at_idx
    ON public.idempotency_keys (created_at);