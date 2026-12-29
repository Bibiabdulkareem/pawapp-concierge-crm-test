-- Isolated TEST only. No transport, scheduler, historical backfill or LIVE changes.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
CREATE TABLE paw_webtest.request_email_exclusions (employee_id uuid PRIMARY KEY);
CREATE TABLE paw_webtest.request_email_outbox (
 case_id bigint NOT NULL REFERENCES paw_webtest.inbox(case_id) ON DELETE CASCADE,
 recipient_id uuid NOT NULL,
 requested_at timestamptz NOT NULL,
 queued_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','sent','failed','cancelled','uncertain')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(case_id,recipient_id)
);
ALTER TABLE paw_webtest.request_email_exclusions ENABLE ROW LEVEL SECURITY;
ALTER TABLE paw_webtest.request_email_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON paw_webtest.request_email_exclusions,paw_webtest.request_email_outbox FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION paw_webtest.enqueue_request_email() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $body$
BEGIN
 INSERT INTO paw_webtest.request_email_outbox(case_id,recipient_id,requested_at)
 SELECT DISTINCT NEW.case_id,u.id,coalesce(NEW.created,now())
 FROM public.test_employee_access a JOIN auth.users u ON u.id=a.auth_user_id
 WHERE a.is_active IS TRUE AND a.employee_id IS NOT NULL AND nullif(trim(a.email),'') IS NOT NULL
 AND lower(trim(a.email))=lower(trim(u.email)) AND u.email_confirmed_at IS NOT NULL
 AND (u.banned_until IS NULL OR u.banned_until<=now())
 AND NOT EXISTS (SELECT 1 FROM public.test_employee_access denied WHERE denied.auth_user_id=u.id AND denied.is_active IS TRUE
 AND (lower(trim(denied.role))='accountant' OR EXISTS (SELECT 1 FROM paw_webtest.request_email_exclusions x WHERE x.employee_id=denied.employee_id)))
 ON CONFLICT(case_id,recipient_id) DO NOTHING;
 RETURN NEW;
END $body$;
REVOKE ALL ON FUNCTION paw_webtest.enqueue_request_email() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER enqueue_request_email AFTER INSERT ON paw_webtest.inbox FOR EACH ROW EXECUTE FUNCTION paw_webtest.enqueue_request_email();
COMMIT;
