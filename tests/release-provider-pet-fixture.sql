\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'paw_release_fixture' THEN RAISE EXCEPTION 'Fixture only'; END IF; END $$;
-- Add inspected LIVE pet schema fields to synthetic table. No production data.
ALTER TABLE public.test_pet_registry ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),ADD COLUMN source_case_id bigint REFERENCES public.test_cases(id) ON DELETE SET NULL,ADD UNIQUE(customer_phone,pet_name),ADD UNIQUE(source_case_id);
UPDATE public.test_pet_registry SET customer_phone='00000099',verified=false WHERE customer_phone IS NULL;
ALTER TABLE public.test_pet_registry ALTER COLUMN customer_phone SET NOT NULL,ALTER COLUMN pet_name SET NOT NULL,ALTER COLUMN verified SET NOT NULL;
CREATE TABLE public.test_pet_case_links(case_id bigint PRIMARY KEY REFERENCES public.test_cases(id) ON DELETE CASCADE,pet_id uuid NOT NULL REFERENCES public.test_pet_registry(id) ON DELETE CASCADE,linked_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.test_pet_case_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.test_pet_case_links FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.test_booking_pet_link()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE p_id uuid; p_phone text; p_name text;
BEGIN
 IF NEW.source NOT IN ('booking_form','pet_information_form') OR nullif(trim(coalesce(NEW.pet_type,'')),'') IS NULL THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.test_pet_case_links WHERE case_id=NEW.id) THEN RETURN NEW; END IF;
 p_phone:=regexp_replace(coalesce(NEW.client_phone,''),'[^0-9]','','g');
 IF left(p_phone,3)='965' AND length(p_phone)=11 THEN p_phone:=right(p_phone,8);END IF;
 IF length(p_phone)<8 THEN RETURN NEW;END IF;
 p_name:=nullif(btrim(NEW.intake_details->>'pet_name'),'');
 -- One named pet, multiple operations: link to the same animal.
 IF p_name IS NOT NULL THEN
   SELECT id INTO p_id FROM public.test_pet_registry
   WHERE customer_phone=p_phone AND lower(btrim(pet_name))=lower(p_name)
   ORDER BY verified DESC,created_at ASC LIMIT 1;
 END IF;
 IF p_id IS NULL THEN
   INSERT INTO public.test_pet_registry(customer_phone,pet_name,pet_type,breed,notes,verified,source_case_id)
   VALUES(p_phone,coalesce(p_name,'بانتظار اسم الحيوان - PAW-'||lpad(NEW.id::text,4,'0')),NEW.pet_type,NEW.breed,
   'حيوان من نموذج عملاء باو أب؛ يجب تأكيد هويته والتحقق من التكرار',false,NEW.id)
   RETURNING id INTO p_id;
 END IF;
 INSERT INTO public.test_pet_case_links(case_id,pet_id) VALUES(NEW.id,p_id) ON CONFLICT (case_id) DO NOTHING;
 RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.test_booking_pet_link() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER test_booking_pet_link_trigger AFTER INSERT ON public.test_cases FOR EACH ROW EXECUTE FUNCTION public.test_booking_pet_link();
INSERT INTO public.test_pet_registry(id,customer_phone,pet_name,pet_type,verified) VALUES
('60000000-0000-4000-8000-000000000001','00000071','Fixture cat A','cat',true),
('60000000-0000-4000-8000-000000000002','00000071','Fixture cat B','cat',true),
('60000000-0000-4000-8000-000000000003','00000072','Other customer cat','cat',true),
('60000000-0000-4000-8000-000000000004','00000071','Unverified cat','cat',false);
INSERT INTO paw_web.items(id,kind,draft,visible) VALUES('vet-clinic-appointment','service','{"form":"vet-clinic-appointment","nameAr":"Fixture clinic","nameEn":"Fixture clinic"}','{"form":"vet-clinic-appointment","nameAr":"Fixture clinic","nameEn":"Fixture clinic"}');
-- Real intake function, synthetic payload and no external call.
SET ROLE service_role;
SELECT public.paw_live_website_v2('{"key":"61000000-0000-4000-8000-000000000001","service":"vet-clinic-appointment","locale":"en","answers":{"name":"Fixture owner","phone":"00000071","pet":"cat","area":"Fixture area","concern":"Fixture check","time":"Tomorrow"},"postConsent":false,"traffic":"direct"}',NULL,false);
SELECT public.paw_live_website_v2('{"key":"61000000-0000-4000-8000-000000000001","service":"vet-clinic-appointment","locale":"en","answers":{"name":"Fixture owner","phone":"00000071","pet":"cat","area":"Fixture area","concern":"Fixture check","time":"Tomorrow"},"postConsent":false,"traffic":"direct"}',NULL,true);
RESET ROLE;
-- Two historic-form cases with same named animal, separate source kept unchanged.
INSERT INTO public.test_cases(id,source,client_name,client_phone,pet_type,intake_details,workflow_status,service_date) VALUES
(920001,'booking_form','Fixture owner','+965 00000071','cat','{"pet_name":"fixture cat a"}','new_request',CURRENT_DATE),
(920002,'pet_information_form','Fixture owner','00000071','cat','{"pet_name":"Fixture Cat A"}','new_request',CURRENT_DATE);
-- Same-phone found report must never imply ownership. Synthetic only.
INSERT INTO public.test_cases(id,source,client_name,client_phone,pet_type,workflow_status,service_date) VALUES(920003,'website','Fixture reporter','00000071','cat','new_request',CURRENT_DATE);
INSERT INTO paw_web.inbox(case_id,service,src,consent) VALUES(920003,'lost-and-found','direct',false);
INSERT INTO paw_web.receipts(request_id,fingerprint,case_id) VALUES('61000000-0000-4000-8000-000000000009','fixture-report-only',920003);
