-- Release candidate 03. Manual review only; do not enable intake until the deployed Edge adapter, content and recovery are verified.
-- Existing CRM and storage tables, data, policies and triggers remain unchanged.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $release$
DECLARE t text; f record;
BEGIN
 IF current_setting('pawapp.release_stage',true) IS DISTINCT FROM 'website-intake-v1' THEN RAISE EXCEPTION 'Explicit website intake release stage required';END IF;
 IF to_regclass('paw_web.receipts') IS NOT NULL OR to_regclass('paw_web.reservations') IS NOT NULL OR to_regclass('paw_web.intake_config') IS NOT NULL OR to_regprocedure('public.paw_live_website_v2(jsonb,text,boolean)') IS NOT NULL OR to_regprocedure('public.paw_live_website_case_ids()') IS NOT NULL THEN RAISE EXCEPTION 'Website intake collision';END IF;
 FOREACH t IN ARRAY ARRAY['paw_web.items','paw_web.inbox','paw_web.alerts','public.test_cases','public.test_case_attachments','storage.objects'] LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass(t) AND relrowsecurity) THEN RAISE EXCEPTION 'Protected relation missing/RLS disabled: %',t;END IF;
 END LOOP;
 FOR f IN SELECT * FROM (VALUES ('public.test_cases','id','bigint'),('public.test_cases','source','text'),('public.test_cases','workflow_status','text'),('public.test_cases','total_amount','numeric'),('public.test_cases','request_language','text'),('public.test_cases','preferred_date','date'),('public.test_case_attachments','case_id','bigint'),('public.test_case_attachments','file_path','text'),('storage.objects','bucket_id','text'),('storage.objects','name','text')) AS p(rel,col,typ) LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass(f.rel) AND attname=f.col AND format_type(atttypid,atttypmod)=f.typ AND NOT attisdropped) THEN RAISE EXCEPTION 'Column contract differs: %.%',f.rel,f.col;END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='test-case-attachments' AND public IS FALSE) THEN RAISE EXCEPTION 'Existing private attachment bucket missing';END IF;
