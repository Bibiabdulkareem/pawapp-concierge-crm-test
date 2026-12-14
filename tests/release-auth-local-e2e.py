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
    run(["git","diff","--exit-code","de37d3f72b35017c350767c74d1b9fa68448e000","HEAD","--","live","release-notes/20261214-system-only-release.sql","release-notes/edge-functions"],root)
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
    psql(fixture)
    release=(root/"release-notes/20261214-system-only-release.sql").read_text()
    release=release.replace("\nBEGIN;\n","\nBEGIN;\nSET LOCAL pawapp.release_authorization = '20261214-system-only-v1';\n",1)
    psql(release)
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
                    check(st==200 and len(v)==(0 if role=="marketing_manager" else 1),"case visibility mismatch")
                    for write in (False,True):
                        st,v=req(api+"/rest/v1/rpc/test_finance_role",{"p_write":write},anon,token)
                        allowed=role in ("admin","operations") if write else role!="marketing_manager"
                        check((st==200 and v==role) if allowed else st in (401,403),"finance permission mismatch")
                    if role=="marketing_manager":expect(page.locator("#marketingWorkspace")).to_be_visible(timeout=15000)
                    else:page.wait_for_function("()=>window.__pawFinanceBoot===true",timeout=15000)
                    check(not escaped,"hosted database request blocked")
                    print(role+": password + locally delivered OTP + verified UI role and real API permissions PASS; page errors="+str(len(errors)),flush=True)
                    page.evaluate("()=>window.pawAuthSignOut()")
                    expect(page.locator("#authEmail")).to_be_visible(timeout=15000)
                finally:ctx.close()
        finally:browser.close()
    print("PASS: five real local Auth/browser sign-ins. Scope: synthetic fixture; not LIVE SMTP or complete dashboard.")
except Exception as e:
    print("FAIL at",stage,type(e).__name__,flush=True)
    if isinstance(e,RuntimeError):print(str(e),flush=True)
    sys.exit(1)
finally:
    if server:server.shutdown()
    try:run([cli,"stop","--no-backup"])
    except Exception:pass
