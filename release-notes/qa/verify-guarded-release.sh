#!/usr/bin/env bash
set -euo pipefail
candidate=release-notes/20261214-system-only-release.sql
gate="SET pawapp.release_authorization = '20261214-system-only-v1';"
psql_fixture(){ docker exec -i "$PG_CONTAINER" psql -X -v ON_ERROR_STOP=1 -U postgres -d rehearsal "$@"; }
# Fail-closed without the execution gate.
if psql_fixture < "$candidate" > /tmp/pawapp-gate-negative.log 2>&1; then
  echo "FAIL: release unexpectedly ran without explicit gate" >&2; exit 1
fi
grep -q 'Explicit release execution gate is not set' /tmp/pawapp-gate-negative.log
echo "Missing execution gate: correctly denied"
# Deliberately introduce a financial-row mutation in the disposable fixture.
python3 - <<'PY'
from pathlib import Path
s=Path("release-notes/20261214-system-only-release.sql").read_text()
marker="-- PAWAPP_RELEASE_INVARIANT_CHECK"
assert s.count(marker)==1
s=s.replace(marker,"UPDATE public.test_cases SET total_amount=999.999 WHERE id=100001;\n"+marker)
Path("/tmp/pawapp-mutated-release.sql").write_text(s)
PY
if (printf '%s\n' "$gate"; cat /tmp/pawapp-mutated-release.sql) | psql_fixture > /tmp/pawapp-data-negative.log 2>&1; then
  echo "FAIL: changed business row was committed" >&2; exit 1
fi
if ! grep -q 'Protected LIVE table changed: test_cases' /tmp/pawapp-data-negative.log; then
  tail -n 18 /tmp/pawapp-data-negative.log >&2; exit 1
fi
psql_fixture <<'SQL'
DO $qa$
BEGIN
 IF to_regnamespace('paw_security') IS NOT NULL OR (SELECT total_amount FROM public.test_cases WHERE id=100001) IS DISTINCT FROM 100.125::numeric THEN
   RAISE EXCEPTION 'Failed transaction changed the baseline';
 END IF;
END;
$qa$;
SQL
echo "Intentional financial mutation: correctly rejected and rolled back"
# Execute the exact guarded production-shaped file, with COMMIT, only on fixture.
(printf '%s\n' "$gate"; cat "$candidate") | psql_fixture
psql_fixture <<'SQL'
DO $qa$
BEGIN
 IF (SELECT total_amount FROM public.test_cases WHERE id=100001) IS DISTINCT FROM 100.125::numeric
    OR (SELECT sum(amount) FROM public.test_client_payments) IS DISTINCT FROM 50.125::numeric
    OR (SELECT sum(amount) FROM public.test_settlements) IS DISTINCT FROM 10.125::numeric
    OR (SELECT count(*) FROM public.test_employee_access) <> 1
    OR (SELECT count(*) FROM public.test_pet_registry) <> 1
    OR (SELECT count(*) FROM public.test_followups) <> 1
    OR (SELECT count(*) FROM paw_security.admin_auth_policy WHERE method='email') <> 1
    OR (SELECT count(*) FROM public.test_pawapp_pet_id_links) <> 0 THEN
   RAISE EXCEPTION 'Post-commit fixture invariants failed';
 END IF;
END;
$qa$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","session_id":"20000000-0000-4000-8000-000000000001","aal":"aal1"}',false);
DO $qa$
BEGIN
 IF public.test_my_auth_method() IS DISTINCT FROM 'email' OR public.is_test_admin() OR public.paw_test_email_stepup_status() THEN
   RAISE EXCEPTION 'Admin email enrollment or unverified-session check failed';
 END IF;
END;
$qa$;
RESET ROLE;
SELECT 'Exact guarded COMMIT, original rows, negative mutation and admin checks: PASS' AS result;
SQL
