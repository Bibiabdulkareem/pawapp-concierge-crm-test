/* LIVE WhatsApp inbox: admin-only reads; incoming messages only. */
(function(){
'use strict';
function mount(container,opts){
 const {cases,normalize,t,client,canRead,openCase,initialSearch='',onSearch}=opts;
 const PAGE=100;
 const el=(tag,value,parent,cls)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);if(cls)n.className=cls;if(parent)parent.append(n);return n;};
 const button=(label,parent,action)=>{const b=el('button',label,parent,'btn soft');b.type='button';b.onclick=action;return b;};
 const lookup=new Map();
 for(const c of cases||[]){const phone=normalize(c.client_phone);if(!phone)continue;if(!lookup.has(phone))lookup.set(phone,[]);lookup.get(phone).push(c);}
 const style=el('style',undefined,container);style.textContent='.pm-wa-controls{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0}.pm-wa-controls .pm-search{flex:1;min-width:min(180px,100%)}.pm-wa-contact{border:1px solid #dbe4ee;border-inline-start:4px solid #2AA76A;border-radius:12px;padding:12px;margin:10px 0;min-width:0;overflow-wrap:anywhere}.pm-wa-contact>summary{cursor:pointer;color:#19386c;font-weight:700}.pm-wa-contact small{display:block;font-weight:400;margin:4px 0}.pm-wa-bubble{background:#eff7f2;border:1px solid #d5e7dc;border-radius:10px;padding:10px;margin:9px 0;white-space:pre-wrap;overflow-wrap:anywhere}.pm-wa-links{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.pm-wa-links button{font-size:12px;padding:7px 9px}';
 el('p',t('الرسائل الواردة من رقم الشركة فقط. الإرسال والرد غير مفعّلين.','Incoming messages for the company number only. Sending and replies are disabled.'),container,'hint');
 const controls=el('div',undefined,container,'pm-wa-controls'),field=el('input',undefined,controls,'pm-search');field.type='search';field.placeholder=t('بحث بالاسم أو الهاتف أو العملية','Search name, phone or case');field.setAttribute('aria-label',field.placeholder);field.value=initialSearch;
 const refresh=button(t('تحديث الرسائل','Refresh messages'),controls,()=>load(true));
 const status=el('p','',container,'hint');status.setAttribute('role','status');
 const list=el('div',undefined,container),more=button(t('تحميل رسائل أقدم','Load older messages'),container,()=>load(false));more.hidden=true;
 let rows=[],offset=0,loading=false,hasMore=false,error=false;const expanded=new Set();
 const fmt=v=>{const d=new Date(v);return v&&!Number.isNaN(d.getTime())?new Intl.DateTimeFormat(container.closest('[lang]')?.lang==='ar'?'ar-KW':'en-GB',{timeZone:'Asia/Kuwait',dateStyle:'medium',timeStyle:'short'}).format(d):'—';};
 function draw(){
  list.replaceChildren();
  if(!canRead()){rows=[];more.hidden=true;refresh.disabled=true;status.textContent=t('السجل متاح للمدير فقط بعد التحقق الثنائي.','Admin access and two-factor authentication required.');return;}
  status.textContent=error?t('تعذر قراءة الرسائل. تحققي من الصلاحية ثم أعيدي التحديث.','Could not read messages. Check authorization and refresh.'):loading?t('جاري تحميل الرسائل…','Loading messages…'):t('الرسائل المحملة: ','Loaded messages: ')+rows.length+t(' · البحث ضمن الرسائل المحملة.',' · Search within loaded messages.');
  const q=field.value.trim().toLowerCase(),groups=new Map();
  for(const r of rows){
   const phone=normalize(r.phone);if(!phone)continue;const matches=lookup.get(phone)||[];
   if(q&&![phone,r.phone,r.contact_name,...matches.flatMap(c=>[c.client_name,c.client_phone,'PAW-'+String(c.id).padStart(4,'0')])].some(v=>String(v||'').toLowerCase().includes(q))&&normalize(q)!==phone)continue;
   if(!groups.has(phone))groups.set(phone,{phone,contact:r.contact_name,cases:matches,rows:[]});
   groups.get(phone).rows.push(r);
  }
  if(!groups.size&&!loading&&!error)el('p',rows.length?t('لا توجد رسائل مطابقة.','No matching messages.'):t('لا توجد رسائل واردة محفوظة بعد. لا يمكن استرجاع نص الرسائل القديمة المسجلة كعداد فقط.','No saved incoming messages yet. Earlier count-only events cannot reconstruct message text.'),list,'hint');
  for(const g of groups.values()){
   const d=el('details',undefined,list,'pm-wa-contact');d.open=expanded.has(g.phone);d.addEventListener('toggle',()=>{if(d.open)expanded.add(g.phone);else expanded.delete(g.phone);});
   const heading=el('summary',g.cases[0]?.client_name||g.contact||t('رقم غير مسجل','Unregistered contact'),d);el('small','+'+g.phone+' · '+g.rows.length+' '+t('رسالة','messages')+' · '+fmt(g.rows[0].received_at),heading,'hint');
   if(g.cases.length){el('p',t('عميل مطابق حسب رقم الهاتف. اختاري العملية المطلوبة.','Customer matched by phone. Choose the relevant case.'),d,'hint');const links=el('div',undefined,d,'pm-wa-links');for(const c of g.cases)button('PAW-'+String(c.id).padStart(4,'0'),links,()=>openCase(c.id));}
   else el('p',t('لا توجد عملية مطابقة. لم يُنشأ طلب تلقائياً.','No matching case. No request automatically created.'),d,'hint');
   for(const r of g.rows){const msg=el('article',undefined,d,'pm-wa-bubble');el('small',fmt(r.received_at),msg,'hint');el('div',r.message_type==='text'&&r.message_text!=null?r.message_text:t('رسالة غير نصية — المرفق غير محفوظ','Non-text message — attachment not stored'),msg);}
  }
  more.hidden=!hasMore;more.disabled=loading;refresh.disabled=loading;
 }
 async function load(reset){
  if(loading||!container.isConnected||!canRead()||!client)return;
  if(reset){rows=[];offset=0;hasMore=false;}error=false;loading=true;draw();
  try{
   const access=await client.rpc('is_test_admin');
   if(!container.isConnected||!canRead())return;
   if(access.error||access.data!==true)throw Error('Admin MFA required');
   const result=await client.from('test_whatsapp_events').select('message_id,case_id,phone,contact_name,message_type,message_text,received_at').order('received_at',{ascending:false}).order('message_id',{ascending:false}).range(offset,offset+PAGE);
   if(!container.isConnected||!canRead())return;
   if(result.error||!Array.isArray(result.data))throw Error('History unavailable');
   const page=result.data.slice(0,PAGE),unique=new Map(rows.map(r=>[r.message_id,r]));for(const r of page)if(!unique.has(r.message_id))unique.set(r.message_id,r);rows=[...unique.values()];offset+=page.length;hasMore=result.data.length>PAGE;
  }catch{if(container.isConnected)error=true;}
  finally{loading=false;if(container.isConnected)draw();}
 }
 field.oninput=()=>{onSearch?.(field.value);draw();};draw();if(canRead()&&client)void load(true);
}
window.PawWhatsAppInbox={mount};
})();
