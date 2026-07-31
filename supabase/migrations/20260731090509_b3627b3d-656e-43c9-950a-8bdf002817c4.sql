-- SHORT-FORM NOTES ---------------------------------------------------------
CREATE TABLE public.notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL,
  body text NOT NULL,
  image_urls text[] NOT NULL DEFAULT '{}',
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  parent_id uuid REFERENCES public.notes(id) ON DELETE CASCADE,
  is_private boolean NOT NULL DEFAULT false,
  promoted_post_id uuid REFERENCES public.posts(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notes_created_at_idx ON public.notes (created_at DESC);
CREATE INDEX notes_author_idx ON public.notes (author_id);
CREATE INDEX notes_parent_idx ON public.notes (parent_id);
CREATE INDEX notes_category_idx ON public.notes (category_id);

GRANT SELECT ON public.notes TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notes TO authenticated;
GRANT ALL ON public.notes TO service_role;

ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public notes are readable by anyone"
  ON public.notes FOR SELECT TO anon, authenticated
  USING (is_private = false OR author_id = auth.uid());

CREATE POLICY "Users can create their own notes"
  ON public.notes FOR INSERT TO authenticated
  WITH CHECK (author_id = auth.uid() AND NOT public.is_user_banned(auth.uid()));

CREATE POLICY "Users can update their own notes"
  ON public.notes FOR UPDATE TO authenticated
  USING (author_id = auth.uid())
  WITH CHECK (author_id = auth.uid());

CREATE POLICY "Users can delete their own notes"
  ON public.notes FOR DELETE TO authenticated
  USING (author_id = auth.uid());

CREATE POLICY "Admins can delete any note"
  ON public.notes FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER notes_set_updated_at
  BEFORE UPDATE ON public.notes
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- NOTE LIKES ----------------------------------------------------------------
CREATE TABLE public.note_likes (
  note_id uuid NOT NULL REFERENCES public.notes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (note_id, user_id)
);
GRANT SELECT ON public.note_likes TO anon;
GRANT SELECT, INSERT, DELETE ON public.note_likes TO authenticated;
GRANT ALL ON public.note_likes TO service_role;
ALTER TABLE public.note_likes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Note likes are readable by anyone"
  ON public.note_likes FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Users can like notes"
  ON public.note_likes FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND NOT public.is_user_banned(auth.uid()));
CREATE POLICY "Users can unlike notes"
  ON public.note_likes FOR DELETE TO authenticated USING (user_id = auth.uid());

-- BOOKMARKS -----------------------------------------------------------------
CREATE TABLE public.bookmarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  note_id uuid REFERENCES public.notes(id) ON DELETE CASCADE,
  post_id uuid REFERENCES public.posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bookmarks_one_target CHECK (num_nonnulls(note_id, post_id) = 1)
);
CREATE UNIQUE INDEX bookmarks_user_note_idx ON public.bookmarks (user_id, note_id) WHERE note_id IS NOT NULL;
CREATE UNIQUE INDEX bookmarks_user_post_idx ON public.bookmarks (user_id, post_id) WHERE post_id IS NOT NULL;

GRANT SELECT, INSERT, DELETE ON public.bookmarks TO authenticated;
GRANT ALL ON public.bookmarks TO service_role;
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read their own bookmarks"
  ON public.bookmarks FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Users can create their own bookmarks"
  ON public.bookmarks FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users can delete their own bookmarks"
  ON public.bookmarks FOR DELETE TO authenticated USING (user_id = auth.uid());

-- REPOSTS -------------------------------------------------------------------
CREATE TABLE public.reposts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  note_id uuid REFERENCES public.notes(id) ON DELETE CASCADE,
  post_id uuid REFERENCES public.posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reposts_one_target CHECK (num_nonnulls(note_id, post_id) = 1)
);
CREATE UNIQUE INDEX reposts_user_note_idx ON public.reposts (user_id, note_id) WHERE note_id IS NOT NULL;
CREATE UNIQUE INDEX reposts_user_post_idx ON public.reposts (user_id, post_id) WHERE post_id IS NOT NULL;

GRANT SELECT ON public.reposts TO anon;
GRANT SELECT, INSERT, DELETE ON public.reposts TO authenticated;
GRANT ALL ON public.reposts TO service_role;
ALTER TABLE public.reposts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Reposts are readable by anyone"
  ON public.reposts FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Users can repost"
  ON public.reposts FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND NOT public.is_user_banned(auth.uid()));
CREATE POLICY "Users can undo their repost"
  ON public.reposts FOR DELETE TO authenticated USING (user_id = auth.uid());

-- FOLLOWS -------------------------------------------------------------------
CREATE TABLE public.follows (
  follower_id uuid NOT NULL,
  following_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, following_id),
  CONSTRAINT follows_no_self CHECK (follower_id <> following_id)
);
CREATE INDEX follows_following_idx ON public.follows (following_id);

GRANT SELECT ON public.follows TO anon;
GRANT SELECT, INSERT, DELETE ON public.follows TO authenticated;
GRANT ALL ON public.follows TO service_role;
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Follows are readable by anyone"
  ON public.follows FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Users can follow others"
  ON public.follows FOR INSERT TO authenticated
  WITH CHECK (follower_id = auth.uid() AND NOT public.is_user_banned(auth.uid()));
CREATE POLICY "Users can unfollow"
  ON public.follows FOR DELETE TO authenticated USING (follower_id = auth.uid());