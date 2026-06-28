
DROP POLICY IF EXISTS "Authenticated can create categories" ON public.categories;
DROP POLICY IF EXISTS "Authenticated can create tags" ON public.tags;

-- Seed some default tags
INSERT INTO public.tags (name, slug) VALUES
  ('javascript','javascript'),('react','react'),('css','css'),('typography','typography'),
  ('productivity','productivity'),('career','career'),('startup','startup'),('writing','writing')
ON CONFLICT DO NOTHING;
