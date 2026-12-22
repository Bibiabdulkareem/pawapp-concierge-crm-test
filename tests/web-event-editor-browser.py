"""Isolated browser regression: real editor UI, synthetic data, mocked RPC only."""
from pathlib import Path
import base64, json, struct, subprocess, zlib
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
SOURCE = (ROOT / "website-editor-test.js").read_text()
BASE = "27ae54e01ea6b0f4725aee733b9f7886429d6aeb"
HTML = """<!doctype html><html lang="ar" dir="rtl"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}.main{padding:0}.page:not(.active){display:none}nav.bottom{display:flex}.nav{padding:12px}</style><body><main class="main"><section class="page active" id="dashboard">TEST fixture</section></main><nav class="bottom"><button class="nav active" data-p="dashboard">Dashboard</button><button class="nav" data-p="admin">Admin</button></nav></body></html>"""
MOCK = """() => {
 window.__pawQaReady=true; window.qaPayloads=[];
 const rows=[{id:'qa-existing',kind:'event',rev:1,draft:{nameAr:'فعالية أصلية تجريبية',nameEn:'Existing synthetic event',date:'2027-01-10'},published:true,changed:false,active:true}];
 window.PAWAPP_AUTH={user:{id:'qa-offline-user'},access:{role:'qa_tester'},client:{
 supabaseUrl:'https://fccvnotgsmxirhztveai.supabase.co',
 rpc:async (name,p) => {
  if(name!=='paw_test_editor')throw Error('Unexpected RPC');
  window.qaPayloads.push(structuredClone(p));
  if(p.op==='list')return {data:{role:'qa_tester',allowed:['event'],items:structuredClone(rows),audit:[],orders:[],views:[],cases:[]},error:null};
  if(p.k!=='event')throw Error('Unexpected kind');
  let row=rows.find(x=>x.id===p.i);
  if(p.op==='save'){
   if(!row){row={id:'qa-new',kind:'event',rev:0,published:false,active:false};rows.unshift(row)}
   if(row.rev!==p.v)throw Error('stale');
   row.draft=structuredClone(p.d);row.changed=true;row.rev++;
  }else{
   if(!row||row.rev!==p.v)throw Error('stale');
   row.rev++;row.published=p.op==='publish';row.active=row.published;row.changed=!row.published;
  }
  return {data:{id:row.id,rev:row.rev},error:null};
 }}};
}"""

def png(i):
    def chunk(tag, data):
        return struct.pack(">I",len(data))+tag+data+struct.pack(">I",zlib.crc32(tag+data)&0xffffffff)
    w,h=96,72
    raw=b"".join(b"\0"+bytes(((i*23+y)%256,(i*31)%256,(y*4)%256))*w for y in range(h))
    return b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",w,h,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(raw))+chunk(b"IEND",b"")

def file(i):
    return {"name":f"synthetic-{i}.png","mimeType":"image/png","buffer":png(i)}

def setup(browser, source, width):
    page=browser.new_page(viewport={"width":width,"height":900},is_mobile=width<500,has_touch=width<500,device_scale_factor=1)
    errors=[]; unexpected=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("dialog",lambda d:d.accept())
    def route(r):
        if r.request.url=="https://qa.invalid/":
            r.fulfill(status=200,content_type="text/html",body=HTML)
        else:
            unexpected.append(r.request.url);r.abort()
    page.route("**/*",route)
    page.goto("https://qa.invalid/")
    page.evaluate(MOCK)
    page.add_script_tag(content=source)
    page.locator('nav.bottom [data-p="website"]').click()
    editor=page.locator("#website")
    editor.locator('[data-act="event"]').click()
    editor.locator('[data-act="new"]').click()
    return page,editor,errors,unexpected

