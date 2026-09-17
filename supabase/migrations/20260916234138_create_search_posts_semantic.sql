-- Semantic (meaning-based) search over published posts using pgvector.
-- Query embeddings come from the search-embed edge function (bge-m3, 1024 dims).
create or replace function public.search_posts_semantic(
  p_query_embedding vector(1024),
  p_limit integer default 10,
  p_min_similarity double precision default 0.5
)
returns table (
  id uuid,
  slug text,
  title text,
  excerpt text,
  content text,
  cover_image_url text,
  published_at timestamptz,
  created_at timestamptz,
  author_id uuid,
  is_private boolean,
  category_name text,
  category_slug text,
  similarity double precision
)
language sql stable
as $$
  select
    p.id, p.slug, p.title, p.excerpt, p.content, p.cover_image_url,
    p.published_at, p.created_at, p.author_id, p.is_private,
    c.name, c.slug,
    1.0 - (p.embedding <=> p_query_embedding) as similarity
  from public.posts p
  left join public.categories c on c.id = p.category_id
  where p.published = true
    and p.is_private = false
    and p.embedding is not null
    and 1.0 - (p.embedding <=> p_query_embedding) >= p_min_similarity
  order by p.embedding <=> p_query_embedding
  limit least(coalesce(nullif(p_limit, 0), 10), 20);
$$;
