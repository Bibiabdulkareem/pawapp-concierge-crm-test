-- Synthetic database only. After the existing intake fixture, seed one paid linked case.
UPDATE public.test_cases SET total_amount=10,pawapp_amount=2,provider_amount=8,client_paid=true,client_paid_to='pawapp',workflow_status='closed' WHERE id=(SELECT min(case_id) FROM public.test_case_ad_campaign_link);
INSERT INTO public.test_client_payments SELECT min(case_id),'main',10 FROM public.test_case_ad_campaign_link;
SET ROLE authenticated;
SELECT set_config('qa.actor','00000000-0000-4000-8000-000000000001',false);
DO $$DECLARE r jsonb; BEGIN
 r:=public.test_campaign_id_outcomes_qa('2026-12-20','2026-12-20');
 IF jsonb_array_length(r)<>4 OR (SELECT sum((x->>'bookings')::int) FROM jsonb_array_elements(r) x)<>6 OR (SELECT sum((x->>'collectedFils')::int) FROM jsonb_array_elements(r) x)<>2000 OR (SELECT sum((x->>'paidBookings')::int) FROM jsonb_array_elements(r) x)<>1 THEN RAISE EXCEPTION 'aggregate mismatch: %',r; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(r) x WHERE x ? 'phone' OR x ? 'client_name' OR x ? 'client_phone') THEN RAISE EXCEPTION 'raw data exposed'; END IF;
 IF public.test_campaign_id_outcomes_qa('2025-01-01','2025-01-02')<>'[]'::jsonb THEN RAISE EXCEPTION 'date mismatch'; END IF;
END $$;
SELECT set_config('qa.actor','00000000-0000-4000-8000-000000000002',false);
DO $$ BEGIN
 IF jsonb_array_length(public.test_campaign_id_outcomes_qa(NULL,NULL))<>4 THEN RAISE EXCEPTION 'second authorized role failed'; END IF;
END $$;
SELECT set_config('qa.actor','00000000-0000-4000-8000-000000000003',false);
DO $$ BEGIN
 BEGIN PERFORM public.test_campaign_id_outcomes_qa(NULL,NULL);RAISE EXCEPTION 'unauthorized actor permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('qa.actor','',false);
DO $$ BEGIN
 BEGIN PERFORM public.test_campaign_id_outcomes_qa(NULL,NULL);RAISE EXCEPTION 'missing session permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.test_campaign_id_outcomes_qa(NULL,NULL);RAISE EXCEPTION 'anonymous permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
\echo PASS aggregate outcomes, KWD precision, date filter, distinct customers, access denials
