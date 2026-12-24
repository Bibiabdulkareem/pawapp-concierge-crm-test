\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'paw_release_fixture' THEN RAISE EXCEPTION 'Fixture only'; END IF; END $$;
SELECT set_config('fixture.direct_case',(SELECT case_id::text FROM paw_web.receipts WHERE request_id='61000000-0000-4000-8000-000000000001'),false);
SELECT set_config('fixture.direct_revision',(SELECT finance_revision::text FROM public.test_cases WHERE id=current_setting('fixture.direct_case')::bigint),false);
SET ROLE authenticated;
SELECT set_config('fixture.uid','00000000-0000-4000-8000-000000000002',false),set_config('fixture.sid','10000000-0000-4000-8000-000000000002',false);
DO $$ DECLARE cid bigint:=current_setting('fixture.direct_case')::bigint; rev int:=current_setting('fixture.direct_revision')::int;p uuid:='40000000-0000-4000-8000-000000000001';s uuid:='40000000-0000-4000-8000-000000000003';e uuid:='40000000-0000-4000-8000-000000000004';appt timestamptz:=now()+interval '2 days';pay jsonb:=jsonb_build_object('amount',23,'recipient','provider','date',(now() at time zone 'Asia/Kuwait')::date,'method','fixture');a jsonb;b jsonb;BEGIN
 a:=public.paw_live_save_website_bundle('62000000-0000-4000-8000-000000000001',cid,rev,p,s,e,appt,'{"total":23,"type":"fixed","fee":5}',pay,NULL);
 b:=public.paw_live_save_website_bundle('62000000-0000-4000-8000-000000000001',cid,rev,p,s,e,appt,'{"total":23,"type":"fixed","fee":5}',pay,NULL);
 IF b->>'duplicate'<>'true' THEN RAISE EXCEPTION 'Direct receipt retry failed';END IF;
 BEGIN PERFORM public.paw_live_save_website_bundle(gen_random_uuid(),cid,(a->>'revision')::int,p,s,e,NULL,NULL,pay||'{"recipient":"pawapp","amount":1}',NULL);RAISE EXCEPTION 'Wrong route accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Cannot change a paid transaction recipient%' THEN RAISE;END IF;END;
 RAISE NOTICE 'PASS direct provider client receipt and conflicting recipient denial';
END $$;
RESET ROLE;
UPDATE public.test_cases SET workflow_status='appointment_completed' WHERE id=current_setting('fixture.direct_case')::bigint;
DO $$ BEGIN
 BEGIN UPDATE public.test_cases SET workflow_status='closed' WHERE id=current_setting('fixture.direct_case')::bigint;RAISE EXCEPTION 'Premature close accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Complete service and all payments%' THEN RAISE;END IF;END;
 BEGIN UPDATE public.test_cases SET workflow_status='cancelled' WHERE id=current_setting('fixture.direct_case')::bigint;RAISE EXCEPTION 'Paid cancellation accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'Cannot cancel a booking%' THEN RAISE;END IF;END;
 RAISE NOTICE 'PASS premature close and paid cancellation blocked';
END $$;
SELECT set_config('fixture.direct_revision',(SELECT finance_revision::text FROM public.test_cases WHERE id=current_setting('fixture.direct_case')::bigint),false);
SET ROLE authenticated;
DO $$ DECLARE cid bigint:=current_setting('fixture.direct_case')::bigint;rev int:=current_setting('fixture.direct_revision')::int;p uuid:='40000000-0000-4000-8000-000000000001';s uuid:='40000000-0000-4000-8000-000000000003';e uuid:='40000000-0000-4000-8000-000000000004';settle jsonb:=jsonb_build_object('amount',2,'date',(now() at time zone 'Asia/Kuwait')::date,'method','fixture','reference','FIXTURE-COMMISSION-1');a jsonb;b jsonb;BEGIN
 BEGIN PERFORM public.paw_live_save_website_bundle(gen_random_uuid(),cid,rev,p,s,e,NULL,NULL,NULL,settle||'{"amount":6}');RAISE EXCEPTION 'Commission overpayment accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Invalid amount or already settled' THEN RAISE;END IF;END;
 a:=public.paw_live_save_website_bundle('62000000-0000-4000-8000-000000000002',cid,rev,p,s,e,NULL,NULL,NULL,settle);
 IF a->>'workflow_status'<>'appointment_completed' THEN RAISE EXCEPTION 'Partial commission prematurely completed';END IF;
 b:=public.paw_live_save_website_bundle('62000000-0000-4000-8000-000000000003',cid,(a->>'revision')::int,p,s,e,NULL,NULL,NULL,settle||'{"amount":3,"reference":"FIXTURE-COMMISSION-2"}');
 IF b->>'workflow_status'<>'payment_completed' THEN RAISE EXCEPTION 'Commission completion missing';END IF;
 RAISE NOTICE 'PASS direct-provider partial and full commission, overpayment denial';
