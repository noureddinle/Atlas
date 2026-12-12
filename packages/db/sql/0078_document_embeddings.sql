CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;

ALTER TABLE public.document_chunks
  ADD COLUMN embedding public.vector(1024),
  ADD COLUMN embedding_model TEXT,
  ADD CONSTRAINT document_chunks_embedding_check CHECK (
    (embedding IS NULL AND embedding_model IS NULL)
    OR (
      embedding IS NOT NULL
      AND embedding_model IS NOT NULL
      AND char_length(embedding_model) BETWEEN 1 AND 256
      AND btrim(embedding_model) = embedding_model
      AND public.vector_norm(embedding) > 0
    )
  );