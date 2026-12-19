/* TEST-only marketing analytics: no external calls, no writes, no secrets. */
function sourceKey(v){
 if(typeof window.PawAnalyticsSourceKey==='function')return window.PawAnalyticsSourceKey(v);
 const k=String(v||'').trim().toLowerCase().replace(/[\s_-]+/g,'');
 const aliases={tiktok:'tiktok',instagram:'instagram',facebook:'facebook',whatsapp:'whatsapp',whatsappquick:'whatsapp',snapchat:'snapchat',google:'google',referral:'referral',existingcustomer:'existing',historicalexcel:'excel',bookingform:'form',bookingformtest:'form',petinfo:'form',petinformationform:'form','استشارههاتفيه':'phone','استشارةهاتفية':'phone'};
 return Object.prototype.hasOwnProperty.call(aliases,k)?aliases[k]:'unknown';
}
function summarizeMarketing(cases,lines,normalize,filters={}){
 const keyOf=c=>filters.grouped&&typeof window.PawAnalyticsSourceGroup==='function'?window.PawAnalyticsSourceGroup(sourceKey(c.source)):sourceKey(c.source);
 const rows=cases.filter(c=>c.workflow_status!=='cancelled'&&(!filters.from||c.service_date&&c.service_date>=filters.from)&&(!filters.to||c.service_date&&c.service_date<=filters.to)&&(!filters.source||keyOf(c)===filters.source)&&(!Array.isArray(filters.sources)||filters.sources.includes(keyOf(c))));
 const ids=new Map(rows.map(c=>[String(c.id),keyOf(c)])), groups=new Map(),phones=new Set(),paidPhones=new Set(),byCase=new Map();
 const completedStatuses=new Set(['appointment_completed','payment_completed','closed']);
 for(const c of rows){
  const key=keyOf(c);
  if(!groups.has(key))groups.set(key,{key,cases:0,completed:0,phones:new Set(),total:0n,fee:0n,collected:0n,paidCases:0,paidPhones:new Set(),paidCasesWithoutPhone:0,clientPaid:0n,paymentReviewCases:0});
  const g=groups.get(key),p=normalize(c.client_phone);
  g.cases++;if(completedStatuses.has(c.workflow_status))g.completed++;if(p){g.phones.add(p);phones.add(p);}
 }
 for(const l of lines){
  const id=String(l.caseId),key=ids.get(id);if(!key||l.cancelled)continue;
  const g=groups.get(key);g.total+=l.total??0n;g.fee+=l.paw??0n;g.collected+=l.pawCollected??0n;
  if(!byCase.has(id))byCase.set(id,[]);byCase.get(id).push(l);
 }
 for(const c of rows){
  const g=groups.get(keyOf(c)),ls=byCase.get(String(c.id))||[],components=new Set(ls.map(l=>l.component));
  const invalid=!components.has('main')||components.size!==ls.length||ls.some(l=>!['main','transport'].includes(l.component)||typeof l.paid!=='bigint'||typeof l.total!=='bigint'||l.paid<0n||l.total<0n||l.paid>l.total||l.unknown);
  if(invalid){g.paymentReviewCases++;g.clientPaid=null;continue;}
  if(g.clientPaid!==null)g.clientPaid+=ls.reduce((n,l)=>n+l.paid,0n);
  if(completedStatuses.has(c.workflow_status)&&ls.some(l=>l.total>0n)&&ls.every(l=>l.total===0n||l.isPaid&&l.paid===l.total)){
   g.paidCases++;const p=normalize(c.client_phone);if(p){g.paidPhones.add(p);paidPhones.add(p);}else g.paidCasesWithoutPhone++;
  }
 }
 const ordered=[...groups.values()].sort((a,b)=>b.cases-a.cases||a.key.localeCompare(b.key));
 const sum=k=>ordered.reduce((a,g)=>a+g[k],0);
 return {cases:rows.length,completed:sum('completed'),phones:phones.size,total:ordered.reduce((a,g)=>a+g.total,0n),fee:ordered.reduce((a,g)=>a+g.fee,0n),collected:ordered.reduce((a,g)=>a+g.collected,0n),paidCases:sum('paidCases'),paidPhones:paidPhones.size,paidCasesWithoutPhone:sum('paidCasesWithoutPhone'),paymentReviewCases:sum('paymentReviewCases'),clientPaid:ordered.some(g=>g.clientPaid===null)?null:ordered.reduce((a,g)=>a+g.clientPaid,0n),groups:ordered};
}
(function marketingUI(){
'use strict';
const F=window.PawFinanceCore;
if(!F||!F.validPhone)return;
const labels={social:['السوشال ميديا','Social media','#7963A6'],internal:['الإدخال الداخلي / Excel','Internal entry / Excel','#AAB5C5'],manual:['إدخال داخلي','Manual entry','#AAB5C5'],youtube:['YouTube','YouTube','#E53935'],tiktok:['TikTok','TikTok','#7963A6'],instagram:['Instagram','Instagram','#EA6857'],facebook:['Facebook','Facebook','#3478DB'],whatsapp:['WhatsApp','WhatsApp','#2AA76A'],snapchat:['Snapchat','Snapchat','#EAC526'],google:['Google','Google','#428F80'],referral:['توصية','Referral','#f4b084'],existing:['عميل سابق','Existing customer','#7acdc8'],excel:['Excel — مصدر غير محدد','Excel — unknown source','#AAB5C5'],form:['النماذج والتمبلت','Forms & templates','#3478DB'],phone:['الاتصالات والاستشارات الهاتفية','Calls & phone consultations','#E5A46B'],unknown:['غير محدد','Unknown','#64748B']};
let data=null,model=null,lang=window.PawI18n?.language||'ar',tab='social',from='',to='',source='',inboxSearch='',root;
const tr=(a,b)=>lang==='ar'?a:b;
const name=k=>labels[k]?.[lang==='ar'?0:1]||tr('غير محدد','Unknown');
const money=x=>F.format(x)+' '+tr('د.ك','DK');
function el(tag,txt,cls,parent){const n=document.createElement(tag);if(txt!==undefined)n.textContent=String(txt);if(cls)n.className=cls;if(parent)parent.appendChild(n);return n;}
function btn(parent,txt,action,primary=false){const b=el('button',txt,'btn '+(primary?'primary':'soft'),parent);b.type='button';b.onclick=action;return b;}
function section(parent,title,desc){const n=el('section',undefined,'card pm-card',parent);el('h3',title,'',n);if(desc)el('p',desc,'hint',n);return n;}
function metric(parent,label,value,hint){const n=el('div',undefined,'pm-metric',parent);el('small',label,'hint',n);el('strong',value,'',n);if(hint)el('small',hint,'hint',n);}
function ensure(){
 if(root)return;
 const home=document.getElementById('dashboard');if(!home)return;
 root=el('section',undefined,'page');root.id='marketing';home.after(root);
 const style=el('style',undefined,'',root);style.textContent='#marketing{max-width:1500px;margin:auto;min-width:0}#marketing .pm-card{margin:12px 0;min-width:0}#marketing h3{margin:0 0 9px}#marketing .pm-metrics,#marketing .pm-platforms{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}#marketing .pm-metric{border:1px solid #dde6f1;border-radius:12px;background:#f4f8fd;padding:12px;min-width:0;border-top:4px solid #80b5ed}#marketing .pm-metric strong{display:block;font-size:clamp(15px,2vw,23px);overflow-wrap:anywhere;margin:6px 0;color:#0c3b78}#marketing .pm-metric:nth-child(3n+2){border-top-color:#83cba5}#marketing .pm-metric:nth-child(3n){border-top-color:#f8d449}#marketing .pm-tabs,#marketing .pm-filters{display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin:10px 0}#marketing .pm-filters label{flex:1;min-width:120px;display:grid;gap:4px}#marketing .pm-filters input,#marketing .pm-filters select,#marketing .pm-search{max-width:100%;width:100%;box-sizing:border-box;border:1px solid #dbe2ed;padding:10px;border-radius:9px;background:white;color:#10233d}#marketing .pm-chart{display:grid;grid-template-columns:minmax(120px,220px) minmax(0,1fr);gap:16px;align-items:center}#marketing .pm-donut{width:100%;aspect-ratio:1;border-radius:50%;display:grid;place-items:center}#marketing .pm-donut-center{width:65%;aspect-ratio:1;background:white;border-radius:50%;display:grid;place-content:center;text-align:center;color:#0c3b78}#marketing .pm-legend{display:grid;gap:8px}#marketing .pm-legend-line{display:flex;align-items:center;gap:8px;font-size:13px}#marketing .pm-dot{display:inline-block;width:12px;height:12px;border-radius:4px;flex:none}#marketing .pm-legend-line strong{margin-inline-start:auto}#marketing .pm-table{overflow-x:auto;max-width:100%}#marketing .pm-table table{width:100%;min-width:620px;border-collapse:collapse}#marketing .pm-table td,#marketing .pm-table th{padding:10px;text-align:start;border-bottom:1px solid #e1e8f0;white-space:nowrap}#marketing .pm-platform{border:1px solid #e1e8f0;border-radius:10px;padding:12px;border-top:4px solid var(--pm-color)}#marketing .pm-platform small{display:block;margin-top:6px}#marketing .pm-message{padding:12px;border-bottom:1px solid #e1e8f0;overflow-wrap:anywhere}@media(max-width:760px){#marketing .pm-metrics,#marketing .pm-platforms{grid-template-columns:repeat(2,minmax(0,1fr))}#marketing .pm-chart{grid-template-columns:1fr}#marketing .pm-donut{max-width:180px;margin:auto}#marketing .pm-filters label{min-width:110px}}';
 style.textContent+=`#marketing .pm-filters label{min-width:0}#marketing .pm-filters input[type=date]{display:block;min-width:0;max-width:100%;-webkit-min-logical-width:0;box-sizing:border-box}#marketing .pm-platform-kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}#marketing .pm-platform-kpis .pm-metric{border-top:3px solid var(--pm-color,#AAB5C5);padding:9px}#marketing .pm-platform-kpis .pm-metric strong{font-size:clamp(14px,2vw,19px)}#marketing .pm-acquisition-dates{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#marketing .pm-acquisition-dates label{min-width:0}#marketing .pm-acquisition-dates input{width:100%;min-width:0;max-width:100%;box-sizing:border-box;-webkit-min-logical-width:0}#marketing .pm-main-tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0 18px;padding:5px;background:#eaf0f7;border-radius:14px}#marketing .pm-main-tabs .btn{min-width:0;padding:11px 5px;white-space:normal;border-radius:10px}#marketing .pm-main-tabs .btn[aria-pressed=true]{background:#19386c;color:white}#marketing .pm-main-tabs .btn[aria-pressed=false]{background:transparent;color:#19386c}#marketing .pm-subheading{margin-top:20px}#marketing .pm-disclosure{border:1px solid #e0e6ee;border-radius:12px;padding:12px;margin:12px 0;min-width:0}#marketing .pm-disclosure>summary{font-weight:700;cursor:pointer;color:#19386c;overflow-wrap:anywhere}#marketing .pm-disclosure[open]>summary{margin-bottom:12px}#marketing .pm-disclosure .pm-card{margin:8px 0}#marketing .pm-platform{min-width:0;overflow-wrap:anywhere}#marketing .pm-platform>summary{cursor:pointer;font-weight:700}#marketing .pm-platform>summary small{font-weight:400}#marketing .pm-legend-line{min-width:0;flex-wrap:wrap}#marketing .pm-donut-center strong{font-size:clamp(17px,3vw,26px);overflow-wrap:anywhere}#marketing .pm-chart .pm-legend{align-self:center}#marketing .pm-chart-control{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 16px}#marketing .pm-chart-control .btn{flex:1;min-width:0}#marketing .pm-metric strong{font-variant-numeric:tabular-nums}#marketing .pm-chart-value{font-size:12px}#marketing .pm-compact-list{display:grid;gap:8px}#marketing .pm-compact-list .pm-platform{padding:10px}#marketing .pm-compact-list .pm-platform summary{display:list-item}#marketing .pm-compact-list .pm-platform summary small{margin-top:4px}#marketing .pm-compact-list .pm-platform summary b{font-weight:700}#marketing .pm-compact-list .pm-platform[open]{background:#f8fafd}@media(max-width:760px){#marketing .pm-filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:end}#marketing .pm-filters label{min-width:0}#marketing .pm-filters input,#marketing .pm-filters select{min-width:0;max-width:100%;width:100%;font-size:16px}#marketing .pm-responsive-table{overflow:visible}#marketing .pm-responsive-table table,#marketing .pm-responsive-table tbody{display:block;min-width:0;width:100%}#marketing .pm-responsive-table thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}#marketing .pm-responsive-table tr{display:block;border:1px solid #e1e8f0;border-radius:10px;margin:10px 0;padding:5px 9px}#marketing .pm-responsive-table td{display:flex;justify-content:space-between;gap:12px;white-space:normal;overflow-wrap:anywhere;min-width:0;text-align:end;padding:8px 0}#marketing .pm-responsive-table td::before{content:attr(data-label);color:#65758b;font-weight:500;text-align:start;flex:0 0 43%}#marketing .pm-responsive-table td:last-child{border-bottom:0}#marketing .pm-responsive-table td:first-child{font-weight:700;color:#19386c}#marketing .pm-donut{max-width:200px}}`;
 const body=el('div',undefined,'',root);body.id='pmBody';
 const shortcut=el('div',undefined,'card');shortcut.id='pawMarketingShortcut';shortcut.style.cssText='margin:10px 0;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;border-inline-start:4px solid #f8d449';
 const text=el('div',undefined,'',shortcut);text.style.cssText='flex:1;min-width:135px';const label=el('b',tr('مركز التسويق','Marketing Center'),'',text);const desc=el('div',tr('المنصات والحملات والعملاء والتنزيلات','Platforms, campaigns, customers & installs'),'hint',text);
 const open=btn(shortcut,tr('فتح التسويق','Open marketing'),()=>window.showPage('marketing'),true);open.style.cssText='font-size:13px;padding:9px 12px;min-height:42px';
 document.addEventListener('paw-language-change',()=>{lang=window.PawI18n?.language||'ar';label.textContent=tr('مركز التسويق','Marketing Center');desc.textContent=tr('المنصات والحملات والعملاء والتنزيلات','Platforms, campaigns, customers & installs');open.textContent=tr('فتح التسويق','Open marketing');if(root?.classList.contains('active'))render();});
 const title=home.querySelector('.title');if(title)title.after(shortcut);else home.prepend(shortcut);
}
function platforms(parent){
 if(window.PawPlatformInsights && window.PAWAPP_AUTH?.access?.role==='admin'){
  window.PawPlatformInsights(parent, {cases:data?.cases||[], lines:model?.lines||[], normalize:F.validPhone, summarize:summarizeMarketing});
  return;
 }
 const recorded=section(parent,tr('العملاء والطلبات حسب المنصة','Recorded customers & cases by platform'),tr('حسب مصدر الطلب المسجل؛ لا تمثل تحويلات إعلانية مؤكدة.','Recorded source, not verified ad conversions.'));
 const metrics=el('div',undefined,'pm-platforms',recorded);
 if(!data||!model)el('p',tr('البيانات غير متاحة','Data unavailable'),'hint',recorded);
 else {
  const stats=summarizeMarketing(data.cases||[],model.lines||[],F.validPhone,{});
  const byKey=new Map(stats.groups.map(g=>[g.key,g]));
  for(const k of ['snapchat','instagram','facebook','tiktok','whatsapp','youtube','google']){
   const group=byKey.get(k),tile=el('div',undefined,'pm-platform',metrics);tile.style.setProperty('--pm-color',labels[k][2]);el('b',name(k),'',tile);el('div',tr('عملاء حسب الهاتف: ','Customers by phone: ')+(group?.phones.size??0),'hint',tile);el('div',tr('الطلبات: ','Cases: ')+(group?.cases??0),'hint',tile);
  }
 }
 const p=section(parent,tr('حالة المنصات','Platform status'),tr('تفاصيل الربط والإحصائيات الخارجية متاحة للإدارة.','External insights and connection details are available to administrators.'));
 const g=el('div',undefined,'pm-platforms',p);
 for(const k of ['whatsapp','instagram','facebook','tiktok','snapchat']){
  const tile=el('div',undefined,'pm-platform',g);tile.style.setProperty('--pm-color',labels[k][2]);el('b',name(k),'',tile);el('small',tr('بانتظار الربط','Awaiting connection'),'hint',tile);
 }
}
function render(){
 lang=window.PawI18n?.language||'ar';
 ensure();if(!root||!data||!model)return;
 const body=document.getElementById('pmBody');body.replaceChildren();root.dir=lang==='ar'?'rtl':'ltr';root.lang=lang;
 const title=el('div',undefined,'title',body),heading=el('div',undefined,'',title);
 el('h1',tr('مركز التسويق','Marketing Center'),'',heading);el('p','PawApp Concierge — TEST','hint',heading);
 const actions=el('div',undefined,'pm-tabs',title);btn(actions,tr('سجل التواصل','Inbox'),()=>{tab='inbox';render()},tab==='inbox');btn(actions,tr('الرئيسية','Home'),()=>window.showPage('dashboard'));
 const tabs=el('div',undefined,'pm-main-tabs',body);tabs.setAttribute('aria-label',tr('أقسام التسويق','Marketing sections'));
 const socialTab=btn(tabs,tr('السوشال ميديا','Social media'),()=>{tab='social';render()},tab==='social');socialTab.setAttribute('aria-pressed',String(tab==='social'));
 const sourceTab=btn(tabs,tr('مصادر الطلبات','Order sources'),()=>{tab='sources';render()},tab==='sources');sourceTab.setAttribute('aria-pressed',String(tab==='sources'));
 if(window.PAWAPP_AUTH?.access?.role==='admin'&&window.PawAppAnalytics){
  const appTab=btn(tabs,tr('إحصائيات التطبيق','App analytics'),()=>{tab='apps';render()},tab==='apps');appTab.setAttribute('aria-pressed',String(tab==='apps'));tabs.style.gridTemplateColumns='repeat(3,minmax(0,1fr))';
  if(tab==='apps'){window.PawAppAnalytics.mount(el('div',undefined,'pm-card',body),tr);return;}
 }
 if(tab==='social'){platforms(body);return;}
 if(tab==='inbox'&&window.PawWhatsAppInbox){
  const box=section(body,tr('سجل محادثات واتساب','WhatsApp conversation history'));
  window.PawWhatsAppInbox.mount(box,{cases:data.cases||[],normalize:F.validPhone,t:tr,client:window.PAWAPP_AUTH?.client,canRead:()=>window.PAWAPP_AUTH?.access?.role==='admin',openCase:id=>window.crmJumpToCase(id),initialSearch:inboxSearch,onSearch:v=>{inboxSearch=v;}});
  const oldRows=(data.cases||[]).filter(c=>String(c.whatsapp_last_message||'').trim());
  if(oldRows.length&&window.PAWAPP_AUTH?.access?.role==='admin'){
   const legacy=el('details',undefined,'pm-card',body);el('summary',tr('آخر رسائل قديمة محفوظة في العمليات','Legacy case message previews'),'',legacy);
   for(const c of oldRows.slice(0,100)){const n=el('article',undefined,'pm-message',legacy);el('b',c.client_name||tr('بدون اسم','Unnamed'),'',n);el('p',c.whatsapp_last_message,'',n);btn(n,tr('فتح العملية','Open case'),()=>window.crmJumpToCase(c.id));}
  }
  return;
 }
 if(tab==='inbox'){
  const box=section(body,tr('آخر رسائل الواتساب المحفوظة','Saved WhatsApp message history'),tr('يعرض آخر رسالة محفوظة في سجل العملية فقط، وليس صندوق محادثات متصلاً أو سجلاً كاملاً. لا يمكن إرسال أو الرد قبل توصيل المنصة.','Shows the last saved message on a case only, not a connected inbox or full conversation history. Sending and replying are not enabled.'));
  const field=el('input',undefined,'pm-search',box);field.type='search';field.placeholder=tr('بحث بالاسم أو الرقم أو العملية','Search name, phone or case');field.value=inboxSearch;
  const list=el('div',undefined,'',box);
  function drawMessages(){list.replaceChildren();const q=inboxSearch.toLowerCase().trim(), rows=(data.cases||[]).filter(c=>String(c.whatsapp_last_message||'').trim()).filter(c=>!q||[c.client_name,c.client_phone,'PAW-'+String(c.id).padStart(4,'0')].some(x=>String(x||'').toLowerCase().includes(q))).sort((a,b)=>String(b.whatsapp_last_message_at||'').localeCompare(String(a.whatsapp_last_message_at||'')));
   if(!rows.length)el('p',tr('لا توجد رسائل محفوظة مطابقة في TEST.','No matching saved messages in TEST.'),'hint',list);
   for(const c of rows.slice(0,100)){const n=el('article',undefined,'pm-message',list);el('b',c.client_name||tr('بدون اسم','Unnamed'),'',n);el('div',[c.client_phone,'PAW-'+String(c.id).padStart(4,'0'),c.whatsapp_last_message_at||tr('بدون تاريخ','Undated')].filter(Boolean).join(' • '),'hint',n);el('p',c.whatsapp_last_message,'',n);btn(n,tr('فتح العملية','Open case'),()=>window.crmJumpToCase(c.id));}
   if(rows.length>100)el('p',tr('أول 100 نتيجة فقط — استخدمي البحث.','First 100 results only — use search.'),'hint',list);
  }
  field.oninput=()=>{inboxSearch=field.value;drawMessages()};drawMessages();return;
 }
 const b=section(body,tr('أداء مصادر الطلبات المسجلة','Recorded request source performance'),tr('الفترة حسب تاريخ الخدمة. الطلبات الملغاة مستبعدة. المصدر المسجل ليس إثباتاً أن إعلاناً مدفوعاً جلب العميل.','Service-date filter. Cancelled cases excluded. Recorded source is not proof of paid-ad attribution.'));
 const filters=el('div',undefined,'pm-filters',b);
 function date(label,value,change){const wrap=el('label',label,'',filters),input=el('input',undefined,'',wrap);input.type='date';input.value=value;input.onchange=()=>{change(input.value);render()};}
 date(tr('من','From'),from,v=>from=v);date(tr('إلى','To'),to,v=>to=v);
 const wrap=el('label',tr('المصدر','Source'),'',filters),sel=el('select',undefined,'',wrap);
 let op=el('option',tr('كل المصادر','All sources'),'',sel);op.value='';
 for(const k of ['social','internal','whatsapp','phone','form','google','referral','existing','unknown']){op=el('option',name(k),'',sel);op.value=k;}sel.value=source;sel.onchange=()=>{source=sel.value;render()};
 btn(filters,tr('إعادة ضبط','Reset'),()=>{from='';to='';source='';render()});
 if(from&&to&&from>to){el('p',tr('تاريخ البداية بعد النهاية.','Start date is after end date.'),'hint',b);return;}
 const stats=summarizeMarketing(data.cases||[],model.lines||[],F.validPhone,{from,to,source,grouped:true});
 const metrics=el('div',undefined,'pm-metrics',b);
 metric(metrics,tr('العمليات','Cases'),stats.cases);metric(metrics,tr('العمليات المكتملة','Completed cases'),stats.completed);metric(metrics,tr('نسبة اكتمال العمليات','Case completion rate'),stats.cases?(100*stats.completed/stats.cases).toFixed(1)+'%':'—');
 metric(metrics,tr('أرقام العملاء المختلفة','Distinct customer phones'),stats.phones,tr('لا تعني بالضرورة عملاء جدداً','Not necessarily new customers'));
 const unknown=stats.groups.filter(g=>['unknown','internal','form'].includes(g.key)).reduce((n,g)=>n+g.cases,0);


 el('h3',tr('توزيع مصادر الطلبات','Order source distribution'),'pm-subheading',b);
 const chart=el('div',undefined,'pm-chart',b),donut=el('div',undefined,'pm-donut',chart),center=el('div',undefined,'pm-donut-center',donut);el('strong',stats.cases,'',center);el('small',tr('عملية','Cases'),'hint',center);
 let pos=0;donut.style.background=stats.cases?'conic-gradient('+stats.groups.map(g=>{const a=pos;pos+=100*g.cases/stats.cases;return labels[g.key][2]+' '+a+'% '+pos+'%';}).join(',')+')':'#e3e9f0';
 const legend=el('div',undefined,'pm-legend',chart);
 for(const g of stats.groups){const row=el('div',undefined,'pm-legend-line',legend),dot=el('i',undefined,'pm-dot',row);dot.style.background=labels[g.key][2];el('span',name(g.key),'',row);el('strong',g.cases+' · '+(100*g.cases/stats.cases).toFixed(1)+'%','',row);}
 el('p',tr('عمليات دون قناة اكتساب مؤكدة','Cases without confirmed acquisition channel')+' · '+unknown+(stats.cases?' · '+(100*unknown/stats.cases).toFixed(1)+'%':''),'hint',b);
 const campaignAuth=window.PAWAPP_AUTH;
 if(window.PawCampaignReport&&campaignAuth?.client)window.PawCampaignReport.mount(body,{rpc:(name,args)=>campaignAuth.client.rpc(name,args),role:campaignAuth.access?.role,t:tr,from,to});
 const financial=section(body,tr('التحليل المالي حسب المصدر','Financial analysis by source'),tr('هذه عمولات وبيانات عمليات مسجلة وليست عائدًا مثبتًا للحملات.','These are recorded case fees, not verified ad returns.'));
 const fg=el('div',undefined,'pm-metrics',financial);
 metric(fg,tr('قيمة الخدمات والنقل','Service & transport value'),money(stats.total));metric(fg,tr('عمولات PawApp المستحقة','Earned PawApp fees'),money(stats.fee));metric(fg,tr('عمولات PawApp المحصلة','Collected PawApp fees'),money(stats.collected));metric(fg,tr('فرق المستحقة والمحصلة','Earned less collected'),money(stats.fee-stats.collected));
 const detail=el('details',undefined,'pm-disclosure',financial);el('summary',tr('عرض تفاصيل كل مصدر','View source details'),'',detail);
 const tableBox=el('div',undefined,'pm-table pm-responsive-table',detail),table=el('table',undefined,'',tableBox),head=el('thead',undefined,'',table),hr=el('tr',undefined,'',head);
 const headers=[tr('المصدر','Source'),tr('العمليات','Cases'),tr('مكتملة','Completed'),tr('نسبة الاكتمال','Completion rate'),tr('أرقام مختلفة','Distinct phones'),tr('قيمة الخدمات','Service value'),tr('عمولات مستحقة','Earned fees'),tr('عمولات محصلة','Collected fees')];for(const label of headers)el('th',label,'',hr).scope='col';
 const tbody=el('tbody',undefined,'',table);for(const g of stats.groups){const row=el('tr',undefined,'',tbody);[name(g.key),g.cases,g.completed,g.cases?(100*g.completed/g.cases).toFixed(1)+'%':'—',g.phones.size,money(g.total),money(g.fee),money(g.collected)].forEach((v,i)=>{const cell=el('td',v,'',row);cell.dataset.label=headers[i];});}
 if(!stats.cases)el('p',tr('لا توجد نتائج للفترة المختارة.','No results for the selected period.'),'hint',b);
 el('p',tr('قد يظهر الرقم نفسه في عدة مصادر؛ لا تُجمع الأعداد المختلفة عبر المصادر. العمولات ليست صافي الربح.','The same phone can occur in multiple sources; distinct counts are not additive. Fees are not net profit.'),'hint',financial);
 el('p',tr('العائد الإعلاني وتكلفة اكتساب العميل يحتاجان إسناد الحجز إلى إعلان محدد وتوحيد الفترة والعملة.','Ad return and acquisition cost require verified booking attribution and matching dates and currencies.'),'hint',financial);

}
window.PawMarketingRender=function(snapshot,financeModel){data=snapshot;model=financeModel;ensure();if(root?.classList.contains('active'))render();};
window.PawMarketingOpen=function(){render();};
ensure();
})();