END $release$;
CREATE TABLE paw_web.receipts(request_id uuid PRIMARY KEY,fingerprint text NOT NULL,case_id bigint NOT NULL UNIQUE REFERENCES public.test_cases(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE paw_web.reservations(id uuid PRIMARY KEY,hash text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
-- No enabled configuration is seeded; intake stays disabled until separately approved activation.
CREATE TABLE paw_web.intake_config(singleton boolean PRIMARY KEY CHECK(singleton), enabled boolean NOT NULL DEFAULT false, daily_limit integer NOT NULL CHECK(daily_limit>0));
ALTER TABLE paw_web.intake_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON paw_web.intake_config FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX website_receipts_created_idx ON paw_web.receipts(created_at);
CREATE INDEX website_reservations_created_idx ON paw_web.reservations(created_at);
ALTER TABLE paw_web.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE paw_web.reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON paw_web.receipts,paw_web.reservations FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.paw_live_website_case_ids()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r text;
begin
  select a.role into r from public.test_employee_access a where a.auth_user_id=auth.uid() and a.is_active;
  if r is null or r not in ('admin','operations') or not coalesce(case when r='admin' then public.is_test_admin() else public.paw_test_email_stepup_status() end,false) then
    raise exception 'verified operations access required' using errcode='42501';
  end if;
  return (select coalesce(jsonb_agg(w.case_id order by w.case_id),'[]'::jsonb) from paw_web.receipts w join public.test_cases c on c.id=w.case_id);
end
$function$;

CREATE FUNCTION public.paw_live_website_v2(payload jsonb, photo text, finalize boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 a jsonb:=payload->'answers'; slug text:=payload->>'service'; lang text:=payload->>'locale';
 spec jsonb:=($config${"home-vet-visit":{"name":["Home vet visit","زيارة بيطرية منزلية"],"allowed":["pet","animal","area","breed","symptoms","vaccine","time"],"required":["pet","area","symptoms","vaccine","time"],"choices":{"pet":{"cat":["Cat","قطوة"],"dog":["Dog","كلب"],"bird":["Bird","طير"],"other":["Other","غيره"]},"vaccine":{"up":["Up to date","مكتملة"],"due":["Due","ناقص تطعيم"],"unsure":["Not sure","مو متأكد"]}},"labels":{"pet":["What kind of pet?","شنو نوع أليفك؟"],"animal":["Which species?","شنو نوع الحيوان؟"],"area":["Which area?","بأي منطقة؟"],"breed":["Breed, if known","السلالة إذا تعرفها"],"symptoms":["What have you noticed, and when did it start?","شنو لاحظت ومتى بدت الأعراض؟"],"vaccine":["Vaccinations","حالة التطعيم"],"time":["Preferred day and time","اليوم والوقت المناسب"]}},"vet-clinic-appointment":{"name":["Clinic appointment","موعد بعيادة بيطرية"],"allowed":["pet","animal","area","concern","time","clinic"],"required":["pet","area","concern","time"],"choices":{"pet":{"cat":["Cat","قطوة"],"dog":["Dog","كلب"],"bird":["Bird","طير"],"other":["Other","غيره"]}},"labels":{"pet":["What kind of pet?","شنو نوع أليفك؟"],"animal":["Which species?","شنو نوع الحيوان؟"],"area":["Which area?","بأي منطقة؟"],"concern":["Reason for your visit","سبب الزيارة"],"time":["Preferred day and time","اليوم والوقت المناسب"],"clinic":["Preferred clinic","عيادة معيّنة"]}},"veterinary-specialist":{"name":["Veterinary specialist","دكتور بيطري مختص"],"allowed":["pet","animal","concern","specialty","area","time"],"required":["pet","concern","area","time"],"choices":{"pet":{"cat":["Cat","قطوة"],"dog":["Dog","كلب"],"bird":["Bird","طير"],"other":["Other","غيره"]}},"labels":{"pet":["What kind of pet?","شنو نوع أليفك؟"],"animal":["Which species?","شنو نوع الحيوان؟"],"concern":["Reason for your visit","سبب الزيارة"],"specialty":["Specialty, if known","التخصص إذا تعرفه"],"area":["Which area?","بأي منطقة؟"],"time":["Preferred day and time","اليوم والوقت المناسب"]}},"whatsapp-vet-consultation":{"name":["WhatsApp vet consultation","استشارة بيطرية عبر الواتساب"],"allowed":["pet","animal","case"],"required":["pet","case"],"choices":{"pet":{"cat":["Cat","قطوة"],"dog":["Dog","كلب"],"bird":["Bird","طير"],"other":["Other","غيره"]}},"labels":{"pet":["What kind of pet?","شنو نوع أليفك؟"],"animal":["Which species?","شنو نوع الحيوان؟"],"case":["Describe the full case or add a voice note","اشرح الحالة أو أضف تسجيل صوتي"]}},"pet-grooming":{"name":["Grooming","العناية والحلاقة"],"allowed":["pet","animal","size","vaccine","groom","cut","where","area","time"],"required":["pet","size","vaccine","groom","where","time"],"choices":{"pet":{"cat":["Cat","قطوة"],"dog":["Dog","كلب"]},"vaccine":{"up":["Up to date","مكتملة"],"due":["Due","ناقص تطعيم"],"unsure":["Not sure","مو متأكد"]},"groom":{"basic":["Basic","أساسي"],"full":["Full groom","كامل"]},"where":{"mobile":["Mobile truck","سيارة متنقلة"],"salon":["At a salon","بالصالون"]}},"labels":{"pet":["What kind of pet?","شنو نوع أليفك؟"],"animal":["Which species?","شنو نوع الحيوان؟"],"size":["Breed and size or weight","السلالة والحجم أو الوزن"],"vaccine":["Vaccinations","حالة التطعيم"],"groom":["Grooming service","نوع العناية والحلاقة"],"cut":["Haircut or extras","قصة الشعر أو الإضافات"],"where":["Where would you like grooming?","وين تفضّل خدمة العناية والحلاقة؟"],"area":["Which area?","بأي منطقة؟"],"time":["Preferred day and time","اليوم والوقت المناسب"]}},"pet-taxi":{"name":["Pet taxi","تاكسي الحيوانات الأليفة"],"allowed":["from","to","trip","time","pet","animal","transportSize"],"required":["from","to","trip","time","pet","transportSize"],"choices":{"trip":{"one":["One way","ذهاب"],"two":["Return trip","ذهاب وردّة"]},"pet":{"cat":["Cat","قطوة"],"dog":["Dog","كلب"],"bird":["Bird","طير"],"other":["Other","غيره"]}},"labels":{"from":["Pickup area","منطقة الانطلاق"],"to":["Destination area","منطقة الوصول"],"trip":["Journey","نوع المشوار"],"time":["Preferred day and time","اليوم والوقت المناسب"],"pet":["What kind of pet?","شنو نوع أليفك؟"],"animal":["Which species?","شنو نوع الحيوان؟"],"transportSize":["Approximate size","الحجم التقريبي"]}},"dog-walking":{"name":["Dog walking","تمشية الكلاب"],"allowed":["area","walk","dogsize","handling"],"required":["area","walk","dogsize"],"choices":{},"labels":{"area":["Which area?","بأي منطقة؟"],"walk":["Dates and frequency","الأيام وعدد المرات"],"dogsize":["Dog size","حجم الكلب"],"handling":["Anything the walker should know?","شي لازم يعرفه اللي يمشي كلبك؟"]}},"pet-id":{"name":["Pet ID","الهوية الرقمية للأليف"],"allowed":["help"],"required":["help"],"choices":{},"labels":{"help":["What do you need help with in Pet ID?","شنو تحتاج مساعدة فيه بالهوية الرقمية؟"]}},"pet-boarding":{"name":["Cat & dog boarding","فندقة القطط والكلاب"],"allowed":["boarding","pet","animal","size","checkin","checkout","vaccine","medical","care"],"required":["boarding","pet","size","checkin","checkout","vaccine"],"choices":{"boarding":{"regular":["Non-medical","غير علاجية"],"medical":["Medical","علاجية"]},"pet":{"cat":["Cat","قطوة"],"dog":["Dog","كلب"]},"vaccine":{"up":["Up to date","مكتملة"],"due":["Due","ناقص تطعيم"],"unsure":["Not sure","مو متأكد"]}},"labels":{"boarding":["Boarding type","نوع الفندقة"],"pet":["What kind of pet?","شنو نوع أليفك؟"],"animal":["Which species?","شنو نوع الحيوان؟"],"size":["Breed and size or weight","السلالة والحجم أو الوزن"],"checkin":["Check-in date","تاريخ الدخول"],"checkout":["Check-out date","تاريخ الخروج"],"vaccine":["Vaccinations","حالة التطعيم"],"medical":["What care does your pet need during the stay?","شنو الرعاية العلاجية اللي يحتاجها أليفك؟"],"care":["Daily routine or care needs","الروتين اليومي أو احتياجات العناية"]}},"pet-training":{"name":["Pet training","تدريب الحيوانات الأليفة"],"allowed":["pet","animal","age","goal","training","area","time"],"required":["pet","age","goal","training","area","time"],"choices":{"pet":{"cat":["Cat","قطوة"],"dog":["Dog","كلب"],"bird":["Bird","طير"],"other":["Other","غيره"]},"training":{"home":["At home","بالبيت"],"centre":["Training centre","بالمركز"]}},"labels":{"pet":["What kind of pet?","شنو نوع أليفك؟"],"animal":["Which species?","شنو نوع الحيوان؟"],"age":["Age","العمر"],"goal":["Training goal","هدف التدريب"],"training":["Training location","مكان التدريب"],"area":["Which area?","بأي منطقة؟"],"time":["Preferred day and time","اليوم والوقت المناسب"]}},"lost-and-found":{"name":["Lost pet search & found reports","البحث عن أليف مفقود"],"allowed":["lost","pet","animal","area","landmark","seen","seenTime","tag","tagInfo","searchHours","post","contact"],"required":["lost","pet","area","landmark","seen","seenTime","tag","post","contact"],"choices":{"lost":{"lost":["Lost","مفقود"],"found":["Found","لقيته"]},"pet":{"cat":["Cat","قطوة"],"dog":["Dog","كلب"],"bird":["Bird","طير"],"other":["Other","غيره"]},"tag":{"yes":["Yes","إي"],"no":["No","لا"],"unknown":["Not sure","مو متأكد"]},"post":{"no":["No, keep it private","لا، بدون نشر"],"yes":["Yes, show me a preview","إي، أبي أشوف المعاينة"]},"contact":{"whatsapp":["Private WhatsApp","واتساب خاص"],"call":["Private call","اتصال خاص"]}},"labels":{"lost":["Is this pet lost or found?","الأليف ضاع أو لقيته؟"],"pet":["What kind of pet?","شنو نوع أليفك؟"],"animal":["Which species?","شنو نوع الحيوان؟"],"area":["Area only, without a street or house number","المنطقة بس، بدون شارع أو رقم بيت"],"landmark":["Last location or nearby landmark (private)","المكان بالتحديد أو أقرب معلم (خاص)"],"seen":["Date last seen","تاريخ آخر مرة شفته"],"seenTime":["Time last seen in Kuwait","الساعة بتوقيت الكويت"],"tag":["Was your pet wearing a tag?","كان على أليفك تاق؟"],"tagInfo":["Tag type or description (private)","نوع التاق أو وصفه (خاص)"],"searchHours":["Search duration (hours)","مدة البحث (بالساعات)"],"post":["Would you like PawApp to share a post?","تبي ننشر بوست؟"],"contact":["How should the team relay sightings?","شلون يوصل لك الفريق البلاغات؟"]}},"adoption":{"name":["Cat adoption","تبنّي قطط"],"allowed":["area","preference","household","adoptionNotes"],"required":["area","preference","household"],"choices":{"preference":{"kitten":["Kitten","قطوة صغيرة"],"adult":["Adult","قطوة بالغة"],"any":["Any age","أي عمر"]}},"labels":{"area":["Which area?","بأي منطقة؟"],"preference":["Preferred cat age","عمر القطوة اللي تفضّله"],"household":["Tell us about your home and any other pets","قول لنا عن البيت وإذا عندك حيوانات ثانية"],"adoptionNotes":["Any other preferences?","عندك تفضيلات ثانية؟"]}},"shops":{"name":["Pet shops & products","متاجر ومنتجات الحيوانات"],"allowed":["product","variant","quantity"],"required":["product","variant","quantity"],"choices":{},"labels":{"product":["Product name","اسم المنتج"],"variant":["Size or variant","الحجم أو النوع"],"quantity":["Quantity","الكمية"]}},"concierge":{"name":["Other pet requests","طلبات أخرى لأليفك"],"allowed":["help"],"required":["help"],"choices":{},"labels":{"help":["What does your pet need?","شنو يحتاج أليفك؟"]}},"pet-pharmacy":{"name":["Pet pharmacy delivery","صيدليات بيطرية وتوصيل الأدوية"],"allowed":["medicine","quantity","area"],"required":["medicine","quantity","area"],"choices":{},"labels":{"medicine":["Medicine name or upload a photo below","اسم الدواء أو ارفع صورته تحت"],"quantity":["Quantity","الكمية"],"area":["Delivery area","منطقة التوصيل"]}}}$config$::jsonb)->slug;
 idx int:=case when lang='ar' then 1 else 0 end;
 k text; v text; details text:='[PawApp Website]'; label text; preferred date;
 rid uuid:=(payload->>'key')::uuid; existing paw_web.receipts; cid bigint; max_daily integer;
 fp text:=encode(sha256(convert_to((payload::text||coalesce(photo,'')),'UTF8')),'hex');
begin

 if finalize is null then raise exception 'invalid finalize'; end if;
 if photo is not null and (photo !~ '^[0-9a-f]{64}$' or slug not in ('home-vet-visit','whatsapp-vet-consultation','lost-and-found','pet-pharmacy')) then raise exception 'invalid attachment'; end if;
 if slug='pet-pharmacy' and photo is not null then spec:=jsonb_set(spec,'{required}',(spec->'required')-'medicine'); end if;
 if slug='lost-and-found' and (a->>'lost'='lost' or a->>'post'='yes') and photo is null then raise exception 'photo required'; end if;
 if slug='lost-and-found' and a->>'lost'='lost' and coalesce(a->>'searchHours','') !~ '^[1-9][0-9]{0,3}$' then raise exception 'invalid search duration'; end if;
 if slug='lost-and-found' and a->>'post'='yes' then details:=details||chr(10)||'Publication consent recorded; review required before any public post.'; end if;
 if rid is null or spec is null or lang is null or lang not in ('ar','en') or
 jsonb_typeof(a) is distinct from 'object' or octet_length(payload::text)>12000 or
 (payload-'answers'-'key'-'service'-'locale'-'postConsent'-'traffic'-'listing')<>'{}'::jsonb or
 payload->'postConsent' is distinct from to_jsonb(coalesce(slug='lost-and-found' and a->>'post'='yes',false)) or
 coalesce(a->>'phone','') !~ '^[0-9]{8}$' or length(coalesce(trim(a->>'name'),'')) not between 1 and 60
 then raise exception 'invalid request'; end if;
 for k in select jsonb_array_elements_text(spec->'required') loop
  if nullif(trim(a->>k),'') is null then raise exception 'missing field'; end if;
 end loop;
 for k,v in select * from jsonb_each_text(a) loop
  if jsonb_typeof(a->k)<>'string' or length(v)>1200 or trim(v)='' or v ~ '[<>[:cntrl:]]' and regexp_replace(v,E'[\n\r\t]','','g') ~ '[<>[:cntrl:]]' then raise exception 'invalid value'; end if;
  if k in ('name','phone') then continue; end if;
  if not ((spec->'allowed') ? k) or ((spec->'choices') ? k and not ((spec->'choices'->k) ? v))
    or (k='quantity' and v !~ '^[1-9][0-9]{0,3}$') then raise exception 'invalid choice'; end if;
  details:=details||chr(10)||(spec->'labels'->k->>idx)||' • '||coalesce(spec->'choices'->k->v->>idx,v);
 end loop;
 if (a->>'pet'='other' and nullif(trim(a->>'animal'),'') is null)
 or (slug='home-vet-visit' and a->>'pet'='bird')
 or (a->>'where'='mobile' and a->>'area' is null)
 or (a->>'boarding'='medical' and a->>'medical' is null)
 or (slug='lost-and-found' and (
 a->>'seen' !~ '^\d{4}-\d\d-\d\d$' or a->>'seenTime' !~ '^([01]\d|2[0-3]):[0-5]\d$' or
 (a->>'seen')::date+(a->>'seenTime')::time>now() at time zone 'Asia/Kuwait'))
 then raise exception 'invalid details'; end if;
 if slug='pet-boarding' then
  preferred:=(a->>'checkin')::date;
  if a->>'checkin' !~ '^\d{4}-\d\d-\d\d$' or a->>'checkout' !~ '^\d{4}-\d\d-\d\d$' or preferred<(now() at time zone 'Asia/Kuwait')::date or (a->>'checkout')::date<=preferred then raise exception 'invalid dates'; end if;
 end if;
 perform pg_advisory_xact_lock(2026122101);
 select * into existing from paw_web.receipts where request_id=rid;
 if found then
  if existing.fingerprint<>fp then raise exception 'request conflict'; end if;
  cid:=existing.case_id;
 else
  select daily_limit into max_daily from paw_web.intake_config where singleton and enabled;
  if not found then raise exception 'website intake disabled';end if;
  if (select count(*) from paw_web.receipts where created_at>now()-interval '24 hours')>=max_daily then raise exception 'daily intake limit'; end if;

  if not exists(select 1 from paw_web.items where id=slug and kind='service' and paw_web.active(visible) and not coalesce((visible->>'paused')::boolean,false)) then raise exception 'paused'; end if;
  if payload?'traffic' and payload->>'traffic' not in ('direct','google','whatsapp','instagram','facebook','snapchat','tiktok','other') then raise exception 'source';end if;
  if payload?'listing' then
    if payload->>'listing'='partner' and slug='concierge' then details:='[Partner] '||details;
    else
      if not exists(select 1 from paw_web.items where id=payload->>'listing' and kind='service' and visible->>'form'=slug and paw_web.active(visible) and not coalesce((visible->>'paused')::boolean,false)) then raise exception 'listing';end if;
      details:=details||chr(10)||(select visible->>'nameAr' from paw_web.items where id=payload->>'listing');
    end if;
  end if;
  if not finalize then
   if not exists(select 1 from paw_web.reservations where id=rid) and (select count(*) from paw_web.reservations where created_at>now()-interval '24 hours')>=max_daily then raise exception 'quota'; end if;
   insert into paw_web.reservations(id,hash) values(rid,fp) on conflict do nothing;
  end if;
  if not exists(select 1 from paw_web.reservations where id=rid and hash=fp) then raise exception 'invalid reservation'; end if;
  if not finalize then return jsonb_build_object('reserved',true); end if;
  if photo is not null and not exists(select 1 from storage.objects where bucket_id='test-case-attachments' and name='website-live/'||rid::text||'/'||photo||'.jpg') then raise exception 'missing file'; end if;
  label:=spec->'name'->>idx;
  insert into public.test_cases(client_name,client_phone,service_name,requested_service,source,workflow_status,service_date,preferred_date,request_language,notes,reason,location,pet_type,breed,pet_age,vaccinated,pickup_location,dropoff_location)
  values (trim(a->>'name'),a->>'phone',label,label,'website','new_request',coalesce(preferred,(now() at time zone 'Asia/Kuwait')::date),preferred,lang,details,
  coalesce(a->>'symptoms',a->>'concern',a->>'help',a->>'case',a->>'goal',label),coalesce(a->>'area',a->>'from'),coalesce(a->>'animal',a->>'pet',case slug when 'adoption' then 'cat' when 'dog-walking' then 'dog' end),a->>'breed',a->>'age',case a->>'vaccine' when 'up' then true when 'due' then false end,a->>'from',a->>'to') returning id into cid;

  if photo is not null then
   insert into public.test_case_attachments(case_id,attachment_type,file_name,file_path,mime_type)
   values(cid,'other','website-'||cid||'.jpg','website-live/'||rid::text||'/'||photo||'.jpg','image/jpeg');
  end if;
  insert into paw_web.inbox(case_id,service,src,consent) values(cid,coalesce(payload->>'listing',slug),coalesce(payload->>'traffic','direct'),(payload->>'postConsent')::boolean);
  insert into paw_web.alerts(case_id,has_photo) values(cid,photo is not null);
  insert into paw_web.receipts(request_id,fingerprint,case_id) values(rid,fp,cid);
 end if;
 return jsonb_build_object('saved',true,'notified',true,'attached',photo is not null,'test',false,'reference','WEB-'||cid);
end $function$;
REVOKE ALL ON FUNCTION public.paw_live_website_v2(jsonb,text,boolean),public.paw_live_website_case_ids() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.paw_live_website_v2(jsonb,text,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.paw_live_website_case_ids() TO authenticated;
COMMIT;
