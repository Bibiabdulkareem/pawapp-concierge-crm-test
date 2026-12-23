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

# Remaining Hanan QA items: one batch, actual editor and isolated synthetic RPC.
import struct,zlib
def png(rgb):
 def chunk(t,d): return struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
 return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>2I5B',32,32,8,2,0,0,0))+chunk(b'IDAT',zlib.compress((b'\x00'+bytes(rgb)*32)*32))+chunk(b'IEND',b'')
M2=MOCK.replace("const row={id:'synthetic-clinic',kind:'event',rev:1,draft:{nameAr:'فعالية اختبار',nameEn:'Synthetic event'},published:false,active:false,changed:true};","const row={id:'synthetic-clinic',kind:'event',rev:1,draft:{nameAr:'فعالية اختبار',nameEn:'Synthetic event',date:'2027-01-18',storyAr:'تفاصيل',storyEn:'Details',venueAr:'مكان',venueEn:'Venue'},published:false,active:false,changed:true}; const clinic={id:'phone-fixture',kind:'clinic',rev:1,draft:{nameAr:'عيادة اختبار',nameEn:'Fixture clinic',areaAr:'منطقة',areaEn:'Area',phone:'12345678',pets:['Cat']},published:false,active:false}; const banner={id:'banner-fixture',kind:'banner',rev:1,draft:{nameAr:'إعلان اختبار',nameEn:'Fixture banner'},published:false,active:false};").replace("items:[structuredClone(row)]","items:structuredClone([row,clinic,banner])").replace("if(p.k!=='event'||p.i!==row.id||p.v!==row.rev)throw Error('unexpected write');","const target=[row,clinic,banner].find(x=>x.id===p.i);if(!target||target.rev!==p.v||target.kind!==p.k)throw Error('unexpected write');await new Promise(r=>setTimeout(r,450));").replace("row.draft=structuredClone(p.d)","target.draft=structuredClone(p.d)").replace("row.published=true","target.published=true").replace("row.published=false","target.published=false").replace("row.rev++;return {data:{id:row.id,rev:row.rev}","target.rev++;return {data:{id:target.id,rev:target.rev}")
passed=failed=0
with sync_playwright() as p:
 browser=p.chromium.launch()
 for lang in ['ar','en']:
  for width in [390,820,1440]:
   for case in ['locale','phone','gallery','feedback','banner']:
    ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block');page=ctx.new_page();errs=[]
    page.set_default_timeout(2500)
    page.route('**/*',lambda rt: rt.fulfill(status=200,body=HTML.replace('lang="ar" dir="rtl"','lang="'+lang+'" dir="'+('rtl' if lang=='ar' else 'ltr')+'"'),content_type='text/html') if rt.request.url=='https://fixture.invalid/' else rt.abort())
    page.on('pageerror',lambda err:errs.append(str(err)));page.on('dialog',lambda d:d.accept())
    try:
     page.goto('https://fixture.invalid/');page.evaluate(M2,'admin');page.add_script_tag(content=SRC)
     page.locator('[data-website-launcher]').click()
     editor=page.locator('#website,#paw-web-editor').first
     if case=='locale':
      expect(editor).to_have_attribute('dir','ltr' if lang=='en' else 'rtl',timeout=1000)
      expect(editor.locator('header strong')).to_have_text('Website management · TEST' if lang=='en' else 'الموقع الإلكتروني · TEST',timeout=1000)
      editor.locator('[data-act="event"]').click();editor.locator('[data-act="edit:synthetic-clinic"]').click()
      expect(editor.locator('[data-act="save"]')).to_have_text('Save draft' if lang=='en' else 'حفظ مسودة',timeout=1000)
      expect(editor.locator('[name="nameEn"]')).to_have_value('Synthetic event')
     elif case=='phone':
      editor.locator('[data-act="group:catalog"]').click();editor.locator('[data-act="clinic"]').click();editor.locator('[data-act="edit:phone-fixture"]').click()
      editor.locator('[name="phone"]').fill('123');editor.locator('[data-act="save"]').click()
      expect(editor.locator('[data-field-error="phone"]')).to_be_visible(timeout=1000)
      assert page.evaluate("window.calls.filter(x=>x[1].op==='save').length")==0
      editor.locator('[name="phone"]').fill('12345678');editor.locator('[data-act="save"]').click()
      expect(editor.locator('[data-action-feedback]')).to_contain_text('Saved' if lang=='en' else 'تم حفظ',timeout=3000)
      assert page.evaluate("window.calls.filter(x=>x[1].op==='save').length")==1
     elif case=='gallery':
      editor.locator('[data-act="event"]').click();editor.locator('[data-act="edit:synthetic-clinic"]').click()
      upload=editor.locator('[data-gallery-upload]');photo=png((0,0,128))
      upload.set_input_files([{'name':'first.png','mimeType':'image/png','buffer':photo},{'name':'second.png','mimeType':'image/png','buffer':photo}])
      expect(editor.locator('[data-gallery-count]')).to_contain_text('1 / 8',timeout=3000)
      expect(editor.locator('[data-gallery-message]')).to_contain_text('duplicate' if lang=='en' else 'مكرر',timeout=1000)
      assert editor.locator('.web-gallery-item').count()==1
      upload.set_input_files([{'name':f'{i}.png','mimeType':'image/png','buffer':png((30*i,0,255-30*i))} for i in range(8)])
      expect(editor.locator('[data-gallery-message]')).to_contain_text('8' if lang=='en' else '٨',timeout=3000)
      assert editor.locator('.web-gallery-item').count()==1
     elif case=='feedback':
      editor.locator('[data-act="event"]').click();editor.locator('[data-act="edit:synthetic-clinic"]').click()
      editor.locator('[data-act="save"]').click()
      expect(editor.locator('[data-action-feedback]')).to_contain_text('Saving' if lang=='en' else 'جاري الحفظ',timeout=1000)
      expect(editor.locator('[data-action-feedback]')).to_contain_text('Saved' if lang=='en' else 'تم حفظ',timeout=3000)
      editor.locator('[data-act="publish"]').click()
      expect(editor.locator('[data-action-feedback]')).to_contain_text('Published' if lang=='en' else 'تم النشر',timeout=3000)
      editor.locator('[data-act="edit:synthetic-clinic"]').click();editor.locator('[data-act="hide"]').click()
      expect(editor.locator('[data-action-feedback]')).to_contain_text('Hidden' if lang=='en' else 'تم الإخفاء',timeout=3000)
      assert page.evaluate("window.calls.filter(x=>['save','publish','hide'].includes(x[1].op)).map(x=>x[1].op)")==['save','publish','hide']
     else:
      editor.locator('[data-act="group:content"]').click();editor.locator('[data-act="banner"]').click();editor.locator('[data-act="edit:banner-fixture"]').click()
      expect(editor.locator('[data-banner-guidance="photo"]')).to_contain_text('1800',timeout=1000)
      expect(editor.locator('[data-banner-guidance="mobile"]')).to_contain_text('760',timeout=1000)
     assert not errs,errs
     passed+=1;print(f'PASS final {lang} {width} {case}',flush=True)
    except Exception as e:
     failed+=1;print(f'FAIL final {lang} {width} {case}: {str(e)[:450]}',flush=True)
    finally:ctx.close()
 browser.close()
