from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
 browser=p.chromium.launch()
 for width,height,lang in [(390,844,'ar'),(768,1024,'ar'),(1440,900,'en')]:
  page=browser.new_page(viewport={'width':width,'height':height})
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.route('**/*',lambda r:r.abort())
  page.set_content('<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div></body></html>')
  page.evaluate("""lang=>{window.PawI18n={language:lang};window.requests=[];window.PAWAPP_AUTH={access:{role:'admin'},client:{functions:{invoke:async(n,o)=>{if(o.body.action){window.historyRequests=(window.historyRequests||0)+1;return {data:{ok:true,history:{status:'snapshot_requested'}},error:null};}requests.push(o.body.range);let r=o.body.range;return {data:{ok:true,checkedAt:new Date().toISOString(),range:r,apple:{status:'counts_available',firstTimeDownloads:3,redownloads:1,totalDownloads:4,reportDate:r.to,firstDate:r.to,lastDate:r.to,reportedDays:1,expectedDays:Math.round((Date.parse(r.to)-Date.parse(r.from))/86400000)+1,coverage:r.from===r.to?'complete':'partial',historyStatus:'snapshot_required'},android:{status:'partial_report',reports:{installs:{status:'report_available',firstDate:r.from,lastDate:r.from,reportedDays:1,expectedDays:7,coverage:'partial',counts:{'Daily Device Installs':5,'Daily User Installs':4,'Daily Device Uninstalls':0}}}},ga:{status:'partial_report',range:r,quality:{ios:'sampled',android:'unavailable'},ios:{activeUsers:7}}},error:null}}}}};}""",lang)
  page.add_script_tag(path=str(root/'live/app-analytics.js'))
  page.evaluate("PawAppAnalytics.mount(document.getElementById('root'),(a,b)=>PawI18n.language==='en'?b:a)")
  expect(page.locator('#paw-app-range-mode')).to_have_value('weekly')
  expect(page.locator('#paw-app-range-mode')).to_be_enabled()
  assert page.evaluate("requests.length")==1
  page.locator('#paw-app-range-mode').select_option('daily')
  expect(page.locator('#paw-app-range-mode')).to_be_enabled()
  assert page.evaluate("requests.at(-1).from===requests.at(-1).to")
  page.locator('#paw-app-range-mode').select_option('custom')
  page.locator('#paw-app-from').fill('2026-11-01')
  page.locator('#paw-app-to').fill('2026-11-30')
  page.get_by_role('button',name='عرض الفترة' if lang=='ar' else 'Apply dates').click()
  expect(page.locator('#paw-app-range-mode')).to_be_enabled()
  assert page.evaluate("requests.at(-1).from==='2026-11-01'&&requests.at(-1).to==='2026-11-30'")
  expect(page.get_by_text('الأرقام تقديرية من عينة Google Analytics.' if lang=='ar' else 'Estimated figures based on GA sampling.',exact=True)).to_be_visible()
  history=page.get_by_role('button',name='طلب السجل التاريخي من Apple' if lang=='ar' else 'Request Apple historical data')
  expect(history).to_be_visible()
  page.once('dialog',lambda d:d.accept())
  history.click()
  expect(page.get_by_text('تم قبول طلب التقرير من Apple. البيانات تظهر عند تجهيزها من المصدر.' if lang=='ar' else 'Apple accepted the request. Data will appear when available from the source.',exact=True)).to_be_visible()
  assert page.evaluate("historyRequests")==1
  expect(history).to_have_count(0)
  assert page.evaluate("requests.at(-1).from==='2026-11-01'&&requests.at(-1).to==='2026-11-30'")
  assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
  assert not errors,errors
  print('PASS shared date filter, explicit coverage, mobile/tablet/desktop',width,lang)
  page.close()
 browser.close()
