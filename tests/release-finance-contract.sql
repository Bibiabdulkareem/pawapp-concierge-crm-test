\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database()<>'paw_release_fixture' THEN RAISE EXCEPTION 'Fixture only'; END IF;
 IF to_regprocedure('public.paw_live_confirm_website_appointment(bigint,integer,uuid,uuid,uuid,timestamp with time zone)') IS NULL OR to_regprocedure('public.paw_live_save_website_bundle(uuid,bigint,integer,uuid,uuid,uuid,timestamp with time zone,jsonb,jsonb,jsonb)') IS NULL THEN RAISE EXCEPTION 'RED: website finance bundle missing';END IF;
END $$;
SELECT set_config('fixture.booking_case',(SELECT case_id::text FROM paw_web.receipts WHERE request_id='30000000-0000-4000-8000-000000000001'),false);
SELECT set_config('fixture.booking_rev',(SELECT finance_revision::text FROM public.test_cases WHERE id=current_setting('fixture.booking_case')::bigint),false),set_config('fixture.booking_appt',(now()+interval '2 days')::text,false);
SET ROLE authenticated;
SELECT set_config('fixture.uid','00000000-0000-4000-8000-000000000002',false),set_config('fixture.sid','10000000-0000-4000-8000-000000000002',false);
DO $$ DECLARE cid bigint:=current_setting('fixture.booking_case')::bigint; rev int:=current_setting('fixture.booking_rev')::int; appt timestamptz:=current_setting('fixture.booking_appt')::timestamptz; p uuid:='40000000-0000-4000-8000-000000000001'; s uuid:='40000000-0000-4000-8000-000000000003'; e uuid:='40000000-0000-4000-8000-000000000004'; q jsonb:='{"total":23,"type":"fixed","fee":5}'; pay jsonb:=jsonb_build_object('amount',10,'recipient','pawapp','date',(now() at time zone 'Asia/Kuwait')::date,'method','fixture','next_due_date',(now() at time zone 'Asia/Kuwait')::date+1); settle jsonb:=jsonb_build_object('amount',18,'date',(now() at time zone 'Asia/Kuwait')::date,'method','fixture','reference','SYNTHETIC-SETTLE'); a jsonb;b jsonb; BEGIN
 BEGIN PERFORM public.paw_live_save_website_bundle('50000000-0000-4000-8000-000000000001',cid,rev,p,s,e,appt,q,pay,settle);RAISE EXCEPTION 'Partial settlement accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Client must pay in full before settlement' THEN RAISE;END IF;END;
 BEGIN PERFORM public.paw_live_save_website_bundle('50000000-0000-4000-8000-000000000002',cid,rev,'40000000-0000-4000-8000-000000000002',s,e,appt,q,NULL,NULL);RAISE EXCEPTION 'Wrong provider accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Invalid service, provider or employee' THEN RAISE;END IF;END;
 RAISE NOTICE 'PASS invalid provider and partial settlement rejected';
 a:=public.paw_live_save_website_bundle('50000000-0000-4000-8000-000000000003',cid,rev,p,s,e,appt,q,pay,NULL);
 b:=public.paw_live_save_website_bundle('50000000-0000-4000-8000-000000000003',cid,rev,p,s,e,appt,q,pay,NULL);
 IF a->>'workflow_status'<>'provider_confirmed' OR a->>'appointment_at' IS NULL OR b->>'duplicate'<>'true' OR b->>'revision'<>a->>'revision' THEN RAISE EXCEPTION 'Booking retry contract invalid';END IF;
 BEGIN PERFORM public.paw_live_save_website_bundle('50000000-0000-4000-8000-000000000003',cid,rev,p,s,e,appt,q,pay||'{"amount":11}'::jsonb,NULL);RAISE EXCEPTION 'Request ID conflict accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Request ID already used' THEN RAISE;END IF;END;
 BEGIN PERFORM public.paw_live_save_website_bundle('50000000-0000-4000-8000-000000000004',cid,rev,p,s,e,NULL,NULL,pay,NULL);RAISE EXCEPTION 'Stale revision accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Case changed.%' THEN RAISE;END IF;END;
 RAISE NOTICE 'PASS atomic booking and partial payment, exact retry, changed request and stale revision denial';
