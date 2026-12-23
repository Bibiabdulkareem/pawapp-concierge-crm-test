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
window.test={refreshes:0,reports:[],fail:false,delay:false,release:null,modelCalls:[],modelFail:false};
"""
adapter=r"""
const api={
 allowed:()=>srAllowed()&&!!window.PAWAPP_AUTH?.session,
 interpret:async (question,context)=>{window.test.modelCalls.push({question,context});if(window.test.forceWrongSummary)return {intent:'summary',month:'2026-12'};if(window.test.forceProfit)return {intent:'profit_loss',month:'2026-12'};if(window.test.modelFail)throw Error('model unavailable');if(question==='تقرير البتس id'||question==='pet iD report please')return {intent:'pet_id',month:'2026-12'};if(question==='جم خسرانة هالشهر؟'||question==='what did we lose this month?')return {intent:'profit_loss',month:'2026-12'};if(question==='عطني تقرير شهر ١٢ كله' || question==='give me the whole December report')return {intent:'summary',month:'2026-12'};throw Error('model unavailable');},
 today:()=>'2026-12-16',
 cash:v=>(Number(v)/1000).toFixed(3)+' KWD',
 goalPercent:()=>25,
 refresh:async()=>{window.test.refreshes++;if(window.test.fail)throw Error('synthetic refresh failed');if(window.test.delay)await new Promise(resolve=>{window.test.release=resolve})},
 report:(month,range=null)=>{
  if(!srAllowed()||!window.PAWAPP_AUTH?.session)throw Error('Report unavailable');
  window.test.reports.push(month);
  return {mode:range?.mode||'month',from:range?.from||month+'-01',to:range?.to||(month==='2026-12'?'2026-12-16':month+'-28'),topCustomers:window.PAWAPP_AUTH.access.role==='admin'?{leaders:[{name:'Synthetic customer A',count:4}],unknown:1}:null,campaignPlatforms:window.PAWAPP_AUTH.access.role==='admin'?{groups:[{platform:'Meta Ads',count:3},{platform:'Snapchat',count:1}],recorded:true}:null,
   stats:{total:range?.mode==='day'?2:12,completed:8,pending:3,cancelled:1,fresh:new Set([1,2]),returning:new Set([3,4,5]),unknownPhone:1},
   total:{caseCount:5,total:100000n,paw:25000n,pawCollected:10000n},remaining:15000n,excess:false,
   goal:100000n,target:{remaining:75000n,percent:25,days:15},
   providers:[{name:'Synthetic clinic',paw:25000n,cases:new Set([1,2])}],
   services:[{name:'Synthetic service',cases:new Set([1,2,3]),completed:2}],
   staff:[{name:'Synthetic employee',completed:8,fee:25000n,followPending:4,followDone:5,followOverdue:2,goal:null}],marketing:window.PAWAPP_AUTH.access.role==='admin'?{cases:6,completed:4,groups:[{key:'instagram',cases:4,completed:3},{key:'referral',cases:2,completed:1}]}:null,issues:2,undated:1,employeeGoalsAvailable:false,
   bookingEstimate:{avg:5000n,needed:15,daily:1},
   followupNow:{urgent:6,finance:2,appointments:3,missing:1}};
 }};
