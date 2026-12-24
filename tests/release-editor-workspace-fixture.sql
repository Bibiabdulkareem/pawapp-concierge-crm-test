\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'paw_release_fixture' THEN RAISE EXCEPTION 'Fixture only'; END IF; END $$;
-- Add synthetic columns matching the inspected LIVE schema, never copy LIVE rows.
ALTER TABLE public.test_cases ADD COLUMN service_date date,ADD COLUMN client_name text,ADD COLUMN client_phone text,ADD COLUMN service_name text,ADD COLUMN requested_service text,ADD COLUMN workflow_status text,ADD COLUMN source text,ADD COLUMN pet_type text,ADD COLUMN breed text,ADD COLUMN pet_age text,ADD COLUMN appointment_at timestamptz,ADD COLUMN preferred_date date,ADD COLUMN intake_received_at timestamptz,ADD COLUMN location text,ADD COLUMN provider_id uuid,ADD COLUMN employee_id uuid,ADD COLUMN created_at timestamptz DEFAULT now(),ADD COLUMN reason text,ADD COLUMN total_amount numeric DEFAULT 0,ADD COLUMN transport_total_amount numeric DEFAULT 0,ADD COLUMN client_paid boolean DEFAULT false,ADD COLUMN transport_client_paid boolean DEFAULT false,ADD COLUMN finance_revision int DEFAULT 0,ADD COLUMN notes text;
CREATE TABLE public.test_providers(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text,provider_type text,category text,phone text,default_fee_value numeric);
CREATE TABLE public.test_services(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),provider_id uuid,name text,default_provider_price numeric);
CREATE TABLE public.test_pet_registry(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),customer_phone text,pet_name text,pet_type text,breed text,verified boolean,notes text);
CREATE TABLE public.test_followups(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),case_id bigint,followup_at timestamptz,next_followup_at timestamptz,status text,completed_at timestamptz,notes text);
CREATE TABLE public.test_client_payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),case_id bigint,amount numeric);
CREATE TABLE public.test_settlements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),case_id bigint,amount numeric);
REVOKE ALL ON public.test_providers,public.test_services,public.test_pet_registry,public.test_followups,public.test_client_payments,public.test_settlements FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.test_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_pet_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_client_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_settlements ENABLE ROW LEVEL SECURITY;
UPDATE public.test_cases SET workflow_status='new_request',client_name='Fixture web request',notes='PRIVATE_FINANCE_SENTINEL' WHERE id=900001;
INSERT INTO public.test_cases(id,fixture_protected,workflow_status,client_name,total_amount,reason) VALUES (900002,'untouched','new_request','Paid fixture',25,'Website request reason'),(900003,'untouched','new_request','Nonwebsite fixture',0,'private reason'),(900004,'untouched','new_request','Payment fixture',0,'Website request reason'),(900005,'untouched','new_request','Settlement fixture',0,'Website request reason');
INSERT INTO paw_web.inbox(case_id,service,src,consent) VALUES (900002,'clinic','web',false),(900004,'clinic','web',false),(900005,'clinic','web',false);
INSERT INTO public.test_client_payments(case_id,amount) VALUES(900004,3);
INSERT INTO public.test_settlements(case_id,amount) VALUES(900005,3);
INSERT INTO public.test_providers(name,default_fee_value) VALUES('Fixture provider',99);
INSERT INTO public.test_services(name,default_provider_price) VALUES('Fixture service',99);
INSERT INTO public.test_pet_registry(pet_name,notes) VALUES('Fixture pet','PRIVATE_FINANCE_SENTINEL');
INSERT INTO public.test_followups(case_id,status,notes) VALUES(900001,'pending','PRIVATE_FINANCE_SENTINEL');
-- Re-enable the synthetic QA account after the preceding revocation test. This is not real activation.
UPDATE public.test_employee_access SET is_active=true WHERE email='qa@fixture.invalid';
INSERT INTO public.test_employee_access(email,role) VALUES('marketing@fixture.invalid','marketing_manager'),('accountant@fixture.invalid','accountant'),('read@fixture.invalid','read_only');
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('00000000-0000-4000-8000-000000000011','marketing@fixture.invalid',now()),('00000000-0000-4000-8000-000000000012','accountant@fixture.invalid',now()),('00000000-0000-4000-8000-000000000013','read@fixture.invalid',now());
INSERT INTO auth.sessions(id,user_id) VALUES('10000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000011'),('10000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000012'),('10000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000013');
-- Synthetic completed verification records for testing role-specific editor decisions only.
INSERT INTO paw_security.email_stepup(user_id,password_session,email,verified_at,otp_session) VALUES
('00000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000011','marketing@fixture.invalid',now(),'20000000-0000-4000-8000-000000000011'),
('00000000-0000-4000-8000-000000000012','10000000-0000-4000-8000-000000000012','accountant@fixture.invalid',now(),'20000000-0000-4000-8000-000000000012'),
('00000000-0000-4000-8000-000000000013','10000000-0000-4000-8000-000000000013','read@fixture.invalid',now(),'20000000-0000-4000-8000-000000000013');
