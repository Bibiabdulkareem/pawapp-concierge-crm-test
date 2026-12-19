import json,threading,os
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
payloads=[]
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
     payloads.append(r.request.post_data_json)
     return r.fulfill(status=200,headers=headers,content_type='application/json',body='{"ok":true,"case_id":123}')
    r.abort()
   ctx.route('**/*',route);page=ctx.new_page()
   page.goto(origin+'/booking/?'+query,wait_until='domcontentloaded')
   if lang=='en':page.locator('#langBtn').click()
   expect(page.locator('html')).to_have_attribute('lang',lang)
   page.locator('#services button').first.click();page.locator('#petType button').first.click()
   for selector in ['#seg-friendly','#seg-vaccinated','#seg-microchipped','#seg-petId']:page.locator(selector+' [data-val=no]').click()
   for selector,value in {'#name':'Synthetic QA','#phone':'00000000','#location':'Fixture','#reason':'Fixture test'}.items():page.locator(selector).fill(value)
   page.locator('#date').fill(page.locator('#date').get_attribute('min'))
   page.locator('#form button[type=submit]').click()
   expect(page.locator('#done')).to_be_visible(timeout=15000);ctx.close()
  assert len(payloads)==3 and payloads[0]['tracking']['utm_id']=='flow-campaign-123'
  assert payloads[1]['tracking']=={'utm_source':'snapchat','utm_campaign':'concierge'} and 'tracking' not in payloads[2]
  ctx=browser.new_context(viewport={'width':390,'height':844});ctx.route('**/*',lambda r:r.abort());page=ctx.new_page()
  page.set_content('<html dir="rtl"><body><main id="host"></main></body></html>');page.add_script_tag(path=str(ROOT/'campaign-id-report-qa.js'))
  page.evaluate("""()=>PawCampaignIdReport.mount(document.querySelector('#host'),{role:'marketing_manager',rpc:async()=>({data:[{platform:'metaAds',accountKey:'fixture-account',campaignId:'flow-campaign-123',campaignType:'concierge',bookings:1,completed:1,paidBookings:1,paidPhones:1,reviewCases:0,collectedFils:'2000'}]}),t:(a,b)=>a})""")
  page.get_by_role('button',name='عرض نتائج الحملات').click()
  expect(page.locator('[data-campaign-id-report]')).to_contain_text('2.000 KWD')
  expect(page.locator('[data-campaign-id-report]')).to_contain_text('flow-campaign-123')
  ctx.close();browser.close()
 print('PASS browser exact/legacy/no-tag payloads and aggregate report display; all external requests intercepted')
finally:server.shutdown();server.server_close()