window.PawDashboardAssistant(api);
"""
with sync_playwright() as p:
 browser=p.chromium.launch()
 for variant in ['']:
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
    expect(result.locator('.pa-turn').last).to_contain_text(expected,timeout=3000)
    if month:assert page.evaluate('window.test.reports.at(-1)')==month
   def label():
    note=dlg.locator('.pa-note')
    expect(note).to_contain_text('LIVE' if variant else 'TEST')
    if variant:expect(note).not_to_contain_text('TEST')
   check(tag+' environment label matches actual source',label)
   check(tag+' monthly completed count and Arabic digits',lambda:ask('كم عملية مكتملة في شهر ١٠' if lang=='ar' else 'How many completed cases in October','العمليات المكتملة: 8' if lang=='ar' else 'Completed cases: 8','2026-10'))
   check(tag+' previous month collected KWD',lambda:ask('شكثر حصلنا الشهر اللي طاف' if lang=='ar' else 'How much did we collect last month','10.000 KWD','2026-11'))
   check(tag+' bookings estimate',lambda:ask('كم حجز نحتاج للهدف' if lang=='ar' else 'How many bookings do we need to reach the goal','الحجوزات الإضافية المطلوبة: 15' if lang=='ar' else 'Additional bookings needed: 15'))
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
   def chat_context():
    ask('كم عملية مكتملة في شهر ١٠' if lang=='ar' else 'How many completed cases in October','العمليات المكتملة: 8' if lang=='ar' else 'Completed cases: 8','2026-10')
    ask('والشهر اللي طاف؟' if lang=='ar' else 'And last month?','العمليات المكتملة: 8' if lang=='ar' else 'Completed cases: 8','2026-11')
    assert result.locator('.pa-turn').count()>=2,'Conversation history not retained'
    expect(result.locator('.pa-turn').last).to_contain_text('11/2026')
   check(tag+' context and retained turns',chat_context)
   check(tag+' actual staff followup metrics',lambda:ask('مهام الموظفين' if lang=='ar' else 'staff tasks','4'))
   check(tag+' CRM marketing attribution, not external ad spend',lambda:ask('مصادر الطلبات' if lang=='ar' else 'marketing sources','instagram'))
   def permission_context():
    page.evaluate("window.PAWAPP_AUTH.access.role='accountant';document.body.dataset.pawRole='accountant'")
    expect(dlg).not_to_be_visible()
    open_dialog()
    ask('مصادر الطلبات' if lang=='ar' else 'marketing sources','غير متاحة' if lang=='ar' else 'unavailable')
    expect(result).not_to_contain_text('instagram')
    page.evaluate("window.PAWAPP_AUTH.access.role='admin';document.body.dataset.pawRole='admin'")
    expect(dlg).not_to_be_visible()
    open_dialog()
   check(tag+' role change clears sensitive conversation',permission_context)
   def natural_chat():
    ask('عطني تقرير شهر ١٢ كله' if lang=='ar' else 'give me the whole December report','25.000 KWD','2026-12')
    assert page.evaluate('window.test.modelCalls.at(-1).question')==('عطني تقرير شهر ١٢ كله' if lang=='ar' else 'give me the whole December report')
    before=page.evaluate('window.test.reports.length')
    ask('تقرير البتس id' if lang=='ar' else 'pet iD report please','سجل دفعات Pet ID' if lang=='ar' else 'Pet ID payment history')
    assert page.evaluate('window.test.reports.length')==before
    ask('جم خسرانة هالشهر؟' if lang=='ar' else 'what did we lose this month?','المصاريف' if lang=='ar' else 'expense ledger')
    assert page.evaluate('window.test.reports.length')==before
   check(tag+' natural model routing and missing financial sources',natural_chat)
   def exact_question_answers():
    # Simulate the reported model failure: a broad monthly summary for all three questions.
    # A correct assistant must route the specific user request, never silently substitute the summary.
    page.evaluate("window.test.forceWrongSummary=true")
    q='عطني ملخص شغلنا اليوم ؟' if lang=='ar' else 'Give me a summary of our work today'
    ask(q,'العمليات: 2' if lang=='ar' else 'Cases: 2','2026-12')
    turn=result.locator('.pa-turn').last
    expect(turn).to_contain_text('16/12/2026')
    expect(turn).not_to_contain_text('01/12/2026')
    ask('اكثر عميل متفاعل' if lang=='ar' else 'Most active customer','Synthetic customer A')
    expect(result.locator('.pa-turn').last).to_contain_text('4')
    expect(result.locator('.pa-turn').last).not_to_contain_text('25.000 KWD')
    ask('اكثر منصه حملات' if lang=='ar' else 'Which platform has the most campaigns','Meta Ads')
    expect(result.locator('.pa-turn').last).to_contain_text('3')
    expect(result.locator('.pa-turn').last).not_to_contain_text('25.000 KWD')
    page.evaluate("window.test.forceWrongSummary=false")
   check(tag+' reported daily, top customer and campaign questions',exact_question_answers)
   def earnings_question():
    # The observed question was incorrectly classified as net profit/loss.
    ask('كم عملية مكتملة في شهر ١٠' if lang=='ar' else 'How many completed cases in October','العمليات المكتملة: 8' if lang=='ar' else 'Completed cases: 8','2026-10')
    page.evaluate("window.test.forceProfit=true")
    ask('جم هالشهر طلعنا' if lang=='ar' else 'How much did we make this month','25.000 KWD','2026-12')
    turn=result.locator('.pa-turn').last
    expect(turn).to_contain_text('10.000 KWD')
    expect(turn).to_contain_text('100.000 KWD')
    expect(turn).to_contain_text('صافي الربح' if lang=='ar' else 'net profit')
    ask('والشهر اللي طاف؟' if lang=='ar' else 'And last month?','25.000 KWD','2026-11')
    expect(result.locator('.pa-turn').last).to_contain_text('10.000 KWD')
    page.evaluate("window.test.forceProfit=false")
   check(tag+' earnings not confused with profit, explicit current month and follow-up',earnings_question)
   def exact_question_permissions():
    page.evaluate("window.PAWAPP_AUTH.access.role='accountant';document.body.dataset.pawRole='accountant'")
    expect(dlg).not_to_be_visible()
    open_dialog()
    ask('اكثر عميل متفاعل' if lang=='ar' else 'Most active customer','غير متاحة' if lang=='ar' else 'unavailable')
    expect(result.locator('.pa-turn').last).not_to_contain_text('Synthetic customer A')
    ask('اكثر منصه حملات' if lang=='ar' else 'Which platform has the most campaigns','غير متاحة' if lang=='ar' else 'unavailable')
    expect(result.locator('.pa-turn').last).not_to_contain_text('Meta Ads')
    page.evaluate("window.PAWAPP_AUTH.access.role='admin';document.body.dataset.pawRole='admin'")
    expect(dlg).not_to_be_visible()
    open_dialog()
   check(tag+' top-customer and campaign role isolation',exact_question_permissions)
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
