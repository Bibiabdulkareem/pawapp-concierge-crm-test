"""Compare actual browser pages, with every external request intercepted."""
import json,re,time,os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright,expect
from finance_browser import Fixture
ROOT=Path(__file__).resolve().parents[1]
SDK=r"""
window.supabase={createClient(){
 const access=ACCESS,user={id:access.auth_user_id,email:access.email},session={user,access_token:'fixture-token'};
 const auth={getSession:async()=>({data:{session}}),getUser:async()=>({data:{user}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>({error:null})};
 return {auth,from(name){
 const q={select(){return q},eq(){return q},order(){return q},limit(){return q},range(){return q},ilike(){return q},in(){return q},gte(){return q},lte(){return q},contains(){return q},
 maybeSingle:async()=>({data:name==='test_employee_access'?access:null,error:null}),
 then(resolve,reject){return fetch('/__qa__/table/'+name).then(r=>r.json()).then(resolve,reject)}};
 return q;
 },rpc(name,args={}){
 if(name==='test_my_auth_method')return Promise.resolve({data:'email',error:null});
 if(name==='paw_test_email_stepup_status')return Promise.resolve({data:true,error:null});
 if(name==='is_test_admin')return Promise.resolve({data:access.role==='admin',error:null});
 return fetch('/__qa__/rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)}).then(r=>r.json());
 },functions:{invoke:async()=>({data:null,error:{message:'Offline fixture'}})}};
}};
"""
def run(browser,source,role,width,lang):
 f=Fixture(role)
 for c in f.state['cases']:c['service_date']='2026-12-15'
 f.state['as_of']='2026-12-18T18:00:00Z'
 f.access.update(id='qa-access',auth_user_id='qa-user',employee_id='e1')
 ctx=browser.new_context(viewport={'width':width,'height':844},timezone_id='Asia/Kuwait',service_workers='block')
 errors=[];unexpected=[];dialogs=[];legacy_reads=[]
 def route(r):
  req=r.request;u=urlparse(req.url)
  if 'supabase-js' in u.path:
   r.fulfill(body=SDK.replace('ACCESS',json.dumps(f.access)),content_type='application/javascript');return
  if u.netloc=='qa-fixture.invalid':
   if u.path.startswith('/__qa__/rpc/'):
    name=u.path.split('/')[-1]
    try:result={'data':f.rpc(name,req.post_data_json or {}),'error':None}
    except Exception as ex:unexpected.append(name+': '+str(ex));result={'data':None,'error':{'message':str(ex)}}
    r.fulfill(json=result);return
   if u.path.startswith('/__qa__/table/'):
    name=u.path.split('/')[-1];v=f.state.get(name.removeprefix('test_'),[])
    if name=='test_employee_access':v=[f.access] if role=='admin' else []
    r.fulfill(json={'data':v,'error':None});return
   p=(source/u.path.removeprefix('/live/')).resolve()
   if p.is_relative_to(source.resolve()) and p.is_file():r.fulfill(path=str(p));return
   r.fulfill(status=404,body='Missing fixture asset');return
  if u.path.startswith('/rest/v1/') and req.method=='GET':
   legacy_reads.append(u.path)
   r.fulfill(json=f.state.get(u.path.split('/')[-1].removeprefix('test_'),[]));return
  if req.resource_type=='script':r.fulfill(body='',content_type='application/javascript')
  else:r.fulfill(status=200,body='',content_type='text/plain')
 ctx.route('**/*',route)
 page=ctx.new_page()
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('dialog',lambda d:(dialogs.append(d.message),d.accept()))
 page.set_default_timeout(10000)
 try:
  start=time.perf_counter()
  page.goto('https://qa-fixture.invalid/live/index.html',wait_until='domcontentloaded')
  page.wait_for_function('window.PAW_FINANCE_READY === true || window.PAW_FINANCE_BOOT_ERROR',timeout=40000)
  assert not page.evaluate('window.PAW_FINANCE_BOOT_ERROR'),page.evaluate('window.PAW_FINANCE_BOOT_ERROR')
  expect(page.locator('#financeBootStatus')).to_have_count(0)
  page.evaluate("(lang)=>window.PawI18n.setLanguage(lang)",lang)
  expect(page.locator('html')).to_have_attribute('dir','rtl' if lang=='ar' else 'ltr')
  pages=['dashboard','cases','crm','followups','smartcalendar','providers','reports','staff','admin','newcase','marketing','providerdetail']
  audited=[];findings=[];failures=[]
  def audit(panel,id):
   expect(panel).to_be_visible()
   assert panel.inner_text().strip(),id+' has no visible content'
   stats=panel.evaluate("""el=>{const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none';return Array.from(el.querySelectorAll('select')).filter(e=>visible(e)&&!e.closest('.paw-desktop-select')).map(e=>{const b=e.getBoundingClientRect();return {id:e.id||e.getAttribute('aria-label')||e.name||'(unnamed)',width:Math.round(b.width),left:Math.round(b.left),right:Math.round(b.right),options:e.options.length,labels:Array.from(e.options).map(o=>o.textContent.trim()),disabled:e.disabled}})}""")
   for item in stats:
    if item['width']<40 or item['left']<-2 or item['right']>width+2:findings.append({'page':id,'type':'select bounds','id':item['id'],'left':item['left'],'right':item['right'],'width':item['width']})
    if item['options'] and not any(item['labels']):findings.append({'page':id,'type':'blank labels','id':item['id']})
    if not item['options'] and not item['disabled']:findings.append({'page':id,'type':'empty enabled select','id':item['id']})
   audited.append({'page':id,'native_selects':len(stats),'custom_selects':panel.locator('.paw-desktop-select-trigger:visible').count()})
  for id in pages:
   try:
    if id=='newcase':page.evaluate("window.openNewCase()")
    elif id=='providerdetail':page.evaluate("window.openProviderCRM('p1')")
    else:page.evaluate('(id)=>window.showPage(id)',id)
    panel=page.locator('#'+id)
    expect(panel).to_have_class(re.compile(r'\bactive\b'),timeout=4000)
    audit(panel,id)
    if id=='smartcalendar':
     expect(panel.locator('.cal-head h1')).to_be_visible(timeout=4000)
     expect(panel.locator('#calMonthPicker')).to_be_visible(timeout=4000)
     panel.locator('[data-cal-action="week"]').click()
     expect(panel.locator('.cal-day')).to_have_count(7)
     panel.locator('[data-cal-action="month"]').click()
     assert panel.locator('.cal-day').count()>=28
    if id=='cases':
     for sid in ['caseSourceFilter','caseStatusFilter','caseProviderFilter']:
      trigger=panel.locator('#'+sid+' + .paw-desktop-select-trigger')
      expect(trigger).to_be_visible(timeout=4000)
      trigger.click()
      choices=trigger.locator('..').locator('.paw-desktop-option')
      assert choices.count()>0,sid
      assert all(x.strip() for x in choices.all_text_contents()),sid
      expect(choices.first).to_be_visible(timeout=4000)
      choices.first.click()
      expect(trigger).to_have_attribute('aria-expanded','false',timeout=4000)
    if id=='marketing':
     expect(panel.locator('#pmBody h1')).to_be_visible(timeout=4000)
     for label in [('Order sources' if lang=='en' else 'مصادر الطلبات'),('App analytics' if lang=='en' else 'إحصائيات التطبيق')]:
      tab=panel.locator('.pm-main-tabs').get_by_role('button',name=label,exact=True)
      expect(tab).to_be_visible(timeout=4000)
      tab.click()
      audit(panel,'marketing:'+label)
     expect(panel.locator('.pa-range-desktop')).to_be_visible(timeout=4000)
     expect(panel.locator('#paw-app-range-mode')).to_be_hidden(timeout=4000)
     expect(panel.locator('.pa-range-choice')).to_have_count(5)
   except Exception as e:
    failures.append({'page':id,'error':str(e)[:800]})
  page.evaluate("window.showPage('dashboard')")
  for key,val in [('Total','135.000'),('Share','17.000'),('ProviderShare','118.000')]:
   expect(page.locator('#finDash'+key)).to_have_text(re.compile('^'+re.escape(val)+r'\s'))
  report={'role':role,'width':width,'language':lang,'pages':audited,'findings':findings,'failures':failures,'errors':errors,'unexpected':unexpected}
  print('AUDIT',json.dumps(report,ensure_ascii=False),flush=True)
  return not failures and not errors and not unexpected and not [x for x in findings if x['type'] in ['select bounds','blank labels','empty enabled select']]
 except Exception:
  print('FIXTURE DIAGNOSTICS',json.dumps({'role':role,'width':width,'language':lang,'errors':errors,'unexpected':unexpected,'dialogs':dialogs,'calls':[n for n,_ in f.calls]}),flush=True)
  raise
 finally:ctx.close()
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True)
 results=[]
 for width,lang in [(1024,'ar'),(1440,'en'),(1440,'ar')]:
  results.append(run(browser,ROOT/'live','admin',width,lang))
  print('RESULT desktop navigation and control audit',width,lang,results[-1],flush=True)
 browser.close()
 assert all(results),results
