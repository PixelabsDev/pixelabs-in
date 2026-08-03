CREATE TABLE public.drive_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  drive_file_id text NOT NULL,
  owner_id uuid,
  mime text NOT NULL DEFAULT 'application/octet-stream',
  size_bytes bigint NOT NULL DEFAULT 0,
  server_encrypted boolean NOT NULL DEFAULT true,
  visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('public','private')),
  source_bucket text,
  source_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX drive_files_source_key ON public.drive_files (source_bucket, source_path) WHERE source_bucket IS NOT NULL;
CREATE INDEX drive_files_owner_idx ON public.drive_files (owner_id);

GRANT ALL ON public.drive_files TO service_role;

ALTER TABLE public.drive_files ENABLE ROW LEVEL SECURITY;

CREATE POLICY "drive_files no direct client access"
  ON public.drive_files FOR ALL TO authenticated, anon
  USING (false) WITH CHECK (false);

CREATE TRIGGER update_drive_files_updated_at
  BEFORE UPDATE ON public.drive_files
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();