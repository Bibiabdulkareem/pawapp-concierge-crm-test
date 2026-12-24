-- RELEASE CANDIDATE 01. Manual review and verified recovery required before LIVE.
-- No seed rows, production data import, credentials, or changes to existing case rows.
-- Operator must verify the exact project externally. The session setting is an accidental-run guard, not authorization.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $release$
BEGIN
 IF current_setting('pawapp.release_stage',true) IS DISTINCT FROM 'website-public-content-v1' THEN
   RAISE EXCEPTION 'Explicit release stage required';
 END IF;
 IF current_setting('server_version_num')::int < 170000 THEN RAISE EXCEPTION 'Unsupported database version';END IF;
 IF to_regnamespace('paw_web') IS NOT NULL OR to_regprocedure('public.paw_live_public_site()') IS NOT NULL OR to_regprocedure('public.paw_live_public_clinic_directory(boolean)') IS NOT NULL OR to_regprocedure('public.paw_live_public_events(text,text)') IS NOT NULL THEN
   RAISE EXCEPTION 'Existing website objects: reconcile before migration';
 END IF;
 IF (SELECT count(*) FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role'))<>3 THEN RAISE EXCEPTION 'Required API roles missing';END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass('public.test_cases') AND relrowsecurity)
 OR NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.test_cases') AND attname='id' AND atttypid='bigint'::regtype AND NOT attisdropped)
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.test_cases') AND contype='p' AND pg_get_constraintdef(oid)='PRIMARY KEY (id)') THEN
   RAISE EXCEPTION 'Existing CRM case contract differs';
 END IF;
END $release$;
CREATE SCHEMA paw_web;
REVOKE ALL ON SCHEMA paw_web FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE paw_web.items(id text PRIMARY KEY,kind text NOT NULL,draft jsonb NOT NULL,visible jsonb,rev integer NOT NULL DEFAULT 1,updated timestamptz NOT NULL DEFAULT now());
CREATE TABLE paw_web.audit(at timestamptz NOT NULL DEFAULT now(),actor uuid,action text,id text,rev integer);
CREATE TABLE paw_web.metrics(day date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Kuwait')::date),path text NOT NULL,src text NOT NULL,n bigint DEFAULT 1,PRIMARY KEY(day,path,src));
CREATE TABLE paw_web.inbox(case_id bigint PRIMARY KEY REFERENCES public.test_cases(id) ON DELETE CASCADE,service text,src text,consent boolean,created timestamptz DEFAULT now(),email text);
ALTER TABLE paw_web.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE paw_web.audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE paw_web.metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE paw_web.inbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA paw_web FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION paw_web.active(d jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
select d is not null and coalesce(nullif(d->>'start','')::timestamptz,'-infinity')<=now() and coalesce(nullif(d->>'end','')::timestamptz,'infinity')>now()
$function$;

CREATE FUNCTION paw_web.event_media_allowed(d jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
DECLARE entry jsonb; s text; raw bytea;
BEGIN
 IF jsonb_typeof(d) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
 IF d?'icon' AND (jsonb_typeof(d->'icon') IS DISTINCT FROM 'string' OR NOT (d->>'icon'=ANY(ARRAY['PawPrint','HeartHandshake','CalendarDays','Dog','Cat','Heart','Sparkles','Camera','ShoppingBag','BookOpen']))) THEN RETURN false; END IF;
 IF NOT(d?'gallery') THEN RETURN true; END IF;
 IF jsonb_typeof(d->'gallery') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 IF jsonb_array_length(d->'gallery')>8 THEN RETURN false; END IF;
 FOR entry IN SELECT value FROM jsonb_array_elements(d->'gallery') LOOP
  IF jsonb_typeof(entry) IS DISTINCT FROM 'string' THEN RETURN false; END IF;
  s:=entry#>>'{}';
  IF length(s)>80000 OR s !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+={0,2}$' THEN RETURN false; END IF;
  BEGIN
   raw:=decode(substring(s from 24),'base64');
   IF octet_length(raw)<16 OR substring(raw from 1 for 3)<>decode('ffd8ff','hex') OR substring(raw from octet_length(raw)-1 for 2)<>decode('ffd9','hex') THEN RETURN false; END IF;
  EXCEPTION WHEN OTHERS THEN RETURN false;
  END;
 END LOOP;
 RETURN true;
END $function$;

CREATE FUNCTION paw_web.lost_public_allowed(d jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 SELECT coalesce(jsonb_typeof(d)='object'
 AND (d - ARRAY['nameAr','nameEn','storyAr','storyEn','photo','rank','start','end','case']::text[])='{}'::jsonb
 AND jsonb_typeof(d->'case')='string' AND coalesce(d->>'case','') ~ '^[0-9]+$'
 AND jsonb_typeof(d->'nameAr')='string' AND btrim(d->>'nameAr')<>''
 AND jsonb_typeof(d->'nameEn')='string' AND btrim(d->>'nameEn')<>''
 AND (NOT(d?'storyAr') OR jsonb_typeof(d->'storyAr')='string')
 AND (NOT(d?'storyEn') OR jsonb_typeof(d->'storyEn')='string')
 AND (coalesce(d->>'photo','')='' OR (jsonb_typeof(d->'photo')='string' AND length(d->>'photo')<=690000 AND d->>'photo' ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/=]+$'))
 AND translate(concat_ws(' ',d->>'nameAr',d->>'nameEn',d->>'storyAr',d->>'storyEn'),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789') !~* '([0-9][[:space:]().+-]*){8,}|@|https?://|www[.]|(^|[^[:alnum:]_])(paw|web-test|case)[-[:space:]]*[0-9]+|(طلب|حالة|بلاغ)[[:space:]]*(رقم[[:space:]]*)?[#:]?[[:space:]]*[0-9]{3,}',false);
$function$;

CREATE FUNCTION public.paw_live_public_site()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT coalesce(jsonb_agg(
 coalesce((SELECT jsonb_object_agg(e.key,e.value) FROM jsonb_each(x.visible) e
 WHERE e.key=ANY(CASE x.kind
 WHEN 'service' THEN ARRAY['nameAr','nameEn','storyAr','storyEn','form','paused','price','photo','rank']
 WHEN 'clinic' THEN ARRAY['nameAr','nameEn','areaAr','areaEn','addressAr','addressEn','hoursAr','hoursEn','phone','map','pets','photo','emergency','featured','book','rank']
 WHEN 'event' THEN ARRAY['nameAr','nameEn','storyAr','storyEn','date','venueAr','venueEn','past','photo','gallery','icon','url','rank']
 WHEN 'banner' THEN ARRAY['nameAr','nameEn','photo','mobile','url','rank']
 WHEN 'home' THEN ARRAY['nameAr','nameEn','storyAr','storyEn','photo','rank']
 WHEN 'guide' THEN ARRAY['nameAr','nameEn','storyAr','storyEn','photo','url','rank']
 WHEN 'pet' THEN ARRAY['nameAr','nameEn','storyAr','storyEn','photo','price','url','rank']
 WHEN 'partner' THEN ARRAY['nameAr','nameEn','storyAr','storyEn','photo','url','rank']
 WHEN 'lost' THEN ARRAY['nameAr','nameEn','storyAr','storyEn','photo','rank']
 WHEN 'settings' THEN ARRAY['nameAr','nameEn','phone','whatsapp','apple','google','instagram','tiktok','rank']
 ELSE ARRAY[]::text[] END)
 AND (e.key NOT IN ('gallery','icon') OR (x.kind='event' AND paw_web.event_media_allowed(x.visible)))
 AND (x.kind<>'settings' OR CASE e.key
 WHEN 'phone' THEN e.value#>>'{}'='41117003'
 WHEN 'whatsapp' THEN e.value#>>'{}'='41117003'
 WHEN 'apple' THEN e.value#>>'{}' ~ '^https://apps[.]apple[.]com/([a-z]{2}/)?app/([a-zA-Z0-9-]+/)?id6474899820/?$'
 WHEN 'google' THEN e.value#>>'{}' ~ '^https://play[.]google[.]com/store/apps/details[?]id=com[.]paw[.]customer(&hl=[a-z]{2}(-[A-Za-z]{2})?)?(&gl=[A-Za-z]{2})?$'
 WHEN 'instagram' THEN e.value#>>'{}' ~ '^https://(www[.])?instagram[.]com/pawapp_/?$'
 WHEN 'tiktok' THEN e.value#>>'{}' ~ '^https://(www[.])?tiktok[.]com/@pawappkw/?$'
 ELSE true END)),'{}'::jsonb)
 ||jsonb_build_object('id',x.id,'kind',x.kind,'published',true)
 ORDER BY coalesce((x.visible->>'rank')::int,100),x.id),'[]'::jsonb)
 FROM paw_web.items x
 WHERE paw_web.active(x.visible)
 AND x.kind IN ('service','clinic','event','banner','home','guide','pet','partner','lost','settings')
 AND (x.kind<>'settings' OR x.id='settings')
 AND (x.kind<>'lost' OR (paw_web.lost_public_allowed(x.visible) AND EXISTS(
 SELECT 1 FROM paw_web.inbox q WHERE q.consent IS TRUE AND q.service='lost-and-found' AND q.case_id::text=x.visible->>'case')));
$function$;

CREATE FUNCTION public.paw_live_public_clinic_directory(p_photos boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT coalesce(jsonb_agg(CASE WHEN p_photos IS TRUE
   THEN jsonb_build_object('id',x->>'id','photo',x->>'photo')
   WHEN x->>'kind'='clinic' THEN x-'photo'
   ELSE x END ORDER BY ord),'[]'::jsonb)
 FROM jsonb_array_elements(public.paw_live_public_site()) WITH ORDINALITY AS a(x,ord)
 WHERE (p_photos IS TRUE AND x->>'kind'='clinic' AND jsonb_typeof(x->'photo')='string' AND coalesce(x->>'photo','')<>'')
 OR (p_photos IS FALSE AND x->>'kind' IN ('clinic','service','settings','banner'));
$function$;

CREATE FUNCTION public.paw_live_public_events(p_mode text, p_event_id text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT coalesce(jsonb_agg(CASE
 WHEN p_mode='covers' THEN jsonb_build_object('id',x->>'id','kind','event','published',true,'photo',x->>'photo')
 WHEN p_mode='list' AND x->>'kind'='event' THEN (x-'photo'-'gallery')||jsonb_build_object('hasPhoto',coalesce(x->>'photo','')<>'')
 WHEN x->>'kind'='service' THEN x-'photo'
 ELSE x END ORDER BY ord),'[]'::jsonb)
 FROM jsonb_array_elements(public.paw_live_public_site()) WITH ORDINALITY AS a(x,ord)
 WHERE (p_mode='list' AND x->>'kind' IN ('event','service','settings'))
 OR (p_mode='covers' AND x->>'kind'='event' AND jsonb_typeof(x->'photo')='string' AND coalesce(x->>'photo','')<>'')
 OR (p_mode='detail' AND (x->>'kind' IN ('service','settings') OR (x->>'kind'='event' AND x->>'id'=p_event_id AND p_event_id~'^[A-Za-z0-9-]{1,100}$')));
$function$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA paw_web FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.paw_live_public_site() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.paw_live_public_events(text,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.paw_live_public_clinic_directory(boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.paw_live_public_site(), public.paw_live_public_events(text,text), public.paw_live_public_clinic_directory(boolean) TO anon,authenticated,service_role;
COMMIT;
