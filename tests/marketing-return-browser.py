from pathlib import Path
import re
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
styles='\n'.join(re.findall(r'<style(?:\s[^>]*)?>(.*?)</style>',(ROOT/'live/index.html').read_text(),re.S|re.I))
with sync_playwright() as p:
 browser=p.chromium.launch()
 for width,lang in [(390,'ar'),(1024,'ar'),(1440,'en')]:
  ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block')
  ctx.route('**/*',lambda r:r.abort())
  page=ctx.new_page()
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.set_content('<html dir="'+('rtl' if lang=='ar' else 'ltr')+'"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+styles+'</style></head><body><section class="page active" id="marketing"><div id="host"></div></section></body></html>')
  page.evaluate("""lang=>{window.PawI18n={language:lang};window.calls=[];const ad={status:'connected',period:'maximum',currency:'KWD',from:'2026-11-01',to:'2026-11-30',spend:20,impressions:100,clicks:10,appInstallTrackingVerified:true,appInstalls:5,campaigns:[]};window.PAWAPP_AUTH={access:{role:'admin'},client:{functions:{invoke:async(name,{body})=>{calls.push([name,body.action||'read']);if(name==='concierge-social-insights-live')return {data:{instagram:{status:'connected'},facebook:{status:'connected'},snapchat:ad,metaAds:{...ad,summary:{...ad,currency:'USD',spend:40}}}};return {data:{status:'unavailable'}}}}}}}""",lang)
  for path in ['finance-core.js','marketing-ui.js','social-platforms.js']:
   page.add_script_tag(path=str(ROOT/'live'/path))
  page.evaluate("""()=>{const cases=[{id:1,source:'snapchat',client_phone:'55550003',service_date:'2026-11-15',workflow_status:'closed',provider_id:'p',total_amount:'10',pawapp_amount:'2',provider_amount:'8',fee_type:'fixed',fee_value:'2',client_paid:true,client_paid_to:'pawapp',main_paid_recorded:'10'}];PawPlatformInsights(document.getElementById('host'),{cases,lines:PawFinanceCore.project({cases}).lines,normalize:PawFinanceCore.validPhone,summarize:summarizeMarketing});}""")
  r=page.locator('[data-return-platform=snapchat]')
  expect(r).to_contain_text('2026-11-01')
  expect(r).to_contain_text('10.000 KWD')
  expect(r).to_contain_text('2.000 KWD')
  expect(page.locator('[data-paw-return]')).to_contain_text('ROAS')
  assert page.evaluate("calls.every(c=>['status','read'].includes(c[1]))"),page.evaluate('calls')
  assert not errors,errors
  assert page.locator('[data-paw-return]').evaluate("e=>{const b=e.getBoundingClientRect();return b.left>=-2&&b.right<=innerWidth+2}")
  print('PASS browser',width,lang,'matched-date outcomes, finance totals, no provider mutation')
  ctx.close()
 browser.close()
