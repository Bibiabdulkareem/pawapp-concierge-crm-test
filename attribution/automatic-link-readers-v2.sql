-- TEST only. Add versioned readers; existing report functions remain unchanged.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';
CREATE OR REPLACE FUNCTION public.test_campaign_summary_v2(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
IF public.can_test_manage_marketing() IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'Marketing access required' USING ERRCODE='42501'; END IF;
IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from>p_to THEN RAISE EXCEPTION 'Invalid date range' USING ERRCODE='22023'; END IF;
WITH src AS (SELECT c.id,c.workflow_status,coalesce(a.channel,b.channel,CASE regexp_replace(lower(trim(normalize(coalesce(c.source,''),NFKC))),'[[:space:]_-]+','','g') WHEN 'instagram' THEN 'instagram' WHEN 'انستقرام' THEN 'instagram' WHEN 'إنستغرام' THEN 'instagram' WHEN 'إنستقرام' THEN 'instagram' WHEN 'انستغرام' THEN 'instagram' WHEN 'facebook' THEN 'facebook' WHEN 'فيسبوك' THEN 'facebook' WHEN 'snapchat' THEN 'snapchat' WHEN 'سنابشات' THEN 'snapchat' WHEN 'tiktok' THEN 'tiktok' WHEN 'تيكتوك' THEN 'tiktok' WHEN 'youtube' THEN 'youtube' WHEN 'يوتيوب' THEN 'youtube' WHEN 'google' THEN 'google' WHEN 'googleads' THEN 'google' WHEN 'whatsapp' THEN 'whatsapp' WHEN 'whatsappquick' THEN 'whatsapp' WHEN 'واتساب' THEN 'whatsapp' WHEN 'واتسآب' THEN 'whatsapp' WHEN 'phonecall' THEN 'phone' WHEN 'استشارههاتفيه' THEN 'phone' WHEN 'استشارةهاتفية' THEN 'phone' WHEN 'referral' THEN 'referral' WHEN 'توصية' THEN 'referral' WHEN 'existingcustomer' THEN 'existing' WHEN 'website' THEN 'website' WHEN 'app' THEN 'app' ELSE 'unknown' END) AS channel,coalesce(CASE WHEN a.case_id IS NOT NULL THEN a.campaign_type ELSE b.campaign_type END,'unassigned') AS campaign,(a.case_id IS NOT NULL) AS manual_recorded,(a.case_id IS NULL AND b.case_id IS NOT NULL) AS link_recorded,translate(normalize(coalesce(c.client_phone,''),NFKC),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789') AS phone0 FROM public.test_cases c LEFT JOIN public.test_case_marketing_attribution a ON a.case_id=c.id LEFT JOIN public.test_case_link_attribution b ON b.case_id=c.id WHERE c.workflow_status IS DISTINCT FROM 'cancelled' AND (p_from IS NULL OR c.service_date>=p_from) AND (p_to IS NULL OR c.service_date<=p_to)), clean AS (SELECT s.*,CASE WHEN phone0~'^[+0-9[:space:]().-]+$' THEN regexp_replace(regexp_replace(regexp_replace(phone0,'[[:space:]().-]','','g'),'^\+',''),'^00','') ELSE '' END AS p FROM src s), normalized AS (SELECT id,workflow_status,channel,campaign,manual_recorded,link_recorded,CASE WHEN p~'^[0-9]{8}$' THEN '965'||p WHEN p~'^[0-9]{9,15}$' THEN p ELSE NULL END AS phone FROM clean), grouped AS (SELECT campaign,channel,grouping(campaign,channel) AS kind,count(*) AS bookings,count(*) FILTER(WHERE workflow_status IN ('appointment_completed','payment_completed','closed')) AS completed,count(DISTINCT phone) AS phones,count(*) FILTER(WHERE manual_recorded) AS manual_count,count(*) FILTER(WHERE link_recorded) AS link_count,count(*) FILTER(WHERE campaign<>'unassigned') AS assigned,count(*) FILTER(WHERE channel='unknown') AS unknown_channel FROM normalized GROUP BY GROUPING SETS ((),(campaign),(channel),(campaign,channel))) SELECT jsonb_build_object('bookings',g.bookings,'completed',g.completed,'phones',g.phones,'manualCount',g.manual_count,'linkRecordedCount',g.link_count,'recordedCount',g.manual_count+g.link_count,'assigned',g.assigned,'unknownChannel',g.unknown_channel,'campaigns',coalesce((SELECT jsonb_agg(jsonb_build_object('key',x.campaign,'bookings',x.bookings,'completed',x.completed,'phones',x.phones) ORDER BY x.campaign) FROM grouped x WHERE x.kind=1),'[]'::jsonb),'channels',coalesce((SELECT jsonb_agg(jsonb_build_object('key',x.channel,'bookings',x.bookings,'completed',x.completed,'phones',x.phones) ORDER BY x.bookings DESC,x.channel) FROM grouped x WHERE x.kind=2),'[]'::jsonb),'breakdown',coalesce((SELECT jsonb_agg(jsonb_build_object('campaign',x.campaign,'channel',x.channel,'bookings',x.bookings,'completed',x.completed,'phones',x.phones) ORDER BY x.campaign,x.channel) FROM grouped x WHERE x.kind=0),'[]'::jsonb)) INTO result FROM grouped g WHERE g.kind=3;
RETURN result;
END;
$function$;
CREATE OR REPLACE FUNCTION public.test_campaign_outcomes_v2(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
IF public.can_test_manage_marketing() IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'Marketing access required' USING ERRCODE='42501'; END IF;
IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from>p_to THEN RAISE EXCEPTION 'Invalid date range' USING ERRCODE='22023'; END IF;
WITH chosen AS (
 SELECT c.*,coalesce(CASE WHEN a.case_id IS NOT NULL THEN a.campaign_type ELSE b.campaign_type END,'unassigned') AS campaign,
 translate(normalize(coalesce(c.client_phone,''),NFKC),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789') AS phone0
 FROM public.test_cases c LEFT JOIN public.test_case_marketing_attribution a ON a.case_id=c.id LEFT JOIN public.test_case_link_attribution b ON b.case_id=c.id
 WHERE c.workflow_status IS DISTINCT FROM 'cancelled' AND (p_from IS NULL OR c.service_date>=p_from) AND (p_to IS NULL OR c.service_date<=p_to)
), cleaned AS (
 SELECT c.*,CASE WHEN phone0~'^[+0-9[:space:]().-]+$' THEN regexp_replace(regexp_replace(regexp_replace(phone0,'[[:space:]().-]','','g'),'^\+',''),'^00','') ELSE '' END AS p FROM chosen c
), paid AS (SELECT case_id,component,sum(round(amount*1000))/1000 AS recorded FROM public.test_client_payments GROUP BY case_id,component),
 components AS (
 SELECT c.id,c.campaign,c.workflow_status,CASE WHEN c.p~'^[0-9]{8}$' THEN '965'||c.p WHEN c.p~'^[0-9]{9,15}$' THEN c.p ELSE NULL END AS phone,
 x.total,x.fee,x.route,x.received,
 ((coalesce(x.total,0)>0 AND (CASE WHEN coalesce(p.recorded,0)>0 THEN p.recorded WHEN x.paid_flag IS TRUE THEN x.total ELSE 0 END)>=x.total) OR (x.total IS NULL AND x.paid_flag IS TRUE)) AS settled
 FROM cleaned c CROSS JOIN LATERAL (
 SELECT 'main' AS component,c.total_amount AS total,c.pawapp_amount AS fee,c.client_paid AS paid_flag,c.client_paid_to AS route,c.pawapp_received_from_provider AS received
 UNION ALL SELECT 'transport',c.transport_total_amount,c.transport_pawapp_amount,c.transport_client_paid,c.transport_client_paid_to,c.transport_pawapp_received_from_provider WHERE coalesce(c.transport_total_amount,0)>0 OR c.transport_provider_id IS NOT NULL
 ) x LEFT JOIN paid p ON p.case_id=c.id AND p.component=x.component
), amounts AS (
 SELECT id,campaign,workflow_status,phone,
 bool_or(coalesce(total,0)>0) AND bool_and(CASE WHEN coalesce(total,0)>0 THEN settled IS TRUE WHEN total IS NULL THEN false ELSE total=0 END) AS fully_paid,
 sum(round(coalesce(fee,0)*1000)) AS fee,
 sum(CASE WHEN settled THEN CASE WHEN route='pawapp' THEN round(coalesce(fee,0)*1000) WHEN route='provider' THEN round(coalesce(received,0)*1000) ELSE 0 END ELSE 0 END) AS collected
 FROM components GROUP BY id,campaign,workflow_status,phone
), groups AS (
 SELECT campaign,count(*) AS bookings,count(*) FILTER(WHERE workflow_status IN ('appointment_completed','payment_completed','closed')) AS completed,count(DISTINCT phone) AS phones,count(*) FILTER(WHERE fully_paid) AS paid_bookings,count(DISTINCT phone) FILTER(WHERE fully_paid) AS paid_phones,coalesce(sum(fee),0) AS fee,coalesce(sum(collected),0) AS collected FROM amounts GROUP BY campaign
) SELECT coalesce(jsonb_agg(jsonb_build_object('key',campaign,'bookings',bookings,'completed',completed,'phones',phones,'paidBookings',paid_bookings,'paidPhones',paid_phones,'feeFils',fee::text,'collectedFils',collected::text) ORDER BY campaign),'[]'::jsonb) INTO result FROM groups;
RETURN result;
END;
$function$;
CREATE OR REPLACE FUNCTION public.test_get_case_marketing_attribution_v2(p_case_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 PERFORM paw_security.test_case_attribution_role();
 IF p_case_id IS NULL OR p_case_id<1 OR NOT EXISTS(SELECT 1 FROM public.test_cases c WHERE c.id=p_case_id) THEN
  RAISE EXCEPTION 'Invalid booking' USING ERRCODE='22023';
 END IF;
 SELECT jsonb_build_object('channel',a.channel,'campaign_type',a.campaign_type,'revision',a.revision,'evidence','manual_recorded')
 INTO result FROM public.test_case_marketing_attribution a WHERE a.case_id=p_case_id;
 IF result IS NOT NULL THEN RETURN result; END IF;
 SELECT jsonb_build_object('channel',b.channel,'campaign_type',b.campaign_type,'revision',0,'evidence','tracked_link') INTO result FROM public.test_case_link_attribution b WHERE b.case_id=p_case_id;
 RETURN result;
END;
$function$;
REVOKE ALL ON FUNCTION public.test_campaign_summary_v2(date,date),public.test_campaign_outcomes_v2(date,date),public.test_get_case_marketing_attribution_v2(bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.test_campaign_summary_v2(date,date),public.test_campaign_outcomes_v2(date,date),public.test_get_case_marketing_attribution_v2(bigint) TO authenticated;
COMMIT;
-- Rollback: revert frontend to its previous version. Original functions remain unchanged. Preserve all data.
