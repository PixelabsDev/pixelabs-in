DROP POLICY IF EXISTS "Signed-in users can read public keys" ON public.dm_public_keys;

CREATE POLICY "Owner and mutual follows can read public keys"
ON public.dm_public_keys
FOR SELECT
TO authenticated
USING (
  auth.uid() = user_id
  OR public.is_mutual_follow(auth.uid(), user_id)
);