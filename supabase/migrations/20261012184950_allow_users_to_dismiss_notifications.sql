-- Let signed-in users remove only notifications addressed to their own account.
CREATE POLICY "Users can delete own notifications"
ON public.notifications
FOR DELETE
TO authenticated
USING ((SELECT auth.uid()) = user_id);
