"""Real local Auth, real browser, synthetic fixtures. Never connects to hosted PawApp.
Only the local email sink supplies codes. The tested app is the exact staged release
with its API origin and SDK assets routed to localhost. This is not a production
SMTP test or a complete dashboard regression.
"""
import sys,os,re,json,time,secrets,shutil,pathlib,subprocess,threading,urllib.request as ur,urllib.error,urllib.parse,http.server,functools,tomllib
from playwright.sync_api import sync_playwright,expect
root=pathlib.Path.cwd()
cli=pathlib.Path(sys.argv[1]).resolve()
work=pathlib.Path(sys.argv[2]).resolve()
local=work/"local"; local.mkdir()
env={k:v for k,v in os.environ.items() if not k.startswith(("SUPABASE_","PG"))}
roles=("admin","operations","accountant","marketing_manager","read_only")
stage="setup"
def check(ok,msg):
    if not ok: raise RuntimeError(msg)
def run(args,where=local,sql=None):
    p=subprocess.run(list(map(str,args)),cwd=where,env=env,input=sql,text=True,capture_output=True)
    if p.returncode:
        print("Command failed:",pathlib.Path(args[0]).name,"exit",p.returncode,flush=True)
        safe=[s[:240] for s in p.stderr.splitlines() if re.match(r"^(ERROR:|Error:|failed to |psql: error:)",s,re.I) and not re.search(r"password|token|secret|eyJ|://",s,re.I)]
        if safe: print(safe[-1],flush=True)
        raise RuntimeError("subprocess failed")
    return p.stdout
def safe_url(s):
    check(urllib.parse.urlparse(s).hostname in ("localhost","127.0.0.1","::1"),"non-local endpoint")
    return s
def req(url,data=None,key=None,token=None):
    h={"Content-Type":"application/json"}
    if key: h["apikey"]=key
    if token or (key and key.startswith("eyJ")): h["Authorization"]="Bearer "+(token or key)
    r=ur.Request(safe_url(url),data=None if data is None else json.dumps(data).encode(),headers=h)
    try:
        with ur.urlopen(r,timeout=15) as p: return p.status,json.loads(p.read())
    except urllib.error.HTTPError as e:
        return e.code,None
def patch_section(cfg,name,values):
    m=re.search(r"(?m)^\["+re.escape(name)+r"\]\s*\n",cfg)
    check(m is not None,"missing config section "+name)
    next_section=re.search(r"(?m)^\[",cfg[m.end():])
    end=m.end()+next_section.start() if next_section else len(cfg)
    body=cfg[m.end():end]
    for k,v in values.items():
        body,n=re.subn(r"(?m)^\s*"+k+r"\s*=.*$",k+" = "+v,body,count=1)
        if not n: body+="\n"+k+" = "+v+"\n"
    return cfg[:m.end()]+body+cfg[end:]
def psql(sql):
    run(["psql","-X","-v","ON_ERROR_STOP=1",db],sql=sql)
