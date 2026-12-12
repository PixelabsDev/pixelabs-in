-- Store publish-time Cloudflare Workers AI (@cf/cloudflare/clairic-flash) metadata,
-- SEO fields, extracted technical entities, and moderation scores on posts.
-- All columns are nullable or defaulted so existing rows and queries remain valid.

ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS ai_metadata jsonb,
  ADD COLUMN IF NOT EXISTS seo_description text,
  ADD COLUMN IF NOT EXISTS seo_keywords text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS tech_entities text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS reading_minutes integer,
  ADD COLUMN IF NOT EXISTS audience_level text,
  ADD COLUMN IF NOT EXISTS ai_moderation_score double precision;

DO $$
BEGIN
  ALTER TABLE public.posts
    ADD CONSTRAINT posts_audience_level_check
    CHECK (audience_level IS NULL OR audience_level IN ('Beginner', 'Intermediate', 'Advanced'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_posts_seo_keywords_gin
  ON public.posts USING gin (seo_keywords);

CREATE INDEX IF NOT EXISTS idx_posts_tech_entities_gin
  ON public.posts USING gin (tech_entities);