with sync_playwright() as p:
    browser=p.chromium.launch()
    old=subprocess.check_output(["git","show",BASE+":website-editor-test.js"],cwd=ROOT,text=True)
    page,editor,errors,unexpected=setup(browser,old,390)
    assert editor.locator('[data-gallery-upload]').count()==0, "baseline already has gallery"
    assert not errors and not unexpected
    page.close()
    print("RED baseline: multi-photo control absent in previous revision",flush=True)
    for width in (390,1280):
        page,editor,errors,unexpected=setup(browser,SOURCE,width)
        editor.locator('[name="nameAr"]').fill("فعالية اختبار الألبوم")
        editor.locator('[name="nameEn"]').fill("Synthetic event gallery")
        editor.locator('[name="date"]').fill("2027-01-10")
        editor.locator('[name="storyEn"]').fill("Offline synthetic fixture only")
        editor.locator('[data-image="photo"]').set_input_files(file(15))
        expect(editor.locator('#photo')).to_have_attribute("src",__import__('re').compile(r"^data:image/jpeg"),timeout=10000)
        gallery=editor.locator('[data-gallery-upload]')
        gallery.set_input_files([file(i) for i in range(1,10)])
        expect(editor.locator('#msg')).to_contain_text("٨ صور")
        expect(editor.locator('[data-gallery-count]')).to_contain_text("0 / 8")
        gallery.set_input_files([file(i) for i in range(1,9)])
        expect(editor.locator('[data-gallery-count]')).to_contain_text("8 / 8",timeout=30000)
        expect(gallery).to_be_disabled()
        thumbs=editor.locator('[data-gallery-grid] img')
        expect(thumbs).to_have_count(8)
        before=thumbs.evaluate_all("(nodes)=>nodes.map(n=>n.getAttribute('src'))")
        assert len(set(before))==8
        editor.locator('[data-act="gallery-up:1"]').click()
        assert thumbs.evaluate_all("(nodes)=>nodes.map(n=>n.getAttribute('src'))")[:2]==before[:2][::-1]
        editor.locator('[data-act="gallery-remove:7"]').click()
        expect(thumbs).to_have_count(7)
        gallery.set_input_files(file(9))
        expect(thumbs).to_have_count(8,timeout=30000)
        editor.locator('[name="icon"][value="Camera"]').check()
        editor.locator('[data-act="preview"]').click()
        expect(editor.locator('.web-event-preview-photos img')).to_have_count(8)
        expected=thumbs.evaluate_all("(nodes)=>nodes.map(n=>n.getAttribute('src'))")
        editor.locator('[data-act="save"]').click()
        expect(editor.locator('[data-act="publish"]')).to_be_visible(timeout=10000)
        saved=page.evaluate("window.qaPayloads.filter(x=>x.op==='save').at(-1).d")
        assert saved["gallery"]==expected and saved["icon"]=="Camera"
        assert len(json.dumps(saved,ensure_ascii=False).encode())<1400000
        assert all(len(x)<=80000 for x in saved["gallery"])
        expect(editor.locator('[data-gallery-count]')).to_contain_text("8 / 8")
        expect(editor.locator('[name="icon"][value="Camera"]')).to_be_checked()
        editor.locator('[data-act="publish"]').click()
        editor.locator('[data-act="edit:qa-new"]').click()
        expect(editor.locator('[data-act="hide"]')).to_be_visible()
        expect(editor.locator('[data-gallery-grid] img')).to_have_count(8)
        editor.locator('[data-act="gallery-remove:0"]').click()
        expect(editor.locator('[data-act="publish"]')).to_be_disabled()
        editor.locator('[data-act="save"]').click()
        expect(editor.locator('[data-act="hide"]')).to_be_visible()
        expect(editor.locator('[data-gallery-grid] img')).to_have_count(7)
        editor.locator('[data-act="hide"]').click()
        expect(editor.locator('[data-act="edit:qa-new"]')).to_be_visible()
        assert page.evaluate("window.qaPayloads.some(x=>x.op==='hide')")
        assert not errors, errors
        assert not unexpected, unexpected
        page.close()
        print(f"PASS Chromium {width}px: multi-select, limit, actual canvas compression, reorder, remove, preview, icon, save/reopen and mocked publish/hide; no network",flush=True)
    browser.close()
