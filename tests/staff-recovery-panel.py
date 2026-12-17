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
        fixture_url='https://staff-recovery.example.invalid/live/'
        page.route('**/*',lambda route:route.fulfill(status=200,content_type='text/html',body=shell) if route.request.url==fixture_url else route.abort())
        page.goto(fixture_url)
        page.evaluate("(lang)=>{document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr'}",lang)
        page.evaluate("""() => {
          window.sentKinds=[]; window.loginError='email_not_confirmed'; window.loginCalls=0;
          window.supabase={createClient:()=>({auth:{
           getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({}),
           signInWithPassword:async x=>{loginCalls++;return {data:{session:null},error:{code:loginError,message:loginError==='email_not_confirmed'?'Email not confirmed':'Invalid login credentials'}}},
           resend:async x=>{if(x.type!=='signup'||x.email!=='staff@example.invalid'||x.options.emailRedirectTo!=='https://staff-recovery.example.invalid/live/')throw Error('unexpected activation');sentKinds.push('activation');return {data:{},error:null}},
           resetPasswordForEmail:async (x,opts)=>{if(x!=='staff@example.invalid'||opts.redirectTo!=='https://staff-recovery.example.invalid/live/')throw Error('unexpected recovery');sentKinds.push('recovery');return {data:{},error:null}}
          }})};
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
        page.locator('#pawResendActivation').click()
        panel=page.locator('#pawStaffSetup')
        expect(panel).to_be_visible()
        panel.get_by_role('button',name='إرسال إيميل التفعيل' if lang=='ar' else 'Send activation email',exact=True).click()
        expect(panel.get_by_role('status')).to_contain_text('تم طلب إرسال الإيميل' if lang=='ar' else 'Email requested')
        assert page.evaluate("sentKinds")==['activation']
        panel.get_by_role('button',name='رجوع إلى تسجيل الدخول' if lang=='ar' else 'Back to sign in').click()
        page.locator('#pawResetPassword').click()
        expect(panel).to_be_visible()
        panel.get_by_role('button',name='إرسال إيميل استعادة الباسورد' if lang=='ar' else 'Send password reset email',exact=True).click()
        expect(panel.get_by_role('status')).to_contain_text('تم طلب إرسال الإيميل' if lang=='ar' else 'Email requested')
        assert page.evaluate("sentKinds")==['activation','recovery']
        panel.get_by_role('button',name='رجوع إلى تسجيل الدخول' if lang=='ar' else 'Back to sign in').click()
        expect(page.locator('#authPrimaryBtn')).to_be_visible()
        assert page.evaluate("!window.PAWAPP_AUTH")
        # Existing unconfirmed login automatically requests confirmation (no signup).
        page.locator('#authPassword').fill('FixturePassword!2026')
        page.locator('#authPrimaryBtn').click()
        expect(panel).to_be_visible()
        expect(panel.get_by_role('status')).to_contain_text('تم طلب إرسال الإيميل' if lang=='ar' else 'Email requested')
        assert page.evaluate('loginCalls')==1
        assert page.evaluate('sentKinds')==['activation','recovery','activation']
        assert page.locator('#authPassword').input_value()==''
        panel.get_by_role('button',name='رجوع إلى تسجيل الدخول' if lang=='ar' else 'Back to sign in').click()
        # Incorrect credentials must not send mail automatically.
        page.evaluate("loginError='invalid_credentials'")
        page.locator('#authPassword').fill('FixturePassword!2026')
        page.locator('#authPrimaryBtn').click()
        expect(page.locator('#authMessage')).to_contain_text('الباسورد')
        assert page.evaluate('sentKinds')==['activation','recovery','activation']
        assert not errors,errors
        print('PASS recovery panel open and return:',lang,width)
        page.close()
    browser.close()
