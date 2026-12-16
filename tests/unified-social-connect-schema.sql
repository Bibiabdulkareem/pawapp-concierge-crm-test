CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE TABLE public.test_snap_oauth_states(nonce uuid PRIMARY KEY DEFAULT gen_random_uuid(),expires_at timestamptz NOT NULL);
ALTER TABLE public.test_snap_oauth_states ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;
GRANT SELECT,DELETE ON public.test_snap_oauth_states TO service_role;
\ir ../release-notes/20261216-snap-oauth-session-draft.sql
DO $$ BEGIN
 IF has_table_privilege('anon','public.test_snap_oauth_states','SELECT,INSERT,DELETE') OR has_table_privilege('authenticated','public.test_snap_oauth_states','SELECT,INSERT,DELETE') THEN RAISE EXCEPTION 'Unexpected client access'; END IF;
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.test_snap_oauth_states'::regclass) THEN RAISE EXCEPTION 'RLS disabled'; END IF;
END $$;
SET ROLE service_role;
INSERT INTO public.test_snap_oauth_states(nonce,expires_at,admin_user_id,admin_session_id) VALUES('11111111-1111-4111-8111-111111111111',now()+interval '10 minutes','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333');
DO $$ DECLARE n integer; BEGIN
 DELETE FROM public.test_snap_oauth_states WHERE nonce='11111111-1111-4111-8111-111111111111' AND expires_at>now() AND admin_user_id='22222222-2222-4222-8222-222222222222' AND admin_session_id='33333333-3333-4333-8333-333333333333'; GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'State did not match'; END IF;
 DELETE FROM public.test_snap_oauth_states WHERE nonce='11111111-1111-4111-8111-111111111111'; GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'Replay accepted'; END IF;
END $$;
RESET ROLE;
REVOKE INSERT ON public.test_snap_oauth_states FROM service_role;
ALTER TABLE public.test_snap_oauth_states DROP COLUMN admin_user_id,DROP COLUMN admin_session_id;
DO $$ BEGIN IF has_table_privilege('service_role','public.test_snap_oauth_states','INSERT') OR (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='test_snap_oauth_states')<>2 THEN RAISE EXCEPTION 'Rollback mismatch'; END IF; END $$;
SELECT 'PASS: additive OAuth schema, client denial, state replay and rollback' AS result;