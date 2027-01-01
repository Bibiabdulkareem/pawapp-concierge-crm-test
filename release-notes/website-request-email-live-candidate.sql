-- LIVE candidate: isolated additive notification tables; disabled by default; no intake changes.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
CREATE TABLE paw_web.request_email_exclusions (employee_id uuid PRIMARY KEY);
CREATE TABLE paw_web.request_email_outbox (
 case_id bigint NOT NULL,
 recipient_id uuid NOT NULL,
 requested_at timestamptz NOT NULL,
 queued_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','sent','failed','cancelled','uncertain')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(case_id,recipient_id)
);
ALTER TABLE paw_web.request_email_exclusions ENABLE ROW LEVEL SECURITY;
ALTER TABLE paw_web.request_email_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON paw_web.request_email_exclusions,paw_web.request_email_outbox FROM PUBLIC,anon,authenticated,service_role;

SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
ALTER TABLE paw_web.request_email_outbox ADD COLUMN lease uuid, ADD COLUMN lease_until timestamptz;
CREATE INDEX request_email_pending_idx ON paw_web.request_email_outbox(next_attempt_at,case_id,recipient_id) WHERE status='pending';
CREATE FUNCTION paw_web.email_worker_authorized(t text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $body$
 SELECT coalesce(length(t) BETWEEN 32 AND 128 AND EXISTS(
 SELECT 1 FROM vault.decrypted_secrets s WHERE s.name='pawapp_notify_live_worker' AND length(s.decrypted_secret) BETWEEN 32 AND 128 AND s.decrypted_secret=t),false)
$body$;
REVOKE ALL ON FUNCTION paw_web.email_worker_authorized(text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION paw_web.email_recipient_eligible(uid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $body$
 SELECT EXISTS(SELECT 1 FROM public.test_employee_access a JOIN auth.users u ON u.id=a.auth_user_id
 WHERE u.id=uid AND a.is_active IS TRUE AND a.employee_id IS NOT NULL AND nullif(trim(a.email),'') IS NOT NULL AND lower(trim(a.email))=lower(trim(u.email))
 AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
 AND NOT EXISTS(SELECT 1 FROM public.test_employee_access denied WHERE denied.auth_user_id=u.id AND denied.is_active IS TRUE
 AND (lower(trim(denied.role))='accountant' OR EXISTS(SELECT 1 FROM paw_web.request_email_exclusions x WHERE x.employee_id=denied.employee_id))))
$body$;
REVOKE ALL ON FUNCTION paw_web.email_recipient_eligible(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.paw_live_request_email_claim(t text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $body$
DECLARE job paw_web.request_email_outbox%ROWTYPE; recipient text;
BEGIN
 IF NOT paw_web.email_worker_authorized(t) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM paw_web.request_email_activation WHERE singleton AND enabled) THEN RETURN NULL; END IF;
 UPDATE paw_web.request_email_outbox SET status='uncertain',lease=NULL,lease_until=NULL WHERE status='processing' AND lease_until<=now();
 UPDATE paw_web.request_email_outbox SET status='cancelled' WHERE status='pending' AND NOT paw_web.email_recipient_eligible(recipient_id);
 UPDATE paw_web.request_email_outbox SET status='failed' WHERE status='pending' AND attempts>=5;
 SELECT * INTO job FROM paw_web.request_email_outbox
 WHERE status='pending' AND attempts<5 AND next_attempt_at<=now() AND paw_web.email_recipient_eligible(recipient_id)
 ORDER BY next_attempt_at,case_id,recipient_id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE paw_web.request_email_outbox SET status='processing',attempts=attempts+1,lease=gen_random_uuid(),lease_until=now()+interval '2 minutes'
 WHERE case_id=job.case_id AND recipient_id=job.recipient_id RETURNING * INTO job;
 SELECT u.email INTO recipient FROM auth.users u WHERE u.id=job.recipient_id AND paw_web.email_recipient_eligible(u.id);
 IF recipient IS NULL THEN
  UPDATE paw_web.request_email_outbox SET status='cancelled',lease=NULL,lease_until=NULL WHERE case_id=job.case_id AND recipient_id=job.recipient_id;
  RETURN NULL;
 END IF;
 RETURN jsonb_build_object('case_id',job.case_id::text,'recipient_id',job.recipient_id,'recipient_email',recipient,'lease',job.lease,'requested_at',job.requested_at);
END $body$;
CREATE FUNCTION public.paw_live_request_email_ack(t text,cid bigint,uid uuid,lid uuid,outcome text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $body$
BEGIN
 IF NOT paw_web.email_worker_authorized(t) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF outcome IS NULL OR outcome NOT IN('accepted','retry','failed','uncertain','cancelled') THEN RAISE EXCEPTION 'invalid outcome'; END IF;
 UPDATE paw_web.request_email_outbox SET
 status=CASE WHEN outcome='accepted' THEN 'sent' WHEN outcome='retry' AND attempts<5 THEN 'pending' WHEN outcome='retry' THEN 'failed' ELSE outcome END,
 next_attempt_at=CASE WHEN outcome='retry' THEN now()+make_interval(secs=>60*power(2,least(attempts,4))::integer) ELSE next_attempt_at END,
 lease=NULL,lease_until=NULL
 WHERE case_id=cid AND recipient_id=uid AND lease=lid AND status='processing' AND lease_until>now();
 RETURN FOUND;
END $body$;
REVOKE ALL ON FUNCTION public.paw_live_request_email_claim(text),public.paw_live_request_email_ack(text,bigint,uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.paw_live_request_email_claim(text),public.paw_live_request_email_ack(text,bigint,uuid,uuid,text) TO service_role;

CREATE TABLE paw_web.request_email_activation(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),enabled boolean NOT NULL DEFAULT false,starts_at timestamptz NOT NULL DEFAULT clock_timestamp());
INSERT INTO paw_web.request_email_activation(singleton) VALUES(true);
CREATE TABLE paw_web.request_email_discovered(case_id bigint PRIMARY KEY,discovered_at timestamptz NOT NULL DEFAULT clock_timestamp());
ALTER TABLE paw_web.request_email_activation ENABLE ROW LEVEL SECURITY;
ALTER TABLE paw_web.request_email_discovered ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON paw_web.request_email_activation,paw_web.request_email_discovered FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION paw_web.discover_request_email() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $body$
DECLARE inserted integer;
BEGIN
 WITH fresh AS (
  SELECT i.case_id,i.created FROM paw_web.inbox i CROSS JOIN paw_web.request_email_activation a
  WHERE a.enabled AND a.singleton AND i.created>=a.starts_at AND NOT EXISTS(SELECT 1 FROM paw_web.request_email_discovered d WHERE d.case_id=i.case_id)
  ORDER BY i.created,i.case_id LIMIT 100
 ), marked AS (
  INSERT INTO paw_web.request_email_discovered(case_id) SELECT case_id FROM fresh
  ON CONFLICT(case_id) DO NOTHING RETURNING case_id
 )
 INSERT INTO paw_web.request_email_outbox(case_id,recipient_id,requested_at)
 SELECT m.case_id,u.id,f.created FROM marked m JOIN fresh f USING(case_id)
 CROSS JOIN auth.users u WHERE paw_web.email_recipient_eligible(u.id)
 ON CONFLICT(case_id,recipient_id) DO NOTHING;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 RETURN inserted;
END $body$;
REVOKE ALL ON FUNCTION paw_web.discover_request_email() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.paw_live_request_email_ready(t text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $body$
 SELECT paw_web.email_worker_authorized(t)
$body$;
REVOKE ALL ON FUNCTION public.paw_live_request_email_ready(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.paw_live_request_email_ready(text) TO service_role;
DO $config$
BEGIN
 IF (SELECT count(DISTINCT a.employee_id) FROM public.test_employee_access a JOIN public.test_employees e ON e.id=a.employee_id WHERE a.is_active AND e.name ~* '(حوراء|حورا|hawra|houra)')<>1 THEN RAISE EXCEPTION 'employee exclusion ambiguous'; END IF;
 INSERT INTO paw_web.request_email_exclusions(employee_id)
 SELECT DISTINCT a.employee_id FROM public.test_employee_access a JOIN public.test_employees e ON e.id=a.employee_id WHERE a.is_active AND e.name ~* '(حوراء|حورا|hawra|houra)';
 IF (SELECT count(*) FROM auth.users u WHERE paw_web.email_recipient_eligible(u.id))<>4 THEN RAISE EXCEPTION 'expected four eligible accounts'; END IF;
END $config$;

COMMIT;
