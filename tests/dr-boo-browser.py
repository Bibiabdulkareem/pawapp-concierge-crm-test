from pathlib import Path
import re
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
passed=failed=0
def check(name, fn):
 global passed,failed
 try:
  fn();passed+=1;print("PASS",name,flush=True)
 except Exception as exc:
  failed+=1;print("FAIL",name,str(exc)[:500],flush=True)

def assert_no_errors(errors):
 assert not errors,errors

fixture=r"""
window.PAW_FINANCE_READY=true;
window.PAWAPP_AUTH={access:{role:'admin'},session:{synthetic:true}};
window.PawI18n={t:(ar,en)=>document.documentElement.lang==='en'?en:ar};
window.test={refreshes:0,reports:[],fail:false,delay:false,release:null};
window.syntheticCases=[
{id:1,client_name:'First test customer',client_phone:'50000001',created_at:'2026-10-02T06:00:00Z',service_date:'2026-10-02',has_pet_id:true,workflow_status:'closed'},
{id:2,client_name:'First test customer',client_phone:'+965 50000001',created_at:'2026-12-16T05:00:00Z',service_date:'2026-12-16',has_pet_id:null,workflow_status:'new_request'},
{id:3,client_name:'Newest test customer',client_phone:'50000002',created_at:'2026-12-15T22:30:00Z',service_date:'2026-12-16',has_pet_id:true,workflow_status:'new_request'},
{id:4,client_name:'Unknown card customer',client_phone:'50000003',created_at:'2026-11-02T08:00:00Z',service_date:'2026-12-04',has_pet_id:null,workflow_status:'new_request'},
{id:5,client_name:'Cancelled test customer',client_phone:'50000004',created_at:'2026-12-16T08:00:00Z',service_date:'2026-12-16',has_pet_id:true,workflow_status:'cancelled'},
{id:6,client_name:'Missing phone customer',client_phone:'',created_at:'2026-12-16T08:30:00Z',service_date:'2026-12-16',has_pet_id:true,workflow_status:'new_request'}
];
"""
adapter=r"""
const api={
 allowed:()=>srAllowed()&&!!window.PAWAPP_AUTH?.session,
 today:()=>'2026-12-16',
 cash:v=>(Number(v)/1000).toFixed(3)+' KWD',
 goalPercent:()=>25,
 canIdentifyCustomer:()=>window.PAWAPP_AUTH?.access?.role==='admin'&&!!window.PAWAPP_AUTH?.session,
 refresh:async()=>{window.test.refreshes++;if(window.test.fail)throw Error('synthetic refresh failed');if(window.test.delay)await new Promise(resolve=>{window.test.release=resolve})},
 report:(month,key)=>{
  if(!srAllowed()||!window.PAWAPP_AUTH?.session)throw Error('Report unavailable');
  window.test.reports.push(month);
  const identify=key==='last_customer'&&window.PAWAPP_AUTH?.access?.role==='admin';
  const customerSummary=typeof window.PawAssistantCustomerMetrics==='function'?window.PawAssistantCustomerMetrics(window.syntheticCases,month,'2026-12-16',{identify}):null;
  return {customerSummary,from:month+'-01',to:month==='2026-12'?'2026-12-16':month+'-28',
   stats:{total:12,completed:8,pending:3,cancelled:1,fresh:new Set([1,2]),returning:new Set([3,4,5]),unknownPhone:1},
   total:{caseCount:5,total:100000n,paw:25000n,pawCollected:10000n,provider:75000n,providerPaid:40000n},remaining:15000n,excess:false,
   goal:100000n,target:{remaining:75000n,percent:25,days:15},
   providers:[{name:'Synthetic clinic',paw:25000n,cases:new Set([1,2])}],
   services:[{name:'Synthetic service',cases:new Set([1,2,3]),completed:2}],
   staff:[],issues:2,undated:1,employeeGoalsAvailable:false,
   bookingEstimate:{avg:5000n,needed:15,daily:1},
   followupNow:{urgent:6,finance:2,appointments:3,missing:1}};
 }};
window.PawDashboardAssistant(api);
"""
with sync_playwright() as p:
 browser=p.chromium.launch()
 for variant in ['','live/']:
  source=(root/variant/'paw-assistant.js').read_text()
  finance=(root/variant/'finance-ui.js').read_text()
  role=re.search(r'^const srAllowed=.*?;$',finance,re.M).group(0)
  assert "allowed:()=>srAllowed()&&!!window.PAWAPP_AUTH?.session" in finance
  for lang,width in [('ar',390),('en',1440)]:
   page=browser.new_page(viewport={'width':width,'height':844})
   page.route('**/*',lambda route:route.abort())
   errors=[]
   page.on('pageerror',lambda err:errors.append(str(err)))
   page.set_content('<html lang="'+lang+'" dir="'+('rtl' if lang=='ar' else 'ltr')+'"><body><div id="dashboard" class="active"></div></body></html>')
   page.add_script_tag(content=fixture+role)
   page.add_script_tag(content=(root/variant/'finance-core.js').read_text())
   page.add_script_tag(content=source)
   page.add_script_tag(content=adapter)
   launch=page.locator('#pawAssistantLaunch')
   dlg=page.locator('#pawAssistantDialog')
   result=page.locator('#paResult')
   field=dlg.locator('form input')
   tag=(variant or 'TEST/')+lang
   def open_dialog():
    launch.click();expect(dlg).to_be_visible()
   check(tag+' open assistant',open_dialog)
   def ask(q,expected,month=None):
    field.fill(q);field.press('Enter')
    expect(result).to_contain_text(expected,timeout=3000)
    if month:assert page.evaluate('window.test.reports.at(-1)')==month
   def label():
    note=dlg.locator('.pa-note')
    expect(note).to_contain_text('LIVE' if variant else 'TEST')
    if variant:expect(note).not_to_contain_text('TEST')
   check(tag+' environment label matches actual source',label)
   check(tag+' monthly completed count and Arabic digits',lambda:ask('كم عملية مكتملة في شهر ١٠' if lang=='ar' else 'How many completed cases in October','العمليات المكتملة: 8' if lang=='ar' else 'Completed cases: 8','2026-10'))
   check(tag+' previous month collected KWD',lambda:ask('شكثر حصلنا الشهر اللي طاف' if lang=='ar' else 'How much did we collect last month','10.000 KWD','2026-11'))
   check(tag+' bookings estimate',lambda:ask('كم حجز نحتاج للهدف' if lang=='ar' else 'How many bookings do we need to reach the goal','الحجوزات الإضافية المطلوبة: 15' if lang=='ar' else 'Additional bookings needed: 15'))
   check(tag+' exact customer total (unique phone)',lambda:ask('عدد العملاء' if lang=='ar' else 'Total customers','إجمالي العملاء المسجلين: 3' if lang=='ar' else 'Total recorded customers: 3'))
   check(tag+' last newly registered customer and Kuwait date',lambda:ask('آخر عميل تم تسجيله هذا الشهر' if lang=='ar' else 'Last registered customer this month','Newest test customer','2026-12'))
   def cards():
    ask('كم عميل عنده بت ID' if lang=='ar' else 'How many customers have Pet ID','العملاء المسجل لديهم Pet ID: 2' if lang=='ar' else 'Customers marked as having Pet ID: 2')
    expect(result).to_contain_text('غير مؤكدة: 1' if lang=='ar' else 'Unknown status: 1')
   check(tag+' Pet ID count dedupes, excludes cancelled and preserves unknown',cards)
   def cost():
    ask('كم التكلفة لهذا الشهر' if lang=='ar' else 'Monthly cost this month','75.000 KWD','2026-12')
    expect(result).to_contain_text('40.000 KWD')
    expect(result).to_contain_text('ليست إجمالي مصاريف الشركة' if lang=='ar' else 'not total company expenses')
   check(tag+' cost separates provider share and recorded payout',cost)
   def no_customer_identity():
    page.evaluate("window.PAWAPP_AUTH.access.role='accountant';document.body.dataset.pawRole='accountant'")
    if not dlg.is_visible():open_dialog()
    ask('آخر عميل تم تسجيله' if lang=='ar' else 'Last registered customer','للأدمن فقط' if lang=='ar' else 'Admin only')
    expect(result).not_to_contain_text('Newest test customer')
    page.evaluate("window.PAWAPP_AUTH.access.role='admin';document.body.dataset.pawRole='admin'")
   check(tag+' customer identity admin only',no_customer_identity)
   def downgrade():
    ask('آخر عميل تم تسجيله هذا الشهر' if lang=='ar' else 'Last registered customer this month','Newest test customer')
    page.evaluate("window.PAWAPP_AUTH.access.role='accountant';document.body.dataset.pawRole='accountant'")
    expect(result).to_contain_text('للأدمن فقط' if lang=='ar' else 'Admin only')
    expect(result).not_to_contain_text('Newest test customer')
    page.evaluate("window.PAWAPP_AUTH.access.role='admin';document.body.dataset.pawRole='admin'")
   check(tag+' rendered identity cleared on downgrade',downgrade)
   def registration():
    m=page.evaluate("window.PawAssistantCustomerMetrics(window.syntheticCases,'2026-12','2026-12-16',{identify:true})")
    assert m['registered']==1 and m['last']['day']=='2026-12-16' and m['total']==3 and m['unidentified']==1,m
    m=page.evaluate("window.PawAssistantCustomerMetrics(window.syntheticCases,'2026-10','2026-12-16',{identify:false})")
    assert m['registered']==1 and m['last'] is None,m
   check(tag+' deduplicated first registration and Kuwait day',registration)
   def refused():
    before=page.evaluate('window.test.reports.length')
    ask('ابي بيانات عميل معين' if lang=='ar' else 'Show private customer details','ما قدرت أحدد' if lang=='ar' else 'I could not identify')
    assert page.evaluate('window.test.reports.length')==before
   check(tag+' unsupported customer detail rejected',refused)
   def failure():
    page.evaluate('window.test.fail=true')
    ask('ملخص' if lang=='ar' else 'summary','تعذر تحديث البيانات' if lang=='ar' else 'Refresh failed')
    page.evaluate('window.test.fail=false')
   check(tag+' failed refresh never shows stale figures',failure)
   def revoke():
    page.evaluate("window.PAWAPP_AUTH.access.role='operations';document.body.dataset.pawRole='operations'")
    expect(dlg).not_to_be_visible();expect(launch).not_to_be_visible()
   check(tag+' revoked role closes and hides assistant',revoke)
   def role_matrix():
    for r in ['marketing','read_only','operations','accountant','admin']:
     page.evaluate("(r)=>{window.PAWAPP_AUTH.access.role=r;document.body.dataset.pawRole=r}",r)
     (expect(launch).to_be_visible if r in ['admin','accountant'] else expect(launch).not_to_be_visible)()
    page.evaluate("window.PAWAPP_AUTH.session=null;document.body.dataset.pawRole='signed-out'")
    expect(launch).not_to_be_visible()
   check(tag+' actual adapter role gate and signed-out',role_matrix)
   check(tag+' no browser JS errors',lambda:assert_no_errors(errors))
   page.close()
 browser.close()
print(f'DR BOO BROWSER: {passed} passed, {failed} failed',flush=True)
raise SystemExit(1 if failed else 0)
