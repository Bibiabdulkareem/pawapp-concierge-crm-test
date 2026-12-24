from pathlib import Path
from playwright.sync_api import sync_playwright, expect
core=Path('candidate/live/pet-id-accounting-core.js').read_text()
ui=Path('candidate/live/pet-id-accounting-ui.js').read_text()
with sync_playwright() as p:
 browser=p.chromium.launch()
 for width in (390,768,1440):
  for lang in ('ar','en'):
   page=browser.new_page(viewport={'width':width,'height':900});errors=[];requests=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   def route(r):
    if r.request.url=='https://fixture.invalid/live/':r.fulfill(status=200,content_type='text/html',body='<html><body><main id="reports" class="sr-petid"><section id="pawPetIdAccounting" hidden></section></main></body></html>')
    else:requests.append(r.request.url);r.abort()
   page.route('**/*',route);page.goto('https://fixture.invalid/live/')
   page.evaluate("""lang=>{document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';window.PawI18n={language:lang,t:(ar,en)=>lang==='ar'?ar:en};window.calls=0;window.PAWAPP_AUTH={session:{user:{id:'fixture'}},user:{id:'fixture'},access:{role:'accountant'},client:{supabaseUrl:'https://faireklbtnbcvvgiyyxd.supabase.co',functions:{invoke:async(name,{body})=>{window.calls++;if(name!=='concierge-pet-id-reports-live'||body.action!=='summary')throw Error('bad route');const m=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait',month:'2-digit'}).format(new Date());const row={gross:'6.000',refunded:'2.000',netCollections:'4.000',newSubscriptions:2,renewals:1,payments:3};return {data:{environment:'live',year:body.year,summary:{monthly:[{...row,period:body.year+'-'+m}],yearly:[{...row,period:body.year}]}}}}}}}}""",lang)
   page.add_script_tag(content=core);page.add_script_tag(content=ui);page.evaluate('PawPetIdReport.mount()')
   root=page.locator('#pawPetIdAccounting');expect(root.locator('[data-pid-state]')).to_have_attribute('data-pid-state','source-summary')
   expect(root.locator('[data-pid-metric=gross]')).to_have_text('6.000');expect(root.locator('[data-pid-metric=netCollections]')).to_have_text('4.000');expect(root.locator('[data-pid-metric=people]')).to_have_text('—')
   expect(root.locator('[data-pid-month-summary]')).to_have_count(12)
   assert page.evaluate('calls')==1
   page.evaluate('PawPetIdReport.mount()');assert page.evaluate('calls')==1
   root.locator('[data-pid-mode]').select_option('year');expect(root.locator('[data-pid-metric=gross]')).to_have_text('6.000')
   root.locator('[data-pid-year]').fill('2025');root.locator('[data-pid-apply]').click();expect(root.locator('[data-pid-state]')).to_have_attribute('data-pid-state','source-summary')
   assert page.evaluate('calls')==2
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
   page.evaluate("()=>{PAWAPP_AUTH.access.role='qa_tester';PawPetIdReport.mount()}");expect(root).not_to_be_visible()
   assert not errors,errors;assert not requests,requests
   page.close();print('PASS live source UI',lang,width,flush=True)
 browser.close()
