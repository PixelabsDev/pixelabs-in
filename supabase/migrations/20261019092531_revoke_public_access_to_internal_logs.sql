-- These tables contain server-only operational data or retained snapshots.
-- RLS with no policies already denies client rows; removing API grants adds
-- defense in depth if a policy is added or RLS is accidentally changed later.

REVOKE ALL PRIVILEGES ON TABLE
  public.edge_fn_usage,
  public.server_rate_log,
  public.transactional_send_log,
  public.drive_files,
  public.drive_upload_log
FROM PUBLIC, anon, authenticated;

-- Keep the existing service-role access needed by server routes and Edge
-- Functions. These statements make the intended access explicit.
GRANT SELECT, INSERT ON TABLE public.edge_fn_usage TO service_role;
GRANT SELECT, INSERT ON TABLE public.server_rate_log TO service_role;
GRANT SELECT, INSERT ON TABLE public.transactional_send_log TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.drive_files TO service_role;
GRANT SELECT, INSERT ON TABLE public.drive_upload_log TO service_role;

REVOKE ALL PRIVILEGES ON SEQUENCE
  public.edge_fn_usage_id_seq,
  public.server_rate_log_id_seq,
  public.transactional_send_log_id_seq,
  public.drive_upload_log_id_seq
FROM PUBLIC, anon, authenticated;

GRANT USAGE, SELECT ON SEQUENCE
  public.edge_fn_usage_id_seq,
  public.server_rate_log_id_seq,
  public.transactional_send_log_id_seq,
  public.drive_upload_log_id_seq
TO service_role;

-- These snapshots are not used by the application and should not be reachable
-- through any Data API role, including service_role.
REVOKE ALL PRIVILEGES ON TABLE
  public._backup_20260922_posts,
  public._backup_20260922_post_reactions,
  public._backup_20260922_follows,
  public._backup_20260922_notifications
FROM PUBLIC, anon, authenticated, service_role;
