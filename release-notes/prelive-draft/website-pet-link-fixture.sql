-- OFFLINE FIXTURE ONLY; does not change deployed pet registry or triggers.
BEGIN;
DO $$ BEGIN IF current_database()<>'paw_release_fixture' THEN RAISE EXCEPTION 'Offline fixture only'; END IF; END $$;
CREATE FUNCTION public.paw_live_link_website_pet(p_case_id bigint,p_pet_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE c public.test_cases%rowtype; pet public.test_pet_registry%rowtype; linked uuid; customer text; pet_phone text; service_slug text;
BEGIN
 PERFORM public.test_finance_role(true);
 IF p_case_id IS NULL OR p_pet_id IS NULL THEN RAISE EXCEPTION 'Case and confirmed pet required'; END IF;
 SELECT t.* INTO c FROM public.test_cases t JOIN paw_web.receipts w ON w.case_id=t.id WHERE t.id=p_case_id AND t.source='website' FOR UPDATE OF t;
 IF NOT FOUND THEN RAISE EXCEPTION 'Eligible website booking required' USING errcode='42501';END IF;
 SELECT i.service INTO service_slug FROM paw_web.inbox i WHERE i.case_id=c.id;
 -- Only explicitly identified owned-pet service requests. Never infer ownership from reports,
 -- adoption, generic requests, commerce or unclassified custom listings.
 IF service_slug IS NULL OR service_slug NOT IN ('home-vet-visit','vet-clinic-appointment','veterinary-specialist','whatsapp-vet-consultation','pet-grooming','pet-taxi','dog-walking','pet-boarding','pet-training')
 OR nullif(btrim(c.pet_type),'') IS NULL THEN RAISE EXCEPTION 'Eligible owned-pet service required' USING errcode='42501';END IF;
 SELECT * INTO pet FROM public.test_pet_registry WHERE id=p_pet_id FOR SHARE;
 IF NOT FOUND OR pet.verified IS DISTINCT FROM true THEN RAISE EXCEPTION 'Confirmed animal required' USING errcode='42501';END IF;
 customer:=regexp_replace(coalesce(c.client_phone,''),'[^0-9]','','g');
 pet_phone:=regexp_replace(coalesce(pet.customer_phone,''),'[^0-9]','','g');
 IF left(customer,3)='965' AND length(customer)=11 THEN customer:=right(customer,8);END IF;
 IF left(pet_phone,3)='965' AND length(pet_phone)=11 THEN pet_phone:=right(pet_phone,8);END IF;
 IF customer !~ '^[0-9]{8}$' OR pet_phone IS DISTINCT FROM customer THEN RAISE EXCEPTION 'Pet owner must be verified' USING errcode='42501';END IF;
 -- A staff member must select the animal explicitly, even with a single possible match.
 -- No new registry rows, edits, merge or automatic relinking.
 SELECT pet_id INTO linked FROM public.test_pet_case_links WHERE case_id=c.id;
 IF FOUND THEN
   IF linked IS DISTINCT FROM p_pet_id THEN RAISE EXCEPTION 'Existing pet association requires review';END IF;
   RETURN jsonb_build_object('case_id',c.id,'pet_id',linked,'duplicate',true);
 END IF;
 INSERT INTO public.test_pet_case_links(case_id,pet_id) VALUES(c.id,p_pet_id) ON CONFLICT(case_id) DO NOTHING;
 SELECT pet_id INTO linked FROM public.test_pet_case_links WHERE case_id=c.id;
 IF linked IS DISTINCT FROM p_pet_id THEN RAISE EXCEPTION 'Existing pet association requires review';END IF;
 RETURN jsonb_build_object('case_id',c.id,'pet_id',linked,'duplicate',false);
END $function$;
REVOKE ALL ON FUNCTION public.paw_live_link_website_pet(bigint,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.paw_live_link_website_pet(bigint,uuid) TO authenticated;
COMMIT;
