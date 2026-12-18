from pathlib import Path
import re
from datetime import date
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
html=(root/'live/index.html').read_text()
styles='\n'.join(re.findall(r'<style(?:\s[^>]*)?>(.*?)</style>',html,re.S|re.I))
labels={'ar':['يومي — أمس','أسبوعي — آخر 7 أيام','شهري — الشهر السابق','سنوي — من بداية السنة','فترة مخصصة'],'en':['Daily — yesterday','Weekly — last 7 days','Monthly — previous month','Yearly — year to date','Custom range']}
modes=['daily','weekly','monthly','yearly','custom']
with sync_playwright() as p:
    browser=p.chromium.launch()
    for role,lang,width,touch in [('admin','ar',1440,False),('admin','ar',800,False),('marketing_manager','en',1024,False),('admin','ar',1024,True),('admin','ar',390,True),('marketing_manager','en',768,True)]:
        ctx=browser.new_context(viewport={'width':width,'height':900},has_touch=touch,is_mobile=touch)
        ctx.route('**/*',lambda route:route.abort())
        page=ctx.new_page()
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_content('<!doctype html><html dir="'+('rtl' if lang=='ar' else 'ltr')+'"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+styles+'</style></head><body><main id="host"></main></body></html>')
        page.evaluate("""([role,lang])=>{window.PawI18n={language:lang};window.calls=[];window.PAWAPP_AUTH={access:{role},client:{functions:{invoke:async(name,args)=>{window.calls.push({name,body:args.body});await new Promise(r=>setTimeout(r,25));const range=args.body.range;return {data:{ok:true,checkedAt:new Date().toISOString(),range,apple:{status:'counts_available',reportDate:range.to,firstTimeDownloads:7,redownloads:2,totalDownloads:9}}}}}}};}""",[role,lang])
        page.add_script_tag(path=str(root/'live/app-analytics.js'))
        page.evaluate("lang=>PawAppAnalytics.mount(document.getElementById('host'),(a,b)=>lang==='en'?b:a)",lang)
        desktop=page.locator('#paw-app-range-mode')
        expect(desktop).to_be_visible()
        expect(desktop.locator('select')).to_have_count(0)
        expect(desktop.locator('button').first).to_be_enabled()
        expect(page.locator('.pa-provider').first).to_contain_text('App Store')
        expect(page.locator('.pa-provider').first.locator('.pa-tile strong').nth(2)).to_have_text(re.compile('^[9٩]$'))
        assert desktop.locator('button').all_text_contents()==labels[lang]
        expect(desktop.locator('[aria-pressed=true]')).to_have_text(labels[lang][1])
        assert all(b['width']>40 and b['height']>=44 for b in desktop.locator('button').evaluate_all("els=>els.map(e=>{const b=e.getBoundingClientRect();return {width:b.width,height:b.height}})"))
        def choose(mode):
            desktop.locator('[data-mode="'+mode+'"]').click()
        for mode in ['daily','monthly','yearly','weekly','custom']:
            before=page.evaluate('calls.length')
            choose(mode)
            expect(desktop.locator('[aria-pressed=true]')).to_have_attribute('data-mode',mode)
            if mode=='custom':
                assert page.evaluate('calls.length')==before
                page.locator('#paw-app-from').fill('2024-01-03')
                page.locator('#paw-app-to').fill('2024-01-05')
                page.get_by_role('button',name='عرض الفترة' if lang=='ar' else 'Apply dates').click()
            expect(desktop.locator('button').first).to_be_enabled()
            assert page.evaluate('calls.length')==before+1
            body=page.evaluate('calls.at(-1).body')
            start,end=(date.fromisoformat(body['range'][k]) for k in ['from','to'])
            if mode=='daily': assert start==end
            if mode=='weekly': assert (end-start).days==6
            if mode=='monthly': assert start.day==1 and start.month==end.month
            if mode=='yearly': assert start.month==1 and start.day==1
            if mode=='custom': assert body['range']=={'from':'2024-01-03','to':'2024-01-05'}
            expect(page.locator('.pa-provider').first.locator('.pa-tile strong').nth(2)).to_have_text(re.compile('^[9٩]$'))
        assert page.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1")
        assert page.evaluate("calls.every(c=>c.name==='concierge-app-analytics-live'&&Object.keys(c.body).join(',')==='range')")
        assert not errors,errors
        print('PASS',role,lang,width,'touch buttons' if touch else 'pointer buttons','five ranges, custom dates, unchanged report calls and totals')
        ctx.close()
    browser.close()
