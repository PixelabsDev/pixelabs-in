-- Email unsubscribe table
CREATE TABLE IF NOT EXISTS public.email_unsubscribes (
  email text PRIMARY KEY,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.email_unsubscribes TO anon;
GRANT SELECT, INSERT ON public.email_unsubscribes TO authenticated;
GRANT ALL ON public.email_unsubscribes TO service_role;

ALTER TABLE public.email_unsubscribes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can check unsubscribe status" ON public.email_unsubscribes
  FOR SELECT USING (true);

CREATE POLICY "Anyone can unsubscribe" ON public.email_unsubscribes
  FOR INSERT WITH CHECK (true);

-- Email log table (for newsletter/notifications)
CREATE TABLE IF NOT EXISTS public.email_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_email text NOT NULL,
  subject text NOT NULL,
  body text,
  status text NOT NULL DEFAULT 'pending',
  error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.email_logs TO authenticated;
GRANT ALL ON public.email_logs TO service_role;

ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own email logs" ON public.email_logs
  FOR SELECT TO authenticated
  USING (recipient_email = (
    SELECT email FROM auth.users WHERE id = auth.uid()
  ));
