CREATE TABLE public.document_indexes (
  merchant_id UUID NOT NULL,
  file_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  page_count SMALLINT,
  failure_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT statement_timestamp(),

  PRIMARY KEY (merchant_id, file_id),
  CONSTRAINT document_indexes_file_fk
    FOREIGN KEY (file_id, merchant_id)
    REFERENCES public.storage_files (id, merchant_id)
    ON DELETE CASCADE,
  CONSTRAINT document_indexes_state_check CHECK (
    (status = 'queued' AND page_count IS NULL AND failure_code IS NULL)
    OR (status = 'ready' AND page_count IS NOT NULL
        AND page_count BETWEEN 1 AND 30 AND failure_code IS NULL)
    OR (status = 'failed' AND page_count IS NULL AND failure_code IS NOT NULL)
  ),
  CONSTRAINT document_indexes_failure_code_check CHECK (
    failure_code IS NULL OR failure_code IN ('unsupported_pdf', 'retry_exhausted')
  ),
  CONSTRAINT document_indexes_timestamps_check CHECK (
    isfinite(created_at) AND isfinite(updated_at) AND updated_at >= created_at
  )
);

CREATE TABLE public.document_chunks (
  merchant_id UUID NOT NULL,
  file_id UUID NOT NULL,
  page_number SMALLINT NOT NULL,
  start_offset INTEGER NOT NULL,
  end_offset INTEGER NOT NULL,
  content TEXT NOT NULL,
  search_vector TSVECTOR GENERATED ALWAYS AS (
    to_tsvector('pg_catalog.simple'::regconfig, content)
  ) STORED,

  PRIMARY KEY (merchant_id, file_id, page_number, start_offset),
  CONSTRAINT document_chunks_index_fk
    FOREIGN KEY (merchant_id, file_id)
    REFERENCES public.document_indexes (merchant_id, file_id)
    ON DELETE CASCADE,
  CONSTRAINT document_chunks_page_check CHECK (page_number BETWEEN 1 AND 30),
  CONSTRAINT document_chunks_content_check CHECK (char_length(content) BETWEEN 1 AND 1200),
  CONSTRAINT document_chunks_offsets_check CHECK (
    start_offset >= 0 AND end_offset::bigint = start_offset::bigint + char_length(content)
  )
);

CREATE INDEX document_chunks_search_idx
  ON public.document_chunks USING GIN (search_vector);