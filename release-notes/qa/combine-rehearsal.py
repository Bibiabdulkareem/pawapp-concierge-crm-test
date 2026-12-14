#!/usr/bin/env python3
"""Combine the actual rollback-only drafts for a disposable local PG job."""
from pathlib import Path
import re
root=Path("release-notes")
parts=["auth-roles","schema-only","finance","reporting","connection-rpcs"]
out=["BEGIN;"]
for part in parts:
    p=root/f"20261214-{part}.rehearsal.sql"
    s=p.read_text()
    assert len(re.findall(r"^BEGIN;\s*$",s,re.M))==1,part
    assert len(re.findall(r"^ROLLBACK;\s*$",s,re.M))==1,part
    assert not re.search(r"^COMMIT\s*;",s,re.M|re.I),part
    s=re.sub(r"^BEGIN;[ \t]*$", "",s,count=1,flags=re.M)
    s=re.sub(r"^ROLLBACK;[ \t]*$", "",s,count=1,flags=re.M)
    out.append(s)
out.append("""
DO $qa$
BEGIN
  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname IN (
      'test_case_link_attribution','test_case_marketing_attribution','test_employee_monthly_targets',
      'test_google_connections','test_google_oauth_states','test_meta_whatsapp_metric_events',
      'test_meta_whatsapp_referrals','test_monthly_targets','test_pawapp_pet_id_links',
      'test_snap_connection','test_snap_oauth_states','test_tiktok_connection','test_tiktok_invites',
      'test_tiktok_oauth_states') AND c.relrowsecurity)<>14
      THEN RAISE EXCEPTION 'Expected 14 new RLS-enabled tables'; END IF;
  IF (SELECT count(*) FROM paw_security.admin_auth_policy WHERE method='email')<>1
      THEN RAISE EXCEPTION 'Expected one eligible synthetic admin email policy'; END IF;
  IF has_function_privilege('anon','public.test_google_connection_get(text)','EXECUTE')
      OR has_function_privilege('authenticated','public.test_google_connection_get(text)','EXECUTE')
      THEN RAISE EXCEPTION 'Credential reader exposed to client'; END IF;
  IF (SELECT count(*) FROM public.test_employee_access)<>1 THEN
      RAISE EXCEPTION 'Fixture account count changed'; END IF;
END;
$qa$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","session_id":"20000000-0000-4000-8000-000000000001","aal":"aal1"}',true);
DO $qa_auth$
BEGIN
  IF public.test_my_auth_method() IS DISTINCT FROM 'email' THEN
      RAISE EXCEPTION 'Existing eligible admin should select email verification'; END IF;
  IF public.is_test_admin() OR public.paw_test_email_stepup_status() THEN
      RAISE EXCEPTION 'Unverified session obtained admin access'; END IF;
END;
$qa_auth$;
RESET ROLE;
ROLLBACK;
DO $qa_rollback$
BEGIN
  IF to_regclass('public.test_monthly_targets') IS NOT NULL
     OR to_regnamespace('paw_security') IS NOT NULL
     OR (SELECT count(*) FROM public.test_employee_access)<>1 THEN
      RAISE EXCEPTION 'Rollback did not preserve fixture baseline'; END IF;
END;
$qa_rollback$;
SELECT 'Combined DDL, RLS creation, unverified admin denial and rollback: PASS' AS result;
""")
Path("/tmp/pawapp-combined-rehearsal.sql").write_text("\n".join(out))
