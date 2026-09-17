CREATE POLICY "Backend can manage sign-in code aliases"
  ON public.auth_otp_aliases
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
