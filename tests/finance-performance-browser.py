"""Compare actual browser pages, with every external request intercepted."""
import json,re,time,os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright,expect
from finance_browser import Fixture
ROOT=Path(__file__).resolve().parents[1]
BASE=Path(os.environ['QA_BASELINE'])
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
def run(browser,source,role,width):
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
  boot_ms=round((time.perf_counter()-start)*1000)
  for key,val in [('Total','135.000'),('Share','17.000'),('ProviderShare','118.000')]:
   expect(page.locator('#finDash'+key)).to_have_text(re.compile('^'+re.escape(val)+r'\s'))
  def reads():return sum(n=='test_finance_snapshot' for n,_ in f.calls)
  boot_legacy_reads=len(legacy_reads);boot_snapshot_reads=reads()
  page.evaluate("showPage('marketing')")
  expect(page.locator('#marketing')).to_have_class(re.compile(r'\bactive\b'))
  marketing_visible=page.locator('#pmBody h1').count()==1 and page.locator('#pmBody h1').is_visible()
  page.evaluate("showPage('dashboard')")
  expect(page.locator('#staffList')).to_contain_text('QA Operator')
  before=reads();start=time.perf_counter()
  for id in ['cases','providers','followups','smartcalendar','reports','dashboard']:
   page.evaluate('(id)=>window.showPage(id)',id)
   expect(page.locator('#'+id)).to_have_class(re.compile(r'\bactive\b'))
  elapsed=round((time.perf_counter()-start)*1000);count=reads()-before
  if role=='admin':
   page.evaluate("showPage('admin')")
   expect(page.locator('#admin')).to_have_class(re.compile(r'\bactive\b'))
   expect(page.locator('#adminAccessList')).to_contain_text('qa@example.invalid')
  else:
   page.evaluate("showPage('admin')")
   assert not page.locator('#admin').evaluate("e=>e.classList.contains('active')")
  page.evaluate("showPage('dashboard')")
  f.state['cases'][1].update(total_amount='35',pawapp_amount='5',provider_amount='30')
  previous=reads();page.evaluate('window.pawFinanceRefresh()')
  assert reads()==previous+1
  expect(page.locator('#finDashTotal')).to_have_text(re.compile(r'^145\.000\s'))
  expect(page.locator('#finDashShare')).to_have_text(re.compile(r'^17\.000\s'))
  if role in ['admin','operations']:
   page.evaluate("pawFinanceOpen('2','main')")
   expect(page.locator('#financeActionModal')).to_be_visible()
   page.select_option('#finRecipient','pawapp')
   page.select_option('#finMethod','KNET')
   previous=reads();page.evaluate('pawFinanceSaveAction()')
   assert reads()>previous,'post-save refresh missing'
   assert f.state['cases'][1]['client_paid'] is True
   assert f.state['cases'][1]['main_paid_recorded']=='35'
   expect(page.locator('#finDashTotal')).to_have_text(re.compile(r'^145\.000\s'))
  else:
   page.evaluate("pawFinanceOpen('2','main')")
   assert page.locator('#financeActionModal').count()==0 or not page.locator('#financeActionModal').is_visible()
   assert not any(n=='test_finance_action' for n,_ in f.calls)
  assert not unexpected,unexpected
  assert not errors,errors
  return dict(role=role,width=width,boot_ms=boot_ms,navigation_ms=elapsed,navigation_snapshot_reads=count,boot_legacy_reads=boot_legacy_reads,boot_snapshot_reads=boot_snapshot_reads,marketing_visible=marketing_visible)
 except Exception:
  print('FIXTURE DIAGNOSTICS',json.dumps({'role':role,'errors':errors,'unexpected':unexpected,'dialogs':dialogs,'calls':[n for n,_ in f.calls]}),flush=True)
  raise
 finally:ctx.close()
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True)
 for role,width in [('admin',390),('operations',1440),('accountant',390),('read_only',1440)]:
  old=run(browser,BASE,role,width)
  new=run(browser,ROOT/'live',role,width)
  print('BASELINE',json.dumps(old),flush=True);print('CANDIDATE',json.dumps(new),flush=True)
  assert new['marketing_visible'], 'Marketing body remains blank on a fresh cached navigation: '+str(new)
  assert new['boot_legacy_reads']==0 and new['boot_snapshot_reads']==1, 'Startup still fetches redundant legacy data: '+str(new)
  assert new['navigation_snapshot_reads']==0,new
  print('PASS navigation, totals, explicit refresh, role and payment',role,flush=True)
 browser.close()
print('PASS offline browser comparison',flush=True)
