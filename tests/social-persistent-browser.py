from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import re
root=Path(__file__).resolve().parents[1]
source=(root/'live/social-platforms.js').read_text()
css='\n'.join(re.findall(r'<style[^>]*>(.*?)</style>',(root/'live/index.html').read_text(),re.S))
shell='<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><main class="page active"><div id="mount"></div></main></body></html>'
with sync_playwright() as p:
    browser=p.chromium.launch()
    for width,height,lang,status,kind in [(390,844,'ar','refreshing','reported'),(1440,900,'en','refresh_disabled','empty'),(768,1024,'en','refresh_failed','unavailable')]:
        page=browser.new_page(viewport={'width':width,'height':height})
        errors=[]
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.route('**/*',lambda route:route.fulfill(status=200,content_type='text/html',body=shell))
        page.goto('https://fixture.invalid/')
        page.evaluate("""({lang,status,kind})=>{
          document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';
          window.PawI18n={language:lang};window.fixtureCalls=[];
          window.PAWAPP_AUTH={access:{role:'admin'},client:{functions:{invoke:async(name,opt)=>{
            const b=opt.body;fixtureCalls.push({name,body:b});
            if(name==='concierge-social-insights-live')return {data:{instagram:{status:'connected'},facebook:{status:'connected'},snapchat:{status}}};
            if(name==='concierge-tiktok-callback-live'){
              if(b.action==='status')return {data:{status:'authorized'}};
              if(b.action==='metrics')return kind==='unavailable'?{data:{status:'authorized',reportStatus:'unavailable'}}:{data:{status:'connected',period:b.period,currency:'KWD',reportKind:kind,spend:kind==='empty'?null:12.345,impressions:kind==='empty'?null:1000,clicks:kind==='empty'?null:10,videoViews:kind==='empty'?null:200,hasMore:false,updatedAt:'2026-12-17T00:00:00Z'}};
              throw Error('Unexpected TikTok action');
            }
            if(name==='concierge-google-callback-live')return {data:{status:'pending_authorization'}};
            if(name==='concierge-snap-callback-live')return {data:{status:'ready'}};
            throw Error('Unexpected invoke');
          }}}};
        }""",{'lang':lang,'status':status,'kind':kind})
        page.add_script_tag(content=source)
        page.evaluate("PawPlatformInsights(document.getElementById('mount'))")
        section=page.locator('[data-paw-connection-status]')
        section.locator(':scope > summary').click()
        detail=section.locator('details').filter(has=page.locator('summary',has_text='تيك توك' if lang=='ar' else 'TikTok')).first
        detail.locator('summary').click()
        expect(detail.get_by_role('button',name=re.compile('فحص سيرفر TikTok|Check TikTok server'))).to_be_enabled(timeout=5000)
        expect(detail.get_by_role('button',name=re.compile('ربط حساب TikTok|Connect TikTok account'))).to_have_count(0)
        if kind=='reported':
            expect(detail).to_contain_text('تم جلب التقرير باستخدام التفويض المحفوظ')
            expect(page.locator('body')).to_contain_text(re.compile(r'12[.,]345|١٢[٫.]٣٤٥'))
        elif kind=='empty':
            expect(detail).to_contain_text('no records for the period')
        else:
            expect(detail.locator('summary')).to_contain_text('Authorization saved')
        snap=section.locator('details').filter(has=page.locator('summary',has_text='سناب شات' if lang=='ar' else 'Snapchat')).first
        snap.locator('summary').click()
        expect(snap.get_by_role('button',name=re.compile('ربط حساب سناب شات|Connect Snapchat account'))).to_have_count(0)
        expect(snap).to_contain_text('التفويض محفوظ' if lang=='ar' else 'Authorization saved')
        calls=page.evaluate("fixtureCalls.filter(c=>c.name==='concierge-tiktok-callback-live').map(c=>c.body.action)")
        assert calls==['status','metrics'],calls
        assert not errors,errors
        page.close()
        print('PASS',lang,width,status,kind,'saved connections; no OAuth restart')
    browser.close()
