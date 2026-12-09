BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';
CREATE TABLE public.test_case_link_attribution (
 case_id bigint PRIMARY KEY REFERENCES public.test_cases(id) ON DELETE CASCADE,
 channel text NOT NULL CHECK (channel IN ('instagram','facebook','snapchat','tiktok','youtube','google','whatsapp','website','app')),
 campaign_type text NOT NULL CHECK (campaign_type IN ('concierge','pet_id','other')),
 recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.test_case_link_attribution ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.test_case_link_attribution FROM PUBLIC,anon,authenticated,service_role;
GRANT INSERT ON public.test_case_link_attribution TO service_role;
CREATE FUNCTION public.test_create_linked_booking(p_booking jsonb,p_channel text,p_campaign text)
RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE new_id bigint;
BEGIN
 IF current_user <> 'service_role' THEN RAISE EXCEPTION 'Server-only booking intake' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_booking) IS DISTINCT FROM 'object' OR p_channel IS NULL OR p_channel NOT IN ('instagram','facebook','snapchat','tiktok','youtube','google','whatsapp','website','app') OR p_campaign IS NULL OR p_campaign NOT IN ('concierge','pet_id','other') THEN
  RAISE EXCEPTION 'Invalid tracking values' USING ERRCODE='22023';
 END IF;
 IF nullif(trim(p_booking->>'client_name'),'') IS NULL OR nullif(trim(p_booking->>'client_phone'),'') IS NULL OR nullif(trim(p_booking->>'requested_service'),'') IS NULL OR nullif(trim(p_booking->>'location'),'') IS NULL OR nullif(trim(p_booking->>'pet_type'),'') IS NULL OR nullif(trim(p_booking->>'reason'),'') IS NULL OR coalesce(p_booking->>'preferred_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Missing booking fields' USING ERRCODE='22023'; END IF;
 INSERT INTO public.test_cases(service_date,client_name,client_phone,service_name,fee_type,fee_value,total_amount,pawapp_amount,provider_amount,client_paid,client_payment_plan,notes,source,workflow_status,requested_service,location,pet_type,breed,pet_age,pet_friendly,reason,vaccinated,microchipped,has_pet_id,preferred_date,emergency,request_language,intake_received_at)
 SELECT b.preferred_date,b.client_name,b.client_phone,b.requested_service,'percent',0,0,0,0,false,'later',b.notes,'booking_form_test','new_request',b.requested_service,b.location,b.pet_type,b.breed,b.pet_age,b.pet_friendly,b.reason,b.vaccinated,b.microchipped,b.has_pet_id,b.preferred_date,coalesce(b.emergency,false),coalesce(b.request_language,'ar'),now()
 FROM jsonb_to_record(p_booking) AS b(preferred_date date,client_name text,client_phone text,requested_service text,notes text,location text,pet_type text,breed text,pet_age text,pet_friendly boolean,reason text,vaccinated boolean,microchipped boolean,has_pet_id boolean,emergency boolean,request_language text) RETURNING id INTO new_id;
 INSERT INTO public.test_case_link_attribution(case_id,channel,campaign_type) VALUES(new_id,p_channel,p_campaign);
 RETURN new_id;
END;
$fn$;
REVOKE ALL ON FUNCTION public.test_create_linked_booking(jsonb,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.test_create_linked_booking(jsonb,text,text) TO service_role;
DO $$ BEGIN
 IF has_table_privilege('anon','public.test_case_link_attribution','SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege('authenticated','public.test_case_link_attribution','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege('authenticated','public.test_create_linked_booking(jsonb,text,text)','EXECUTE') OR has_function_privilege('anon','public.test_create_linked_booking(jsonb,text,text)','EXECUTE') OR NOT has_function_privilege('service_role','public.test_create_linked_booking(jsonb,text,text)','EXECUTE') THEN RAISE EXCEPTION 'Tracking grants mismatch'; END IF;
END $$;
COMMIT;
-- Rollback before wiring: REVOKE EXECUTE ON FUNCTION public.test_create_linked_booking(jsonb,text,text) FROM service_role;
-- Preserve all evidence rows. No legacy tables or existing report functions changed.
