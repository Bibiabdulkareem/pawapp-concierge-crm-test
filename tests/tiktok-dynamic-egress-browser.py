from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import re

root=Path(__file__).resolve().parents[1]
source=(root/'live/social-platforms.js').read_text()
css='\n'.join(re.findall(r'<style[^>]*>(.*?)</style>',(root/'live/index.html').read_text(),re.S))
shell='<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><main class="page active"><div id="mount"></div></main></body></html>'
with sync_playwright() as p:
    browser=p.chromium.launch()
    for width,height,lang,probe in [(390,844,'ar',{'status':'probe_ok','region':'ap-northeast-2','publicIp':'192.0.2.12'}),(1440,900,'en',{'status':'configuration_required'}),(390,844,'ar',{'status':'egress_unknown'})]:
        page=browser.new_page(viewport={'width':width,'height':height})
        errors=[]
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.route('**/*',lambda route:route.fulfill(status=200,content_type='text/html',body=shell))
        page.goto('https://fixture.invalid/')
        page.evaluate("""({lang,probe})=>{
          document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';
          window.PawI18n={language:lang};window.fixtureCalls=[];
          window.PAWAPP_AUTH={access:{role:'admin'},client:{functions:{invoke:async(name,opt)=>{
            const b=opt.body;fixtureCalls.push({name,body:b});
            if(name==='concierge-social-insights-live')return {data:{instagram:{status:'connected'},facebook:{status:'connected'},snapchat:{status:'authorization_required'}}};
            if(name==='concierge-tiktok-callback-live')return {data:b.action==='status'?{status:'configuration_required',missing:['activation_disabled','region_unconfirmed']}:b.action==='preflight'?probe:{status:'unexpected'}};
            if(name==='concierge-google-callback-live')return {data:{status:'pending_authorization'}};
            if(name==='concierge-snap-callback-live')return {data:{status:'ready'}};
            throw Error('Unexpected invoke');
          }}}};
        }""",{'lang':lang,'probe':probe})
        page.add_script_tag(content=source)
        page.evaluate("PawPlatformInsights(document.getElementById('mount'))")
        section=page.locator('[data-paw-connection-status]')
        section.locator(':scope > summary').click()
        detail=section.locator('details').filter(has=page.locator('summary',has_text='تيك توك' if lang=='ar' else 'TikTok')).first
        detail.locator('summary').click()
        button=detail.get_by_role('button',name=re.compile('فحص سيرفر TikTok|Check TikTok server'))
        expect(button).to_be_enabled(timeout=5000)
        expect(detail.get_by_role('button',name=re.compile('ربط حساب TikTok|Connect TikTok account'))).to_be_disabled()
        expect(detail.locator('[data-tiktok-missing]')).to_contain_text('PAWAPP_LIVE_TIKTOK_ENABLED')
        expect(detail.locator('[data-tiktok-missing]')).to_contain_text('PAWAPP_LIVE_TIKTOK_REGION_APPROVED')
        button.click()
        output=detail.locator('[data-tiktok-preflight]')
        expect(output).to_have_attribute('data-tiktok-preflight',probe['status'])
        if probe['status']=='probe_ok':
            expect(output).to_contain_text('192.0.2.12')
            expect(output).to_contain_text('ap-northeast-2')
        calls=page.evaluate("fixtureCalls.filter(c=>c.name==='concierge-tiktok-callback-live'&&c.body.action!=='status')")
        assert calls==[{'name':'concierge-tiktok-callback-live','body':{'action':'preflight'}}],calls
        assert not errors,errors
        page.close()
        print('PASS',lang,width,probe['status'],'single authenticated diagnostic; no OAuth start')
    page=browser.new_page()
    page.route('**/*',lambda route:route.fulfill(status=200,content_type='text/html',body=shell))
    page.goto('https://fixture.invalid/')
    page.evaluate("window.PAWAPP_AUTH={access:{role:'marketing'},client:{functions:{invoke:()=>{throw Error('Unexpected invocation')}}}}")
    page.add_script_tag(content=source)
    page.evaluate("PawPlatformInsights(document.getElementById('mount'))")
    expect(page.locator('[data-paw-connection-status]')).to_have_count(0)
    browser.close()
    print('PASS non-admin denied')
