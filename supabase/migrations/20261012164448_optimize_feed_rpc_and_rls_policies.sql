-- These feed RPCs only read rows already visible to the caller, so they do not
-- need SECURITY DEFINER privileges. Keep RLS active for both public and user feeds.
ALTER FUNCTION public.get_feed_for_user(integer) SECURITY INVOKER;
ALTER FUNCTION public.get_feed_for_user(uuid, integer) SECURITY INVOKER;

-- Cache auth claim helpers once per statement instead of evaluating them once
-- for every candidate row. The scalar values are independent of each row.
DO $$
DECLARE
  policy_row record;
  new_qual text;
  new_check text;
  alter_sql text;
BEGIN
  FOR policy_row IN
    SELECT schemaname, tablename, policyname, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
  LOOP
    new_qual := policy_row.qual;
    new_check := policy_row.with_check;

    IF new_qual IS NOT NULL THEN
      new_qual := regexp_replace(
        new_qual,
        'auth\.([a-z_][a-z_0-9]*)\(\)',
        '(select auth.\1())',
        'g'
      );
    END IF;
    IF new_check IS NOT NULL THEN
      new_check := regexp_replace(
        new_check,
        'auth\.([a-z_][a-z_0-9]*)\(\)',
        '(select auth.\1())',
        'g'
      );
    END IF;

    IF new_qual IS DISTINCT FROM policy_row.qual
       OR new_check IS DISTINCT FROM policy_row.with_check THEN
      alter_sql := format(
        'ALTER POLICY %I ON %I.%I',
        policy_row.policyname,
        policy_row.schemaname,
        policy_row.tablename
      );
      IF new_qual IS NOT NULL THEN
        alter_sql := alter_sql || format(' USING (%s)', new_qual);
      END IF;
      IF new_check IS NOT NULL THEN
        alter_sql := alter_sql || format(' WITH CHECK (%s)', new_check);
      END IF;
      EXECUTE alter_sql;
    END IF;
  END LOOP;
END;
$$;
