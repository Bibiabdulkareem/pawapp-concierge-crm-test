"""Isolated browser regression: real editor UI, synthetic data, mocked RPC only."""
from pathlib import Path
import base64, json, struct, subprocess, zlib
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
SOURCE = (ROOT / "website-editor-test.js").read_text()
BASE = "1f7622df107fff737a3c1cf80da8b428ed377091"
HTML = """<!doctype html><html lang="ar" dir="rtl"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}.main{padding:0}.page:not(.active){display:none}nav.bottom{display:flex}.nav{padding:12px}</style><body><main class="main"><section class="page active" id="dashboard">TEST fixture</section></main><nav class="bottom"><button class="nav active" data-p="dashboard">Dashboard</button><button class="nav" data-p="admin">Admin</button></nav></body></html>"""
MOCK = """() => {
 window.__pawQaReady=true; window.qaPayloads=[];
 const rows=[{id:'qa-existing',kind:'clinic',rev:1,draft:{nameAr:'فعالية أصلية تجريبية',nameEn:'Existing synthetic event',date:'2027-01-10'},published:true,changed:false,active:true}];
 window.PAWAPP_AUTH={user:{id:'qa-offline-user'},access:{role:'qa_tester'},client:{
 supabaseUrl:'https://fccvnotgsmxirhztveai.supabase.co',
 rpc:async (name,p) => {
  if(name!=='paw_test_editor')throw Error('Unexpected RPC');
  window.qaPayloads.push(structuredClone(p));
  if(p.op==='list')return {data:{role:'qa_tester',allowed:['clinic'],items:structuredClone(rows),audit:[],orders:[],views:[],cases:[]},error:null};
  if(p.k!=='clinic')throw Error('Unexpected kind');
  let row=rows.find(x=>x.id===p.i);
  if(p.op==='save'){
   if(!row){row={id:'qa-new',kind:'clinic',rev:0,published:false,active:false};rows.unshift(row)}
   if(row.rev!==p.v)throw Error('stale');
   row.draft=structuredClone(p.d);row.changed=true;row.rev++;
  }else{
   if(!row||row.rev!==p.v)throw Error('stale');
   if(p.op==='publish'&&(!row.draft.pets?.length||!row.draft.areaAr||!row.draft.areaEn||!row.draft.phone))return {error:{message:'clinic'}};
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
    editor.locator('[data-act="group:catalog"]').click()
    editor.locator('[data-act="clinic"]').click()
    editor.locator('[data-act="new"]').click()
    return page,editor,errors,unexpected

with sync_playwright() as p:
    browser=p.chromium.launch()
    old=subprocess.check_output(["git","show",BASE+":website-editor-test.js"],cwd=ROOT,text=True)
    page,editor,errors,unexpected=setup(browser,old,390)
    assert not editor.locator('[name="pets"][value="Cat"]').is_visible(), "baseline unexpectedly exposes pet types"
    page.close()
    print("RED baseline: publication-required pet types hidden in collapsed optional fields",flush=True)
    for width in (390,1280):
        page,editor,errors,unexpected=setup(browser,SOURCE,width)
        expect(editor.locator('[name="pets"][value="Cat"]')).to_be_visible()
        editor.locator('[name="nameAr"]').fill("عيادة اختبار")
        editor.locator('[name="nameEn"]').fill("Synthetic clinic")
        editor.locator('[name="areaAr"]').fill("منطقة")
        editor.locator('[name="areaEn"]').fill("Area")
        editor.locator('[name="phone"]').fill("00000000")
        editor.locator('[data-act="save"]').click()
        expect(editor.locator('[data-act="publish"]')).to_be_visible()
        editor.locator('[data-act="publish"]').click()
        expect(editor.locator('#msg')).to_contain_text("أنواع الحيوانات")
        assert page.evaluate("!window.qaPayloads.some(x=>x.op==='publish')")
        editor.locator('[name="pets"][value="Cat"]').check()
        editor.locator('[name="pets"][value="Bird"]').check()
        expect(editor.locator('[data-act="publish"]')).to_be_disabled()
        editor.locator('[data-act="save"]').click()
        expect(editor.locator('[name="pets"][value="Cat"]')).to_be_checked()
        assert page.evaluate("window.qaPayloads.filter(x=>x.op==='save').at(-1).d.pets.join(',')")=="Cat,Bird"
        editor.locator('[data-act="publish"]').click()
        expect(editor.locator('[data-act="edit:qa-new"]')).to_be_visible()
        assert page.evaluate("window.qaPayloads.some(x=>x.op==='publish')")
        assert not errors,errors
        assert not unexpected,unexpected
        page.close()
        print(f"PASS {width}px: required pet types visible, incomplete draft preserved, specific error, save and mocked publish",flush=True)
    browser.close()
