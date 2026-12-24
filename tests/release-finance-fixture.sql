\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'paw_release_fixture' THEN RAISE EXCEPTION 'Fixture only'; END IF; END $$;
-- Finance test doubles contain synthetic rows only. Functions below are exact read-only LIVE definitions.
ALTER TABLE public.test_cases ADD COLUMN service_id uuid,ADD COLUMN fee_type text DEFAULT 'percent',ADD COLUMN fee_value numeric DEFAULT 0,ADD COLUMN pawapp_amount numeric DEFAULT 0,ADD COLUMN provider_amount numeric DEFAULT 0,ADD COLUMN payment_method text,ADD COLUMN client_payment_plan text DEFAULT 'later',ADD COLUMN installments_count integer,ADD COLUMN client_payment_note text,ADD COLUMN pet_friendly boolean,ADD COLUMN microchipped boolean,ADD COLUMN has_pet_id boolean,ADD COLUMN emergency boolean DEFAULT false,ADD COLUMN client_due_date date,ADD COLUMN transport_direction text,ADD COLUMN transport_at timestamptz,ADD COLUMN client_paid_to text,ADD COLUMN pawapp_received_from_provider numeric DEFAULT 0,ADD COLUMN transport_provider_id uuid,ADD COLUMN transport_pawapp_amount numeric DEFAULT 0,ADD COLUMN transport_provider_amount numeric DEFAULT 0,ADD COLUMN appointment_reminder_at timestamptz,ADD COLUMN appointment_followed_up_at timestamptz,ADD COLUMN transport_client_paid_to text,ADD COLUMN transport_pawapp_received_from_provider numeric DEFAULT 0,ADD COLUMN transport_fee_type text DEFAULT 'fixed',ADD COLUMN transport_fee_value numeric,ADD COLUMN intake_details jsonb DEFAULT '{}';
ALTER TABLE public.test_client_payments ADD COLUMN paid_at date NOT NULL DEFAULT CURRENT_DATE,ADD COLUMN method text,ADD COLUMN note text,ADD COLUMN created_at timestamptz DEFAULT now(),ADD COLUMN component text NOT NULL DEFAULT 'main',ADD CHECK(amount>0),ADD FOREIGN KEY(case_id) REFERENCES public.test_cases(id);
ALTER TABLE public.test_settlements ADD COLUMN paid_at date NOT NULL DEFAULT CURRENT_DATE,ADD COLUMN reference text,ADD COLUMN method text,ADD COLUMN created_at timestamptz DEFAULT now(),ADD COLUMN component text NOT NULL DEFAULT 'main',ADD CHECK(amount>0),ADD FOREIGN KEY(case_id) REFERENCES public.test_cases(id);
CREATE TABLE public.test_employees(id uuid PRIMARY KEY,name text NOT NULL UNIQUE,created_at timestamptz DEFAULT now());
CREATE TABLE public.test_finance_events(request_id uuid PRIMARY KEY,case_id bigint NOT NULL REFERENCES public.test_cases(id),component text NOT NULL CHECK(component IN ('main','transport','case')),action text NOT NULL,amount numeric NOT NULL DEFAULT 0 CHECK(amount>=0),actor_id uuid NOT NULL,payload jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.test_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_finance_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.test_employees,public.test_finance_events FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.test_finance_price(p_total numeric, p_type text, p_fee numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$ DECLARE t numeric;p numeric; BEGIN IF p_total IS NULL OR p_fee IS NULL OR p_total::text IN ('NaN','Infinity','-Infinity') OR p_fee::text IN ('NaN','Infinity','-Infinity') OR p_total<0 OR p_total>999999999 OR p_fee<0 OR p_type IS NULL OR p_type NOT IN ('fixed','percent') THEN RAISE EXCEPTION 'Invalid price or fee';END IF;t:=round(p_total,3);IF p_type='percent' AND p_fee>100 THEN RAISE EXCEPTION 'Percentage must be between 0 and 100';END IF;p:=CASE WHEN p_type='fixed' THEN round(p_fee,3) ELSE round(t*p_fee/100,3) END;IF p>t THEN RAISE EXCEPTION 'PawApp fee cannot exceed total';END IF;RETURN jsonb_build_object('total',t::text,'pawapp',p::text,'provider',(t-p)::text);END $function$;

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
END $function$;

CREATE OR REPLACE FUNCTION public.test_finance_save(p_request_id uuid, p_case_id bigint DEFAULT NULL::bigint, p_patch jsonb DEFAULT '{}'::jsonb, p_payments jsonb DEFAULT '{}'::jsonb, p_revision integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE oldc public.test_cases%rowtype;c public.test_cases%rowtype;prev public.test_finance_events%rowtype;k text;cols text;vals text;assignments text;entry jsonb;v_id bigint;v_paid numeric;v_out numeric;allowed text[]:=ARRAY['client_name','client_phone','employee_id','provider_id','service_id','service_name','fee_type','fee_value','total_amount','service_date','payment_method','client_due_date','notes','client_payment_note','source','requested_service','location','pet_type','breed','pet_age','pet_friendly','reason','vaccinated','microchipped','has_pet_id','preferred_date','appointment_at','transport_provider_id','transport_total_amount','transport_fee_type','transport_fee_value','transport_direction','transport_at','pickup_location','dropoff_location'];
BEGIN
PERFORM public.test_finance_role(true);IF p_request_id IS NULL OR jsonb_typeof(p_patch)<>'object' OR jsonb_typeof(p_payments)<>'object' THEN RAISE EXCEPTION 'Invalid save request';END IF;entry:=jsonb_build_object('case_id',p_case_id,'patch',p_patch,'payments',p_payments);PERFORM pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));SELECT * INTO prev FROM public.test_finance_events WHERE request_id=p_request_id;IF FOUND THEN IF prev.payload<>entry THEN RAISE EXCEPTION 'Request ID already used';END IF;RETURN jsonb_build_object('case_id',prev.case_id,'duplicate',true);END IF;
FOR k IN SELECT jsonb_object_keys(p_patch) LOOP IF NOT k=ANY(allowed) THEN RAISE EXCEPTION 'Unsupported case field: %',k;END IF;END LOOP;
IF p_case_id IS NOT NULL THEN SELECT * INTO oldc FROM public.test_cases WHERE id=p_case_id FOR UPDATE;IF NOT FOUND THEN RAISE EXCEPTION 'Case not found';END IF;IF p_revision IS NOT NULL AND oldc.finance_revision<>p_revision THEN RAISE EXCEPTION 'Case changed. Refresh and review before saving';END IF;c:=jsonb_populate_record(oldc,p_patch);SELECT coalesce(sum(amount),0) INTO v_paid FROM public.test_client_payments WHERE case_id=oldc.id AND component='main';SELECT coalesce(sum(amount),0) INTO v_out FROM public.test_settlements WHERE case_id=oldc.id AND component='main';IF (oldc.client_paid OR v_paid>0 OR v_out>0 OR oldc.pawapp_received_from_provider>0) AND (c.total_amount IS DISTINCT FROM oldc.total_amount OR c.fee_type IS DISTINCT FROM oldc.fee_type OR c.fee_value IS DISTINCT FROM oldc.fee_value OR c.provider_id IS DISTINCT FROM oldc.provider_id) THEN RAISE EXCEPTION 'Paid service price/provider cannot be changed without a recorded correction';END IF;SELECT coalesce(sum(amount),0) INTO v_paid FROM public.test_client_payments WHERE case_id=oldc.id AND component='transport';SELECT coalesce(sum(amount),0) INTO v_out FROM public.test_settlements WHERE case_id=oldc.id AND component='transport';IF (coalesce(oldc.transport_client_paid,false) OR v_paid>0 OR v_out>0 OR oldc.transport_pawapp_received_from_provider>0) AND (c.transport_total_amount IS DISTINCT FROM oldc.transport_total_amount OR c.transport_fee_type IS DISTINCT FROM oldc.transport_fee_type OR coalesce(c.transport_fee_value,c.transport_pawapp_amount) IS DISTINCT FROM coalesce(oldc.transport_fee_value,oldc.transport_pawapp_amount) OR c.transport_provider_id IS DISTINCT FROM oldc.transport_provider_id) THEN RAISE EXCEPTION 'Paid transport price/provider cannot be changed without a recorded correction';END IF;END IF;
SELECT string_agg(format('%I',key),','),string_agg(format('r.%I',key),','),string_agg(format('%1$I=r.%1$I',key),',') INTO cols,vals,assignments FROM jsonb_object_keys(p_patch) key;IF cols IS NULL THEN RAISE EXCEPTION 'No fields to save';END IF;
IF p_case_id IS NULL THEN IF trim(coalesce(p_patch->>'client_name',''))='' THEN RAISE EXCEPTION 'Client name is required';END IF;EXECUTE format('INSERT INTO public.test_cases(%s) SELECT %s FROM jsonb_populate_record(NULL::public.test_cases,$1) r RETURNING id',cols,vals) INTO v_id USING p_patch;ELSE EXECUTE format('UPDATE public.test_cases c SET %s FROM jsonb_populate_record(NULL::public.test_cases,$1) r WHERE c.id=$2 RETURNING c.id',assignments) INTO v_id USING p_patch,p_case_id;END IF;
SELECT * INTO c FROM public.test_cases WHERE id=v_id;FOR k IN SELECT unnest(ARRAY['main','transport']) LOOP IF p_payments ? k THEN IF k='transport' AND c.transport_total_amount<=0 THEN CONTINUE;END IF;IF coalesce((p_payments->k->>'paid')::boolean,false) THEN IF coalesce(p_payments->k->>'recipient','') NOT IN ('pawapp','provider') THEN RAISE EXCEPTION 'Choose payment recipient';END IF;IF (k='main' AND (NOT c.client_paid OR c.client_paid_to IS DISTINCT FROM p_payments->k->>'recipient')) OR (k='transport' AND (c.transport_client_paid IS DISTINCT FROM true OR c.transport_client_paid_to IS DISTINCT FROM p_payments->k->>'recipient')) THEN PERFORM public.test_finance_action(v_id,k,'client_paid',gen_random_uuid(),jsonb_build_object('recipient',p_payments->k->>'recipient','method',p_patch->>'payment_method'),NULL);END IF;ELSIF (p_payments->k->>'paid')::boolean=false THEN IF (k='main' AND c.client_paid) OR (k='transport' AND c.transport_client_paid=true) THEN RAISE EXCEPTION 'Cannot change received payment to unpaid';END IF;IF k='transport' AND c.transport_client_paid IS NULL THEN UPDATE public.test_cases SET transport_client_paid=false WHERE id=v_id;END IF;END IF;END IF;END LOOP;
SELECT * INTO c FROM public.test_cases WHERE id=v_id;IF coalesce((p_payments->'main'->>'commission_received')::boolean,false) AND c.pawapp_received_from_provider<c.pawapp_amount THEN RAISE EXCEPTION 'Use documented provider settlement to record received commission';ELSIF (p_payments->'main'->>'commission_received')::boolean=false AND c.pawapp_received_from_provider>0 THEN RAISE EXCEPTION 'Cannot clear recorded commission receipt';END IF;
INSERT INTO public.test_finance_events(request_id,case_id,component,action,actor_id,payload) VALUES(p_request_id,v_id,'case','case_saved',auth.uid(),entry);RETURN jsonb_build_object('case_id',v_id,'duplicate',false,'revision',(SELECT finance_revision FROM public.test_cases WHERE id=v_id));END $function$;

CREATE OR REPLACE FUNCTION public.test_finance_guard_case()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ DECLARE x jsonb;BEGIN IF new.total_amount IS NULL AND new.workflow_status = 'closed' AND new.client_paid IS TRUE AND new.notes LIKE '%[BULK_IMPORT:2026:7:ROW:%' THEN new.pawapp_amount:=NULL;new.provider_amount:=NULL;new.fee_type:='fixed';new.fee_value:=NULL;new.pawapp_received_from_provider:=0;IF tg_op='UPDATE' THEN new.finance_revision:=old.finance_revision+1;END IF;RETURN new;END IF;x:=public.test_finance_price(new.total_amount,coalesce(new.fee_type,'percent'),coalesce(new.fee_value,0));new.total_amount:=(x->>'total')::numeric;new.pawapp_amount:=(x->>'pawapp')::numeric;new.provider_amount:=(x->>'provider')::numeric;new.fee_type:=coalesce(new.fee_type,'percent');new.fee_value:=coalesce(new.fee_value,0);IF new.transport_total_amount>0 OR new.transport_provider_id IS NOT NULL THEN x:=public.test_finance_price(new.transport_total_amount,new.transport_fee_type,coalesce(new.transport_fee_value,new.transport_pawapp_amount,0));new.transport_total_amount:=(x->>'total')::numeric;new.transport_pawapp_amount:=(x->>'pawapp')::numeric;new.transport_provider_amount:=(x->>'provider')::numeric;ELSE new.transport_total_amount:=0;new.transport_pawapp_amount:=0;new.transport_provider_amount:=0;END IF;IF new.transport_client_paid_to IS NOT NULL AND new.transport_client_paid_to NOT IN ('pawapp','provider') THEN RAISE EXCEPTION 'Invalid transport payment recipient';END IF;IF new.transport_pawapp_received_from_provider<0 OR new.transport_pawapp_received_from_provider>new.transport_pawapp_amount OR new.pawapp_received_from_provider>new.pawapp_amount THEN RAISE EXCEPTION 'Commission receipt exceeds share';END IF;IF tg_op='UPDATE' THEN new.finance_revision:=old.finance_revision+1;END IF;RETURN new;END $function$;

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
END $function$;
REVOKE ALL ON FUNCTION public.test_finance_price(numeric,text,numeric),public.test_finance_save(uuid,bigint,jsonb,jsonb,integer),public.test_finance_action(bigint,text,text,uuid,jsonb,integer),public.test_finance_guard_case(),public.test_finance_sync_workflow() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.test_finance_save(uuid,bigint,jsonb,jsonb,integer),public.test_finance_action(bigint,text,text,uuid,jsonb,integer) TO authenticated;
CREATE TRIGGER trg_test_finance_guard BEFORE INSERT OR UPDATE ON public.test_cases FOR EACH ROW EXECUTE FUNCTION public.test_finance_guard_case();
CREATE TRIGGER trg_test_finance_workflow AFTER INSERT OR UPDATE ON public.test_cases FOR EACH ROW EXECUTE FUNCTION public.test_finance_sync_workflow();
INSERT INTO public.test_providers(id,name) VALUES('40000000-0000-4000-8000-000000000001','Fixture clinic'),('40000000-0000-4000-8000-000000000002','Other fixture clinic');
INSERT INTO public.test_services(id,provider_id,name) VALUES('40000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000001','Fixture consult');
INSERT INTO public.test_employees(id,name) VALUES('40000000-0000-4000-8000-000000000004','Fixture staff');
-- Pin synthetic website case IDs via actual receipt table, not assumptions about the identity sequence.
SELECT set_config('fixture.booking_case',(SELECT case_id::text FROM paw_web.receipts WHERE request_id='30000000-0000-4000-8000-000000000001'),false);
CREATE TABLE public.fixture_finance_baseline AS SELECT to_jsonb(c) row_data FROM public.test_cases c WHERE c.id<>current_setting('fixture.booking_case')::bigint;
REVOKE ALL ON public.fixture_finance_baseline FROM PUBLIC,anon,authenticated,service_role;
