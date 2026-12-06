-- TEST-only rollback before any Google authorization is saved.
-- Never execute against LIVE or with existing Google state/credentials.
begin;
do $guard$ begin
 if exists(select 1 from public.test_google_connections) or exists(select 1 from public.test_google_oauth_states) then raise exception 'Refusing rollback of populated Google storage'; end if;
end $guard$;
drop function public.test_google_connection_get(text);
drop function public.test_google_connection_save(text,text);
drop function public.test_google_oauth_consume(text);
drop function public.test_google_oauth_begin(text,text,uuid,uuid,text,timestamptz);
drop function public.test_google_oauth_admin_active(uuid,uuid);
drop table public.test_google_connections;
drop table public.test_google_oauth_states;
commit;
