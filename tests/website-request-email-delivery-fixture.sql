-- Runs after the isolated queue fixture; never connects to hosted databases.
CREATE SCHEMA vault;
CREATE TABLE vault.decrypted_secrets(name text PRIMARY KEY,decrypted_secret text);
INSERT INTO vault.decrypted_secrets VALUES('pawapp_notify_test_worker','fixture-only-worker-token-not-a-real-secret');
\if :{?delivery}
\ir ../release-notes/website-request-email-delivery-test.sql
INSERT INTO paw_webtest.request_email_test_target(recipient_id) VALUES(md5('1')::uuid);
\endif
DO $test$ BEGIN
 IF to_regprocedure('public.paw_test_request_email_claim(text)') IS NULL THEN RAISE EXCEPTION 'RED: delivery claim missing'; END IF;
 IF has_function_privilege('anon','public.paw_test_request_email_claim(text)','EXECUTE') OR has_function_privilege('authenticated','public.paw_test_request_email_claim(text)','EXECUTE') THEN RAISE EXCEPTION 'unprivileged claim'; END IF;
 IF has_function_privilege('authenticated','public.paw_test_request_email_ack(text,bigint,uuid,uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'unprivileged ack'; END IF;
END $test$;
DO $test$
DECLARE t text:='fixture-only-worker-token-not-a-real-secret'; j jsonb; k jsonb; lease uuid; cid bigint; uid uuid;
BEGIN
 BEGIN PERFORM public.paw_test_request_email_claim('wrong'); RAISE EXCEPTION 'wrong token accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 j:=public.paw_test_request_email_claim(t);
 IF j IS NULL OR j->>'recipient_id'<>md5('1')::uuid::text OR j->>'case_id'<>'101' THEN RAISE EXCEPTION 'wrong claim'; END IF;
 lease:=(j->>'lease')::uuid; cid:=(j->>'case_id')::bigint; uid:=(j->>'recipient_id')::uuid;
 IF public.paw_test_request_email_claim(t) IS NOT NULL THEN RAISE EXCEPTION 'double claim'; END IF;
 IF public.paw_test_request_email_ack(t,cid,uid,gen_random_uuid(),'accepted') THEN RAISE EXCEPTION 'wrong lease accepted'; END IF;
 IF NOT public.paw_test_request_email_ack(t,cid,uid,lease,'retry') THEN RAISE EXCEPTION 'retry ack failed'; END IF;
 IF public.paw_test_request_email_claim(t) IS NOT NULL THEN RAISE EXCEPTION 'no retry backoff'; END IF;
 UPDATE paw_webtest.request_email_outbox SET next_attempt_at=now()-interval '1 second' WHERE case_id=cid AND recipient_id=uid;
 k:=public.paw_test_request_email_claim(t);
 IF k IS NULL OR k->>'lease'=lease::text THEN RAISE EXCEPTION 'retry lease invalid'; END IF;
 IF NOT public.paw_test_request_email_ack(t,cid,uid,(k->>'lease')::uuid,'accepted') THEN RAISE EXCEPTION 'accept ack failed'; END IF;
 IF public.paw_test_request_email_ack(t,cid,uid,(k->>'lease')::uuid,'accepted') THEN RAISE EXCEPTION 'duplicate ack'; END IF;
 IF (SELECT count(*) FROM paw_webtest.request_email_outbox WHERE status='sent')<>1 OR (SELECT count(*) FROM paw_webtest.request_email_outbox WHERE status='cancelled')<>2 THEN RAISE EXCEPTION 'test target isolation failed'; END IF;
 INSERT INTO paw_webtest.inbox VALUES(104,'test',now());
 j:=public.paw_test_request_email_claim(t);
 IF j IS NULL OR j->>'case_id'<>'104' OR j->>'recipient_id'<>uid::text THEN RAISE EXCEPTION 'expected leased case 104'; END IF;
 UPDATE paw_webtest.request_email_outbox SET lease_until=now()-interval '1 second' WHERE case_id=104 AND recipient_id=uid;
 j:=public.paw_test_request_email_claim(t);
 IF j IS NOT NULL THEN RAISE EXCEPTION 'expired send retried unsafely'; END IF;
 IF (SELECT status FROM paw_webtest.request_email_outbox WHERE case_id=104 AND recipient_id=uid) IS DISTINCT FROM 'uncertain' THEN RAISE EXCEPTION 'expired send state not uncertain'; END IF;
 INSERT INTO paw_webtest.inbox VALUES(105,'test',now());
 UPDATE public.test_employee_access SET is_active=false WHERE auth_user_id=uid;
 IF public.paw_test_request_email_claim(t) IS NOT NULL THEN RAISE EXCEPTION 'inactive account received claim'; END IF;
 IF EXISTS(SELECT 1 FROM paw_webtest.request_email_outbox WHERE case_id=105 AND status<>'cancelled') THEN RAISE EXCEPTION 'cancel failed'; END IF;
END $test$;
\echo PASS claim, token, permissions, isolation, retry backoff, stale leases, duplicate acknowledgement and disabled-recipient cancellation
