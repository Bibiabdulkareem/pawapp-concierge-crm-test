-- PROPOSAL ONLY; not an applied migration. Requires isolated TEST acceptance.
-- Preserves old booking and attribution functions, rows and permissions.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';
CREATE TABLE public.test_case_ad_campaign_link (
 case_id bigint PRIMARY KEY REFERENCES public.test_case_link_attribution(case_id) ON DELETE CASCADE,
 platform text NOT NULL CHECK(platform IN ('metaAds','snapchat','tiktok','googleAds')),
 account_key text NOT NULL CHECK(account_key ~ '^[A-Za-z0-9_-]{1,100}$'),
 campaign_id text NOT NULL CHECK(campaign_id ~ '^[A-Za-z0-9_-]{1,100}$'),
 recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.test_case_ad_campaign_link ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.test_case_ad_campaign_link FROM PUBLIC,anon,authenticated,service_role;
GRANT INSERT ON public.test_case_ad_campaign_link TO service_role;
CREATE INDEX test_case_ad_campaign_link_lookup ON public.test_case_ad_campaign_link(platform,account_key,campaign_id);
CREATE FUNCTION public.test_create_campaign_id_booking(p_booking jsonb,p_channel text,p_campaign text,p_platform text,p_account_key text,p_campaign_id text)
RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE new_id bigint;
BEGIN
 IF current_user <> 'service_role' THEN RAISE EXCEPTION 'Server only' USING ERRCODE='42501'; END IF;
 IF p_channel IS NULL OR p_platform IS NULL OR NOT (
   (p_platform='metaAds' AND p_channel IN ('instagram','facebook')) OR
   (p_platform='snapchat' AND p_channel='snapchat') OR
   (p_platform='tiktok' AND p_channel='tiktok') OR
   (p_platform='googleAds' AND p_channel IN ('google','youtube'))
 ) OR p_account_key IS NULL OR p_account_key !~ '^[A-Za-z0-9_-]{1,100}$' OR p_campaign_id IS NULL OR p_campaign_id !~ '^[A-Za-z0-9_-]{1,100}$' THEN
  RAISE EXCEPTION 'Invalid campaign tags' USING ERRCODE='22023';
 END IF;
 new_id:=public.test_create_linked_booking(p_booking,p_channel,p_campaign);
 INSERT INTO public.test_case_ad_campaign_link(case_id,platform,account_key,campaign_id) VALUES(new_id,p_platform,p_account_key,p_campaign_id);
 RETURN new_id;
END;
$fn$;
REVOKE ALL ON FUNCTION public.test_create_campaign_id_booking(jsonb,text,text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.test_create_campaign_id_booking(jsonb,text,text,text,text,text) TO service_role;
COMMIT;
-- Do not expose this table directly or use URL tags as verified paid attribution.
-- Rollback of future rollout: disconnect new intake path first; preserve evidence rows.
