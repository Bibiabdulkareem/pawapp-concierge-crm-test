from pathlib import Path
import re
from playwright.sync_api import sync_playwright, expect
root=Path(__file__).resolve().parents[1]
html=(root/'live/index.html').read_text()
gate=re.search(r'<div id="authGate".*?(?=<div class="app">)',html,re.S).group(0)
styles=''.join(re.findall(r'<style[^>]*>(.*?)</style>',html,re.S))
shell='<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+styles+'</style></head><body>'+gate+'</body></html>'
with sync_playwright() as p:
    browser=p.chromium.launch()
    for width,height,lang in [(390,844,'ar'),(1440,900,'en')]:
        page=browser.new_page(viewport={'width':width,'height':height})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.route('**/*',lambda route:route.abort())
        page.set_content(shell)
        page.evaluate("(lang)=>{document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr'}",lang)
        page.evaluate("""() => {
          window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({})}})};
        }""")
        page.add_script_tag(path=str(root/'live/staff-account-setup.js'))
        page.add_script_tag(path=str(root/'live/auth.js'))
        page.locator('#authEmail').fill('staff@example.invalid')
        page.locator('#pawStaffSetupButton').click()
        expect(page.locator('#pawStaffSetup')).to_be_visible()
        expect(page.locator('#authPrimaryBtn')).to_be_hidden()
        page.get_by_role('button',name='رجوع إلى تسجيل الدخول' if lang=='ar' else 'Back to sign in').click()
        expect(page.locator('#authPrimaryBtn')).to_be_visible()
        expect(page.locator('#pawStaffSetup')).to_have_count(0)
        expect(page.locator('#authEmail')).to_have_value('staff@example.invalid')
        assert not errors,errors
        print('PASS recovery panel open and return:',lang,width)
        page.close()
    browser.close()
