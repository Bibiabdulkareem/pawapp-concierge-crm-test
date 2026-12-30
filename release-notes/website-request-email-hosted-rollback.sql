BEGIN;
SET LOCAL lock_timeout='3s';
DROP FUNCTION paw_webtest.discover_request_email();
DROP FUNCTION public.paw_test_request_email_ack(text,bigint,uuid,uuid,text);
DROP FUNCTION public.paw_test_request_email_claim(text);
DROP FUNCTION paw_webtest.email_recipient_eligible(uuid);
DROP FUNCTION paw_webtest.email_worker_authorized(text);
DROP TABLE paw_webtest.request_email_discovered,paw_webtest.request_email_activation,paw_webtest.request_email_test_target,paw_webtest.request_email_outbox,paw_webtest.request_email_exclusions;
COMMIT;
