CREATE TABLE public.poll_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
  label text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.poll_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_id uuid NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
  option_id uuid NOT NULL REFERENCES public.poll_options(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (note_id, user_id)
);

CREATE INDEX poll_options_note_idx ON public.poll_options (note_id);
CREATE INDEX poll_votes_note_idx ON public.poll_votes (note_id);

GRANT SELECT ON public.poll_options TO anon;
GRANT SELECT, INSERT, DELETE ON public.poll_options TO authenticated;
GRANT ALL ON public.poll_options TO service_role;

GRANT SELECT ON public.poll_votes TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.poll_votes TO authenticated;
GRANT ALL ON public.poll_votes TO service_role;

ALTER TABLE public.poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_votes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Poll options are viewable by everyone"
  ON public.poll_options FOR SELECT USING (true);

CREATE POLICY "Authors can add options to their own note"
  ON public.poll_options FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.notes n WHERE n.id = note_id AND n.author_id = auth.uid()));

CREATE POLICY "Authors can delete their own options"
  ON public.poll_options FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.notes n WHERE n.id = note_id AND n.author_id = auth.uid()));

CREATE POLICY "Poll votes are viewable by everyone"
  ON public.poll_votes FOR SELECT USING (true);

CREATE POLICY "Users can cast their own vote"
  ON public.poll_votes FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND NOT public.is_user_banned(auth.uid()));

CREATE POLICY "Users can change their own vote"
  ON public.poll_votes FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can remove their own vote"
  ON public.poll_votes FOR DELETE TO authenticated
  USING (auth.uid() = user_id);
