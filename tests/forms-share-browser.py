from pathlib import Path
from playwright.sync_api import sync_playwright
import json
ROOT=Path(__file__).resolve().parents[1]
ROOT_URL="https://bibiabdulkareem.github.io/pawapp-concierge-crm-test/"
PET_URL=ROOT_URL+"pet-information-test/"
API="https://fccvnotgsmxirhztveai.supabase.co/functions/v1/crm-test-pet-information"
SHELL="""<!doctype html><html lang="ar" dir="rtl"><body><main><section id="dashboard"><div class="title">Dashboard</div></section><section id="cases"><div class="title">Cases</div></section></main><script>window.PAWAPP_AUTH={user:{id:'fixture'},access:{role:'operations'},client:{supabaseUrl:'https://fccvnotgsmxirhztveai.supabase.co'}};</script><script src="forms-share-test.js"></script><script>window.PawFormsShare.install()</script></body></html>"""
with sync_playwright() as p:
    b=p.chromium.launch(headless=True,args=["--no-sandbox"])
    ctx=b.new_context(viewport={"width":390,"height":844})
    page=ctx.new_page()
    failures=[]
    page.on("pageerror",lambda err:failures.append(str(err)))
    requests=[]
    saved=False
    def route(r):
        url=r.request.url
        if url==ROOT_URL: r.fulfill(status=200,content_type="text/html",body=SHELL)
        elif url==ROOT_URL+"forms-share-test.js":r.fulfill(status=200,content_type="application/javascript",body=(ROOT/"forms-share-test.js").read_text())
        elif url.split("?")[0]==PET_URL:r.fulfill(status=200,content_type="text/html",body=(ROOT/"pet-information-test/index.html").read_text())
        elif url==API:
            if r.request.method=="OPTIONS":
                r.fulfill(status=204,headers={"Access-Control-Allow-Origin":"https://bibiabdulkareem.github.io","Access-Control-Allow-Headers":"content-type, authorization, apikey","Access-Control-Allow-Methods":"POST, OPTIONS"})
            else:
                requests.append(r.request.post_data_json)
                r.fulfill(status=200,content_type="application/json",headers={"Access-Control-Allow-Origin":"https://bibiabdulkareem.github.io"},body=json.dumps({"ok":True,"case_id":123,"duplicate":False}))
        else:r.abort()
    ctx.route("**/*",route)
    ctx.grant_permissions(["clipboard-read","clipboard-write"],origin="https://bibiabdulkareem.github.io")
    page.goto(ROOT_URL)
    page.locator('[data-paw-forms-launch="dashboard"]').click()
    assert page.locator('#pawFormsDialog').is_visible()
    assert page.locator('.paw-forms-card').count()==2
    assert page.locator('[data-form-id="pet"] [data-action="open"]').get_attribute("href")==PET_URL
    assert "wa.me/?text=" in page.locator('[data-form-id="pet"] [data-action="whatsapp"]').get_attribute("href")
    page.locator('[data-form-id="pet"] [data-action="copy"]').click()
    assert page.evaluate("navigator.clipboard.readText()")==PET_URL
    assert page.locator('#pawFormsDialog').evaluate("(e)=>e.scrollWidth<=e.clientWidth")
    page.locator('.paw-forms-head button').click()
    page.evaluate("document.documentElement.lang='en'")
    page.locator('[data-paw-forms-launch="cases"]').click()
    assert page.locator('#pawFormsTitle').inner_text()=="Forms"
    assert page.locator('#pawFormsDialog').get_attribute("dir")=="ltr"
    page.locator('.paw-forms-head button').click()
    page.set_viewport_size({"width":1440,"height":900})
    page.locator('[data-paw-forms-launch="dashboard"]').click()
    assert page.locator('#pawFormsDialog').is_visible()
    page.goto(PET_URL)
    assert "TEST" in page.locator('[data-t="testBanner"]').inner_text()
    page.locator('#switchLang').click()
    assert page.locator('html').get_attribute('lang')=='en'
    for id,val in {'ownerName':'QA Test','phone':'55555555','civilId':'000000000000','area':'TEST','address':'Synthetic address only','petName':'QA Pet','visitDate':page.locator('#visitDate').get_attribute('min'),'visitTime':'10:30'}.items():page.locator('#'+id).fill(val)
    for g in ['petId','micro','annual','rabies']:page.locator('input[name="'+g+'"][value="no"]').check()
    page.locator('#consent').check()
    page.locator('#form button[type="submit"]').click()
    assert page.locator('#error').is_visible() and not requests
    page.locator('#phone').fill('00000089')
    page.locator('#form button[type="submit"]').click()
    page.locator('#testReceipt').wait_for(state='visible')
    assert 'PAW-0123' in page.locator('#testReceipt').inner_text()
    assert len(requests)==1 and requests[0]['test_consent'] and requests[0]['phone']=='00000089'
    assert not page.locator('#form').is_visible()
    assert not failures, failures
    b.close()
print("PASS Chromium: desktop/mobile Forms panel, Arabic/English, copy and WhatsApp link, synthetic identity rejection and mocked save receipt. All network intercepted; no messages.")
