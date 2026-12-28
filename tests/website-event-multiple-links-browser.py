"""Offline website editor regression with synthetic RPC, blocked network."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
HTML='''<!doctype html><html lang="ar"><meta name="viewport" content="width=device-width, initial-scale=1"><style>.page:not(.active){display:none}</style><main class="main"><section class="page active" id="dashboard">Workspace</section></main><nav class="bottom"><button class="nav active" data-p="dashboard">Home</button></nav>'''
MOCK="""(cfg)=>{
 document.documentElement.lang=cfg.lang;
 const key='fixture-db',mode='fixture-mode';
 if(!sessionStorage.getItem(key))sessionStorage.setItem(key,JSON.stringify([{id:'synthetic-clinic',kind:'clinic',rev:1,draft:{nameAr:'عيادة',nameEn:'Clinic',areaAr:'منطقة',areaEn:'Area',phone:'11111111',pets:['Cat']},published:false,active:false,changed:true},{id:'synthetic-event',kind:'event',rev:1,draft:{nameAr:'فعالية',nameEn:'Event',date:'2027-01-02',storyAr:'تفاصيل',storyEn:'Details',venueAr:'المكان',venueEn:'Venue'},published:false,active:false,changed:true}]));
 const read=()=>JSON.parse(sessionStorage.getItem(key));window.calls=[];window.refreshes=0;window.__pawQaReady=true;
 const user={id:sessionStorage.getItem('fixture-user')||'fixture-user'},role='operations',allowed=['home','clinic','service','banner','event','guide','pet','lost','partner','settings'];
 window.PAWAPP_AUTH={user,session:{user},access:{role},client:{supabaseUrl:cfg.live?'https://faireklbtnbcvvgiyyxd.supabase.co':'https://fccvnotgsmxirhztveai.supabase.co',auth:{refreshSession:async()=>{window.refreshes++;sessionStorage.removeItem(mode);return {data:{session:{user}},error:null}}},rpc:async(name,p)=>{
 window.calls.push([name,structuredClone(p)]);
 if(name!==(cfg.live?'paw_live_editor':'paw_test_editor'))throw Error('unexpected RPC');
 const items=read();
 if(p.op==='list')return {data:{role,allowed,items,audit:[],orders:[],views:[],cases:[],finance:null},error:null,status:200};
 const row=items.find(r=>r.id===p.i);
 if(!row||p.k!==row.kind||p.v!==row.rev)return {error:{message:'stale'},status:400};
 if(sessionStorage.getItem(mode)==='deny')return {data:null,error:{code:'42501',message:'verification required'},status:401};
 if(sessionStorage.getItem(mode)==='expired')return {data:null,error:{code:'PGRST301',message:'JWT expired'},status:401};
 if(sessionStorage.getItem(mode)==='network')return {data:null,error:{message:'TypeError: Failed to fetch'},status:0};
 if(p.op==='save'){row.draft=structuredClone(p.d);row.changed=true;}
 else if(p.op==='publish'){row.published=true;row.active=true;row.changed=false;row.visible=structuredClone(row.draft);}
 else throw Error('unexpected write');
 row.rev++;sessionStorage.setItem(key,JSON.stringify(items));return {data:{id:row.id,rev:row.rev},error:null,status:200};
 }}};
}"""
passed=0;failures=[]
with sync_playwright() as p:
 browser=p.chromium.launch()
 for live,width,lang in [(False,390,'ar'),(False,1280,'en')]:
  src=(ROOT/('live/website-editor-live.js' if live else 'website-editor-test.js')).read_text()
  url='https://fixture.invalid/live/' if live else 'https://fixture.invalid/'
  for scenario in ['event']:
   ctx=browser.new_context(viewport={'width':width,'height':900})
   page=ctx.new_page();page.set_default_timeout(3500);errs=[]
   page.route('**/*',lambda rt:rt.fulfill(status=200,body=HTML,content_type='text/html') if rt.request.url==url else rt.abort())
   page.on('pageerror',lambda e:errs.append(str(e)))
   page.on('dialog',lambda d:d.accept())
   def start(reload=False):
    if reload:page.reload()
    else:page.goto(url)
    page.evaluate(MOCK,{'live':live,'lang':lang})
    page.add_script_tag(content=src)
    launcher=page.locator('[data-website-launcher="true"]')
    expect(launcher).to_be_visible(timeout=5000)
    launcher.click()
    return page.locator('#website,#paw-web-editor').first
   def clinic(editor):
    editor.locator('[data-act="group:catalog"]').click()
    editor.locator('[data-act="clinic"]').click()
    editor.locator('[data-act="edit:synthetic-clinic"]').click()
   try:
    editor=start()
    if scenario=='event':
     editor.locator('[data-act="event"]').click()
     editor.locator('[data-act="edit:synthetic-event"]').click()
     link=editor.locator('[name="url"]')
     expect(link).to_be_visible(timeout=1500)
     link.fill('www.instagram.com/p/Fixture/?igsh=abc')
     editor.locator('[data-act="event-link-add"]').click()
     editor.locator('[name="event_extra_url"]').first.fill('https://www.facebook.com/example/')
     editor.locator('[data-act="event-link-add"]').click()
     editor.locator('[name="event_extra_url"]').last.fill('https://example.org/event')
     editor.locator('[data-act="preview"]').click()
     expect(editor.locator('aside a[href="https://www.facebook.com/example/"]')).to_be_visible(timeout=1500)
     expect(editor.locator('aside a[href="https://example.org/event"]')).to_be_visible(timeout=1500)
     expect(editor.locator('aside a[href="https://www.instagram.com/p/Fixture/?igsh=abc"]')).to_be_visible(timeout=1500)
     editor.locator('[data-act="save"]').click()
     expect(editor.locator('[data-action-feedback]')).to_have_attribute('data-kind','success')
     editor.locator('[data-act="publish"]').click()
     expect(editor.locator('[data-action-feedback]')).to_have_attribute('data-kind','success')
     assert page.evaluate("JSON.parse(sessionStorage.getItem('fixture-db'))[1].visible.url")=='https://www.instagram.com/p/Fixture/?igsh=abc'
     assert page.evaluate("JSON.parse(sessionStorage.getItem('fixture-db'))[1].visible.links")==['https://www.facebook.com/example/','https://example.org/event']
     editor=start(True)
     editor.locator('[data-act="event"]').click()
     editor.locator('[data-act="edit:synthetic-event"]').click()
     expect(editor.locator('[name="event_extra_url"]').first).to_have_value('https://www.facebook.com/example/')
     editor.locator('[data-act="event-link-remove"]').first.click()
     expect(editor.locator('[name="event_extra_url"]')).to_have_count(1)
     editor.locator('[data-act="save"]').click()
     expect(editor.locator('[data-action-feedback]')).to_have_attribute('data-kind','success')
     assert page.evaluate("JSON.parse(sessionStorage.getItem('fixture-db'))[1].draft.links")==['https://example.org/event']
     editor.locator('[name="event_extra_url"]').fill('javascript:alert(1)')
     editor.locator('[data-act="save"]').click()
     assert page.evaluate("JSON.parse(sessionStorage.getItem('fixture-db'))[1].draft.links")==['https://example.org/event']
    else:
     clinic(editor);editor.locator('[name="phone"]').fill('22222222')
     page.evaluate("(mode)=>sessionStorage.setItem('fixture-mode',mode)",'expired' if scenario=='expired' else 'network' if scenario=='network' else 'deny')
     editor.locator('[data-act="save"]').click()
     if scenario=='expired':
      expect(editor.locator('[data-action-feedback]')).to_have_attribute('data-kind','success',timeout=2000)
      assert page.evaluate('window.refreshes')==1
      assert page.evaluate("window.calls.filter(x=>x[1].op==='save').length")==2
     else:
      expect(editor.locator('[data-action-feedback]')).to_have_attribute('data-kind','error')
      assert page.evaluate('window.refreshes')==0
      assert page.evaluate("window.calls.filter(x=>x[1].op==='save').length")==1
      page.evaluate("sessionStorage.removeItem('fixture-mode')")
      if scenario=='conflict':
       page.evaluate("(()=>{const db=JSON.parse(sessionStorage.getItem('fixture-db'));db[0].rev++;db[0].draft.phone='33333333';sessionStorage.setItem('fixture-db',JSON.stringify(db))})()")
      elif scenario=='account_isolation':page.evaluate("sessionStorage.setItem('fixture-user','another-user')")
      editor=start(True)
      if not editor.locator('[name="phone"]').count():clinic(editor)
      phone=editor.locator('[name="phone"]')
      if scenario=='conflict':
       expect(phone).to_have_value('33333333')
       expect(editor.locator('[data-act="save"]')).to_be_disabled()
       expect(editor.locator('[data-act="review-recovery"]')).to_be_visible()
       editor.locator('[data-act="review-recovery"]').click()
       expect(editor.locator('aside')).to_contain_text('22222222')
      elif scenario=='account_isolation':expect(phone).to_have_value('11111111')
      else:
       expect(phone).to_have_value('22222222',timeout=2000)
       expect(editor.locator('[data-act="publish"]')).to_be_disabled()
       editor.locator('[data-act="save"]').click()
       expect(editor.locator('[data-action-feedback]')).to_have_attribute('data-kind','success')
       assert page.evaluate("JSON.parse(sessionStorage.getItem('fixture-db'))[0].draft.phone")=='22222222'
       editor=start(True)
       if not editor.locator('[name="phone"]').count():clinic(editor)
       expect(editor.locator('[name="phone"]')).to_have_value('22222222')
       expect(editor.locator('[data-act="publish"]')).to_be_enabled()
    assert not errs,errs
    passed+=1;print(f'PASS {live=} {width=} {lang=} {scenario}',flush=True)
   except Exception as e:
    failures.append((live,width,lang,scenario));print(f'FAIL {live=} {width=} {lang=} {scenario}: {str(e)[:280]}',flush=True)
   finally:ctx.close()
 browser.close()
print(f'RECOVERY BROWSER: {passed} passed, {len(failures)} failed')
assert not failures,failures
