from pathlib import Path
import json, tempfile, subprocess, shutil, threading, http.server, functools
browser=next((shutil.which(x) for x in ('google-chrome','google-chrome-stable','chromium','chromium-browser') if shutil.which(x)),None)
assert browser,'No installed Chromium-family browser'
core=Path('candidate/live/pet-id-accounting-core.js').read_text()
ui=Path('candidate/live/pet-id-accounting-ui.js').read_text()
fixture=r"""
const lang=LANG;document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';
window.PawI18n={language:lang,t:(ar,en)=>lang==='ar'?ar:en};
let calls=0;let errors=[];window.addEventListener('error',e=>errors.push(e.message));window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
window.PAWAPP_AUTH={session:{user:{id:'fixture'}},user:{id:'fixture'},access:{role:'accountant'},client:{supabaseUrl:'https://faireklbtnbcvvgiyyxd.supabase.co',functions:{invoke:async(name,{body})=>{
 calls++;if(name!=='concierge-pet-id-reports-live'||body.action!=='summary')throw Error('wrong route');
 const m=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait',month:'2-digit'}).format(new Date());
 const row={gross:'6.000',refunded:'2.000',netCollections:'4.000',newSubscriptions:null,renewals:null,payments:3};const period=body.year+'-'+m;
 const plan={people:1,payments:3,gross:'6.000',refunded:'2.000',netCollections:'4.000'};
 const details={people:2,newPeople:1,renewedPeople:1,knownInitialSubscriptions:1,knownRenewals:1,unknownClassification:1,byPlan:{monthly:plan,yearly:plan,one_time:plan}};
 const transactions=[{id:'fixture-1',payerId:'1',plan:'monthly',kind:'charge',paymentKind:'renewal',paidAt:period+'-01',startDate:period+'-01',endDate:period+'-28',amount:'2.000'}];
 const subscriptions=[{id:'1',payerId:'1',plan:'monthly',status:'active',paymentStatus:'paid',startDate:period+'-01',endDate:period+'-28',amount:'2.000'}];
 return {data:{environment:'live',year:body.year,summary:{monthly:[{...row,period}],yearly:[{...row,period:body.year}]},detail:{periods:{[period]:details,[body.year]:details},transactions,subscriptions}}};
}}}};
const q=s=>document.querySelector(s),assert=(x,msg)=>{if(!x)throw Error(msg)};
const tick=()=>new Promise(r=>setTimeout(r,40));
(async()=>{
 try{
 PawPetIdReport.mount();await tick();
 assert(q('[data-pid-state]').dataset.pidState==='reconciled','summary unavailable');
 assert(q('[data-pid-metric=gross]').textContent==='6.000','gross');
 assert(q('[data-pid-metric=netCollections]').textContent==='4.000','net');
 assert(q('[data-pid-metric=people]').textContent==='2','payer count missing');
 assert(document.querySelectorAll('[data-pid-month-summary]').length===12,'months');
 assert(calls===1,'extra initial calls '+calls);assert(q('[data-pid-metric=oneTimePeople]').textContent==='1','one-time');assert(document.querySelectorAll('[data-pid-row]').length>=2,'transaction/subscription details missing');if(innerWidth<=680)assert(getComputedStyle(q('[data-pid-month-summary]')).display==='grid','monthly mobile layout');
 PawPetIdReport.mount();await tick();assert(calls===1,'extra render calls');
 q('[data-pid-mode]').value='year';q('[data-pid-mode]').dispatchEvent(new Event('change'));await tick();
 assert(q('[data-pid-metric=gross]').textContent==='6.000','year gross');
 q('[data-pid-year]').value='2025';q('[data-pid-apply]').click();await tick();
 assert(q('[data-pid-state]').dataset.pidState==='reconciled'&&calls===2,'year reload');
 assert(document.documentElement.scrollWidth<=innerWidth+1,'overflow '+document.documentElement.scrollWidth+'/'+innerWidth);
 PAWAPP_AUTH.access.role='qa_tester';PawPetIdReport.mount();assert(q('#pawPetIdAccounting').hidden,'role gate');
 assert(!errors.length,errors.join(','));
 document.getElementById('test-result').textContent='PASS_NATIVE_BROWSER';
 }catch(e){document.getElementById('test-result').textContent='FAIL_NATIVE_BROWSER: '+e.message;}
})();
"""
class Silent(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
with tempfile.TemporaryDirectory() as temp:
 root=Path(temp); (root/'live').mkdir()
 (root/'live'/'core.js').write_text(core);(root/'live'/'ui.js').write_text(ui)
 server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Silent,directory=temp))
 threading.Thread(target=server.serve_forever,daemon=True).start()
 for lang in ('ar','en'):
  # A real viewport with explicit mobile sizing is created using headless Chrome's window-size.
  (root/'live'/'index.html').write_text('<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"></head><body><main id="reports" class="sr-petid"><section id="pawPetIdAccounting" hidden></section></main><pre id="test-result">PENDING</pre><script src="core.js"></script><script src="ui.js"></script><script>'+fixture.replace('LANG',json.dumps(lang))+'</script></body></html>')
  for width in (390,768,1440):
   with tempfile.TemporaryDirectory() as profile:
    r=subprocess.run([browser,'--headless','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--disable-default-apps','--disable-extensions','--no-first-run','--user-data-dir='+profile,'--window-size='+str(width)+',900','--virtual-time-budget=5000','--dump-dom','http://127.0.0.1:'+str(server.server_port)+'/live/'],capture_output=True,text=True,timeout=30)
    assert r.returncode==0, r.stderr[-1200:]
    result=r.stdout.split('<pre id="test-result">',1)[-1].split('</pre>',1)[0]
    assert result=='PASS_NATIVE_BROWSER',f'{lang} {width}: {result}'
    print('PASS native Chrome UI',lang,width,flush=True)
 server.shutdown()
