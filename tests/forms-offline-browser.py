"""Isolated browser rehearsal on immutable public form source snapshots.
ALL requests intercepted. No real CRM, Firebase, WhatsApp or customer data."""
import json, re
from datetime import date,timedelta
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).parent/"fixtures"/"forms-20261215"
ORIGIN="https://conciergebooking.pawapp.net"
API="https://faireklbtnbcvvgiyyxd.supabase.co/functions/v1/"
DATE=(date.today()+timedelta(days=7)).isoformat()
UUID=re.compile(r"^[0-9a-f-]{36}$",re.I)
def run(browser,kind,locale,viewport):
    ctx=browser.new_context(viewport=viewport,service_workers="block",locale="ar-KW" if locale=="ar" else "en-US")
    requests=[];whatsapp=[];bridge=[];errors=[];dialogs=[]
    endpoint=API+("crm-live-booking" if kind=="booking" else "crm-live-pet-information")
    url=ORIGIN+("/" if kind=="booking" else "/pet-information/")
    html=(ROOT/(kind+".html")).read_text(encoding="utf-8")
    def route(r):
        u=r.request.url
        if u==url and r.request.method=="GET":
            return r.fulfill(status=200,content_type="text/html; charset=utf-8",body=html)
        if u==endpoint:
            cors={"access-control-allow-origin":ORIGIN,"access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"content-type"}
            if r.request.method=="OPTIONS": return r.fulfill(status=204,headers=cors,body="")
            assert r.request.method=="POST"
            requests.append(r.request.post_data_json)
            return r.fulfill(status=503 if len(requests)==1 else 200,headers=cors,content_type="application/json",body=json.dumps({"error":"fixture_failure"} if len(requests)==1 else {"ok":True,"case_id":999999,"duplicate":False}))
        if u==ORIGIN+"/pet-information/live-bridge.js":
            bridge.append("mocked")
            return r.fulfill(status=200,content_type="application/javascript",body="export async function saveAppointmentToFirebase(){throw Error('fixture_firebase_unavailable')}")
        if u.startswith("https://wa.me/"):
            whatsapp.append("intercepted")
            return r.fulfill(status=200,content_type="text/html",body="<html><body>WhatsApp blocked fixture</body></html>")
        return r.abort()
    ctx.route("**/*",route)
    page=ctx.new_page()
    page.on("pageerror",lambda err: errors.append(str(err)))
    page.on("dialog",lambda d:(dialogs.append(d.message),d.dismiss()))
    try:
        page.goto(url,wait_until="domcontentloaded")
        lang="#langBtn" if kind=="booking" else "#switchLang"
        if page.locator("html").get_attribute("lang")!=locale: page.locator(lang).click()
        expect(page.locator("html")).to_have_attribute("dir","rtl" if locale=="ar" else "ltr")
        submit=page.locator("#form button[type=submit]")
        submit.click()
        assert len(requests)==0, "empty submission reached endpoint"
        if kind=="booking":
            page.locator("#services .svc").first.click()
            for k,v in {"name":"QA fixture","phone":"00000000","location":"Synthetic location only","reason":"Offline fixture only","date":DATE}.items():
                page.locator("#"+k).fill(v)
            page.locator("#petType button").first.click()
            for seg in ["friendly","vaccinated","microchipped","petId"]:
                page.locator("#seg-"+seg+" button[data-val=no]").click()
        else:
            for k,v in {"ownerName":"QA fixture","phone":"00000000","civilId":"000000000000","area":"Fixture","address":"Synthetic address only, not a real address","petName":"Fixture dog","visitDate":DATE,"visitTime":"10:30"}.items():
                page.locator("#"+k).fill(v)
            for group in ["petId","micro","annual","rabies"]: page.locator(f'label:has(input[name="{group}"][value="no"])').click()
            page.locator('label:has(input[name="needs"][value="checkup"])').click()
            submit.click()
            assert len(requests)==0, "missing consent reached endpoint"
            page.locator("label.consent").click()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 3"),"horizontal overflow"
        with page.expect_response(lambda r:r.url==endpoint and r.request.method=="POST") as response:
            submit.click()
        assert response.value.status==503
        expect(submit).to_be_enabled()
        assert len(whatsapp)==0,"WhatsApp navigation on failed save"
        assert len(requests)==1
        request_id=requests[0]["request_id"]
        assert UUID.fullmatch(request_id)
        assert requests[0]["request_language"]==locale
        assert requests[0]["client_phone" if kind=="booking" else "phone"]=="00000000"
        with page.expect_response(lambda r:r.url==endpoint and r.request.method=="POST") as response:
            submit.click()
        assert response.value.status==200
        page.wait_for_url("https://wa.me/**",timeout=10000)
        assert len(requests)==2 and requests[1]["request_id"]==request_id,"retry changed unique request ID"
        assert len(whatsapp)==1
        assert len(bridge)==(1 if kind=="pet" else 0)
        assert not errors, "page errors: "+str(errors)
        print(f"PASS {kind} {locale} {viewport['width']}px: required fields, language, mock failed save, same request ID on retry, mock success, WhatsApp intercepted, no page errors")
    finally: ctx.close()
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,args=["--no-sandbox"])
    try:
        for kind in ["booking","pet"]:
            for locale,viewport in [("ar",{"width":390,"height":844}),("en",{"width":1440,"height":900})]:
                run(browser,kind,locale,viewport)
    finally:browser.close()
print("PASS: four isolated browser scenarios. ZERO real form submissions, external auth, or WhatsApp sends.")
