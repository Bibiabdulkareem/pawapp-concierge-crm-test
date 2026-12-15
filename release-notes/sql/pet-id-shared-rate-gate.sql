-- QA proposal only. Never auto-apply to LIVE.
-- One singleton; no customer information. Atomic 5-second admission interval.
BEGIN;
CREATE TABLE public.paw_pet_id_rate_gate (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  next_allowed_at timestamptz NOT NULL DEFAULT '-infinity'
);
INSERT INTO public.paw_pet_id_rate_gate(singleton) VALUES (true);
ALTER TABLE public.paw_pet_id_rate_gate ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.paw_pet_id_rate_gate FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT (singleton, next_allowed_at), UPDATE (next_allowed_at) ON public.paw_pet_id_rate_gate TO service_role;
CREATE POLICY pet_id_gate_select ON public.paw_pet_id_rate_gate FOR SELECT TO service_role USING (singleton);
CREATE POLICY pet_id_gate_update ON public.paw_pet_id_rate_gate FOR UPDATE TO service_role USING (singleton) WITH CHECK (singleton);
CREATE FUNCTION public.paw_pet_id_claim_slot() RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE admitted boolean;
BEGIN
  UPDATE public.paw_pet_id_rate_gate
     SET next_allowed_at = clock_timestamp() + interval '5 seconds'
   WHERE singleton = true AND next_allowed_at <= clock_timestamp()
   RETURNING true INTO admitted;
  RETURN coalesce(admitted, false);
END;
$$;
REVOKE ALL ON FUNCTION public.paw_pet_id_claim_slot() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.paw_pet_id_claim_slot() TO service_role;
COMMIT;
-- Rollback, only with separate approval and after disabling the Edge Function:
-- DROP FUNCTION public.paw_pet_id_claim_slot();
-- DROP TABLE public.paw_pet_id_rate_gate;
