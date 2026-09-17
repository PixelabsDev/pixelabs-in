ALTER TABLE public.notes
  ADD COLUMN IF NOT EXISTS content text GENERATED ALWAYS AS (body) STORED;

COMMENT ON COLUMN public.notes.content IS 'Compatibility alias for body; generated from body to support legacy readers.';
