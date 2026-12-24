-- EMPTY initial installation rollback only. Never remove customer or published content.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $release$
BEGIN
 IF current_setting('pawapp.release_stage',true) IS DISTINCT FROM 'website-public-content-empty-rollback-v1' THEN RAISE EXCEPTION 'Explicit empty rollback stage required';END IF;
 IF to_regnamespace('paw_web') IS NULL THEN RAISE EXCEPTION 'Website schema missing';END IF;
END $release$;
LOCK TABLE paw_web.items,paw_web.audit,paw_web.metrics,paw_web.inbox IN ACCESS EXCLUSIVE MODE;
DO $release$
BEGIN
 IF EXISTS(SELECT 1 FROM paw_web.items) OR EXISTS(SELECT 1 FROM paw_web.audit) OR EXISTS(SELECT 1 FROM paw_web.metrics) OR EXISTS(SELECT 1 FROM paw_web.inbox) THEN
   RAISE EXCEPTION 'Nonempty website data: preserve records; use reviewed forward fix';
 END IF;
END $release$;
DROP FUNCTION public.paw_live_public_events(text,text);
DROP FUNCTION public.paw_live_public_clinic_directory(boolean);
DROP FUNCTION public.paw_live_public_site();
DROP FUNCTION paw_web.active(jsonb);
DROP FUNCTION paw_web.event_media_allowed(jsonb);
DROP FUNCTION paw_web.lost_public_allowed(jsonb);
DROP TABLE paw_web.inbox,paw_web.metrics,paw_web.audit,paw_web.items;
DROP SCHEMA paw_web RESTRICT;
COMMIT;
