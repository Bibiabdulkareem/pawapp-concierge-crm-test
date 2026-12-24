\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'paw_release_fixture' THEN RAISE EXCEPTION 'Fixture only';END IF;END $$;
SET ROLE authenticated;
SELECT set_config('fixture.uid','00000000-0000-4000-8000-000000000002',false),set_config('fixture.sid','10000000-0000-4000-8000-000000000002',false);
DO $$ BEGIN
 BEGIN PERFORM public.create_test_data_backup('denied');RAISE EXCEPTION 'RED: operations can create protected backup';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.create_test_extended_backup('denied');RAISE EXCEPTION 'RED: operations can create extended backup';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
DO $$ DECLARE i text;BEGIN
 FOREACH i IN ARRAY ARRAY['001','011','012','013'] LOOP
 PERFORM set_config('fixture.uid','00000000-0000-4000-8000-000000000'||i,false);
 PERFORM set_config('fixture.sid','10000000-0000-4000-8000-000000000'||i,false);
 BEGIN PERFORM public.create_test_data_backup('denied');RAISE EXCEPTION 'Unauthorized staff backup';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.create_test_extended_backup('denied');RAISE EXCEPTION 'Unauthorized staff extended backup';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.test_finance_backup();RAISE EXCEPTION 'Unauthorized finance backup';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 END LOOP;
 RAISE NOTICE 'PASS backup direct RPC denies operations, QA, marketing, accounting and read-only';
END $$;
RESET ROLE;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM public.test_data_backups) THEN RAISE EXCEPTION 'Denied backup created data';END IF;END $$;
SET ROLE anon;
DO $$ BEGIN BEGIN PERFORM public.create_test_data_backup('denied');RAISE EXCEPTION 'Anonymous backup';EXCEPTION WHEN insufficient_privilege THEN NULL;END;END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('fixture.uid','00000000-0000-4000-8000-000000000031',false),set_config('fixture.sid','10000000-0000-4000-8000-000000000031',false);
DO $$ DECLARE d jsonb;BEGIN
 IF NOT public.is_test_admin() THEN RAISE EXCEPTION 'Synthetic admin MFA not valid';END IF;
 PERFORM public.create_test_data_backup('fixture-admin');
 PERFORM public.create_test_extended_backup('fixture-admin-extended');
 d:=public.test_finance_backup();
 IF d->'data'->'test_finance_events' IS NULL OR d->>'version'<>'3' THEN RAISE EXCEPTION 'Existing backup interface changed';END IF;
 IF EXISTS(SELECT 1 FROM public.test_data_backups) THEN RAISE EXCEPTION 'Raw backup table visible';END IF;
 RAISE NOTICE 'PASS verified admin direct and existing finance backup interface; raw table remains private';
END $$;
RESET ROLE;
UPDATE auth.sessions SET not_after=now()-interval '1 minute' WHERE id='10000000-0000-4000-8000-000000000031';
SET ROLE authenticated;
DO $$ BEGIN
 BEGIN PERFORM public.create_test_data_backup('denied-expired');RAISE EXCEPTION 'Expired admin allowed';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 RAISE NOTICE 'PASS expired administrator denied';
END $$;
RESET ROLE;
SET ROLE service_role;
SELECT public.create_test_data_backup('fixture-service');
SELECT public.create_test_extended_backup('fixture-service-extended');
RESET ROLE;
SELECT public.create_test_data_backup('fixture-postgres');
DO $$ BEGIN
 IF (SELECT count(*) FROM public.test_data_backups)<>6 THEN RAISE EXCEPTION 'Expected exactly six authorized backups';END IF;
 IF EXISTS(SELECT 1 FROM public.test_data_backups WHERE label LIKE 'denied%') THEN RAISE EXCEPTION 'Denied request persisted';END IF;
 RAISE NOTICE 'PASS authorized service/owner and exact backup record count';
END $$;
