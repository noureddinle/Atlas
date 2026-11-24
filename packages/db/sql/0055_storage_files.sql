CREATE TABLE public.storage_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE RESTRICT,
  created_by_user_id UUID REFERENCES public.users(id) ON DELETE RESTRICT,
  purpose TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  etag TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  CONSTRAINT storage_files_scope_key UNIQUE (id, merchant_id),
  CONSTRAINT storage_files_purpose_check
    CHECK (purpose IN ('voice', 'invoice', 'document')),
  CONSTRAINT storage_files_creator_check
    CHECK (purpose = 'invoice' OR created_by_user_id IS NOT NULL),
  CONSTRAINT storage_files_object_key_check CHECK (
    octet_length(object_key) BETWEEN 1 AND 1024 AND
    object_key ~ '^[A-Za-z0-9][A-Za-z0-9._/-]*$' AND
    object_key !~ '(^|/)\.{1,2}(/|$)|//|/$'
  ),
  CONSTRAINT storage_files_filename_check CHECK (
    char_length(filename) BETWEEN 1 AND 255 AND
    filename !~ '^[[:space:]]|[[:space:]]$|[[:cntrl:]]' AND
    strpos(filename, '/') = 0 AND strpos(filename, chr(92)) = 0
  ),
  CONSTRAINT storage_files_content_type_check CHECK (
    octet_length(content_type) BETWEEN 3 AND 255 AND
    content_type ~ '^[A-Za-z0-9][A-Za-z0-9!#$%&''*+.^_`|~-]*/[A-Za-z0-9][A-Za-z0-9!#$%&''*+.^_`|~-]*(;[ -~]+)?$' AND
    content_type !~ '[[:space:]]$'
  ),
  CONSTRAINT storage_files_size_check
    CHECK (size_bytes BETWEEN 1 AND 9007199254740991),
  CONSTRAINT storage_files_status_check
    CHECK (status IN ('pending', 'ready', 'failed')),
  CONSTRAINT storage_files_etag_check CHECK (
    (status = 'ready' AND etag IS NOT NULL AND octet_length(etag) BETWEEN 1 AND 256)
    OR (status <> 'ready' AND etag IS NULL)
  ),
  CONSTRAINT storage_files_timestamps_check CHECK (updated_at >= created_at)
);

CREATE INDEX storage_files_merchant_idx
  ON public.storage_files (merchant_id, id DESC);

CREATE INDEX storage_files_creator_idx
  ON public.storage_files (merchant_id, created_by_user_id, id DESC);

CREATE FUNCTION public.storage_files_preserve_identity()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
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
$function$;

CREATE TRIGGER storage_files_preserve_identity
BEFORE UPDATE ON public.storage_files
FOR EACH ROW
EXECUTE FUNCTION public.storage_files_preserve_identity();