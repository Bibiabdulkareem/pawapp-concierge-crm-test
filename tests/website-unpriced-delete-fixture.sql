-- Local disposable PostgreSQL only.
create role anon;create role authenticated;
create schema auth;create schema paw_web;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('fixture.uid',true),'')::uuid$$;
create function public.test_finance_role(boolean) returns text language sql as $$select current_setting('fixture.role',true)$$;
create function public.is_test_admin() returns boolean language sql as $$select current_setting('fixture.verified',true)='yes'$$;
create table public.test_cases(id bigint primary key,source text,workflow_status text,finance_revision integer,total_amount numeric,pawapp_amount numeric,provider_amount numeric,transport_total_amount numeric,transport_pawapp_amount numeric,transport_provider_amount numeric,transport_provider_id uuid,client_paid boolean,transport_client_paid boolean,pawapp_received_from_provider numeric,transport_pawapp_received_from_provider numeric);
create table public.test_website_receipts(case_id bigint references public.test_cases(id));
create table paw_web.receipts(case_id bigint references public.test_cases(id));
create table public.test_client_payments(case_id bigint,amount numeric);
create table public.test_settlements(case_id bigint,amount numeric);
create table public.test_finance_events(case_id bigint,amount numeric,action text);
create table public.test_provider_period_settlements(case_ids bigint[]);
create table public.test_installment_schedule(case_id bigint);
create table public.test_transport_jobs(case_id bigint);
create table public.test_followups(case_id bigint,status text,completed_at timestamptz);
create table public.test_case_attachments(case_id bigint);
\ir ../release-notes/website-unpriced-remove-test.sql
\ir ../release-notes/website-unpriced-remove-live.sql
insert into public.test_cases(id,source,workflow_status,finance_revision,total_amount) select x,case when x=20 then 'website' else 'booking_form_test' end,case when x=2 then 'provider_confirmed' when x=10 then 'appointment_completed' else 'new_request' end,1,case when x=3 then 1 else 0 end from generate_series(1,20) x;
insert into public.test_website_receipts select id from public.test_cases where id not in (9,20);
insert into paw_web.receipts values(20);
insert into public.test_client_payments values(4,1);
insert into public.test_settlements values(5,1);
insert into public.test_finance_events values(2,0,'website_bundle'),(6,1,'client_paid');
insert into public.test_provider_period_settlements values(array[7]::bigint[]);
insert into public.test_installment_schedule values(8);insert into public.test_transport_jobs values(11);
insert into public.test_followups values(1,'pending',null),(2,'pending',null),(2,'done',now());
insert into public.test_case_attachments values(1);
select set_config('fixture.uid','00000000-0000-0000-0000-000000000001',false),set_config('fixture.role','admin',false),set_config('fixture.verified','yes',false);
set role authenticated;
do $$ declare n bigint; r jsonb; begin
 if has_function_privilege('anon','public.paw_test_discard_unpriced_website_request(bigint,integer)','EXECUTE') then raise exception 'anon has execute';end if;
 foreach n in array array[3,4,5,6,7,8,9,10,11]::bigint[] loop
  begin perform public.paw_test_discard_unpriced_website_request(n,1);raise exception 'UNEXPECTED_SUCCESS';exception when others then if sqlerrm='UNEXPECTED_SUCCESS' then raise;end if;end;
 end loop;
 begin perform public.paw_test_discard_unpriced_website_request(1,0);raise exception 'UNEXPECTED_SUCCESS';exception when others then if sqlerrm='UNEXPECTED_SUCCESS' then raise;end if;end;
 perform set_config('fixture.role','operations',false);
 begin perform public.paw_test_discard_unpriced_website_request(1,1);raise exception 'UNEXPECTED_SUCCESS';exception when others then if sqlerrm='UNEXPECTED_SUCCESS' then raise;end if;end;
 perform set_config('fixture.role','admin',false);perform set_config('fixture.verified','no',false);
 begin perform public.paw_test_discard_unpriced_website_request(1,1);raise exception 'UNEXPECTED_SUCCESS';exception when others then if sqlerrm='UNEXPECTED_SUCCESS' then raise;end if;end;
 perform set_config('fixture.verified','yes',false);
 perform public.paw_test_discard_unpriced_website_request(1,1);perform public.paw_test_discard_unpriced_website_request(2,1);perform public.paw_live_discard_unpriced_website_request(20,1);
 r:=public.paw_test_discard_unpriced_website_request(1,1);if not (r->>'duplicate')::boolean then raise exception 'retry';end if;
end $$;
reset role;
do $$ begin
 if (select count(*) from public.test_cases where workflow_status='cancelled')<>3 then raise exception 'bad changed count';end if;
 if (select count(*) from public.test_cases)<>20 or (select count(*) from public.test_website_receipts)<>18 or (select count(*) from paw_web.receipts)<>1 or (select count(*) from public.test_case_attachments)<>1 or (select count(*) from public.test_client_payments)<>1 or (select count(*) from public.test_settlements)<>1 or (select count(*) from public.test_finance_events)<>2 then raise exception 'protected data changed';end if;
 if exists(select 1 from public.test_followups where status='pending') or (select count(*) from public.test_followups where status='done')<>1 then raise exception 'followups';end if;
 raise notice 'PASS synthetic SQL: new/scheduled, repeat, stale revision, financial protection, linked jobs, admin/MFA, preserved rows';
end $$;
