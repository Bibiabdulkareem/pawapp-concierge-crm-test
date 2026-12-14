-- DRAFT / isolated schema rehearsal only. DO NOT APPLY TO LIVE.
-- Requires reviewed auth and 14-table rehearsal. No function calls or data import.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = public, pg_catalog;

CREATE OR REPLACE FUNCTION public.test_finance_action(p_case_id bigint, p_component text, p_action text, p_request_id uuid, p_data jsonb DEFAULT '{}'::jsonb, p_revision integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE c public.test_cases%rowtype;prev public.test_finance_events%rowtype;total numeric;paw numeric;vendor numeric;paid numeric;transferred numeric;received numeric;flag boolean;route text;a numeric;paid_date date;entry jsonb;
BEGIN
IF p_action IN ('provider_paid','commission_received') THEN
       IF public.test_finance_role(false) NOT IN ('admin','operations','accountant') THEN
         RAISE EXCEPTION 'Only authorized staff may record settlement' USING ERRCODE='42501';
       END IF;
     ELSE
       PERFORM public.test_finance_role(true);
     END IF;
IF p_request_id IS NULL OR p_component NOT IN ('main','transport') OR p_action NOT IN ('client_paid','provider_paid','commission_received','confirm_transport_unpaid') THEN RAISE EXCEPTION 'Invalid finance action';END IF;
IF p_action IN ('provider_paid','commission_received') THEN
     IF nullif(trim(coalesce(p_data->>'method','')) ,'') IS NULL
       OR nullif(trim(coalesce(p_data->>'reference','')),'') IS NULL
       OR nullif(trim(coalesce(p_data->>'date','')),'') IS NULL THEN
       RAISE EXCEPTION 'Actual transfer date, method and receipt reference required';
     END IF;
     IF (p_data->>'date')::date > (now() at time zone 'Asia/Kuwait')::date THEN
       RAISE EXCEPTION 'Future transfer date not allowed';
     END IF;
   END IF;
   SELECT * INTO c FROM public.test_cases WHERE id=p_case_id FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'Case not found';END IF;
entry:=jsonb_build_object('data',p_data,'component',p_component,'action',p_action,'case_id',p_case_id);SELECT * INTO prev FROM public.test_finance_events WHERE request_id=p_request_id;
IF FOUND THEN IF prev.payload<>entry THEN RAISE EXCEPTION 'Request ID already used for a different operation';END IF;RETURN jsonb_build_object('case_id',c.id,'revision',c.finance_revision,'duplicate',true);END IF;
IF p_revision IS NOT NULL AND c.finance_revision<>p_revision THEN RAISE EXCEPTION 'Case changed. Refresh and review before saving';END IF;
IF c.workflow_status='cancelled' THEN RAISE EXCEPTION 'Cancelled case requires financial review';END IF;
IF p_component='main' THEN total:=c.total_amount;paw:=c.pawapp_amount;vendor:=c.provider_amount;flag:=c.client_paid;route:=c.client_paid_to;received:=c.pawapp_received_from_provider;
ELSE total:=c.transport_total_amount;paw:=c.transport_pawapp_amount;vendor:=c.transport_provider_amount;flag:=c.transport_client_paid;route:=c.transport_client_paid_to;received:=c.transport_pawapp_received_from_provider;IF c.transport_provider_id IS NULL OR total<=0 THEN RAISE EXCEPTION 'Transport provider and price are required';END IF;END IF;
SELECT coalesce(sum(amount),0) INTO paid FROM public.test_client_payments WHERE case_id=c.id AND component=p_component;SELECT coalesce(sum(amount),0) INTO transferred FROM public.test_settlements WHERE case_id=c.id AND component=p_component;
paid_date:=coalesce(nullif(p_data->>'date','')::date,current_date);
IF p_action='confirm_transport_unpaid' THEN IF p_component<>'transport' OR paid>0 OR flag=true THEN RAISE EXCEPTION 'Cannot mark received money unpaid';END IF;UPDATE public.test_cases SET transport_client_paid=false,transport_client_paid_to=NULL WHERE id=c.id;a:=0;
ELSIF p_action='client_paid' THEN
 IF total<=0 THEN RAISE EXCEPTION 'Set the service price first';END IF;
 IF coalesce(p_data->>'recipient','') NOT IN ('pawapp','provider') THEN RAISE EXCEPTION 'Choose who received the client payment';END IF;
 IF paid>total THEN RAISE EXCEPTION 'Recorded payments exceed total; review required';END IF;
 IF route IS NOT NULL AND route<>(p_data->>'recipient') AND (paid>0 OR flag=true OR transferred>0 OR received>0) THEN RAISE EXCEPTION 'Cannot change a paid transaction recipient';END IF;
 IF (p_data->>'recipient')='provider' AND transferred>0 THEN RAISE EXCEPTION 'Provider already received a payout; review payment route';END IF;
 IF paid_date>(now() at time zone 'Asia/Kuwait')::date THEN RAISE EXCEPTION 'Future payment date not allowed';END IF;
 IF p_component='main' THEN
   IF flag IS TRUE AND paid=0 THEN
     IF nullif(p_data->>'amount','') IS NOT NULL THEN RAISE EXCEPTION 'Historical paid status requires review; do not record another receipt';END IF;
     a:=0; -- Confirm recipient only, never invent a historic receipt.
     UPDATE public.test_cases SET client_paid_to=p_data->>'recipient',client_due_date=NULL WHERE id=c.id;
   ELSE
     a:=greatest(total-paid,0);
     IF nullif(p_data->>'amount','') IS NOT NULL THEN
       a:=(p_data->>'amount')::numeric;
       IF a::text IN ('NaN','Infinity','-Infinity') OR a<>round(a,3) OR a<=0 OR a>total-paid THEN RAISE EXCEPTION 'Invalid client payment amount';END IF;
     END IF;
     IF a>0 AND nullif(trim(coalesce(p_data->>'method','')),'') IS NULL AND p_data ? 'amount' THEN RAISE EXCEPTION 'Payment method required';END IF;
     IF paid+a<total THEN
       IF nullif(p_data->>'next_due_date','') IS NULL THEN RAISE EXCEPTION 'Next payment date required';END IF;
       IF (p_data->>'next_due_date')::date<(now() at time zone 'Asia/Kuwait')::date THEN RAISE EXCEPTION 'Next payment date cannot be in the past';END IF;
     END IF;
     IF a>0 THEN INSERT INTO public.test_client_payments(case_id,component,amount,paid_at,method,note) VALUES(c.id,p_component,a,paid_date,p_data->>'method','LIVE finance receipt '||p_request_id||coalesce(' | '||nullif(trim(p_data->>'reference'),''),''));END IF;
     UPDATE public.test_cases SET client_paid=(paid+a>=total),client_paid_to=p_data->>'recipient',
       client_due_date=CASE WHEN paid+a>=total THEN NULL ELSE (p_data->>'next_due_date')::date END,
       payment_method=coalesce(nullif(p_data->>'method',''),payment_method) WHERE id=c.id;
   END IF;
 ELSE
   IF nullif(p_data->>'amount','') IS NOT NULL OR nullif(p_data->>'next_due_date','') IS NOT NULL THEN RAISE EXCEPTION 'Partial payments are available for the main service only';END IF;
   a:=greatest(total-paid,0);
   IF a>0 THEN INSERT INTO public.test_client_payments(case_id,component,amount,paid_at,method,note) VALUES(c.id,p_component,a,paid_date,p_data->>'method','LIVE finance receipt '||p_request_id);END IF;
   UPDATE public.test_cases SET transport_client_paid=true,transport_client_paid_to=p_data->>'recipient' WHERE id=c.id;
 END IF;
ELSIF p_action='provider_paid' THEN IF NOT coalesce(flag,false) OR route IS DISTINCT FROM 'pawapp' THEN RAISE EXCEPTION 'Client must have paid PawApp before provider payout';END IF;a:=round(coalesce(nullif(p_data->>'amount','')::numeric,vendor-transferred),3);IF a::text IN ('NaN','Infinity','-Infinity') OR a<=0 OR a>vendor-transferred THEN RAISE EXCEPTION 'Invalid amount or provider already settled';END IF;INSERT INTO public.test_settlements(case_id,component,amount,paid_at,method,reference) VALUES(c.id,p_component,a,paid_date,p_data->>'method',coalesce(p_data->>'reference',p_request_id::text));UPDATE public.test_cases SET finance_revision=finance_revision WHERE id=c.id;
ELSE IF NOT coalesce(flag,false) OR route IS DISTINCT FROM 'provider' OR transferred>0 THEN RAISE EXCEPTION 'Confirm direct provider receipt first; conflicting payout needs review';END IF;a:=round(coalesce(nullif(p_data->>'amount','')::numeric,paw-received),3);IF a::text IN ('NaN','Infinity','-Infinity') OR a<=0 OR a>paw-received THEN RAISE EXCEPTION 'Invalid commission amount or already received';END IF;IF p_component='main' THEN UPDATE public.test_cases SET pawapp_received_from_provider=received+a WHERE id=c.id;ELSE UPDATE public.test_cases SET transport_pawapp_received_from_provider=received+a WHERE id=c.id;END IF;END IF;
INSERT INTO public.test_finance_events(request_id,case_id,component,action,amount,actor_id,payload) VALUES(p_request_id,c.id,p_component,p_action,a,auth.uid(),entry);RETURN jsonb_build_object('case_id',c.id,'revision',(SELECT finance_revision FROM public.test_cases WHERE id=c.id),'duplicate',false);
END $function$
;
REVOKE ALL ON FUNCTION public.test_finance_action(p_case_id bigint, p_component text, p_action text, p_request_id uuid, p_data jsonb, p_revision integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_finance_action(p_case_id bigint, p_component text, p_action text, p_request_id uuid, p_data jsonb, p_revision integer) TO "authenticated";
GRANT EXECUTE ON FUNCTION public.test_finance_action(p_case_id bigint, p_component text, p_action text, p_request_id uuid, p_data jsonb, p_revision integer) TO "service_role";

CREATE OR REPLACE FUNCTION public.test_finance_sync_workflow()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE c public.test_cases%rowtype;mp numeric;tp numeric;ms numeric;ts numeric;ok_main boolean;ok_transport boolean;target text;
BEGIN
 IF pg_trigger_depth()>1 THEN RETURN new; END IF;
 IF TG_OP='UPDATE' AND new.workflow_status IS DISTINCT FROM old.workflow_status AND new.workflow_status='cancelled' THEN
   IF coalesce(old.client_paid,false) OR coalesce(old.transport_client_paid,false) OR coalesce(old.pawapp_received_from_provider,0)>0 OR coalesce(old.transport_pawapp_received_from_provider,0)>0 OR EXISTS (SELECT 1 FROM public.test_client_payments WHERE case_id=new.id AND amount>0) OR EXISTS (SELECT 1 FROM public.test_settlements WHERE case_id=new.id AND amount>0) THEN
     RAISE EXCEPTION 'Cannot cancel a booking with recorded payments or settlements; financial review required';
   END IF;
   RETURN new;
 END IF;
 IF new.workflow_status NOT IN ('appointment_completed','payment_completed','closed') THEN RETURN new; END IF;
 IF new.workflow_status='closed' THEN
   IF TG_OP='INSERT' THEN RETURN new; END IF;
   IF old.workflow_status='closed' THEN RETURN new; END IF;
 END IF;
 SELECT * INTO c FROM public.test_cases WHERE id=new.id;
 SELECT coalesce(sum(amount) FILTER(WHERE component='main'),0),coalesce(sum(amount) FILTER(WHERE component='transport'),0) INTO mp,tp FROM public.test_client_payments WHERE case_id=c.id;
 SELECT coalesce(sum(amount) FILTER(WHERE component='main'),0),coalesce(sum(amount) FILTER(WHERE component='transport'),0) INTO ms,ts FROM public.test_settlements WHERE case_id=c.id;
 ok_main:=c.total_amount>0 AND c.client_paid AND (mp=0 OR mp=c.total_amount) AND ((c.client_paid_to='pawapp' AND ms=c.provider_amount AND c.pawapp_received_from_provider=0) OR (c.client_paid_to='provider' AND ms=0 AND c.pawapp_received_from_provider=c.pawapp_amount));
 ok_transport:=c.transport_total_amount=0 OR (c.transport_provider_id IS NOT NULL AND c.transport_client_paid=true AND (tp=0 OR tp=c.transport_total_amount) AND ((c.transport_client_paid_to='pawapp' AND ts=c.transport_provider_amount AND c.transport_pawapp_received_from_provider=0) OR (c.transport_client_paid_to='provider' AND ts=0 AND c.transport_pawapp_received_from_provider=c.transport_pawapp_amount)));
 IF new.workflow_status='closed' THEN
   IF old.workflow_status IS DISTINCT FROM 'payment_completed' OR NOT (coalesce(ok_main,false) AND coalesce(ok_transport,false)) THEN
     RAISE EXCEPTION 'Complete service and all payments and settlements before closing the booking';
   END IF;
   RETURN new;
 END IF;
 target:=CASE WHEN coalesce(ok_main,false) AND coalesce(ok_transport,false) THEN 'payment_completed' ELSE 'appointment_completed' END;
 IF c.workflow_status<>target THEN UPDATE public.test_cases SET workflow_status=target WHERE id=c.id;END IF;
 RETURN new;
END $function$
;
REVOKE ALL ON FUNCTION public.test_finance_sync_workflow() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_finance_sync_workflow() TO "service_role";

CREATE OR REPLACE FUNCTION public.test_confirm_provider_period_settlement(p_provider uuid, p_from date, p_to date, p_direction text, p_method text, p_reference text, p_paid_at date, p_expected numeric)
 RETURNS test_provider_period_settlements
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare role_name text; c record; amount_due numeric(14,3):=0; component_due numeric(14,3); ids bigint[]:='{}'; outrow public.test_provider_period_settlements; recipient text; a numeric; received numeric; paid numeric; already numeric;
begin
 role_name:=public.test_finance_role(false);
 if role_name not in ('admin','operations','accountant') then raise exception 'Accounting or admin required';end if;
 if p_provider is null or p_from is null or p_to is null or p_to<p_from or p_direction not in ('pawapp_to_provider','provider_to_pawapp') or coalesce(trim(p_method),'')='' or nullif(trim(coalesce(p_reference,'')),'') is null or p_paid_at is null or p_paid_at>(now() at time zone 'Asia/Kuwait')::date or p_expected is null or p_expected<=0 then raise exception 'Invalid settlement details';end if;
 if exists(select 1 from public.test_provider_period_settlements s where s.provider_id=p_provider and s.direction=p_direction and daterange(s.period_from,s.period_to,'[]') && daterange(p_from,p_to,'[]')) then raise exception 'Overlapping approved period';end if;
 recipient:=case when p_direction='pawapp_to_provider' then 'pawapp' else 'provider' end;
 for c in select * from public.test_cases where (provider_id=p_provider or transport_provider_id=p_provider) and service_date between p_from and p_to order by id for update loop
   if c.workflow_status='cancelled' then raise exception 'Cancelled case needs review: %',c.id;end if;
   if c.provider_id=p_provider and c.client_paid=true and coalesce(c.client_paid_to,'') not in ('pawapp','provider') then raise exception 'Missing recipient on case %',c.id;end if;
   if c.transport_provider_id=p_provider and c.transport_client_paid=true and coalesce(c.transport_client_paid_to,'') not in ('pawapp','provider') then raise exception 'Missing transport recipient on case %',c.id;end if;
   if c.provider_id=p_provider and c.client_paid=true and c.client_paid_to=recipient then
     if p_direction='pawapp_to_provider' then
       select coalesce(sum(amount),0) into already from public.test_settlements where case_id=c.id and component='main';
       component_due:=greatest(0,coalesce(c.provider_amount,0)-already);
     else component_due:=greatest(0,coalesce(c.pawapp_amount,0)-coalesce(c.pawapp_received_from_provider,0));end if;
     if component_due>0 then amount_due:=amount_due+component_due;ids:=array_append(ids,c.id);end if;
   end if;
   if c.transport_provider_id=p_provider and c.transport_client_paid=true and c.transport_client_paid_to=recipient then
     if p_direction='pawapp_to_provider' then
       select coalesce(sum(amount),0) into already from public.test_settlements where case_id=c.id and component='transport';
       component_due:=greatest(0,coalesce(c.transport_provider_amount,0)-already);
     else component_due:=greatest(0,coalesce(c.transport_pawapp_amount,0)-coalesce(c.transport_pawapp_received_from_provider,0));end if;
     if component_due>0 then amount_due:=amount_due+component_due;ids:=array_append(ids,c.id);end if;
   end if;
 end loop;
 if amount_due<>p_expected then raise exception 'Expected % but outstanding is %. Refresh first',p_expected,amount_due;end if;
 insert into public.test_provider_period_settlements(provider_id,period_from,period_to,direction,amount,case_ids,method,reference,paid_at,approved_by)
 values(p_provider,p_from,p_to,p_direction,amount_due,ids,p_method,p_reference,p_paid_at,auth.uid()) returning * into outrow;
 for c in select * from public.test_cases where (provider_id=p_provider or transport_provider_id=p_provider) and service_date between p_from and p_to order by id for update loop
   if c.provider_id=p_provider and c.client_paid=true and c.client_paid_to=recipient then
     if p_direction='pawapp_to_provider' then
       select coalesce(sum(amount),0) into already from public.test_settlements where case_id=c.id and component='main';
       a:=greatest(0,coalesce(c.provider_amount,0)-already);
       if a>0 then insert into public.test_settlements(case_id,component,amount,paid_at,method,reference) values(c.id,'main',a,p_paid_at,p_method,coalesce(p_reference,outrow.id::text));end if;
     else a:=greatest(0,coalesce(c.pawapp_amount,0)-coalesce(c.pawapp_received_from_provider,0));
       if a>0 then update public.test_cases set pawapp_received_from_provider=coalesce(pawapp_received_from_provider,0)+a where id=c.id;end if;
     end if;
     if a>0 then insert into public.test_finance_events(request_id,case_id,component,action,amount,actor_id,payload) values(gen_random_uuid(),c.id,'main',case when p_direction='pawapp_to_provider' then 'provider_paid' else 'commission_received' end,a,auth.uid(),jsonb_build_object('period_settlement_id',outrow.id,'direction',p_direction,'date',p_paid_at,'method',p_method,'reference',p_reference));end if;
   end if;
   if c.transport_provider_id=p_provider and c.transport_client_paid=true and c.transport_client_paid_to=recipient then
     if p_direction='pawapp_to_provider' then
       select coalesce(sum(amount),0) into already from public.test_settlements where case_id=c.id and component='transport';
       a:=greatest(0,coalesce(c.transport_provider_amount,0)-already);
       if a>0 then insert into public.test_settlements(case_id,component,amount,paid_at,method,reference) values(c.id,'transport',a,p_paid_at,p_method,coalesce(p_reference,outrow.id::text));end if;
     else a:=greatest(0,coalesce(c.transport_pawapp_amount,0)-coalesce(c.transport_pawapp_received_from_provider,0));
       if a>0 then update public.test_cases set transport_pawapp_received_from_provider=coalesce(transport_pawapp_received_from_provider,0)+a where id=c.id;end if;
     end if;
     if a>0 then insert into public.test_finance_events(request_id,case_id,component,action,amount,actor_id,payload) values(gen_random_uuid(),c.id,'transport',case when p_direction='pawapp_to_provider' then 'provider_paid' else 'commission_received' end,a,auth.uid(),jsonb_build_object('period_settlement_id',outrow.id,'direction',p_direction,'date',p_paid_at,'method',p_method,'reference',p_reference));end if;
   end if;
 end loop;
 -- Individual payouts refresh the case; period payouts must do the same
 -- after all main and transport settlement rows have been recorded.
 if p_direction='pawapp_to_provider' then
   update public.test_cases
      set finance_revision=finance_revision
    where id=any(ids)
      and workflow_status in ('appointment_completed','payment_completed');
 end if;
 return outrow;
end $function$
;
REVOKE ALL ON FUNCTION public.test_confirm_provider_period_settlement(p_provider uuid, p_from date, p_to date, p_direction text, p_method text, p_reference text, p_paid_at date, p_expected numeric) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.test_confirm_provider_period_settlement(p_provider uuid, p_from date, p_to date, p_direction text, p_method text, p_reference text, p_paid_at date, p_expected numeric) TO "authenticated";
GRANT EXECUTE ON FUNCTION public.test_confirm_provider_period_settlement(p_provider uuid, p_from date, p_to date, p_direction text, p_method text, p_reference text, p_paid_at date, p_expected numeric) TO "service_role";

-- Intentionally no persistent changes.
ROLLBACK;
