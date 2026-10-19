-- Keep pgvector types and operators out of the exposed public schema.
-- Existing columns and function arguments keep their type OIDs when the
-- relocatable extension is moved, so stored embeddings remain intact.
ALTER EXTENSION vector SET SCHEMA extensions;

-- Keep the semantic-search RPC's operator lookup on trusted schemas.
ALTER FUNCTION public.search_posts_semantic(extensions.vector, integer, double precision)
  SET search_path = pg_catalog, public, auth, extensions, net;