print(f'FINAL EDITOR: {passed} passed, {failed} failed',flush=True)
assert failed==0

# SAVE_CONFLICT_QA: user-observed stale error and slow save (24 Dec 2026).
# Synthetic RPC only; never connect to TEST or LIVE data.
passed=failed=0
with sync_playwright() as p:
 browser=p.chromium.launch()
 for lang in ['ar','en']:
  for width in [390,1280]:
   for case in ['save-fast','stale']:
    ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block');page=ctx.new_page();errs=[]
    page.set_default_timeout(2500)
    page.route('**/*',lambda rt:rt.fulfill(status=200,body=HTML.replace('lang="ar" dir="rtl"','lang="'+lang+'" dir="'+('rtl' if lang=='ar' else 'ltr')+'"'),content_type='text/html') if rt.request.url=='https://fixture.invalid/' else rt.abort())
    page.on('pageerror',lambda err:errs.append(str(err)));page.on('dialog',lambda d:d.accept())
    try:
     page.goto('https://fixture.invalid/');page.evaluate(M2,'admin');page.add_script_tag(content=SRC)
     page.locator('[data-website-launcher]').click()
     editor=page.locator('#website,#paw-web-editor').first
     editor.locator('[data-act="event"]').click();editor.locator('[data-act="edit:synthetic-clinic"]').click()
     field=editor.locator('[name="nameEn"]')
     if case=='save-fast':
      field.fill('Draft one');editor.locator('[data-act="save"]').click()
      expect(editor.locator('[data-action-feedback]')).to_contain_text('Saved' if lang=='en' else 'تم حفظ',timeout=3000)
      assert page.evaluate("window.calls.filter(x=>x[1].op==='list').length")==1,'Save reloaded all content'
      expect(editor.locator('footer [data-action-feedback]')).to_be_visible()
      expect(field).to_have_value('Draft one')
      field.fill('Draft two');editor.locator('[data-act="save"]').click()
      expect(editor.locator('footer [data-action-feedback]')).to_contain_text('Saved' if lang=='en' else 'تم حفظ',timeout=3000)
      assert page.evaluate("window.calls.filter(x=>x[1].op==='save').map(x=>x[1].v)")==[1,2],'Revision not advanced safely'
      assert page.evaluate("window.calls.filter(x=>x[1].op==='list').length")==1
      expect(field).to_have_value('Draft two');expect(editor.locator('[data-act="publish"]')).to_be_enabled()
     else:
      page.evaluate("""()=>{const c=window.PAWAPP_AUTH.client;const original=c.rpc.bind(c);c.rpc=async(name,p)=>{if(p.op==='save'){window.calls.push([name,structuredClone(p)]);return {data:null,error:{message:'stale'}};}return original(name,p);}}""")
      field.fill('Unsaved draft');editor.locator('[data-act="save"]').click()
      notice=editor.locator('footer [data-action-feedback]')
      expect(notice).to_contain_text('Not saved' if lang=='en' else 'لم يتم الحفظ',timeout=3000)
      expect(notice).to_contain_text('Your edits' if lang=='en' else 'تعديلاتج')
      assert 'stale' not in notice.inner_text()
      expect(field).to_have_value('Unsaved draft');expect(editor.locator('[data-act="publish"]')).to_be_disabled()
      assert page.evaluate("window.calls.filter(x=>x[1].op==='save').length")==1
     assert not errs,errs
     passed+=1;print(f'PASS save conflict {lang} {width} {case}',flush=True)
    except Exception as e:
     failed+=1;print(f'FAIL save conflict {lang} {width} {case}: {str(e)[:450]}',flush=True)
    finally:ctx.close()
 browser.close()
print(f'SAVE CONFLICT QA: {passed} passed, {failed} failed',flush=True)
assert failed==0
