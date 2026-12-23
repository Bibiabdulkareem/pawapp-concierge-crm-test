"""Offline real Chromium check of report module; mocked identity and synthetic transactions only."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
core=(ROOT/"pet-id-accounting-core.js").read_text()
ui=(ROOT/"pet-id-accounting-ui.js").read_text()
assert '<section id="pawPetIdAccounting" hidden></section>' in (ROOT/"index.html").read_text()
with sync_playwright() as p:
    browser=p.chromium.launch()
    for width in (390,768,1440):
      for lang in ("ar","en"):
        page=browser.new_page(viewport={"width":width,"height":900})
        errors=[];requests=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        def deny(r):
            requests.append(r.request.url)
            r.abort()
        page.route("**/*",deny)
        page.set_content('<html lang="'+lang+'" dir="'+('rtl' if lang=='ar' else 'ltr')+'"><body><main id="reports"><section id="pawPetIdAccounting" hidden></section></main></body></html>')
        page.evaluate("""lang=>{window.PawI18n={language:lang,t:(ar,en)=>lang==='ar'?ar:en};window.PAWAPP_AUTH={user:{id:'fixture'},access:{role:'accountant'},client:{supabaseUrl:'https://fccvnotgsmxirhztveai.supabase.co'}}}""",lang)
        page.add_script_tag(content=core)
        page.add_script_tag(content=ui)
        page.evaluate("window.PawPetIdReport.mount()")
        panel=page.locator("#pawPetIdAccounting")
        expect(panel).to_be_visible()
        expect(panel.locator('[data-pid-state]')).to_have_attribute("data-pid-state","unavailable")
        expect(panel.locator('[data-pid-metric="people"]')).to_have_text("—")
        expect(panel.locator('[data-pid-month-summary]')).to_have_count(12)
        expect(panel.locator('[data-pid-month-summary="2026-12"]')).to_have_attribute("data-status","unavailable")
        panel.locator('[data-pid-demo]').click()
        expect(panel.locator('[data-pid-state]')).to_have_attribute("data-pid-state","sample")
        expect(panel.locator('[data-pid-month-summary="2026-11"]')).to_have_attribute("data-status","sample")
        expect(panel.locator('[data-pid-month-summary="2026-11"] [data-pid-month-value="people"]')).to_have_text("1")
        expect(panel.locator('[data-pid-month-summary="2026-12"] [data-pid-month-value="netCollections"]')).to_have_text("41.000")
        panel.locator('[data-pid-open-month="2026-11"]').click()
        expect(panel.locator('[data-pid-month]')).to_have_value("2026-11")
        expect(panel.locator('[data-pid-metric="gross"]')).to_have_text("20.000")
        expect(panel.locator('[data-pid-row="QA-NOV-1"]')).to_be_visible()
        panel.locator('[data-pid-open-month="2026-12"]').click()
        expect(panel.locator('[data-pid-month]')).to_have_value("2026-12")

        expect(panel.locator('[data-pid-metric="people"]')).to_have_text("3")
        expect(panel.locator('[data-pid-metric="gross"]')).to_have_text("46.000")
        expect(panel.locator('[data-pid-metric="netCollections"]')).to_have_text("41.000")
        expect(panel.locator('[data-pid-row="QA-YEAR-1"]')).to_contain_text("09/12/2026")
        expect(panel.locator('[data-pid-row="QA-YEAR-1"]')).to_contain_text("09/12/2027")
        panel.locator('[data-pid-mode]').select_option("year")
        expect(panel.locator('[data-pid-metric="people"]')).to_have_text("4")
        expect(panel.locator('[data-pid-metric="gross"]')).to_have_text("66.000")
        panel.locator('[data-pid-year]').fill("2025")
        panel.locator('[data-pid-apply]').click()
        expect(panel.locator('[data-pid-state]')).to_have_attribute("data-pid-state","unavailable")
        expect(panel.locator('[data-pid-metric="people"]')).to_have_text("—")
        panel.locator('[data-pid-year]').fill("2026")
        panel.locator('[data-pid-apply]').click()
        expect(panel.locator('[data-pid-state]')).to_have_attribute("data-pid-state","sample")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        if width==390 and lang=="ar":
            import base64
            shot=base64.b64encode(page.screenshot(type="jpeg",quality=40)).decode()
            for i in range(0,len(shot),3000):print(f"SCREEN_PETID_AR {i//3000:03d} {shot[i:i+3000]}",flush=True)
        panel.locator('[data-pid-demo]').click()
        expect(panel.locator('[data-pid-state]')).to_have_attribute("data-pid-state","unavailable")
        assert panel.locator('[data-pid-row]').count()==0
        for role in ("operations","marketing_manager","qa_tester","read_only",""):
            page.evaluate("r=>{window.PAWAPP_AUTH.access.role=r;window.PawPetIdReport.mount()}",role)
            expect(panel).not_to_be_visible()
            assert panel.locator('[data-pid-row]').count()==0
        page.evaluate("window.PAWAPP_AUTH.access.role='admin';window.PawPetIdReport.mount()")
        expect(panel).to_be_visible()
        page.evaluate("window.PAWAPP_AUTH.client.supabaseUrl='https://faireklbtnbcvvgiyyxd.supabase.co';window.PawPetIdReport.mount()")
        expect(panel).not_to_be_visible()
        assert not errors,errors
        assert not requests,requests
        page.close()
        print(f"PASS CRM-PETID-ACC UI {lang} {width}px: unavailable, explicit sample, month/year, subscription dates, mock UI roles, no network",flush=True)
    browser.close()
