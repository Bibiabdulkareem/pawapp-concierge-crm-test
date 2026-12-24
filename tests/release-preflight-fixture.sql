\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'paw_release_fixture' THEN RAISE EXCEPTION 'Fixture only'; END IF; END $$;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE TABLE public.test_cases (id bigint PRIMARY KEY, fixture_protected text NOT NULL);
INSERT INTO public.test_cases VALUES (900001,'untouched');
REVOKE ALL ON public.test_cases FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE public.test_cases ENABLE ROW LEVEL SECURITY;
