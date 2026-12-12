ALTER TABLE public.document_chunks
  DROP CONSTRAINT document_chunks_embedding_check,
  DROP COLUMN embedding_model,
  DROP COLUMN embedding;