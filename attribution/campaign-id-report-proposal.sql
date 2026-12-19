-- Offline QA proposal only: report link evidence, not verified paid attribution.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';
CREATE SCHEMA paw_campaign_reporting;
REVOKE ALL ON SCHEMA paw_campaign_reporting FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA paw_campaign_reporting TO authenticated;
CREATE FUNCTION paw_campaign_reporting.link_outcomes(p_from date,p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.can_test_manage_marketing() IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'Marketing access required' USING ERRCODE='42501'; END IF;
 IF p_from IS NOT NULL AND p_to IS NOT NULL AND p_from>p_to THEN RAISE EXCEPTION 'Invalid date range' USING ERRCODE='22023'; END IF;
 WITH chosen AS (
 SELECT c.*,a.platform,a.account_key,a.campaign_id,b.campaign_type,
 translate(normalize(coalesce(c.client_phone,''),NFKC),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789') AS phone0
 FROM public.test_cases c JOIN public.test_case_ad_campaign_link a ON a.case_id=c.id
 JOIN public.test_case_link_attribution b ON b.case_id=c.id
 WHERE c.workflow_status IS DISTINCT FROM 'cancelled' AND (p_from IS NULL OR c.service_date>=p_from) AND (p_to IS NULL OR c.service_date<=p_to)
 ), cleaned AS (
 SELECT c.*,CASE WHEN phone0~'^[+0-9[:space:]().-]+$' THEN regexp_replace(regexp_replace(regexp_replace(phone0,'[[:space:]().-]','','g'),'^\+',''),'^00','') ELSE '' END AS p FROM chosen c
 ), paid AS (
 SELECT p.case_id,p.component,sum(round(p.amount*1000))/1000 AS recorded,count(*) AS entries FROM public.test_client_payments p JOIN chosen c ON c.id=p.case_id GROUP BY p.case_id,p.component
 ), components AS (
 SELECT c.id,c.platform,c.account_key,c.campaign_id,c.campaign_type,c.workflow_status,
 CASE WHEN c.p~'^[0-9]{8}$' THEN '965'||c.p WHEN c.p~'^[0-9]{9,15}$' THEN c.p ELSE NULL END AS phone,
 x.total,x.fee,x.route,x.received,
 CASE WHEN p.entries>0 THEN p.recorded WHEN x.paid_flag IS TRUE THEN x.total ELSE 0 END AS paid,x.paid_flag
 FROM cleaned c CROSS JOIN LATERAL (
 SELECT 'main' AS component,c.total_amount AS total,c.pawapp_amount AS fee,c.client_paid AS paid_flag,c.client_paid_to AS route,c.pawapp_received_from_provider AS received
 UNION ALL SELECT 'transport',c.transport_total_amount,c.transport_pawapp_amount,c.transport_client_paid,c.transport_client_paid_to,c.transport_pawapp_received_from_provider WHERE coalesce(c.transport_total_amount,0)>0 OR c.transport_provider_id IS NOT NULL
 ) x LEFT JOIN paid p ON p.case_id=c.id AND p.component=x.component
 ), assessed AS (
 SELECT *,coalesce(total>0 AND paid=total,false) AS settled,
 (total IS NULL OR total<0 OR fee IS NULL OR fee<0 OR fee>total OR paid IS NULL OR paid<0 OR paid>total OR (paid_flag IS TRUE AND paid<total) OR (paid>0 AND coalesce(route,'') NOT IN ('pawapp','provider')) OR coalesce(received,0)<0 OR coalesce(received,0)>fee OR (route IS NOT DISTINCT FROM 'pawapp' AND coalesce(received,0)>0)) AS review
 FROM components
 ), amounts AS (
 SELECT id,platform,account_key,campaign_id,campaign_type,workflow_status,phone,
 bool_or(coalesce(total,0)>0) AND bool_and(coalesce(NOT review AND (total=0 OR settled),false)) AS fully_paid,
 bool_or(coalesce(review,true)) AS review,
 sum(CASE WHEN settled AND NOT review THEN CASE WHEN route='pawapp' THEN round(fee*1000) WHEN route='provider' THEN round(coalesce(received,0)*1000) ELSE 0 END ELSE 0 END) AS collected
 FROM assessed GROUP BY id,platform,account_key,campaign_id,campaign_type,workflow_status,phone
 ), groups AS (
 SELECT platform,account_key,campaign_id,campaign_type,count(*) AS bookings,
 count(*) FILTER(WHERE workflow_status IN ('appointment_completed','payment_completed','closed')) AS completed,
 count(*) FILTER(WHERE fully_paid AND workflow_status IN ('appointment_completed','payment_completed','closed')) AS paid_bookings,
 count(DISTINCT phone) FILTER(WHERE fully_paid AND workflow_status IN ('appointment_completed','payment_completed','closed')) AS paid_phones,
 count(*) FILTER(WHERE review) AS review_cases,
 CASE WHEN bool_or(review) THEN NULL ELSE coalesce(sum(collected),0)::text END AS collected
 FROM amounts GROUP BY platform,account_key,campaign_id,campaign_type
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('platform',platform,'accountKey',account_key,'campaignId',campaign_id,'campaignType',campaign_type,'bookings',bookings,'completed',completed,'paidBookings',paid_bookings,'paidPhones',paid_phones,'reviewCases',review_cases,'collectedFils',collected) ORDER BY platform,account_key,campaign_id,campaign_type),'[]'::jsonb) INTO result FROM groups;
 RETURN result;
END;
$fn$;
REVOKE ALL ON FUNCTION paw_campaign_reporting.link_outcomes(date,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION paw_campaign_reporting.link_outcomes(date,date) TO authenticated;
CREATE FUNCTION public.test_campaign_id_outcomes_qa(p_from date DEFAULT NULL,p_to date DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 SELECT paw_campaign_reporting.link_outcomes(p_from,p_to);
$fn$;
REVOKE ALL ON FUNCTION public.test_campaign_id_outcomes_qa(date,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.test_campaign_id_outcomes_qa(date,date) TO authenticated;
COMMIT;
