\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'paw_release_fixture' THEN RAISE EXCEPTION 'Fixture only'; END IF;
 IF to_regprocedure('public.paw_live_website_v2(jsonb,text,boolean)') IS NULL OR to_regprocedure('public.paw_live_website_case_ids()') IS NULL THEN RAISE EXCEPTION 'RED: website intake/receipt contract missing';END IF;
END $$;
SET ROLE service_role;
DO $$ DECLARE p jsonb:='{"key":"30000000-0000-4000-8000-000000000001","service":"concierge","locale":"en","answers":{"name":"Fixture requester","phone":"12345678","help":"Synthetic help"},"postConsent":false,"traffic":"direct"}'; a jsonb;b jsonb; BEGIN
 BEGIN PERFORM public.paw_live_website_v2(p,NULL,true);RAISE EXCEPTION 'Unreserved request accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'invalid reservation' THEN RAISE;END IF;END;
 a:=public.paw_live_website_v2(p,NULL,false);
 IF a->>'reserved'<>'true' THEN RAISE EXCEPTION 'Reservation missing';END IF;
 a:=public.paw_live_website_v2(p,NULL,true);b:=public.paw_live_website_v2(p,NULL,true);
 IF a IS DISTINCT FROM b OR a->>'saved'<>'true' OR a->>'notified'<>'true' OR a->>'attached'<>'false' OR a->>'test'<>'false' OR a->>'reference' !~ '^WEB-[0-9]+$' THEN RAISE EXCEPTION 'Stable production receipt missing';END IF;
 BEGIN PERFORM public.paw_live_website_v2(jsonb_set(p,'{answers,help}','"Different request"'),NULL,true);RAISE EXCEPTION 'Changed idempotent request accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'request conflict' THEN RAISE;END IF;END;
 BEGIN PERFORM public.paw_live_website_v2(jsonb_set(jsonb_set(p,'{key}','"30000000-0000-4000-8000-000000000003"'),'{answers,phone}','"123"'),NULL,false);RAISE EXCEPTION 'Invalid phone accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'invalid request' THEN RAISE;END IF;END;
 BEGIN PERFORM public.paw_live_website_v2(jsonb_set(jsonb_set(p,'{key}','"30000000-0000-4000-8000-000000000004"'),'{service}','"pet-id"'),NULL,false);RAISE EXCEPTION 'Paused service accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'paused' THEN RAISE;END IF;END;
 RAISE NOTICE 'PASS reserve/finalize, stable receipt, conflict and invalid or paused request denial';
END $$;
DO $$ DECLARE p jsonb:=jsonb_build_object('key','30000000-0000-4000-8000-000000000002','service','lost-and-found','locale','en','postConsent',true,'traffic','instagram','answers',jsonb_build_object('name','Fixture requester','phone','12345678','lost','lost','pet','cat','area','Fixture area','landmark','PRIVATE_FIXTURE_LANDMARK','seen',((now() at time zone 'Asia/Kuwait')::date-1)::text,'seenTime','09:00','tag','no','searchHours','12','post','yes','contact','call'));a jsonb;BEGIN
 BEGIN PERFORM public.paw_live_website_v2(p,NULL,false);RAISE EXCEPTION 'Required attachment omitted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'photo required' THEN RAISE;END IF;END;
 PERFORM public.paw_live_website_v2(p,repeat('a',64),false);
 a:=public.paw_live_website_v2(p,repeat('a',64),true);
 IF a->>'attached'<>'true' OR a->>'saved'<>'true' THEN RAISE EXCEPTION 'Attachment receipt missing';END IF;
 PERFORM public.paw_live_website_v2(p,repeat('a',64),true);
 p:=jsonb_set(p,'{key}','"30000000-0000-4000-8000-000000000005"');
 PERFORM public.paw_live_website_v2(p,repeat('b',64),false);
 BEGIN PERFORM public.paw_live_website_v2(p,repeat('b',64),true);RAISE EXCEPTION 'Missing storage object accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'missing file' THEN RAISE;END IF;END;
 RAISE NOTICE 'PASS lost-pet attachment required, storage existence and idempotent attachment';
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM paw_web.receipts)<>2 OR (SELECT count(*) FROM public.test_cases WHERE source='website')<>2 OR (SELECT count(*) FROM public.test_case_attachments)<>1 THEN RAISE EXCEPTION 'Duplicate case/receipt/attachment';END IF;
 IF (SELECT count(*) FROM paw_web.alerts)<>2 OR (SELECT count(*) FROM paw_web.inbox WHERE src IN ('direct','instagram'))<>2 THEN RAISE EXCEPTION 'Missing internal alerts or attribution';END IF;
 IF EXISTS(SELECT FROM public.test_cases WHERE source='website' AND (client_name LIKE '[WEB TEST]%' OR total_amount<>0 OR client_paid OR workflow_status<>'new_request')) THEN RAISE EXCEPTION 'Wrong source, test label or financial state';END IF;
 IF EXISTS(SELECT FROM public.fixture_intake_baseline b WHERE NOT EXISTS(SELECT FROM public.test_cases c WHERE to_jsonb(c)=b.row_data)) THEN RAISE EXCEPTION 'Existing cases changed';END IF;
 IF public.paw_live_public_site()::text LIKE '%PRIVATE_FIXTURE_LANDMARK%' THEN RAISE EXCEPTION 'Private intake data exposed';END IF;
 RAISE NOTICE 'PASS exactly two new cases and alerts, private photo, zero financial changes, baseline untouched';
END $$;
SET ROLE anon;
DO $$ BEGIN BEGIN PERFORM public.paw_live_website_v2('{}',NULL,false);RAISE EXCEPTION 'Anonymous direct intake allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;BEGIN PERFORM * FROM paw_web.receipts;RAISE EXCEPTION 'Private receipts exposed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;RAISE NOTICE 'PASS anonymous direct intake and receipt denied';END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('fixture.uid','00000000-0000-4000-8000-000000000002',false),set_config('fixture.sid','10000000-0000-4000-8000-000000000002',false);
DO $$ BEGIN IF jsonb_array_length(public.paw_live_website_case_ids())<>2 THEN RAISE EXCEPTION 'Operations request IDs missing';END IF;BEGIN PERFORM public.paw_live_website_v2('{}',NULL,false);RAISE EXCEPTION 'Employee direct intake allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;RAISE NOTICE 'PASS verified operations website IDs, no intake privilege';END $$;
SELECT set_config('fixture.uid','00000000-0000-4000-8000-000000000011',false),set_config('fixture.sid','10000000-0000-4000-8000-000000000011',false);
DO $$ BEGIN BEGIN PERFORM public.paw_live_website_case_ids();RAISE EXCEPTION 'Marketing private IDs allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;RAISE NOTICE 'PASS marketing denied private receipt IDs';END $$;
RESET ROLE;

-- Test-only small limit; no production activation or policy inferred.
UPDATE paw_web.intake_config SET daily_limit=2 WHERE singleton;
SET ROLE service_role;
DO $$ DECLARE p jsonb:='{"key":"30000000-0000-4000-8000-000000000009","service":"concierge","locale":"en","answers":{"name":"Fixture requester","phone":"12345678","help":"Synthetic help"},"postConsent":false}';BEGIN
 BEGIN PERFORM public.paw_live_website_v2(p,NULL,false);RAISE EXCEPTION 'Configured quota not enforced';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'daily intake limit' THEN RAISE;END IF;END;
 RAISE NOTICE 'PASS configurable intake limit enforced';
END $$;
RESET ROLE;
UPDATE paw_web.intake_config SET daily_limit=30 WHERE singleton;