def otp(email):
    import html
    deadline=time.monotonic()+50
    observed={"list_status":None,"messages":0,"recipient_matches":0,"detail_status":None,"marker_present":False,"eight_digit_present":False,"six_digit_present":False,"expected_subject":False}
    while time.monotonic()<deadline:
        st,body=req(mail+"/api/v1/messages?limit=50")
        observed["list_status"]=st
        if st==200 and isinstance(body,dict):
            messages=body.get("messages") or []
            observed["messages"]=len(messages)
            for m in messages:
                recipients=[str(x.get("Address","")).strip().lower() for x in (m.get("To") or []) if isinstance(x,dict)]
                if email.lower() not in recipients:
                    continue
                observed["recipient_matches"]+=1
                st,d=req(mail+"/api/v1/message/"+urllib.parse.quote(str(m["ID"]),safe=""))
                observed["detail_status"]=st
                if st!=200 or not isinstance(d,dict):
                    continue
                subject=str(d.get("Subject") or m.get("Subject") or "")
                text=html.unescape(str(d.get("Text") or "")+" "+re.sub(r"<[^>]+>"," ",str(d.get("HTML") or "")))
                text=re.sub(r"\s+"," ",text)
                observed["marker_present"]="PAWAPP-QA-CODE" in text
                observed["expected_subject"]="Local QA" in subject
                observed["eight_digit_present"]=bool(re.search(r"(?<!\d)\d{8}(?!\d)",text))
                observed["six_digit_present"]=bool(re.search(r"(?<!\d)\d{6}(?!\d)",text))
                match=re.search(r"PAWAPP-QA-CODE\s*:\s*([0-9]{8})(?!\d)",text)
                if match:
                    print("Local email sink received matching verification template; OTP length=8.",flush=True)
                    return match.group(1)
                # Local Auth may use its default email instead of our subject/template.
                # The message is from a fresh, isolated capture inbox addressed to
                # this synthetic account. Strip URLs before extracting a standalone
                # eight-digit code. The actual Auth API must still verify it.
                if sum(any(str(a.get('Address','')).strip().lower()==email.lower() for a in (m2.get('To') or []) if isinstance(a,dict)) for m2 in messages)==1 or observed["expected_subject"]:
                    plain=re.sub(r'https?://[^\s<>]+',' ',text)
                    candidates=set(re.findall(r"(?<![A-Za-z0-9])\d{8}(?![A-Za-z0-9])",plain))
                    if len(candidates)==1:
                        print("Local email sink: unique standalone eight-digit token for the synthetic recipient.",flush=True)
                        return candidates.pop()
                    observed["standalone_candidates"]=len(candidates)
        time.sleep(.5)
    print("Local email diagnostics (no message body or token): "+json.dumps(observed),flush=True)
    raise RuntimeError("local email code not found")
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
server=None
try:
    changed=run(["git","diff","--name-only","2b3f86e023aa8686a98832cdcf88bcdd81455ea5","HEAD","--","live","release-notes/20261214-system-only-release.sql","release-notes/edge-functions"],root).splitlines()
    check(set(changed)=={"live/report-export.js","live/accountant-report-v2.js","live/finance-ui.js","live/index.html"},"unexpected release changes")
    print("PASS: only four authorized export-related files changed; SQL and integrations unchanged.",flush=True)
    stage="JavaScript syntax preflight"
    for name in ("finance-ui.js","accountant-report-v2.js","finance-entry.js","paw-assistant.js","report-export.js"):
        stage="JavaScript syntax: "+name
        run(["node","--check",root/"live"/name],root)
    print("PASS: JavaScript syntax for all five reporting scripts.",flush=True)
    stage="init compatible CLI"
    run([cli,"init","--help"]);run([cli,"init"])
    print("Compatible CLI initialized; config exists:",(local/"supabase/config.toml").is_file(),flush=True)
    cfgpath=local/"supabase/config.toml"
    stage="configure local email capture"
    cfg=patch_section(cfgpath.read_text(),"auth",{"site_url":'"http://127.0.0.1:8765"',"additional_redirect_urls":'["http://127.0.0.1:8765"]'})
    cfg=patch_section(cfg,"auth.email",{"enable_confirmations":"true","otp_length":"8","otp_expiry":"300","max_frequency":'"1s"'})
    if "rate_limit" in tomllib.loads(cfg)["auth"]:
        cfg=patch_section(cfg,"auth.rate_limit",{"email_sent":"100","sign_in_sign_ups":"100","token_verifications":"100"})
    cfg+="\n[auth.email.template.magic_link]\nsubject = \"Local QA\"\ncontent_path = \"./supabase/templates/qa.html\"\n\n[auth.email.template.confirmation]\nsubject = \"Local QA confirmation\"\ncontent_path = \"./supabase/templates/qa.html\"\n"
    parsed=tomllib.loads(cfg)
    check(not parsed["auth"]["email"].get("smtp",{}).get("enabled",False),"external SMTP forbidden")
    cfgpath.write_text(cfg)
    templates=local/"supabase/templates";templates.mkdir(exist_ok=True)
    (templates/"qa.html").write_text("<p>PAWAPP-QA-CODE: {{ .Token }}</p>")
    stage="start local Supabase"
    run([cli,"start","--help"]);run([cli,"start"])
    run([cli,"status","--help"])
    info=json.loads(run([cli,"status","--output","json"]))
    api=safe_url(info["API_URL"]).rstrip("/")
    db=safe_url(info["DB_URL"])
    mail=safe_url(info.get("MAILPIT_URL") or info.get("INBUCKET_URL") or "http://127.0.0.1:54324").rstrip("/")
    anon=info.get("ANON_KEY") or info["PUBLISHABLE_KEY"]
    service=info.get("SERVICE_ROLE_KEY") or info["SECRET_KEY"]
    stage="real Auth synthetic accounts"
    users={}
    for role in roles:
        email="qa-"+role.replace("_","-")+"@example.com";password="Qa!"+secrets.token_urlsafe(24)+"9z"
        st,b=req(api+"/auth/v1/admin/users",{"email":email,"password":password,"email_confirm":True},service)
        check(st in (200,201) and b and b.get("id"),"local create user "+role+" HTTP "+str(st))
        uid=b["id"];check(re.fullmatch(r"[0-9a-f-]{36}",uid),"synthetic UUID")
        users[role]=(email,password,uid)
    print("Actual local Auth created five synthetic staff identities.")
    stage="apply release to synthetic fixture"
    fixture=(root/"release-notes/qa/schema-fixture.sql").read_text()
    fixture=fixture[fixture.index('CREATE TABLE public."test_activity_log"'):]
    fixture,n=re.subn(r"INSERT INTO auth\.users\([^;]+;","",fixture,count=1,flags=re.S)
    check(n==1,"fixture Auth insert not removed")
    fixture=fixture.replace("10000000-0000-4000-8000-000000000001",users["admin"][2]).replace("qa-admin@example.invalid",users["admin"][0])
    fixture+="\nGRANT SELECT ON public.test_cases TO authenticated;\nCREATE POLICY qa_fixture_case_read ON public.test_cases FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);\n"
    # Reproduce the legacy LIVE mismatch with synthetic cases only: paid/new and completed/partial.
    from datetime import datetime
    from zoneinfo import ZoneInfo
    qa_day=datetime.now(ZoneInfo("Asia/Kuwait")).date().isoformat()
    qa_month=qa_day[:7]
    fixture+="\nUPDATE public.test_cases SET service_date='"+qa_day+"',workflow_status='new_request',fee_type='fixed',fee_value=10.125,client_paid=true,client_paid_to='pawapp' WHERE id=100001;\n"
    fixture+="UPDATE public.test_client_payments SET amount=100.125 WHERE case_id=100001 AND component='main';\n"
    fixture+="INSERT INTO public.test_cases(id,service_date,client_name,provider_id,service_id,employee_id,service_name,fee_type,fee_value,total_amount,pawapp_amount,provider_amount,client_paid,client_paid_to,workflow_status) SELECT 100002,service_date,'QA partial payment',provider_id,service_id,employee_id,service_name,'fixed',15.000,75.000,15.000,60.000,false,'pawapp','appointment_completed' FROM public.test_cases WHERE id=100001;\n"
    fixture+="INSERT INTO public.test_client_payments(case_id,component,amount) VALUES (100002,'main',20.000);\n"
    psql(fixture)
    # Restore the existing LIVE *function contract*, not any LIVE records.
    # The synthetic schema previously had only a stub role function; the
    # read-only snapshot was missing. The release replaces the role function.
    psql("""CREATE OR REPLACE FUNCTION public.test_finance_snapshot()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
 AS $function$ BEGIN
 PERFORM public.test_finance_role(false);
 RETURN jsonb_build_object('version','finance-v3','as_of',now(),
 'cases',coalesce((SELECT jsonb_agg(to_jsonb(c)||jsonb_build_object(
 'main_paid_recorded',coalesce((SELECT sum(amount) FROM public.test_client_payments p WHERE p.case_id=c.id AND p.component='main'),0)::text,
 'transport_paid_recorded',coalesce((SELECT sum(amount) FROM public.test_client_payments p WHERE p.case_id=c.id AND p.component='transport'),0)::text,
 'main_provider_paid',coalesce((SELECT sum(amount) FROM public.test_settlements p WHERE p.case_id=c.id AND p.component='main'),0)::text,
 'transport_provider_paid',coalesce((SELECT sum(amount) FROM public.test_settlements p WHERE p.case_id=c.id AND p.component='transport'),0)::text) ORDER BY c.id) FROM public.test_cases c),'[]'::jsonb),
 'providers',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.created_at) FROM public.test_providers p),'[]'::jsonb),
 'services',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.created_at) FROM public.test_services s),'[]'::jsonb),
 'employees',coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.name) FROM public.test_employees e),'[]'::jsonb),
 'followups',coalesce((SELECT jsonb_agg(to_jsonb(f) ORDER BY f.followup_at) FROM public.test_followups f),'[]'::jsonb));
 END $function$;
 REVOKE ALL ON FUNCTION public.test_finance_snapshot() FROM PUBLIC, anon;
 GRANT EXECUTE ON FUNCTION public.test_finance_snapshot() TO authenticated;
 """)
    release=(root/"release-notes/20261214-system-only-release.sql").read_text()
    release=release.replace("\nBEGIN;\n","\nBEGIN;\nSET LOCAL pawapp.release_authorization = '20261214-system-only-v1';\n",1)
    psql(release)
    psql("INSERT INTO public.test_monthly_targets(month,amount) VALUES ('"+qa_month+"-01',50.000);")
    fingerprint_sql="SELECT md5(jsonb_build_array((SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM public.test_cases c),(SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM public.test_client_payments p),(SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM public.test_settlements s),(SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM public.test_provider_period_settlements p),(SELECT jsonb_agg(to_jsonb(t) ORDER BY month) FROM public.test_monthly_targets t))::text);"
    before_reports=run(["psql","-X","-At","-v","ON_ERROR_STOP=1",db],sql=fingerprint_sql)
    for role in roles[1:]:
        email,_,uid=users[role]
        psql("INSERT INTO public.test_employee_access(auth_user_id,email,role,is_active) VALUES ('"+uid+"','"+email+"','"+role+"',true);")
    psql("NOTIFY pgrst, 'reload schema';")
    print("Exact release SQL applied to real local database with synthetic data.")
    stage="serve isolated candidate"
    site=work/"site";shutil.copytree(root/"live",site)
    keys=set()
    for f in site.rglob("*.js"): keys.update(re.findall(r"sb_publishable_[A-Za-z0-9_-]+",f.read_text()))
    check(len(keys)==1,"unexpected public key inventory")
    live="faireklbtnbcvvgiyyxd.supabase.co";test="fccvnotgsmxirhztveai.supabase.co"
    for f in site.rglob("*"):
        if f.is_file() and f.suffix in (".html",".js",".mjs"):
            s=f.read_text().replace("https://"+live,api)
            for k in keys:s=s.replace(k,anon)
            s=s.replace("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2","qa-supabase.js").replace("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js","qa-xlsx.js")
            f.write_text(s)
    for url,name in (("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js","qa-supabase.js"),("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js","qa-xlsx.js")):
        with ur.urlopen(url,timeout=30) as p:(site/name).write_bytes(p.read())
    server=http.server.ThreadingHTTPServer(("127.0.0.1",8765),functools.partial(Quiet,directory=site))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    with sync_playwright() as pw:
        chrome=shutil.which("google-chrome") or shutil.which("chromium")
        browser=pw.chromium.launch(headless=True,**({"executable_path":chrome} if chrome else {}))
        try:
            for role in roles:
                stage="browser "+role
                email,password,uid=users[role]
                ctx=browser.new_context(viewport={"width":390,"height":844} if role in ("admin","marketing_manager") else {"width":1440,"height":900},locale="ar-KW",service_workers="block")
                escaped=[];errors=[]
                def route(r):
                    u=urllib.parse.urlparse(r.request.url)
                    if u.hostname in ("127.0.0.1","localhost") and u.port in (8765,urllib.parse.urlparse(api).port):r.continue_()
                    else:
                        if u.hostname in (live,test):escaped.append(True)
                        r.abort()
                ctx.route("**/*",route)
                page=ctx.new_page();page.on("pageerror",lambda _:errors.append(True))
                try:
                    page.goto("http://127.0.0.1:8765/",wait_until="domcontentloaded")
                    expect(page.locator("#authEmail")).to_be_visible(timeout=15000)
                    page.locator("#authEmail").fill(email);page.locator("#authPassword").fill(password)
                    with page.expect_response(lambda r:"/auth/v1/token" in r.url and "grant_type=password" in r.url,timeout=30000) as login:
                        page.locator("#authPrimaryBtn").click()
                    check(login.value.ok,"real password sign-in rejected")
                    token=login.value.json()["access_token"]
                    st,v=req(api+"/rest/v1/rpc/paw_test_email_stepup_status",{},anon,token)
                    check(st==200 and v is False,"password session unexpectedly verified")
                    st,v=req(api+"/rest/v1/test_cases?select=id",key=anon,token=token)
                    check(st==200 and v==[],"case read before verification")
                    expect(page.locator("#pawStaffEmailCode")).to_be_visible(timeout=30000)
                    print(role+": actual password accepted; email verification form displayed; protected case read denied.",flush=True)
                    check(not page.locator("#authGate").evaluate("(e)=>e.classList.contains('hidden')"),"login gate bypass")
                    page.locator("#pawStaffEmailCode").fill(otp(email))
                    page.locator("#pawMfaPanel form button[type=submit]").click()
                    page.wait_for_function("(role)=>window.PAWAPP_AUTH?.access?.role===role",arg=role,timeout=30000)
                    check(page.locator("#authGate").evaluate("(e)=>e.classList.contains('hidden')"),"gate did not unlock")
                    check(page.locator("body").get_attribute("data-paw-role")==role,"wrong UI role")
                    st,v=req(api+"/rest/v1/rpc/paw_test_email_stepup_status",{},anon,token)
                    check(st==200 and v is True,"password session not verified")
                    st,v=req(api+"/rest/v1/rpc/can_test_manage_marketing",{},anon,token)
                    check(st==200 and v==(role in ("admin","marketing_manager")),"marketing permissions mismatch")
                    st,v=req(api+"/rest/v1/test_cases?select=id",key=anon,token=token)
                    check(st==200 and len(v)==(0 if role=="marketing_manager" else 2),"case visibility mismatch")
                    for write in (False,True):
                        st,v=req(api+"/rest/v1/rpc/test_finance_role",{"p_write":write},anon,token)
                        allowed=role in ("admin","operations") if write else role!="marketing_manager"
                        check((st==200 and v==role) if allowed else st in (401,403),"finance permission mismatch")
                    if role=="marketing_manager":expect(page.locator("#marketingWorkspace")).to_be_visible(timeout=15000)
                    else:page.wait_for_function("()=>window.__pawFinanceBoot===true",timeout=15000)
                    # Full report UI and actual downloads, using only the isolated local DB.
                    if role in ("admin","accountant"):
                        stage="smart report "+role
                        st, finance=req(api+"/rest/v1/rpc/test_finance_snapshot",{},anon,token)
                        check(st==200 and isinstance(finance,dict),"snapshot RPC not available to verified "+role+": HTTP "+str(st))
                        case_map={int(c["id"]):c for c in finance["cases"]}
                        check(len(case_map)==2 and float(case_map[100001]["main_paid_recorded"])==100.125 and float(case_map[100002]["main_paid_recorded"])==20.0,"synthetic snapshot records incorrect")
                        check(case_map[100001]["workflow_status"]=="new_request" and case_map[100002]["workflow_status"]=="appointment_completed","synthetic workflow fixture incorrect")
                        print(role+": verified snapshot RPC: paid/new and completed/partial fixtures PASS.",flush=True)
                        page.wait_for_function("()=>window.PAW_FINANCE_READY===true||!!window.PAW_FINANCE_BOOT_ERROR",timeout=45000)
                        error=page.evaluate("()=>window.PAW_FINANCE_BOOT_ERROR||''")
                        if error:
                            safe_error=str(error)
                            if re.search(r"password|token|secret|eyJ|https?://|sb_",safe_error,re.I):
                                safe_error="[redacted boot error]"
                            raise RuntimeError("finance boot error: "+safe_error[:300])
                        check(page.evaluate("()=>window.PAW_FINANCE_READY===true"),"finance not ready")
                        expect(page.locator("#financeBootStatus")).to_have_count(0,timeout=45000)
                        if role=="admin":
                            expect(page.locator("#pawHomeTargetSummary")).to_contain_text("10.125",timeout=15000)
                            expect(page.locator("#pawHomeTargetSummary")).to_contain_text("20.2%")
                        page.locator('[data-p="reports"]').click()
                        page.locator("#pawAccountMonth").fill(qa_month)
                        page.evaluate("()=>window.pawAccountantRender()")
                        expect(page.locator("#pawAccountCards")).to_contain_text("100.125",timeout=20000)
                        expect(page.locator("#pawAccountCards")).to_contain_text("10.125")
                        check(page.locator("#pawAccountCards .stat b").first.inner_text().strip()=="1","accountant paid case count mismatch")
                        print(role+": official accountant paid-scope total matches synthetic expected control PASS.",flush=True)
                        import zipfile,io,xml.etree.ElementTree as ET
                        xn={"s":"http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
                        for lang in ("ar","en"):
                            stage="accountant export "+role+" "+lang
                            page.locator("#authUserBar [data-paw-language]").select_option(lang)
                            with page.expect_download(timeout=20000) as dl:
                                page.locator("#pawAccountExport").click()
                            check(dl.value.suggested_filename=="PawApp-Accounting-"+qa_month+".xlsx","wrong accounting workbook filename")
                            data=pathlib.Path(dl.value.path()).read_bytes()
                            with zipfile.ZipFile(io.BytesIO(data)) as z:
                                check(z.testzip() is None,"accounting XLSX corrupt")
                                doc=ET.fromstring(z.read("xl/workbook.xml"))
                                check(len(doc.findall(".//s:sheet",xn))==4,"missing accountant tabs")
                                for i in range(1,5):
                                    doc=ET.fromstring(z.read("xl/worksheets/sheet"+str(i)+".xml"))
                                    check(doc.find(".//s:sheetView",xn).get("rightToLeft")==("1" if lang=="ar" else "0"),"accountant RTL mismatch")
                                    check(doc.find(".//s:pane",xn).get("state")=="frozen","accountant freeze missing")
                                    check(doc.find("s:autoFilter",xn) is not None,"accountant filter missing")
                                doc=ET.fromstring(z.read("xl/worksheets/sheet2.xml"))
                                styles=ET.fromstring(z.read("xl/styles.xml"))
                                xfs=styles.find("s:cellXfs",xn)
                                for addr,amount in (("K2",100.125),("L2",10.125)):
                                    cell=doc.find(".//s:c[@r='"+addr+"']",xn)
                                    check(cell is not None and float(cell.find("s:v",xn).text)==amount,"accountant amount changed")
                                    check(xfs[int(cell.get("s"))].get("numFmtId")=="164","accountant amount format missing")
                            print(role+" "+lang+": accountant XLSX file, four tabs, numeric totals, style, filter, frozen header and direction PASS.",flush=True)
                        expect(page.locator('[data-sr-tab="smart"]')).to_be_visible(timeout=20000)
                        page.locator('[data-sr-tab="smart"]').click()
                        expect(page.locator("#srExcel")).to_be_visible(timeout=20000)
                        for lang in ("ar","en"):
                            stage="smart report "+role+" "+lang
                            page.locator("#authUserBar [data-paw-language]").select_option(lang)
                            expect(page.locator("html")).to_have_attribute("dir","rtl" if lang=="ar" else "ltr")
                            expect(page.locator("#pawSmartReport h1")).to_contain_text("التقرير التنفيذي الذكي" if lang=="ar" else "Executive Smart Report")
                            expect(page.locator("#srMonth")).to_have_value(qa_month)
                            expect(page.locator("#pawSmartReport .sr-kpi").nth(0)).to_contain_text("100.125")
                            expect(page.locator("#pawSmartReport .sr-kpi").nth(1)).to_contain_text("10.125")
                            expect(page.locator("#pawSmartReport .sr-kpi").nth(2)).to_contain_text("10.125")
                            expect(page.locator("#pawSmartReport .sr-target")).to_contain_text("20.2%")
                            # Actual styled workbook download, independently read back values with SheetJS and inspect OOXML.
                            import base64
                            with page.expect_download(timeout=20000) as dl:
                                page.locator("#srExcel").click()
                            check(dl.value.suggested_filename=="PawApp-Executive-LIVE-"+qa_month+".xlsx","wrong workbook filename or scope")
                            data=pathlib.Path(dl.value.path()).read_bytes()
                            check(data.startswith(b"PK"),"not an XLSX zip")
                            wb=page.evaluate("""b64=>{const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));const w=XLSX.read(bytes,{type:'array',cellNF:true});const s=w.Sheets[w.SheetNames[0]];const cell=k=>({v:s[k]?.v??null,z:s[k]?.z??null,t:s[k]?.t??null});return {n:w.SheetNames.length,cells:Object.fromEntries(['B4','B5','B6','B7','B8','B9','B10','B11','B12','B13','B22'].map(k=>[k,cell(k)]))}}""",base64.b64encode(data).decode())
                            check(wb["n"]==5,"missing workbook tabs")
                            with zipfile.ZipFile(io.BytesIO(data)) as z:
                                check(z.testzip() is None,"smart XLSX corrupt")
                                for i in range(1,6):
                                    doc=ET.fromstring(z.read("xl/worksheets/sheet"+str(i)+".xml"))
                                    check(doc.find(".//s:sheetView",xn).get("rightToLeft")==("1" if lang=="ar" else "0"),"smart workbook direction mismatch")
                                    check(doc.find(".//s:pane",xn).get("state")=="frozen","smart freeze missing")
                                    check((doc.find("s:autoFilter",xn) is not None)==(i>1),"smart filters wrong")
                            for cell,amount in (("B4",100.125),("B5",10.125),("B6",10.125),("B7",0),("B8",50),("B10",39.875)):
                                v=wb["cells"][cell]
                                check(v["v"]==amount and v["z"]=="0.000" and v["t"]=="n","wrong numeric value or KWD format "+cell)
                            check(abs(wb["cells"]["B9"]["v"]-.202)<1e-9 and wb["cells"]["B9"]["z"]=="0.0%","wrong target percentage format")
                            check(wb["cells"]["B11"]["v"]==2 and wb["cells"]["B12"]["v"]==1 and wb["cells"]["B13"]["v"]==1,"workflow counts changed by financial scope")
                            check(wb["cells"]["B22"]["v"]==1,"wrong paid case count")
                            with page.expect_download(timeout=20000) as pdfdl:
                                page.locator("#srPdf").click()
                            check(pdfdl.value.suggested_filename=="PawApp-Executive-LIVE-"+qa_month+".pdf","PDF filename or period mismatch")
                            direct_pdf=pathlib.Path(pdfdl.value.path()).read_bytes()
                            check(direct_pdf.startswith(b"%PDF-1.4") and len(direct_pdf)>10000 and direct_pdf.endswith(b"%%EOF\n"),"not a complete PDF download")
                            check(re.search(rb"/Count [1-9][0-9]*",direct_pdf) is not None,"PDF missing pages")
                            direct_path=work/("direct-"+role+"-"+lang+".pdf");direct_path.write_bytes(direct_pdf)
                            if shutil.which("pdfinfo"):
                                info=run(["pdfinfo",direct_path],where=work)
                                check(re.search(r"(?m)^Pages:\s+[1-9][0-9]*",info) is not None,"PDF page count invalid")
                            if shutil.which("pdftoppm"):
                                run(["pdftoppm","-f","1","-l","1","-scale-to","900","-png",direct_path,work/("direct-"+role+"-"+lang)],where=work)
                            print(role+" "+lang+": standalone PDF download, filename, PDF structure and page rendering PASS.",flush=True)
                            with page.expect_popup(timeout=15000) as pp:
                                page.locator("#srPrint").click()
                            pop=pp.value
                            try:
                                expect(pop.locator("html")).to_have_attribute("dir","rtl" if lang=="ar" else "ltr")
                                expect(pop.locator(".sr-kpi").nth(1)).to_contain_text("10.125")
                                expect(pop.locator(".sr-target")).to_contain_text("20.2%")
                                pdf=pop.pdf(prefer_css_page_size=True,print_background=True)
                                check(pdf.startswith(b"%PDF") and len(pdf)>1000,"invalid PDF output")
                                if shutil.which("pdftotext"):
                                    f=work/("report-"+role+"-"+lang+".pdf");f.write_bytes(pdf)
                                    txt=run(["pdftotext",f,"-"],where=work)
                                    check("10.125" in txt and "100.125" in txt,"PDF amounts absent")
                            finally:pop.close()
                            print(role+" "+lang+": report amounts, target, five-sheet Excel readback with KWD precision, PDF generation PASS.",flush=True)
                        page.locator("#srMode").select_option("day")
                        expect(page.locator("#srDay")).to_have_value(qa_day)
                        expect(page.locator("#pawSmartReport .sr-kpi").nth(1)).to_contain_text("10.125")
                        expect(page.locator("#pawSmartReport .sr-target")).to_have_count(0)
                        print(role+": daily scope excludes monthly target PASS.",flush=True)
                    check(not escaped,"hosted database request blocked")
                    print(role+": password + locally delivered OTP + verified UI role and real API permissions PASS; page errors="+str(len(errors)),flush=True)
                    page.evaluate("()=>window.pawAuthSignOut()")
                    expect(page.locator("#authEmail")).to_be_visible(timeout=15000)
                finally:ctx.close()
        finally:browser.close()
    after_reports=run(["psql","-X","-At","-v","ON_ERROR_STOP=1",db],sql=fingerprint_sql)
    check(before_reports==after_reports,"report interactions changed protected synthetic finance rows or targets")
    print("PASS: five local Auth/browser sign-ins and admin/accountant report export checks; protected synthetic records unchanged. No production contact.")

except Exception as e:
    print("FAIL at",stage,type(e).__name__,flush=True)
    if isinstance(e,RuntimeError):print(str(e),flush=True)
    sys.exit(1)
finally:
    if server:server.shutdown()
    try:run([cli,"stop","--no-backup"])
    except Exception:pass
