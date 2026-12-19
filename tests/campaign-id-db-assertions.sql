-- All mutations are to a disposable PostgreSQL fixture.
CREATE FUNCTION public.qa_booking() RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
 SELECT '{"client_name":"Synthetic booking","client_phone":"00000000","requested_service":"fixture","location":"fixture","pet_type":"cat","reason":"fixture","preferred_date":"2026-12-20"}'::jsonb
$$;
CREATE FUNCTION public.qa_reject_tag() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.campaign_id='force-rollback' THEN RAISE EXCEPTION 'forced tag failure' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER qa_force_rollback BEFORE INSERT ON public.test_case_ad_campaign_link FOR EACH ROW EXECUTE FUNCTION public.qa_reject_tag();

-- Real execution under both client roles must fail, not just an ACL assertion.
SET ROLE anon;
DO $$
BEGIN
 BEGIN PERFORM public.test_create_campaign_id_booking(public.qa_booking(),'instagram','concierge','metaAds','fixture-account','123');
 RAISE EXCEPTION 'anon unexpectedly executed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM count(*) FROM public.test_case_ad_campaign_link;
 RAISE EXCEPTION 'anon unexpectedly read tracking';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE authenticated;
DO $$
BEGIN
 BEGIN PERFORM public.test_create_campaign_id_booking(public.qa_booking(),'instagram','concierge','metaAds','fixture-account','123');
 RAISE EXCEPTION 'authenticated unexpectedly executed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.test_case_ad_campaign_link(case_id,platform,account_key,campaign_id) VALUES (1,'metaAds','fixture-account','123');
 RAISE EXCEPTION 'authenticated unexpectedly inserted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
\echo PASS anon and authenticated denied

-- Exercise actual server-role transaction, six sources, long string IDs.
SET ROLE service_role;
DO $$
DECLARE r record; new_id bigint;
BEGIN
 FOR r IN SELECT * FROM (VALUES ('instagram','metaAds'),('facebook','metaAds'),('snapchat','snapchat'),('tiktok','tiktok'),('google','googleAds'),('youtube','googleAds')) AS x(channel,platform)
 LOOP
  new_id:=public.test_create_campaign_id_booking(public.qa_booking(),r.channel,'concierge',r.platform,'fixture-account','12345678901234567890');
  IF new_id IS NULL OR new_id<2 THEN RAISE EXCEPTION 'missing booking id'; END IF;
 END LOOP;
 -- Existing legacy broad-campaign path still works unchanged.
 PERFORM public.test_create_linked_booking(public.qa_booking(),'instagram','pet_id');
 -- Invalid platform/channel and malformed ids must not create rows.
 BEGIN PERFORM public.test_create_campaign_id_booking(public.qa_booking(),'instagram','concierge','googleAds','fixture-account','123');
 RAISE EXCEPTION 'mismatched platform accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.test_create_campaign_id_booking(public.qa_booking(),'instagram','concierge','metaAds','fixture-account','invalid@id');
 RAISE EXCEPTION 'invalid id accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 -- Fail AFTER the original booking and broad tag were inserted.
 BEGIN PERFORM public.test_create_campaign_id_booking(public.qa_booking(),'instagram','concierge','metaAds','fixture-account','force-rollback');
 RAISE EXCEPTION 'forced failure did not fire';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
RESET ROLE;
DO $$
BEGIN
 IF (SELECT count(*) FROM public.test_cases)<>8 THEN RAISE EXCEPTION 'unexpected booking total'; END IF;
 IF (SELECT count(*) FROM public.test_case_link_attribution)<>7 THEN RAISE EXCEPTION 'unexpected legacy tag total'; END IF;
 IF (SELECT count(*) FROM public.test_case_ad_campaign_link)<>6 THEN RAISE EXCEPTION 'unexpected exact tag total'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.test_cases WHERE id=1 AND source='fixture') THEN RAISE EXCEPTION 'old case changed'; END IF;
 IF EXISTS(SELECT 1 FROM public.test_case_ad_campaign_link a JOIN public.test_case_link_attribution b USING(case_id) WHERE a.campaign_id<>'12345678901234567890' OR b.campaign_type<>'concierge') THEN RAISE EXCEPTION 'tag mismatch or precision loss'; END IF;
 IF EXISTS(SELECT 1 FROM public.test_cases c LEFT JOIN public.test_case_link_attribution b ON b.case_id=c.id WHERE c.id>1 AND b.case_id IS NULL) THEN RAISE EXCEPTION 'orphan booking'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='public.test_case_ad_campaign_link'::regclass AND relrowsecurity) THEN RAISE EXCEPTION 'RLS off'; END IF;
 IF has_function_privilege('anon','public.test_create_campaign_id_booking(jsonb,text,text,text,text,text)','EXECUTE') OR has_function_privilege('authenticated','public.test_create_campaign_id_booking(jsonb,text,text,text,text,text)','EXECUTE') THEN RAISE EXCEPTION 'unexpected grant'; END IF;
END $$;
\echo PASS six exact tags, legacy booking, precision, validation, atomic rollback, RLS and unchanged prior case
