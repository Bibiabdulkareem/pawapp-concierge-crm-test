"""Offline Chromium tests of existing CRM marketing widget; all provider calls are synthetic."""
from pathlib import Path
import re
from playwright.sync_api import sync_playwright, expect
import json

root=Path(__file__).resolve().parents[1]
source=(root/'live/social-platforms.js').read_text()
css='\n'.join(re.findall(r'<style[^>]*>(.*?)</style>',(root/'live/index.html').read_text(),re.S))
shell='<html lang="en" dir="ltr"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><main class="page active"><div id="mount"></div></main></body></html>'
with sync_playwright() as p:
    browser=p.chromium.launch()
    for width,height,lang in [(390,844,'ar'),(1440,900,'en')]:
        for platform in ('snapchat','youtube','googleAds'):
            page=browser.new_page(viewport={'width':width,'height':height})
            errors=[]
            page.on('pageerror',lambda error: errors.append(str(error)))
            page.route('**/*',lambda route:route.fulfill(status=200,content_type='text/html',body=shell if route.request.url=='https://fixture.invalid/' else '<p>Provider authorization fixture</p>'))
            page.goto('https://fixture.invalid/')
            page.evaluate("""lang => {
                document.documentElement.lang=lang;
                document.documentElement.dir=lang==='ar'?'rtl':'ltr';
                window.PawI18n={language:lang};
                window.fixtureCalls=[];
                window.PAWAPP_AUTH={access:{role:'admin'},client:{functions:{invoke:async(name,opt)=>{
                    const b=opt.body;
                    fixtureCalls.push({name,...b});
                    if(name==='concierge-social-insights-live')return {data:{instagram:{status:'connected'},facebook:{status:'connected'},snapchat:{status:'authorization_required'}}};
                    if(name==='concierge-tiktok-callback-live')return {data:{status:'credentials_required'}};
                    if(name==='concierge-snap-callback-live')return {data:b.action==='status'?{status:'ready'}:{status:'ready',url:'https://accounts.snapchat.com/login/oauth2/authorize?state=fixture'}};
                    if(name==='concierge-google-callback-live')return {data:b.action==='status'?{status:'pending_authorization'}:{status:'ready',url:'https://accounts.google.com/o/oauth2/v2/auth?state='+b.platform}};
                    throw Error('Unexpected invoke');
                }}}};
            }""",lang)
            page.add_script_tag(content=source)
            page.evaluate("PawPlatformInsights(document.getElementById('mount'))")
            section=page.locator('[data-paw-connection-status]')
            section.locator(':scope > summary').click()
            label={'snapchat':{'ar':'سناب شات','en':'Snapchat'},'youtube':{'ar':'يوتيوب','en':'YouTube'},'googleAds':{'ar':'إعلانات Google','en':'Google Ads'}}[platform][lang]
            detail=section.locator('details').filter(has=page.locator('summary',has_text=label)).first
            detail.locator('summary').click()
            button=detail.get_by_role('button',name=re.compile('ربط (?:ال)?حساب|Connect.*account',re.I))
            expect(button).to_be_enabled()
            assert not errors, errors
            button.click()
            host='accounts.snapchat.com' if platform=='snapchat' else 'accounts.google.com'
            page.wait_for_url(re.compile('https://'+re.escape(host)+'/'))
            assert 'state=' in page.url
            if platform!='snapchat': assert 'state='+platform in page.url
            assert not errors, errors
            page.close()
            print(f'PASS {width}x{height} {lang} {platform} direct consent (mock)')
    page=browser.new_page()
    page.route('**/*',lambda route:route.fulfill(status=200,content_type='text/html',body=shell))
    page.goto('https://fixture.invalid/')
    page.evaluate("window.PAWAPP_AUTH={access:{role:'marketing'},client:{functions:{invoke:()=>{throw Error('Forbidden invocation')}}}}")
    page.add_script_tag(content=source)
    page.evaluate("PawPlatformInsights(document.getElementById('mount'))")
    expect(page.locator('[data-paw-platform-insights]')).to_have_count(0)
    page.close()
    browser.close()
    print('PASS non-admin does not get authorization interface')
