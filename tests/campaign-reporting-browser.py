from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import re
root=Path(__file__).resolve().parents[1]
source=(root/'live/social-platforms.js').read_text()
css='\n'.join(re.findall(r'<style[^>]*>(.*?)</style>',(root/'live/index.html').read_text(),re.S))
shell='<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><main class="page active"><div id="mount"></div></main></body></html>'
with sync_playwright() as p:
    browser=p.chromium.launch()
    for width,height,lang in [(390,844,'ar'),(1440,900,'en'),(768,1024,'en')]:
        page=browser.new_page(viewport={'width':width,'height':height})
        errors=[]
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.route('**/*',lambda route:route.fulfill(status=200,content_type='text/html',body=shell))
        page.goto('https://fixture.invalid/')
        page.evaluate("""lang=>{
          document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';
          window.PawI18n={language:lang};window.fixtureCalls=[];window.mode='reported';
          const sample=(name,currency,spend,period)=>({status:'connected',period,currency,spend,impressions:1000,clicks:10,swipes:9,videoViews:30,providerConversions:2.5,hasMore:false,campaignStatus:'verified',campaigns:[{name,currency,spend,impressions:1000,clicks:10,swipes:9,videoViews:30,providerConversions:2.5}],updatedAt:'2026-12-17T00:00:00Z'});
          window.PAWAPP_AUTH={access:{role:'admin'},client:{functions:{invoke:async(name,opt)=>{
            const b=opt.body;fixtureCalls.push({name,body:b});
            if(name==='concierge-social-insights-live')return {data:{instagram:{status:'connected'},facebook:{status:'connected'},snapchat:sample('Snap fixture','KWD',5,b.adPeriod),metaAds:{...sample('Meta fixture','KWD',7,b.adPeriod),summary:sample('Meta summary','KWD',7,b.adPeriod)}}};
            if(name==='concierge-tiktok-callback-live'){
              if(b.action==='status')return {data:{status:'authorized'}};
              if(b.action==='metrics'){if(!b.includeCampaigns)throw Error('Campaign request missing');return {data:mode==='missing'?{...sample('TikTok fixture','USD',12.345,b.period),campaigns:undefined,campaignStatus:'unavailable'}:sample('TikTok fixture','USD',12.345,b.period)};}
            }
            if(name==='concierge-google-callback-live'){
              if(b.platform==='youtube')return {data:{status:'pending_authorization'}};
              if(b.action==='status')return {data:{status:'authorized'}};
              if(b.action==='report'){if(!b.includeCampaigns)throw Error('Campaign request missing');return {data:{...sample('Google fixture','KWD',4.125,b.period),...(mode==='missing'?{campaigns:[],campaignStatus:'partial',campaignsHasMore:true}:{}),from:b.from,to:b.to}};}
            }
            if(name==='concierge-snap-callback-live')return {data:{status:'ready'}};
            throw Error('Unexpected invoke');
          }}}};
        }""",lang)
        page.add_script_tag(content=source)
        page.evaluate("PawPlatformInsights(document.getElementById('mount'))")
        expect(page.locator('[data-paw-campaign]')).to_have_count(4)
        for key,name in [('snapchat','Snap fixture'),('metaAds','Meta fixture'),('tiktok','TikTok fixture'),('googleAds','Google fixture')]:
            node=page.locator('[data-paw-campaign="'+key+'"]')
            node.locator('summary').click()
            expect(node.locator('table')).to_contain_text(name,timeout=10000)
        expect(page.locator('[data-paw-campaign="tiktok"] table')).to_contain_text('USD')
        expect(page.locator('[data-paw-campaign="googleAds"] table')).to_contain_text('KWD')
        expect(page.locator('[data-paw-campaign="googleAds"] table')).to_contain_text(re.compile('4[.,]125|٤[٫.]١٢٥'))
        period=page.locator('.pm-filters select')
        period.select_option('last_90d')
        expect(period).to_be_enabled()
        expect(page.locator('[data-paw-campaign="googleAds"] table')).to_contain_text('Google fixture')
        calls=page.evaluate("fixtureCalls.filter(c=>c.name==='concierge-google-callback-live'&&c.body.platform==='googleAds'&&c.body.action==='report').map(c=>c.body)")
        assert calls[0]['period']=='maximum' and 'from' not in calls[0] and 'to' not in calls[0],calls
        assert calls[-1]['period']=='last_90d' and calls[-1]['from'] and calls[-1]['to'],calls
        page.evaluate("window.mode='missing'")
        period.select_option('last_30d')
        expect(period).to_be_enabled()
        expect(page.locator('[data-paw-campaign="tiktok"]')).to_contain_text('لا توجد نتائج مؤكدة' if lang=='ar' else 'No verified results')
        expect(page.locator('[data-paw-campaign="googleAds"]')).to_contain_text('التقرير جزئي' if lang=='ar' else 'Partial report')
        assert not page.evaluate("fixtureCalls.some(c=>c.body.action==='start')"),'Unexpected authorization'
        assert not errors,errors
        print('PASS four campaign sections, selected periods, missing and partial data, no reauthorization:',lang,width)
        page.close()
    browser.close()
