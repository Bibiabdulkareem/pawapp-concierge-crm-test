-- CRM-WEB-DELETE-01: operational removal only; no physical deletion.
create or replace function public.paw_test_discard_unpriced_website_request(p_case_id bigint,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.test_cases%rowtype;
begin
 if auth.uid() is null or public.test_finance_role(true) is distinct from 'admin' or not coalesce(public.is_test_admin(),false) then raise exception 'Verified admin access required' using errcode='42501';end if;
 if p_case_id is null or p_revision is null then raise exception 'Refresh and select a request';end if;
 select * into c from public.test_cases x where x.id=p_case_id and x.source='booking_form_test' and exists(select 1 from public.test_website_receipts w where w.case_id=x.id) for update;
 if not found then raise exception 'Website request not found';end if;
 if c.workflow_status='cancelled' then return jsonb_build_object('id',c.id,'workflow_status','cancelled','duplicate',true);end if;
 if c.finance_revision is distinct from p_revision then raise exception 'Request changed. Refresh before removing';end if;
 if c.workflow_status not in ('new_request','client_contacted','provider_confirmed','doctor_confirmed') then raise exception 'Completed requests require review';end if;
 if coalesce(c.total_amount,0)<>0 or coalesce(c.pawapp_amount,0)<>0 or coalesce(c.provider_amount,0)<>0
 or coalesce(c.transport_total_amount,0)<>0 or coalesce(c.transport_pawapp_amount,0)<>0 or coalesce(c.transport_provider_amount,0)<>0 or c.transport_provider_id is not null
 or coalesce(c.client_paid,false) or coalesce(c.transport_client_paid,false)
 or coalesce(c.pawapp_received_from_provider,0)<>0 or coalesce(c.transport_pawapp_received_from_provider,0)<>0
 or exists(select 1 from public.test_client_payments a where a.case_id=c.id)
 or exists(select 1 from public.test_settlements a where a.case_id=c.id)
 or exists(select 1 from public.test_finance_events a where a.case_id=c.id and (a.amount<>0 or a.action not in ('case_saved','website_bundle')))
 or exists(select 1 from public.test_provider_period_settlements a where c.id=any(a.case_ids))
 or exists(select 1 from public.test_installment_schedule a where a.case_id=c.id)
 or exists(select 1 from public.test_transport_jobs a where a.case_id=c.id)
 then raise exception 'Request has a price, payment, settlement or linked operation; financial review required';end if;
 update public.test_cases set workflow_status='cancelled' where id=c.id;
 update public.test_followups set status='cancelled',completed_at=coalesce(completed_at,now()) where case_id=c.id and status not in ('done','cancelled');
 return jsonb_build_object('id',c.id,'workflow_status','cancelled','duplicate',false);
end $$;
revoke all on function public.paw_test_discard_unpriced_website_request(bigint,integer) from public,anon,authenticated;
grant execute on function public.paw_test_discard_unpriced_website_request(bigint,integer) to authenticated;
