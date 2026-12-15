"""Actual profile renderer in an isolated browser; all external calls blocked."""
import re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
src=(ROOT/'live/app.js').read_text()
def cut(start,end):
    a=src.index(start);b=src.index(end,a);return src[a:b]
profile="\n".join([
    cut('    function canonicalCustomerKey(', '    function reportRows('),
    cut('    function pawPetType(', '    window.renderCRM = function('),
    cut('    function crmCustomerCases(', '    function ensureCrmCustomerModal('),
    cut('    window.crmOpenProfile=async function(', "    document.addEventListener('paw-language-change',")
])
styles="\n".join(re.findall(r'<style\b[^>]*>([\s\S]*?)</style>',(ROOT/'live/index.html').read_text()))
fixture=r"""
let clock=Date.now();
Date.now=()=>clock;
window.qaAdvance=n=>clock+=n;
let calls=[];window.qaCalls=calls;
let busy=true;
const base={client_name:'Fixture customer',location:'Fixture area',pet_type:'dog',breed:'Fixture breed',intake_details:{pet_name:'Fixture pet'},source:'manual',service_date:'2026-12-01',workflow_status:'provider_confirmed',provider_id:'p1',service_name:'Fixture service',total_amount:'20',fee_type:'fixed',fee_value:'5',client_paid:false,main_paid_recorded:'0',main_provider_paid:'0',transport_provider_id:null,transport_total_amount:'0'};
const db={cases:[1,2,3].map((id)=>({...base,id,client_phone:'+1202555010'+id})),followups:[]};
const byProvider=()=>({name:'Fixture clinic'});
const closeModal=id=>document.getElementById(id)?.classList.remove('show');
window.PawI18n={t:(ar,en)=>document.documentElement.lang==='ar'?ar:(en??ar)};
window.pawPetProfileData=()=>({loaded:true,pets:[{id:'local-1',pet_name:'Fixture pet',pet_type:'dog',breed:'Fixture breed',verified:false}]});
const card=(id,type,status,payment_status,end_date)=>({pet_id_number:id,name:'Fixture '+id,verification:'verified',subscription:{type,status,payment_status,start_date:'2026-12-01',end_date,amount:'1.500',auto_renew:false}});
const cards=[card('QA-M','monthly','active','paid','2027-01-01'),card('QA-Y','yearly','active','paid','2027-12-01'),card('QA-E','yearly','expired','unpaid','2026-12-01')];
window.PAWAPP_AUTH={user:{id:'fixture-user'},access:{role:'admin'},client:{functions:{invoke:async(name,opt)=>{
 if(name!=='concierge-pet-id-live'||opt.body.action!=='lookup')throw Error('Forbidden fixture action');
 calls.push(opt.body.phone);
 let data={status:true,data:{customer:{other_accounts_with_this_number:0},pet_ids:[]}};
 if(opt.body.phone.endsWith('101'))data.data.pet_ids=cards;
 if(opt.body.phone.endsWith('103')&&busy){busy=false;data={status:false,error_code:'request_busy'};}
 return {data,error:null};
}}}};
"""
def run(browser,lang,width,role):
    ctx=browser.new_context(viewport={'width':width,'height':844 if width<500 else 900},timezone_id='Asia/Kuwait',service_workers='block')
    blocked=[];ctx.route('**/*',lambda r:(blocked.append(r.request.url),r.abort()))
    page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    try:
        page.set_content('<!doctype html><html lang="'+lang+'" dir="'+('rtl' if lang=='ar' else 'ltr')+'"><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles+'</style></head><body></body></html>')
        page.add_script_tag(content=(ROOT/'live/finance-core.js').read_text())
        page.add_script_tag(content=fixture+"\n"+profile)
        page.evaluate("role=>window.PAWAPP_AUTH.access.role=role",role)
        page.evaluate("window.crmOpenProfile(1)")
        section=page.locator('.crm-section').filter(has=page.get_by_role('heading',name='بطاقات PawApp Pet ID' if lang=='ar' else 'PawApp Pet ID cards'))
        if role=='accountant':
            assert section.count()==0
            assert page.evaluate('window.qaCalls.length')==0
            print(f'PASS {lang} {width}px accountant: no Pet ID request or card section')
            return
        expect(section).to_be_visible()
        expect(section.get_by_text('Pet ID #QA-M',exact=True)).to_be_visible()
        expect(section.get_by_text('Pet ID #QA-Y',exact=True)).to_be_visible()
        expect(section.get_by_text('Pet ID #QA-E',exact=True)).to_be_visible()
        expect(section.get_by_text('شهري' if lang=='ar' else 'Monthly',exact=True)).to_be_visible()
        expect(section.get_by_text('سنوي' if lang=='ar' else 'Yearly',exact=True)).to_have_count(2)
        expect(section.get_by_text('غير مدفوع' if lang=='ar' else 'Unpaid',exact=True)).to_be_visible()
        expect(page.locator('.crm-kpi.pet b')).to_have_text(re.compile(r'^1(?:\s|$)'))
        expect(page.locator('.crm-kpi.pet small')).to_contain_text('Pet ID: 3')
        expect(page.locator('.crm-kpi.pet small')).to_contain_text('فعالة: 2' if lang=='ar' else 'Active: 2')
        detail=section.locator('summary').filter(has_text='تفاصيل الاشتراك' if lang=='ar' else 'Subscription details')
        expect(detail).to_have_count(3)
        detail.nth(1).click()
        expect(section.get_by_text(re.compile(r'01/12/2027'))).to_be_visible()
        assert page.evaluate("document.querySelector('#crmProfileModal .modal').scrollWidth <= document.querySelector('#crmProfileModal .modal').clientWidth+3"),'modal horizontal overflow'
        assert page.evaluate('window.qaCalls.length')==1
        page.evaluate('window.qaAdvance(7000);window.crmOpenProfile(2)')
        expect(section.get_by_text('لا توجد بطاقات Pet ID مسجلة.' if lang=='ar' else 'No Pet ID cards registered.',exact=True)).to_be_visible()
        page.evaluate('window.qaAdvance(7000);window.crmOpenProfile(3)')
        expect(section.get_by_text(re.compile('6 ثوانٍ' if lang=='ar' else '6 seconds'))).to_be_visible()
        retry=section.get_by_role('button',name='إعادة المحاولة' if lang=='ar' else 'Retry')
        retry.click()
        expect(retry).to_be_visible()
        assert page.evaluate('window.qaCalls.length')==3,'immediate retry reached mocked API'
        page.evaluate('window.qaAdvance(6500)')
        retry.click()
        expect(section.get_by_text('لا توجد بطاقات Pet ID مسجلة.' if lang=='ar' else 'No Pet ID cards registered.',exact=True)).to_be_visible()
        assert page.evaluate('window.qaCalls.length')==4
        assert not errors,errors
        print(f'PASS {lang} {width}px {role}: real profile renderer, 3 cards / 2 active, yearly expiry, separate pet count, empty, busy/manual retry, no horizontal overflow; all API calls mocked')
    finally:ctx.close()
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True)
    try:
        for lang,width,role in [('ar',390,'admin'),('en',1440,'operations'),('ar',390,'accountant')]:run(browser,lang,width,role)
    finally:browser.close()
