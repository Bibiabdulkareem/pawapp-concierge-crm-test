-- REVIEW ONLY. Do not execute until exact LIVE scope, recovery and schema checks are approved.
-- Additive state binding; old unbound nonces are rejected by the new callback.
BEGIN;
ALTER TABLE public.test_snap_oauth_states
  ADD COLUMN IF NOT EXISTS admin_user_id uuid,
  ADD COLUMN IF NOT EXISTS admin_session_id uuid;
GRANT INSERT ON public.test_snap_oauth_states TO service_role;
COMMIT;
