-- Candidate 04. Additive website booking finance RPCs only. Never apply without approved release and verified recovery.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
DO $release$
DECLARE t text; f record;
BEGIN
 IF current_setting('pawapp.release_stage',true) IS DISTINCT FROM 'website-finance-v1' THEN RAISE EXCEPTION 'Explicit website finance release stage required';END IF;
 FOREACH t IN ARRAY ARRAY['public.paw_live_confirm_website_appointment(bigint,integer,uuid,uuid,uuid,timestamp with time zone)','public.paw_live_save_website_booking(uuid,bigint,integer,uuid,uuid,uuid,timestamp with time zone,jsonb)','public.paw_live_save_website_bundle(uuid,bigint,integer,uuid,uuid,uuid,timestamp with time zone,jsonb,jsonb,jsonb)'] LOOP
   IF to_regprocedure(t) IS NOT NULL THEN RAISE EXCEPTION 'Website finance collision: %',t;END IF;
 END LOOP;
 FOREACH t IN ARRAY ARRAY['paw_web.receipts','public.test_cases','public.test_providers','public.test_services','public.test_employees','public.test_client_payments','public.test_settlements','public.test_finance_events'] LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid=to_regclass(t) AND relrowsecurity) THEN RAISE EXCEPTION 'Protected relation missing/RLS disabled: %',t;END IF;
 END LOOP;
 FOR f IN SELECT * FROM (VALUES
 ('public.test_finance_role(boolean)','3d6d1484a914eb559237bb38f745389f'),
 ('public.test_finance_save(uuid,bigint,jsonb,jsonb,integer)','e50374ecc2284da63821c50f1f88d856'),
 ('public.test_finance_action(bigint,text,text,uuid,jsonb,integer)','4ffbe59fd4d110d10b38b0e8e5eaa6fe'),
 ('public.test_finance_price(numeric,text,numeric)','076821ede78f06614d22f7849fbdcb5f'),
 ('public.test_finance_guard_case()','1e707e30ddc4751c28a7585a0321ba8a'),
 ('public.test_finance_sync_workflow()','c0777b800dbd102c91cea7f1112aea1b')
 ) AS p(signature,expected_hash) LOOP
   IF md5(pg_get_functiondef(to_regprocedure(f.signature))) IS DISTINCT FROM f.expected_hash THEN RAISE EXCEPTION 'Existing finance definition differs: %',f.signature;END IF;
 END LOOP;
 FOR f IN SELECT * FROM (VALUES
 ('public.test_cases','id','bigint'),('public.test_cases','finance_revision','integer'),
 ('public.test_cases','provider_id','uuid'),('public.test_cases','service_id','uuid'),('public.test_cases','employee_id','uuid'),
 ('public.test_cases','appointment_at','timestamp with time zone'),('public.test_cases','appointment_reminder_at','timestamp with time zone'),
 ('public.test_cases','appointment_followed_up_at','timestamp with time zone'),('public.test_cases','workflow_status','text'),
 ('public.test_cases','total_amount','numeric'),('public.test_cases','fee_value','numeric'),('public.test_cases','client_paid','boolean'),
 ('public.test_client_payments','case_id','bigint'),('public.test_client_payments','amount','numeric'),('public.test_client_payments','component','text'),
 ('public.test_settlements','case_id','bigint'),('public.test_settlements','amount','numeric'),('public.test_settlements','component','text'),
 ('public.test_finance_events','request_id','uuid'),('public.test_finance_events','actor_id','uuid'),('public.test_finance_events','payload','jsonb')
 ) AS p(rel,col,typ) LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass(f.rel) AND attname=f.col AND format_type(atttypid,atttypmod)=f.typ AND NOT attisdropped) THEN RAISE EXCEPTION 'Finance column contract differs: %.%',f.rel,f.col;END IF;
 END LOOP;
