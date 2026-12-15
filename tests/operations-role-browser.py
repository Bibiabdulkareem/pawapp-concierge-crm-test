"""Real Chromium on repository markup with scripts stripped; evaluate actual role UI functions only.
No application boot, Supabase requests, real employee sessions or customer data."""
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
count=0
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,args=['--no-sandbox'])
    try:
        for prefix in ['','live/']:
            source=(ROOT/(prefix+'auth.js')).read_text(encoding='utf-8')
            role=re.search(r'  function applyReadOnlyUI\(\) \{[\s\S]*?(?=  window\.pawIsAdmin)',source).group(0)
            html=(ROOT/(prefix+'index.html')).read_text(encoding='utf-8')
            html=re.sub(r'<script\b[^>]*>[\s\S]*?</script\s*>','',html,flags=re.I)
            for width,height in [(390,844),(1440,900)]:
                context=browser.new_context(viewport={'width':width,'height':height},service_workers='block')
                context.route('**/*',lambda route:route.abort())
                page=context.new_page()
                page.set_content(html,wait_until='domcontentloaded')
                page.evaluate("document.getElementById('authGate')?.classList.add('hidden')")
                page.evaluate('(() => {\n'+role+'\nwindow.qaApplyRole=applyRoleUI;\n})()')
                for name,admin,newcase,report in [('operations',False,True,True),('accountant',False,False,True),('read_only',False,False,False),('admin',True,True,True)]:
                    page.evaluate("(role)=>window.qaApplyRole({role})",name)
                    for selector,enabled in [('[data-p=admin]',admin),('.fab',newcase),('[data-p=reports]',report),('#smartSaveCaseBtn',newcase)]:
                        loc=page.locator(selector).first
                        assert loc.count()==1, selector+' missing'
                        assert (loc.evaluate("el=>el.style.display")!='none')==enabled,(name,selector)
                    assert page.locator('body').get_attribute('data-paw-role')==name
                    if name=='operations':
                        for selector in ['[data-p=cases]','[data-p=crm]','[data-p=followups]']:
                            assert page.locator(selector).first.evaluate("el=>el.style.display")!='none',selector
                        assert not page.locator('#cAppointmentAt').is_disabled()
                    if not admin:
                        assert not page.locator('#admin').evaluate("el=>el.classList.contains('active')")
                    count+=1
                    print(f'PASS {prefix or "test/"} {width}px {name}: actual role UI controls')
                context.close()
    finally:browser.close()
print(f'ROLE UI: {count} passed (synthetic roles; server authorization NOT tested)')