END $$;
RESET ROLE;
UPDATE public.test_cases SET workflow_status='closed' WHERE id=current_setting('fixture.direct_case')::bigint;
DO $$ DECLARE cid bigint:=current_setting('fixture.direct_case')::bigint;BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.test_cases WHERE id=cid AND client_paid AND client_paid_to='provider' AND total_amount=23 AND provider_amount=18 AND pawapp_amount=5 AND pawapp_received_from_provider=5 AND workflow_status='closed') OR (SELECT coalesce(sum(amount),0) FROM public.test_client_payments WHERE case_id=cid)<>23 OR (SELECT count(*) FROM public.test_client_payments WHERE case_id=cid)<>1 OR EXISTS(SELECT FROM public.test_settlements WHERE case_id=cid) THEN RAISE EXCEPTION 'Direct-provider route totals broken';END IF;
 RAISE NOTICE 'PASS 23.000 paid to provider, 5.000 commission received, no duplicate provider payout, closed';
 IF (SELECT count(*) FROM public.test_pet_case_links WHERE case_id IN (920001,920002) AND pet_id='60000000-0000-4000-8000-000000000001')<>2 THEN RAISE EXCEPTION 'Legacy named pet matching regression';END IF;
 IF EXISTS(SELECT FROM public.test_pet_case_links WHERE case_id=cid) THEN RAISE EXCEPTION 'Unnamed public request auto-linked';END IF;
 RAISE NOTICE 'PASS legacy named pet matching preserved, unnamed website request not guessed';
 IF to_regprocedure('public.paw_live_link_website_pet(bigint,uuid)') IS NULL THEN RAISE EXCEPTION 'RED: verified website pet linking missing';END IF;
END $$;
SELECT set_config('fixture.report_case','920003',false);
SET ROLE authenticated;
DO $$ DECLARE cid bigint:=current_setting('fixture.direct_case')::bigint;BEGIN
 BEGIN PERFORM public.paw_live_link_website_pet(cid,'60000000-0000-4000-8000-000000000003');RAISE EXCEPTION 'Wrong owner accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.paw_live_link_website_pet(cid,'60000000-0000-4000-8000-000000000004');RAISE EXCEPTION 'Unverified animal accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.paw_live_link_website_pet(920001,'60000000-0000-4000-8000-000000000001');RAISE EXCEPTION 'Legacy form modified';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.paw_live_link_website_pet(current_setting('fixture.report_case')::bigint,'60000000-0000-4000-8000-000000000001');RAISE EXCEPTION 'Found report accepted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 PERFORM public.paw_live_link_website_pet(cid,'60000000-0000-4000-8000-000000000001');
 PERFORM public.paw_live_link_website_pet(cid,'60000000-0000-4000-8000-000000000001');
 BEGIN PERFORM public.paw_live_link_website_pet(cid,'60000000-0000-4000-8000-000000000002');RAISE EXCEPTION 'Existing link overwritten';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Existing pet association requires review' THEN RAISE;END IF;END;
 RAISE NOTICE 'PASS explicitly selected verified pet only; owner check and no silent relink';
END $$;
SELECT set_config('fixture.uid','00000000-0000-4000-8000-000000000001',false),set_config('fixture.sid','10000000-0000-4000-8000-000000000001',false);
DO $$ BEGIN BEGIN PERFORM public.paw_live_link_website_pet(current_setting('fixture.direct_case')::bigint,'60000000-0000-4000-8000-000000000001');RAISE EXCEPTION 'QA link permitted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;RAISE NOTICE 'PASS restricted QA cannot link pets';END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN BEGIN PERFORM public.paw_live_link_website_pet(0,'60000000-0000-4000-8000-000000000001');RAISE EXCEPTION 'Anonymous link permitted';EXCEPTION WHEN insufficient_privilege THEN NULL;END;RAISE NOTICE 'PASS anonymous cannot link pets';END $$;
RESET ROLE;
DO $$ BEGIN IF (SELECT count(*) FROM public.test_pet_case_links WHERE case_id=current_setting('fixture.direct_case')::bigint AND pet_id='60000000-0000-4000-8000-000000000001')<>1 OR (SELECT count(*) FROM public.test_pet_registry WHERE customer_phone='00000071')<>3 THEN RAISE EXCEPTION 'Pet duplication or reassignment';END IF;RAISE NOTICE 'PASS exact one association, no new or duplicate pet records';END $$;
