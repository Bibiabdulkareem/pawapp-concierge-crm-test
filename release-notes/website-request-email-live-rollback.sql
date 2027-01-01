BEGIN;
SET LOCAL lock_timeout='3s';
-- Only for an unused/inactive candidate, or disposable test fixtures. In production disable first and preserve notification history.
DROP FUNCTION paw_web.discover_request_email();
DROP FUNCTION public.paw_live_request_email_ready(text);
DROP FUNCTION public.paw_live_request_email_ack(text,bigint,uuid,uuid,text);
DROP FUNCTION public.paw_live_request_email_claim(text);
DROP FUNCTION paw_web.email_recipient_eligible(uuid);
DROP FUNCTION paw_web.email_worker_authorized(text);
DROP TABLE paw_web.request_email_discovered,paw_web.request_email_activation,paw_web.request_email_outbox,paw_web.request_email_exclusions;
COMMIT;
