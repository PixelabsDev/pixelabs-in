CREATE OR REPLACE FUNCTION public.delete_email_batch(queue_name TEXT, message_ids BIGINT[])
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM pgmq.delete(queue_name, message_ids);
  RETURN TRUE;
EXCEPTION WHEN undefined_table THEN
  RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_email_batch(TEXT, BIGINT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_email_batch(TEXT, BIGINT[]) TO service_role;