END $release$;
CREATE FUNCTION public.paw_live_confirm_website_appointment(p_case_id bigint, p_revision integer, p_provider uuid, p_service uuid, p_employee uuid, p_appointment timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare oldc public.test_cases%rowtype; newc public.test_cases%rowtype; svc text;
begin
 perform public.test_finance_role(true);
 if p_revision is null or p_provider is null or p_service is null or p_employee is null or p_appointment is null or not isfinite(p_appointment) then raise exception 'Provider, service, employee and appointment are required';end if;
 select c.* into oldc from public.test_cases c where c.id=p_case_id and exists(select 1 from paw_web.receipts w where w.case_id=c.id) for update;
 if not found then raise exception 'Website request not found';end if;
 if oldc.workflow_status not in ('new_request','client_contacted','provider_confirmed','doctor_confirmed') then raise exception 'Completed or cancelled booking cannot be reconfirmed';end if;
 select s.name into svc from public.test_services s join public.test_providers p on p.id=s.provider_id where s.id=p_service and s.provider_id=p_provider;
 if not found or not exists(select 1 from public.test_employees e where e.id=p_employee) then raise exception 'Invalid service, provider or employee';end if;
 if oldc.workflow_status='provider_confirmed' and oldc.provider_id=p_provider and oldc.service_id=p_service and oldc.employee_id=p_employee and oldc.appointment_at=p_appointment then
  return jsonb_build_object('id',oldc.id,'workflow_status',oldc.workflow_status,'appointment_at',oldc.appointment_at,'employee_id',oldc.employee_id,'revision',oldc.finance_revision,'duplicate',true);
 end if;
 if oldc.finance_revision<>p_revision then raise exception 'Case changed. Refresh and review before confirming';end if;
 if p_appointment<now()-interval '1 day' or p_appointment>now()+interval '1 year' then raise exception 'Choose a valid appointment date';end if;
 if (oldc.provider_id is distinct from p_provider or oldc.service_id is distinct from p_service) and (coalesce(oldc.total_amount,0)>0 or coalesce(oldc.client_paid,false) or coalesce(oldc.transport_client_paid,false) or exists(select 1 from public.test_client_payments x where x.case_id=oldc.id) or exists(select 1 from public.test_settlements x where x.case_id=oldc.id)) then raise exception 'Save and review the service quote before changing a priced or paid booking';end if;
 update public.test_cases set provider_id=p_provider,service_id=p_service,service_name=svc,employee_id=p_employee,appointment_at=p_appointment,workflow_status='provider_confirmed',
 appointment_reminder_at=case when oldc.appointment_at is distinct from p_appointment or oldc.employee_id is distinct from p_employee then null else oldc.appointment_reminder_at end,
 appointment_followed_up_at=case when oldc.appointment_at is distinct from p_appointment or oldc.employee_id is distinct from p_employee then null else oldc.appointment_followed_up_at end
 where id=p_case_id;
 select * into newc from public.test_cases where id=p_case_id;
 if (to_jsonb(oldc)-array['provider_id','service_id','service_name','employee_id','appointment_at','workflow_status','appointment_reminder_at','appointment_followed_up_at','finance_revision']) is distinct from (to_jsonb(newc)-array['provider_id','service_id','service_name','employee_id','appointment_at','workflow_status','appointment_reminder_at','appointment_followed_up_at','finance_revision']) or newc.workflow_status<>'provider_confirmed' then raise exception 'Protected fields changed; confirmation rolled back';end if;
 return jsonb_build_object('id',newc.id,'workflow_status',newc.workflow_status,'appointment_at',newc.appointment_at,'employee_id',newc.employee_id,'revision',newc.finance_revision,'duplicate',false);
end
$function$;

CREATE FUNCTION public.paw_live_save_website_booking(p_request_id uuid, p_case_id bigint, p_revision integer, p_provider uuid, p_service uuid, p_employee uuid, p_appointment timestamp with time zone, p_quote jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare oldc public.test_cases%rowtype; newc public.test_cases%rowtype; svc text; patch jsonb; saved jsonb; amount numeric; fee numeric; kind text;
begin
 perform public.test_finance_role(true);
 if p_request_id is null or p_revision is null or p_provider is null or p_service is null or p_employee is null then raise exception 'Provider, service and employee are required';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 select c.* into oldc from public.test_cases c where c.id=p_case_id and exists(select 1 from paw_web.receipts w where w.case_id=c.id) for update;
 if not found then raise exception 'Website request not found';end if;
 if oldc.workflow_status not in ('new_request','client_contacted','provider_confirmed','doctor_confirmed','appointment_completed') then raise exception 'Booking is closed, cancelled or financially complete';end if;
 if p_appointment is not null and (not isfinite(p_appointment) or oldc.workflow_status='appointment_completed' or p_appointment<now()-interval '1 day' or p_appointment>now()+interval '1 year') then raise exception 'Choose a valid appointment date';end if;
 if p_quote is null then
   if p_appointment is null then raise exception 'Enter a price or confirm an appointment';end if;
   return public.paw_live_confirm_website_appointment(p_case_id,p_revision,p_provider,p_service,p_employee,p_appointment);
 end if;
 if jsonb_typeof(p_quote)<>'object' or not p_quote ?& array['total','type','fee'] or (p_quote-array['total','type','fee'])<>'{}'::jsonb then raise exception 'Invalid quote';end if;
 amount:=(p_quote->>'total')::numeric;fee:=(p_quote->>'fee')::numeric;kind:=p_quote->>'type';
 if amount is null or fee is null or kind is null or amount<0.001 or amount>999999999.999 or amount<>round(amount,3) or fee<0 or kind not in ('fixed','percent') or fee>999999999.999 or (kind='fixed' and fee>amount) or (kind='percent' and fee>100) then raise exception 'Invalid price or commission';end if;
 select s.name into svc from public.test_services s join public.test_providers p on p.id=s.provider_id where s.id=p_service and s.provider_id=p_provider;
 if not found or not exists(select 1 from public.test_employees e where e.id=p_employee) then raise exception 'Invalid service, provider or employee';end if;
 if p_appointment is null and oldc.appointment_at is not null and (oldc.provider_id is distinct from p_provider or oldc.employee_id is distinct from p_employee or oldc.service_id is distinct from p_service) then raise exception 'Reconfirm the appointment when changing its provider, service or employee';end if;
 if (oldc.provider_id is distinct from p_provider or oldc.service_id is distinct from p_service or oldc.total_amount is distinct from amount or oldc.fee_type is distinct from kind or oldc.fee_value is distinct from fee) and (coalesce(oldc.client_paid,false) or coalesce(oldc.pawapp_received_from_provider,0)>0 or exists(select 1 from public.test_client_payments x where x.case_id=oldc.id) or exists(select 1 from public.test_settlements x where x.case_id=oldc.id)) then raise exception 'Recorded payments or settlements protect the existing quote';end if;
 patch:=jsonb_build_object('provider_id',p_provider,'service_id',p_service,'service_name',svc,'employee_id',p_employee,'total_amount',amount,'fee_type',kind,'fee_value',fee);
 if p_appointment is not null then patch:=patch||jsonb_build_object('appointment_at',p_appointment);end if;
 saved:=public.test_finance_save(p_request_id,p_case_id,patch,'{}'::jsonb,p_revision);
 if not coalesce((saved->>'duplicate')::boolean,false) and p_appointment is not null then
   update public.test_cases set workflow_status='provider_confirmed',
     appointment_reminder_at=case when oldc.appointment_at is distinct from p_appointment or oldc.employee_id is distinct from p_employee then null else oldc.appointment_reminder_at end,
     appointment_followed_up_at=case when oldc.appointment_at is distinct from p_appointment or oldc.employee_id is distinct from p_employee then null else oldc.appointment_followed_up_at end where id=p_case_id;
 end if;
 select * into newc from public.test_cases where id=p_case_id;
 if newc.provider_id is distinct from p_provider or newc.service_id is distinct from p_service or newc.employee_id is distinct from p_employee or newc.total_amount is distinct from amount or newc.fee_type is distinct from kind or newc.fee_value is distinct from fee or (p_appointment is not null and (newc.appointment_at is distinct from p_appointment or newc.workflow_status<>'provider_confirmed')) then raise exception 'Booking changed; refresh before saving';end if;
 if newc.client_paid is distinct from oldc.client_paid or newc.client_paid_to is distinct from oldc.client_paid_to or newc.pawapp_received_from_provider is distinct from oldc.pawapp_received_from_provider or newc.transport_client_paid is distinct from oldc.transport_client_paid then raise exception 'Protected payment fields changed';end if;
 return jsonb_build_object('id',newc.id,'workflow_status',newc.workflow_status,'appointment_at',newc.appointment_at,'employee_id',newc.employee_id,'revision',newc.finance_revision,'duplicate',coalesce((saved->>'duplicate')::boolean,false));
end
$function$;

CREATE FUNCTION public.paw_live_save_website_bundle(p_request_id uuid, p_case_id bigint, p_revision integer, p_provider uuid, p_service uuid, p_employee uuid, p_appointment timestamp with time zone, p_quote jsonb, p_payment jsonb, p_settlement jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.test_cases%rowtype; previous public.test_finance_events%rowtype; entry jsonb; act text; ref text; v_amount numeric; available numeric; paid numeric; x jsonb;
begin
 perform public.test_finance_role(true);
 if p_request_id is null or p_revision is null then raise exception 'Request and revision required';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 select * into c from public.test_cases where id=p_case_id and exists(select 1 from paw_web.receipts w where w.case_id=p_case_id) for update;
 if not found then raise exception 'Website request not found';end if;
 entry:=jsonb_build_object('case_id',p_case_id,'revision',p_revision,'provider',p_provider,'service',p_service,'employee',p_employee,'appointment',p_appointment,'quote',p_quote,'payment',p_payment,'settlement',p_settlement);
 select * into previous from public.test_finance_events where request_id=p_request_id;
 if found then
  if previous.action<>'website_bundle' or previous.payload<>entry or previous.actor_id is distinct from auth.uid() then raise exception 'Request ID already used';end if;
  return jsonb_build_object('id',c.id,'revision',c.finance_revision,'appointment_at',c.appointment_at,'workflow_status',c.workflow_status,'duplicate',true);
 end if;
 if c.finance_revision<>p_revision then raise exception 'Case changed. Refresh and review before saving';end if;
 if c.workflow_status in ('closed','cancelled') then raise exception 'Closed or cancelled booking requires review';end if;
 if p_quote is not null or p_appointment is not null then
  perform public.paw_live_save_website_booking(md5(p_request_id::text||':booking')::uuid,p_case_id,p_revision,p_provider,p_service,p_employee,p_appointment,p_quote);
 elsif c.provider_id is distinct from p_provider or c.service_id is distinct from p_service or c.employee_id is distinct from p_employee then
  raise exception 'Save the booking details first';
 end if;
 select * into c from public.test_cases where id=p_case_id;
 if p_payment is not null then
  if jsonb_typeof(p_payment)<>'object' or not p_payment ?& array['amount','recipient','date','method'] or (p_payment-array['amount','recipient','date','method','reference','next_due_date'])<>'{}'::jsonb then raise exception 'Invalid payment details';end if;
  if nullif(trim(p_payment->>'method'),'') is null or nullif(p_payment->>'date','') is null then raise exception 'Payment date and method required';end if;
  v_amount:=(p_payment->>'amount')::numeric;
  if v_amount is null or v_amount::text in ('NaN','Infinity','-Infinity') or v_amount<=0 or v_amount<>round(v_amount,3) then raise exception 'Invalid client payment amount';end if;
  perform public.test_finance_action(p_case_id,'main','client_paid',md5(p_request_id::text||':payment')::uuid,p_payment,c.finance_revision);
 end if;
 select * into c from public.test_cases where id=p_case_id;
 if p_settlement is not null then
  if jsonb_typeof(p_settlement)<>'object' or not p_settlement ?& array['amount','date','method'] or (p_settlement-array['amount','date','method','reference'])<>'{}'::jsonb then raise exception 'Invalid settlement details';end if;
  if not coalesce(c.client_paid,false) then raise exception 'Client must pay in full before settlement';end if;
  select coalesce(sum(a.amount),0) into paid from public.test_client_payments a where a.case_id=c.id and a.component='main';
  if paid<c.total_amount and paid>0 then raise exception 'Client payment incomplete';end if;
  if c.client_paid_to='pawapp' then act:='provider_paid';select c.provider_amount-coalesce(sum(a.amount),0) into available from public.test_settlements a where a.case_id=c.id and a.component='main';
  elsif c.client_paid_to='provider' then act:='commission_received';available:=c.pawapp_amount-coalesce(c.pawapp_received_from_provider,0);
  else raise exception 'Payment recipient must be recorded first';end if;
  v_amount:=(p_settlement->>'amount')::numeric;
  if v_amount is null or v_amount::text in ('NaN','Infinity','-Infinity') or v_amount<=0 or v_amount<>round(v_amount,3) or v_amount>available then raise exception 'Invalid amount or already settled';end if;
  ref:=nullif(trim(p_settlement->>'reference'),'');
  if ref is null then raise exception 'Actual transfer receipt reference required';end if;
  x:=p_settlement||jsonb_build_object('reference',ref);
  perform public.test_finance_action(p_case_id,'main',act,md5(p_request_id::text||':settlement')::uuid,x,c.finance_revision);
 end if;
 if p_quote is null and p_appointment is null and p_payment is null and p_settlement is null then raise exception 'No changes to save';end if;
 insert into public.test_finance_events(request_id,case_id,component,action,actor_id,payload) values(p_request_id,p_case_id,'case','website_bundle',auth.uid(),entry);
 select * into c from public.test_cases where id=p_case_id;
 return jsonb_build_object('id',c.id,'revision',c.finance_revision,'appointment_at',c.appointment_at,'workflow_status',c.workflow_status,'duplicate',false);
end
$function$;
REVOKE ALL ON FUNCTION public.paw_live_confirm_website_appointment(bigint,integer,uuid,uuid,uuid,timestamp with time zone),public.paw_live_save_website_booking(uuid,bigint,integer,uuid,uuid,uuid,timestamp with time zone,jsonb),public.paw_live_save_website_bundle(uuid,bigint,integer,uuid,uuid,uuid,timestamp with time zone,jsonb,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.paw_live_confirm_website_appointment(bigint,integer,uuid,uuid,uuid,timestamp with time zone),public.paw_live_save_website_booking(uuid,bigint,integer,uuid,uuid,uuid,timestamp with time zone,jsonb),public.paw_live_save_website_bundle(uuid,bigint,integer,uuid,uuid,uuid,timestamp with time zone,jsonb,jsonb,jsonb) TO authenticated;
COMMIT;
