CREATE TABLE public.dm_public_keys (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  public_key jsonb NOT NULL,
  key_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.dm_public_keys TO authenticated;
GRANT ALL ON public.dm_public_keys TO service_role;

ALTER TABLE public.dm_public_keys ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Signed-in users can read public keys"
  ON public.dm_public_keys FOR SELECT TO authenticated USING (true);

CREATE POLICY "Users can publish their own key"
  ON public.dm_public_keys FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can rotate their own key"
  ON public.dm_public_keys FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TRIGGER dm_public_keys_set_updated_at
  BEFORE UPDATE ON public.dm_public_keys
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

ALTER TABLE public.direct_messages
  ADD COLUMN IF NOT EXISTS e2ee boolean NOT NULL DEFAULT false;