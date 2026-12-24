;(()=>{
'use strict';
const auth=window.PAWAPP_AUTH;
if(auth?.access?.role!=='qa_tester'||auth.client?.supabaseUrl!=='https://faireklbtnbcvvgiyyxd.supabase.co'||!location.pathname.split('/').includes('live'))return;
const main=document.querySelector('main.main'),nav=document.querySelector('nav.bottom');
if(!main||!nav)return;
const en=()=>document.documentElement.lang==='en';
const tr=(ar,enText)=>en()?enText:ar;
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
const date=x=>{if(!x)return '—';const d=new Date(x);return Number.isNaN(d.valueOf())?esc(x):esc(d.toLocaleString(en()?'en-GB':'ar-KW',{timeZone:'Asia/Kuwait',dateStyle:'short',timeStyle:'short'}));};
const statusLabel=x=>({new_request:tr('طلب جديد','New request'),client_contacted:tr('تم التواصل','Client contacted'),doctor_confirmed:tr('تأكيد الطبيب','Doctor confirmed'),appointment_completed:tr('اكتمل الموعد','Appointment completed'),payment_completed:tr('اكتمل الدفع','Payment completed'),closed:tr('مغلق','Closed'),cancelled:tr('ملغى','Cancelled')})[x]||x||'—';
let data=null,loading=false,section='dashboard',search='',selected=null;
const tabs=[['dashboard','⌂','الرئيسية','Home'],['cases','▤','العمليات','Operations'],['calendar','▦','التقويم','Calendar'],['crm','♡','العملاء','Customers'],['followups','◷','المتابعات','Follow-ups'],['providers','✚','العيادات والخدمات','Clinics & services'],['marketing','▥','الإحصائيات','Statistics']];
const style=document.createElement('style');
style.textContent='body[data-paw-role="qa_tester"] .qa-panel{padding:12px;min-width:0}body[data-paw-role="qa_tester"] .qa-wrap{max-width:1140px;margin:0 auto}body[data-paw-role="qa_tester"] .qa-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:12px}body[data-paw-role="qa_tester"] .qa-card{border:1px solid #dbe7f5;border-radius:16px;padding:15px;background:white;color:#123b66;overflow-wrap:anywhere;text-align:start}body[data-paw-role="qa_tester"] .qa-card h3{margin:0 0 8px;color:#083d7b;font-size:16px}body[data-paw-role="qa_tester"] .qa-card p{margin:5px 0;font-size:14px}body[data-paw-role="qa_tester"] .qa-big{font-weight:800;font-size:25px;color:#06448c}body[data-paw-role="qa_tester"] .qa-title{color:#073d7e;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px}body[data-paw-role="qa_tester"] .qa-title h2{margin:0;font-size:22px}body[data-paw-role="qa_tester"] .qa-input{box-sizing:border-box;width:100%;padding:11px;border:1px solid #c4d6ec;border-radius:10px;margin-bottom:12px;background:white;color:#123b66}body[data-paw-role="qa_tester"] .qa-note{padding:10px 12px;border-radius:12px;background:#eaf2ff;color:#173d68;margin:10px 0}body[data-paw-role="qa_tester"] .qa-list{display:grid;gap:8px}body[data-paw-role="qa_tester"] .qa-badge{display:inline-block;background:#eaf2ff;border-radius:10px;padding:4px 8px;font-size:12px}body[data-paw-role="qa_tester"] nav.bottom{overflow-x:auto;justify-content:flex-start}body[data-paw-role="qa_tester"] nav.bottom .nav{flex:1 0 76px;min-width:76px;font-size:11px}body[data-paw-role="qa_tester"] .qa-error{color:#9b341c}body[data-paw-role="qa_tester"] .qa-modal{border:0;border-radius:18px;padding:20px;width:min(90vw,620px);max-height:85dvh;overflow:auto;color:#123b66}body[data-paw-role="qa_tester"] .qa-modal::backdrop{background:#0a234b88}@media(max-width:600px){body[data-paw-role="qa_tester"] .qa-panel{padding:9px}body[data-paw-role="qa_tester"] .qa-grid{gap:8px}body[data-paw-role="qa_tester"] .qa-title h2{font-size:19px}}';
document.head.append(style);
document.body.dataset.pawRole='qa_tester';
main.replaceChildren();
nav.replaceChildren();nav.hidden=false;
for(const el of document.querySelectorAll('.fab,.modalBg'))el.hidden=true;
const title=()=>tabs.find(t=>t[0]===section);
const btn=(label,action,more='')=>'<button type="button" class="btn soft" data-qa="'+esc(action)+'" '+more+'>'+esc(label)+'</button>';
const cases=()=>data?.cases||[];
const caseId=x=>String(x?.id??'');
const provider=x=>data?.providers?.find(p=>p.id===x.provider_id)?.name||'—';
const qmatch=(x,fields)=>!search||fields.some(k=>String(x[k]??'').toLowerCase().includes(search.toLowerCase()));
const requestCase=x=>'<article class="qa-card"><h3>#'+esc(x.id)+' · '+esc(x.client_name||tr('عميل','Customer'))+'</h3><p>'+esc(x.service_name||x.requested_service||'—')+'</p><p>'+esc(provider(x))+' · '+esc(x.client_phone||'—')+'</p><p><span class="qa-badge">'+esc(statusLabel(x.workflow_status))+'</span> '+(x.website_request?'<span class="qa-badge">Website</span>':'')+'</p><p>'+esc(x.source||'—')+' · '+date(x.intake_received_at||x.created_at)+'</p>'+btn(tr('فتح الطلب','Open request'),'case:'+caseId(x))+'</article>';
const empty=()=>'<div class="qa-note">'+tr('ما في بيانات مطابقة.','No matching records.')+'</div>';
const list=(arr,render)=>arr.length?'<div class="qa-list">'+arr.map(render).join('')+'</div>':empty();
const metric=(label,value)=>'<article class="qa-card"><h3>'+esc(label)+'</h3><div class="qa-big">'+esc(value)+'</div></article>';
function switchPage(id){
 if(!tabs.some(t=>t[0]===id))return;
 section=id;search='';selected=null;
 main.querySelectorAll('.page').forEach(el=>el.classList.toggle('active',el.id===id));
 nav.querySelectorAll('.nav').forEach(el=>el.classList.toggle('active',el.dataset.p===id));
 main.scrollTop=0;render();
}
for(const t of tabs){
 const p=document.createElement('section');p.id=t[0];p.className='page qa-panel'+(t[0]===section?' active':'');main.append(p);
 const n=document.createElement('button');n.type='button';n.className='nav'+(t[0]===section?' active':'');n.dataset.p=t[0];n.innerHTML='<b aria-hidden="true">'+t[1]+'</b><span>'+esc(tr(t[2],t[3]))+'</span>';n.addEventListener('click',()=>switchPage(t[0]));nav.append(n);
}
function body(){
 if(!data)return '<p class="qa-note">'+tr('جاري تحميل البيانات…','Loading data…')+'</p>';
 const all=cases();const web=all.filter(x=>x.website_request);
 if(section==='dashboard'){
  return '<div class="qa-note">'+tr('حساب محدود الصلاحية. لا توجد صلاحيات محاسبة أو تسويات أو إدارة موظفين.','Restricted website account. No accounting, settlements or employee administration access.')+'</div><div class="qa-grid">'+metric(tr('الطلبات','Requests'),all.length)+metric(tr('طلبات الموقع','Website requests'),web.length)+metric(tr('طلبات جديدة','New requests'),all.filter(x=>x.workflow_status==='new_request').length)+metric(tr('متابعات مفتوحة','Open follow-ups'),data.followups.filter(x=>!x.completed_at).length)+'</div><h3>'+tr('آخر طلبات الموقع','Latest website requests')+'</h3>'+list(web.slice(0,10),requestCase);
 }
 if(section==='cases'){
  const matches=all.filter(x=>qmatch(x,['id','client_name','client_phone','service_name','source','workflow_status','requested_service']));
  return '<div class="qa-note">'+tr('تقدرين تتابعين الطلبات الجديدة من الموقع حتى اكتمال الموعد، بدون عمليات مالية.','Website test requests may be advanced through appointment completion; no financial operations.')+'</div>'+list(matches,requestCase);
 }
 if(section==='calendar'){
  const rows=all.filter(x=>x.appointment_at).filter(x=>qmatch(x,['client_name','client_phone','service_name','id'])).sort((a,b)=>String(a.appointment_at).localeCompare(String(b.appointment_at)));
  return list(rows,x=>'<article class="qa-card"><h3>'+date(x.appointment_at)+'</h3>'+requestCase(x)+'</article>');
 }
 if(section==='crm'){
  const grouped=new Map();for(const c of all){const key=c.client_phone||('case:'+c.id);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(c);}
  const rows=Array.from(grouped.values()).filter(c=>c.some(x=>qmatch(x,['client_name','client_phone','service_name','id'])));
  return list(rows,cs=>{const x=cs[0],pets=(data.pets||[]).filter(p=>p.customer_phone&&p.customer_phone===x.client_phone);return '<article class="qa-card"><h3>'+esc(x.client_name||'—')+'</h3><p>'+esc(x.client_phone||'—')+' · '+esc(cs.length)+' '+tr('طلبات','requests')+'</p><p>'+pets.map(p=>esc(p.pet_name||p.pet_type||'—')+' ('+esc(p.breed||p.pet_type||'—')+')').join(' · ')+'</p>'+btn(tr('آخر طلب','Latest request'),'case:'+caseId(x))+'</article>'});
 }
 if(section==='followups'){
  return list((data.followups||[]).filter(x=>qmatch(x,['case_id','status','followup_at'])),x=>'<article class="qa-card"><h3>#'+esc(x.case_id)+' · '+date(x.followup_at)+'</h3><p>'+esc(x.status||'—')+'</p>'+btn(tr('فتح الطلب','Open request'),'case:'+esc(x.case_id))+'</article>');
 }
 if(section==='providers'){
  return list((data.providers||[]).filter(x=>qmatch(x,['name','phone','category'])),x=>'<article class="qa-card"><h3>'+esc(x.name)+'</h3><p>'+esc(x.category||x.provider_type||'—')+' · '+esc(x.phone||'—')+'</p><p>'+(data.services||[]).filter(s=>s.provider_id===x.id).map(s=>esc(s.name)).join(' · ')+'</p></article>');
 }
 if(section==='marketing'){
  return '<div class="qa-note">'+tr('إحصائيات مصادر العملاء والطلبات فقط. تكاملات الإعلانات والميزانيات غير متاحة لحساب الاختبار.','Customer source and request statistics only. Ad integrations and budgets are not available to the QA account.')+'</div><div class="qa-grid">'+(data.sources||[]).map(x=>metric(x.source,x.count)).join('')+'</div>';
 }
 return empty();
}
function render(){
 const p=main.querySelector('#'+section);if(!p||!p.classList.contains('active'))return;
 const t=title();
 p.innerHTML='<div class="qa-wrap"><div class="qa-title"><h2>'+esc(tr(t[2],t[3]))+'</h2>'+btn(tr('تحديث','Refresh'),'refresh')+'</div><div id="qa-message" role="status"></div>'+(['dashboard','marketing'].includes(section)?'':'<input class="qa-input" type="search" placeholder="'+esc(tr('بحث','Search'))+'" aria-label="'+esc(tr('بحث','Search'))+'" value="'+esc(search)+'">')+'<div id="qa-content">'+body()+'</div></div>';
 const input=p.querySelector('.qa-input');if(input)input.addEventListener('input',()=>{search=input.value;p.querySelector('#qa-content').innerHTML=body();});
}
const modal=document.createElement('dialog');modal.className='qa-modal';document.body.append(modal);
function openCaseDetails(id){
 const x=cases().find(c=>String(c.id)===String(id));if(!x){return;}
 selected=x;
 const next=({new_request:'client_contacted',client_contacted:'doctor_confirmed',doctor_confirmed:'appointment_completed'})[x.workflow_status];
 const details=[['الاسم','Name',x.client_name],['الهاتف','Phone',x.client_phone],['الخدمة','Service',x.requested_service||x.service_name],['العيادة','Clinic',provider(x)],['الحيوان','Pet',x.pet_type],['السلالة','Breed',x.breed],['الموقع','Location',x.location],['المصدر','Source',x.source],['سبب الطلب','Website request details',x.website_reason]];
 modal.innerHTML='<div class="qa-title"><h2>#'+esc(x.id)+' · '+esc(statusLabel(x.workflow_status))+'</h2>'+btn(tr('إغلاق','Close'),'close')+'</div>'+details.filter(v=>v[2]).map(v=>'<p><strong>'+esc(tr(v[0],v[1]))+':</strong> '+esc(v[2])+'</p>').join('')+'<p>'+tr('الموعد','Appointment')+': '+date(x.appointment_at)+'</p><div role="status" id="qa-modal-message"></div>'+(x.website_request&&next?'<div class="qa-note">'+tr('اختبار مسار الموعد فقط لطلبات الموقع غير المدفوعة.','Appointment workflow testing for unpaid website requests only.')+'</div>'+(next==='doctor_confirmed'?'<label>'+tr('موعد بتوقيت الكويت','Appointment in Kuwait time')+'<input class="qa-input" id="qa-appointment" type="datetime-local" required></label>':'')+btn(statusLabel(next),'advance:'+next):'');
 if(!modal.open)modal.showModal();
}
async function loadData(){
 if(loading)return;
 loading=true;try{
  const res=await auth.client.rpc('paw_live_qa_workspace');
  if(res.error)throw res.error;
  if(!res.data||!Array.isArray(res.data.cases))throw Error('Invalid QA response');
  data=res.data;render();
 }catch(e){const p=main.querySelector('#'+section+' #qa-message');if(p){p.className='qa-error';p.textContent=tr('تعذر تحميل البيانات. تحققي من تسجيل الدخول.','Unable to load data. Verify your sign-in.');}throw e;}
 finally{loading=false;}
}
async function advance(next){
 if(!selected)return;
 const x=selected,m=modal.querySelector('#qa-modal-message');if(!confirm(tr('تحديث حالة الطلب؟','Update request status?')))return;
 const d=modal.querySelector('#qa-appointment');if(next==='doctor_confirmed'&&!d?.value){m.textContent=tr('حددي الموعد.','Choose the appointment.');return;}
 const b=modal.querySelector('[data-qa^="advance:"]');b.disabled=true;
 try{const {data:result,error}=await auth.client.rpc('paw_live_qa_advance',{p_case_id:x.id,p_expected:x.workflow_status,p_next:next,p_appointment:d?.value?d.value+':00+03:00':null});if(error)throw error;await loadData();openCaseDetails(x.id);}
 catch(e){m.textContent=tr('تعذر تغيير الحالة: ','Unable to update: ')+String(e.message||e);}
 finally{b.disabled=false;}
}
function action(e){const b=e.target.closest('[data-qa]');if(!b)return;const [op,id]=b.dataset.qa.split(':');if(op==='refresh')loadData().catch(()=>{});else if(op==='case')openCaseDetails(id);else if(op==='close')modal.close();else if(op==='advance')advance(id);}
main.addEventListener('click',action);modal.addEventListener('click',action);
document.addEventListener('paw-language-change',()=>{nav.querySelectorAll('.nav').forEach(n=>{const t=tabs.find(t=>t[0]===n.dataset.p);if(t)n.querySelector('span').textContent=tr(t[2],t[3]);});render();});
window.loadData=loadData;window.openCaseDetails=id=>{switchPage('cases');openCaseDetails(id);};
window.__pawQaReady=true;render();window.PawFormsShare?.install();loadData().catch(()=>{});
setInterval(()=>{if(document.visibilityState==='visible'&&!modal.open&&window.PAWAPP_AUTH?.user?.id===auth.user.id)loadData().catch(()=>{});},20000);
})();