END $$;
RESET ROLE;
DO $$ DECLARE cid bigint:=current_setting('fixture.booking_case')::bigint; c public.test_cases%rowtype;BEGIN
 SELECT * INTO c FROM public.test_cases WHERE id=cid;
 IF c.total_amount<>23 OR c.provider_amount<>18 OR c.pawapp_amount<>5 OR c.client_paid OR c.client_due_date IS NULL OR (SELECT count(*) FROM public.test_client_payments WHERE case_id=cid)<>1 OR (SELECT sum(amount) FROM public.test_client_payments WHERE case_id=cid)<>10 OR EXISTS(SELECT FROM public.test_settlements WHERE case_id=cid) OR (SELECT count(*) FROM public.test_finance_events WHERE case_id=cid)<>3 THEN RAISE EXCEPTION 'Partial amount or rollback invariant broken';END IF;
 RAISE NOTICE 'PASS 23.000 = 18.000 + 5.000; 10.000 received, 13.000 outstanding; rejected transactions rolled back';
END $$;
UPDATE public.test_cases SET workflow_status='appointment_completed' WHERE id=current_setting('fixture.booking_case')::bigint;
SELECT set_config('fixture.booking_rev',(SELECT finance_revision::text FROM public.test_cases WHERE id=current_setting('fixture.booking_case')::bigint),false);
SET ROLE authenticated;
DO $$ DECLARE cid bigint:=current_setting('fixture.booking_case')::bigint; rev int:=current_setting('fixture.booking_rev')::int;p uuid:='40000000-0000-4000-8000-000000000001';s uuid:='40000000-0000-4000-8000-000000000003';e uuid:='40000000-0000-4000-8000-000000000004';pay jsonb:=jsonb_build_object('amount',13,'recipient','pawapp','date',(now() at time zone 'Asia/Kuwait')::date,'method','fixture');settle jsonb:=jsonb_build_object('amount',18,'date',(now() at time zone 'Asia/Kuwait')::date,'method','fixture','reference','SYNTHETIC-SETTLE');a jsonb;b jsonb;BEGIN
 BEGIN PERFORM public.paw_live_save_website_bundle('50000000-0000-4000-8000-000000000005',cid,rev,p,s,e,NULL,NULL,pay,settle-'reference');RAISE EXCEPTION 'Missing settlement reference accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE '%reference%' OR SQLERRM='Missing settlement reference accepted' THEN RAISE;END IF;END;
 a:=public.paw_live_save_website_bundle('50000000-0000-4000-8000-000000000006',cid,rev,p,s,e,NULL,NULL,pay,settle);
 b:=public.paw_live_save_website_bundle('50000000-0000-4000-8000-000000000006',cid,rev,p,s,e,NULL,NULL,pay,settle);
 IF a->>'workflow_status'<>'payment_completed' OR b->>'duplicate'<>'true' THEN RAISE EXCEPTION 'Final payment/settlement status or retry incorrect';END IF;
 RAISE NOTICE 'PASS full payment, documented settlement, duplicate denial and automatic workflow';
END $$;
RESET ROLE;
DO $$ DECLARE cid bigint:=current_setting('fixture.booking_case')::bigint;c public.test_cases%rowtype;BEGIN SELECT * INTO c FROM public.test_cases WHERE id=cid;
 IF NOT c.client_paid OR c.client_due_date IS NOT NULL OR (SELECT sum(amount) FROM public.test_client_payments WHERE case_id=cid)<>23 OR (SELECT count(*) FROM public.test_client_payments WHERE case_id=cid)<>2 OR (SELECT sum(amount) FROM public.test_settlements WHERE case_id=cid)<>18 OR (SELECT count(*) FROM public.test_settlements WHERE case_id=cid)<>1 OR c.pawapp_amount<>5 THEN RAISE EXCEPTION 'Final totals broken';END IF;
 IF EXISTS(SELECT FROM public.fixture_finance_baseline b WHERE NOT EXISTS(SELECT FROM public.test_cases baseline_case WHERE to_jsonb(baseline_case)=b.row_data)) THEN RAISE EXCEPTION 'Unrelated cases changed';END IF;
 RAISE NOTICE 'PASS 23.000 paid, 18.000 settled, 5.000 share; all unrelated fixture cases unchanged';
END $$;
SET ROLE authenticated;
SELECT set_config('fixture.uid','00000000-0000-4000-8000-000000000001',false),set_config('fixture.sid','10000000-0000-4000-8000-000000000001',false);
DO $$ BEGIN BEGIN PERFORM public.paw_live_save_website_bundle(gen_random_uuid(),current_setting('fixture.booking_case')::bigint,0,NULL,NULL,NULL,NULL,NULL,NULL,NULL);RAISE EXCEPTION 'QA financial bundle allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;RAISE NOTICE 'PASS QA financial bundle denied';END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN BEGIN PERFORM public.paw_live_save_website_bundle(gen_random_uuid(),0,0,NULL,NULL,NULL,NULL,NULL,NULL,NULL);RAISE EXCEPTION 'Anonymous financial bundle allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;RAISE NOTICE 'PASS anonymous financial bundle denied';END $$;
RESET ROLE;
