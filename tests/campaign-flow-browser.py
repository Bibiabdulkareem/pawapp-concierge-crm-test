import json,threading,os,subprocess
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from urllib.parse import urlencode
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1];os.chdir(ROOT)
server=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
threading.Thread(target=server.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{server.server_port}'
endpoint='https://fccvnotgsmxirhztveai.supabase.co/functions/v1/crm-test-booking'
tag=dict(utm_source='instagram',utm_campaign='concierge',utm_id='flow-campaign-123',utm_medium='paid',paw_platform='metaAds',paw_account='fixture-account')
payloads=[];case_ids=[];days=[]
assert os.environ.get('PGHOST')=='127.0.0.1' and os.environ.get('PGDATABASE')=='campaign_fixture'
def bridge(value):
 return json.loads(subprocess.check_output(['node','tests/campaign-flow-bridge.mjs'],input=json.dumps(value),text=True))
def psql(sql):
 return subprocess.check_output(['psql','-X','-qAt','-v','ON_ERROR_STOP=1'],input=sql,text=True).strip()
try:
 with sync_playwright() as p:
  browser=p.chromium.launch()
  for width,lang,query in [(390,'ar',urlencode(tag)),(1440,'en','utm_source=snapchat&utm_campaign=concierge'),(1024,'ar','')]:
   ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block')
   def route(r):
    if r.request.url.startswith(origin+'/'):return r.continue_()
    if r.request.url==endpoint:
     headers={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'POST, OPTIONS'}
     if r.request.method=='OPTIONS':return r.fulfill(status=204,headers=headers)
     assert r.request.method=='POST'
     payload=r.request.post_data_json;payloads.append(payload)
     result=bridge({'payload':payload});case_ids.append(result['case_id'])
     return r.fulfill(status=200,headers=headers,content_type='application/json',body=json.dumps(result))
    r.abort()
   ctx.route('**/*',route);page=ctx.new_page()
   page.goto(origin+'/booking/?'+query,wait_until='domcontentloaded')
   if lang=='en':page.locator('#langBtn').click()
   expect(page.locator('html')).to_have_attribute('lang',lang)
   page.locator('#services button').first.click();page.locator('#petType button').first.click()
   for selector in ['#seg-friendly','#seg-vaccinated','#seg-microchipped','#seg-petId']:page.locator(selector+' [data-val=no]').click()
   for selector,value in {'#name':'Synthetic QA','#phone':'00000000','#location':'Fixture','#reason':'Fixture test'}.items():page.locator(selector).fill(value)
   day=page.locator('#date').get_attribute('min');days.append(day);page.locator('#date').fill(day)
   page.locator('#form button[type=submit]').click()
   expect(page.locator('#done')).to_be_visible(timeout=15000);ctx.close()
  assert len(payloads)==3 and payloads[0]['tracking']['utm_id']=='flow-campaign-123'
  assert payloads[1]['tracking']=={'utm_source':'snapchat','utm_campaign':'concierge'} and 'tracking' not in payloads[2]
  assert len(case_ids)==3 and len(set(case_ids))==3
  assert psql("SELECT count(*) FROM public.test_case_ad_campaign_link WHERE campaign_id='flow-campaign-123';")=='1'
  assert psql('SELECT count(*) FROM public.test_case_link_attribution WHERE case_id IN ('+','.join(map(str,case_ids))+');')=='2'
  cid=case_ids[0];day=days[0]
  psql(f"UPDATE public.test_cases SET total_amount=10,pawapp_amount=2,provider_amount=8,client_paid=true,client_paid_to='pawapp',workflow_status='closed' WHERE id={cid}; INSERT INTO public.test_client_payments VALUES ({cid},'main',10);")
  rows=bridge({'action':'report','actor':'00000000-0000-4000-8000-000000000002','from':day,'to':day})
  exact=next(r for r in rows if r['campaignId']=='flow-campaign-123')
  # The original all-zero fixture is deliberately invalid after 00-prefix normalization.
  assert exact['bookings']==1 and exact['completed']==1 and exact['paidBookings']==1 and exact['paidPhones']==0 and exact['collectedFils']=='2000',exact
  # A separate valid-format synthetic phone must count exactly once; no contact or external request.
  psql(f"UPDATE public.test_cases SET client_phone='12345678' WHERE id={cid};")
  rows=bridge({'action':'report','actor':'00000000-0000-4000-8000-000000000002','from':day,'to':day})
  exact=next(r for r in rows if r['campaignId']=='flow-campaign-123')
  assert exact['bookings']==1 and exact['completed']==1 and exact['paidBookings']==1 and exact['paidPhones']==1 and exact['collectedFils']=='2000',exact
  assert 'client_phone' not in exact and 'client_name' not in exact
  ctx=browser.new_context(viewport={'width':390,'height':844});ctx.route('**/*',lambda r:r.abort());page=ctx.new_page()
  page.set_content('<html dir="rtl"><body><main id="host"></main></body></html>');page.add_script_tag(path=str(ROOT/'campaign-id-report-qa.js'))
  page.evaluate("""([rows,day])=>PawCampaignIdReport.mount(document.querySelector('#host'),{role:'marketing_manager',rpc:async()=>({data:rows}),t:(a,b)=>a,from:day,to:day})""",[rows,day])
  page.get_by_role('button',name='عرض نتائج الحملات').click()
  expect(page.locator('[data-campaign-id-report]')).to_contain_text('2.000 KWD')
  expect(page.locator('[data-campaign-id-report]')).to_contain_text('flow-campaign-123')
  ctx.close();browser.close()
 print('PASS booking browser -> exact/legacy/no-tag intake helper -> disposable PostgreSQL -> aggregate report -> browser 2.000 KWD; no external requests')
finally:server.shutdown();server.server_close()
