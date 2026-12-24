const assert=require('node:assert/strict'),fs=require('node:fs');
const source=fs.readFileSync('release-notes/prelive-candidate/website-live-intake/index.ts','utf8');
const sql=fs.readFileSync('release-notes/prelive-candidate/03-website-intake.sql','utf8');
for(const s of ["https://faireklbtnbcvvgiyyxd.supabase.co","https://pawapp.net","https://www.pawapp.net","WEBSITE_LIVE_INTAKE_ENABLED","WEBSITE_LIVE_PUBLIC_ORIGIN","db.rpc('paw_live_website_v2'","const path='website-live/'","test-case-attachments","upsert:false","SUPABASE_SERVICE_ROLE_KEY","maxResolutionInMP:3","maxMemoryUsageInMB:64","await invoke(false)","await invoke(true)"])assert.ok(source.includes(s),s);
for(const s of ['fccvnotgsmxirhztveai','website-test-intake','paw_website_test_v2','website-test/','pawapp-website-qa.onrender.com'])assert.ok(!source.includes(s),s);
assert.ok(sql.includes("name='website-live/'")&&sql.includes("FUNCTION public.paw_live_website_v2(payload jsonb, photo text, finalize boolean)")&&sql.includes('TO service_role'));
assert.ok(source.indexOf("WEBSITE_LIVE_INTAKE_ENABLED")<source.indexOf("createClient(project,"));
console.log('PASS: production intake source, SQL route, storage path, environment and activation guards aligned; static checks only, no network or deployed E2E');
