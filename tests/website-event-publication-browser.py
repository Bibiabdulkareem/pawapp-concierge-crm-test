"""Offline browser tests for website content permissions; synthetic RPC, no external requests."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
SRC=(Path(__file__).resolve().parents[1]/'website-editor-test.js').read_text()
HTML='''<!doctype html><html lang="ar" dir="rtl"><meta name="viewport" content="width=device-width, initial-scale=1"><style>.page:not(.active){display:none}nav.bottom{display:flex;flex-wrap:wrap}.nav{padding:10px}</style><main class="main"><section class="page active" id="dashboard">Workspace</section></main><nav class="bottom"><button class="nav active" data-p="dashboard">Home</button></nav>'''
MOCK="""role=>{
 const allowed=['home','clinic','service','banner','event','guide','pet','lost','partner','settings'];
 const row={id:'synthetic-clinic',kind:'event',rev:1,draft:{nameAr:'فعالية اختبار',nameEn:'Synthetic event'},published:false,active:false,changed:true};
 window.calls=[];window.__pawQaReady=true;const user={id:'fixture-user'};
 window.PAWAPP_AUTH={user,session:{user},access:{role},client:{supabaseUrl:'https://fccvnotgsmxirhztveai.supabase.co',rpc:async(name,p)=>{
 window.calls.push([name,structuredClone(p)]);
 if(name!=='paw_test_editor')throw Error('unexpected RPC');
 if(!['admin','operations','marketing_manager','qa_tester'].includes(role))return {error:{message:'role denied'}};
 if(p.op==='list')return {data:{role,allowed,items:[structuredClone(row)],audit:[],orders:[],views:[],cases:[],finance:null},error:null};
 if(p.k!=='event'||p.i!==row.id||p.v!==row.rev)throw Error('unexpected write');
 if(p.op==='save')row.draft=structuredClone(p.d);
 else if(p.op==='publish')row.published=true;
 else if(p.op==='hide')row.published=false;
 else throw Error('unexpected action');
 row.rev++;return {data:{id:row.id,rev:row.rev},error:null};
 }}};
}"""
passed=failed=0
with sync_playwright() as p:
 browser=p.chromium.launch()
 for width in [390,1280]:
  for role in ['admin','operations','marketing_manager','qa_tester','accountant','read_only','unknown']:
   ctx=browser.new_context(viewport={'width':width,'height':900});page=ctx.new_page();errs=[]
   page.route('**/*',lambda rt: rt.fulfill(status=200,body=HTML,content_type='text/html') if rt.request.url=='https://fixture.invalid/' else rt.abort())
   page.on('pageerror',lambda err:errs.append(str(err)))
   page.on('dialog',lambda d:d.accept())
   try:
    page.goto('https://fixture.invalid/');page.evaluate(MOCK,role);page.add_script_tag(content=SRC)
    page.wait_for_timeout(650)
    launcher=page.locator('[data-p="website"],button[data-website-launcher="true"],button:has-text("إدارة الموقع")').first
    if role in ['accountant','read_only','unknown']:
     assert launcher.count()==0
    else:
     expect(launcher).to_be_visible();launcher.click()
     editor=page.locator('#website,#paw-web-editor').first
     editor.locator('[data-act="event"]').click()
     editor.locator('[data-act="edit:synthetic-clinic"]').click()
     editor.locator('[data-act="publish"]').click()
     assert page.evaluate("window.calls.every(x=>x[1].op!=='publish')"),'Incomplete event reached publish RPC'
     for field in ['date','storyAr','storyEn','venueAr','venueEn']:
      expect(editor.locator('[data-field-error="'+field+'"]')).to_be_visible(timeout=1000)
     editor.locator('[data-act="save"]').click()
     expect(editor.locator('[data-act="publish"]')).to_be_enabled()
     for field,value in [('date','2027-01-18'),('storyAr','تفاصيل'),('storyEn','Details'),('venueAr','مكان'),('venueEn','Venue')]:
      editor.locator('[name="'+field+'"]').fill(value)
     editor.locator('[data-act="save"]').click()
     expect(editor.locator('[data-act="publish"]')).to_be_enabled()
     editor.locator('[data-act="publish"]').click()
     expect(editor.locator('[data-act="edit:synthetic-clinic"]')).to_be_visible()
     assert page.evaluate("window.calls.filter(x=>x[1].op==='publish').length")==1
    assert not errs,errs
    passed+=1;print(f'PASS {width}px {role}',flush=True)
   except Exception as e:
    failed+=1;print(f'FAIL {width}px {role}: {str(e)[:400]}',flush=True)
   finally:ctx.close()
 browser.close()
print(f'WEBSITE ROLE UI: {passed} passed, {failed} failed')
assert failed==0
