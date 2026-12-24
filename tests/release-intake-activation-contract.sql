\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'paw_release_fixture' THEN RAISE EXCEPTION 'Fixture only';END IF;END $$;
SET ROLE service_role;
DO $$ DECLARE p jsonb:='{"key":"30000000-0000-4000-8000-000000000009","service":"concierge","locale":"en","answers":{"name":"Fixture requester","phone":"12345678","help":"Synthetic help"},"postConsent":false}';BEGIN
 BEGIN PERFORM public.paw_live_website_v2(p,NULL,false);RAISE EXCEPTION 'Unconfigured intake accepted';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'website intake disabled' THEN RAISE;END IF;END;
 BEGIN INSERT INTO paw_web.intake_config VALUES(true,true,30);RAISE EXCEPTION 'Service role could activate intake';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 RAISE NOTICE 'PASS unconfigured intake disabled; API role cannot activate';
END $$;
RESET ROLE;
INSERT INTO paw_web.intake_config VALUES(true,true,30);
