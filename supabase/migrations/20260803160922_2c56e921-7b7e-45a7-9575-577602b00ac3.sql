ALTER TABLE public.direct_messages
  ADD COLUMN IF NOT EXISTS attachment_path text,
  ADD COLUMN IF NOT EXISTS attachment_iv text,
  ADD COLUMN IF NOT EXISTS attachment_name text,
  ADD COLUMN IF NOT EXISTS attachment_kind text,
  ADD COLUMN IF NOT EXISTS attachment_mime text,
  ADD COLUMN IF NOT EXISTS attachment_size bigint;

ALTER TABLE public.direct_messages
  DROP CONSTRAINT IF EXISTS direct_messages_attachment_kind_check;

ALTER TABLE public.direct_messages
  ADD CONSTRAINT direct_messages_attachment_kind_check
  CHECK (attachment_kind IS NULL OR attachment_kind IN ('image', 'video', 'audio', 'pdf', 'file'));