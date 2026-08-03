CREATE TABLE public.drive_upload_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  size_bytes bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX drive_upload_log_created_at_idx ON public.drive_upload_log (created_at DESC);

GRANT ALL ON public.drive_upload_log TO service_role;

ALTER TABLE public.drive_upload_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "drive_upload_log no direct client access"
  ON public.drive_upload_log FOR ALL TO authenticated, anon
  USING (false) WITH CHECK (false);
