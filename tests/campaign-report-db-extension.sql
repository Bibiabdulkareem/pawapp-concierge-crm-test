ALTER TABLE public.test_cases ADD COLUMN client_paid_to text,ADD COLUMN pawapp_received_from_provider numeric,ADD COLUMN transport_total_amount numeric,ADD COLUMN transport_pawapp_amount numeric,ADD COLUMN transport_client_paid boolean,ADD COLUMN transport_client_paid_to text,ADD COLUMN transport_pawapp_received_from_provider numeric,ADD COLUMN transport_provider_id text;
CREATE TABLE public.test_client_payments(case_id bigint REFERENCES public.test_cases(id),component text,amount numeric);
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('qa.actor',true),'')::uuid$$;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE FUNCTION public.can_test_manage_marketing() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT auth.uid() IN ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002')$$;
REVOKE ALL ON FUNCTION public.can_test_manage_marketing() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_test_manage_marketing() TO authenticated;
