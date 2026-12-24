/* LIVE Pet ID report layout. Historical source pending; no sample data, requests, writes or export. */
(function(){
'use strict';
const E=id=>document.getElementById(id),T=(ar,en)=>window.PawI18n?.t(ar,en)??ar;
let state={owner:'',mode:'month',month:'',year:''},languageBound=false;
const allowed=()=>{const a=window.PAWAPP_AUTH;return a?.user?.id&&['admin','accountant'].includes(a.access?.role)&&a.client?.supabaseUrl==='https://faireklbtnbcvvgiyyxd.supabase.co'&&!!a.session&&location.pathname.split('/').includes('live')};
function currentMonth(){const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait',year:'numeric',month:'2-digit'}).formatToParts(new Date());return p.find(x=>x.type==='year').value+'-'+p.find(x=>x.type==='month').value;}
function node(tag,label,cls){const n=document.createElement(tag);if(label!==undefined)n.textContent=String(label);if(cls)n.className=cls;return n}
function attr(n,key,value=''){n.setAttribute(key,value);return n}
const labelPlan=p=>({monthly:T('شهري','Monthly'),yearly:T('سنوي','Yearly'),one_time:T('مرة واحدة','One-time')})[p]||'—';
const labelKind=r=>r.kind==='refund'?T('استرداد','Refund'):r.paymentKind==='initial'?T('اشتراك أول','Initial'):r.paymentKind==='renewal'?T('تجديد','Renewal'):T('غير محدد','Unknown');
const fmtDate=d=>d?d.split('-').reverse().join('/'):'—';
function value(v){return v===null||v===undefined?'—':String(v)}

let source={owner:'',year:'',status:'idle',data:null},revision=0;
function validRows(rows,year,group){
 if(rows==null)return null;
 if(!Array.isArray(rows)||rows.length>(group==='month'?12:1))throw Error('rows');
 const seen=new Set();
 for(const r of rows){
  if(!r||typeof r.period!=='string'||(group==='month'?(!/^\d{4}-(0[1-9]|1[0-2])$/.test(r.period)||r.period.slice(0,4)!==year):r.period!==year)||seen.has(r.period))throw Error('period');seen.add(r.period);
  for(const k of ['gross','refunded','netCollections'])if(typeof r[k]!=='string'||!/^-?\d{1,14}\.\d{3}$/.test(r[k]))throw Error('amount');
  for(const k of ['newSubscriptions','renewals','payments'])if(r[k]!==null&&(!Number.isSafeInteger(r[k])||r[k]<0))throw Error('count');
  const n=v=>BigInt(v.replace('.',''));if(n(r.gross)<0n||n(r.refunded)<0n||n(r.gross)-n(r.refunded)!==n(r.netCollections))throw Error('net');
 }
 return rows;
}
async function loadSource(force=false){
 if(!allowed()||!E('reports')?.classList.contains('sr-petid'))return;
 const a=window.PAWAPP_AUTH,owner=a.user.id,year=state.year;
 if(!/^20\d\d$/.test(year)||!a.client?.functions)return;
 if(!force&&source.owner===owner&&source.year===year&&source.status!=='idle')return;
 const token=++revision;source={owner,year,status:'loading',data:null};render();
 try{
  const {data,error}=await a.client.functions.invoke('concierge-pet-id-reports-live',{body:{action:'summary',year}});
  if(token!==revision||!allowed()||window.PAWAPP_AUTH.user.id!==owner||state.year!==year)return;
  if(error||data?.environment!=='live'||data.year!==year)throw Error('unavailable');
  source={owner,year,status:'ready',data:{monthly:validRows(data.summary?.monthly,year,'month'),yearly:validRows(data.summary?.yearly,year,'year')}};
 }catch{if(token!==revision)return;source={owner,year,status:'error',data:null};}
 if(allowed()&&window.PAWAPP_AUTH.user.id===owner&&state.year===year)render();
}

function render(){
 const root=E('pawPetIdAccounting');if(!root)return;
 if(!allowed()){root.replaceChildren();root.hidden=true;state={owner:'',mode:'month',month:'',year:''};source={owner:'',year:'',status:'idle',data:null};revision++;return;}
 const owner=window.PAWAPP_AUTH.user.id;
 if(state.owner!==owner){const m=currentMonth();state={owner,mode:'month',month:m,year:m.slice(0,4)};source={owner:'',year:'',status:'idle',data:null};revision++;}
 if(!E('reports')?.classList.contains('sr-petid')){root.replaceChildren();root.hidden=true;return;}
 root.hidden=false;root.dir=window.PawI18n?.language==='en'?'ltr':'rtl';root.className='card';
 root.replaceChildren();
 const style=node('style');style.textContent='#pawPetIdAccounting{margin:14px 0;min-width:0;padding:18px;overflow:hidden}#pawPetIdAccounting[hidden]{display:none!important}#pawPetIdAccounting .pid-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}#pawPetIdAccounting h2{margin:0 0 5px;color:var(--navy,#073d7e)}#pawPetIdAccounting p{margin:6px 0;line-height:1.65}#pawPetIdAccounting .pid-controls{display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin:14px 0}#pawPetIdAccounting .pid-field{display:grid;gap:5px;flex:1 1 130px;min-width:0}#pawPetIdAccounting select,#pawPetIdAccounting input{width:100%;min-width:0;box-sizing:border-box;min-height:42px;padding:8px;border:1px solid #c6d6e7;border-radius:9px;background:white;color:#173a60}#pawPetIdAccounting button{min-height:42px;white-space:normal}#pawPetIdAccounting .pid-state{padding:10px 12px;border-inline-start:3px solid #bc7d22;background:#fff8e9;border-radius:8px;font-size:.9rem}#pawPetIdAccounting .pid-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr));gap:8px;margin:14px 0}#pawPetIdAccounting .pid-kpi{border:1px solid #dbe6ef;border-radius:12px;padding:12px;min-width:0}#pawPetIdAccounting .pid-kpi strong{display:block;font-size:1.3rem;color:#073d7e;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}#pawPetIdAccounting .pid-kpi small{color:#4c6176;font-size:.8rem}#pawPetIdAccounting .pid-scroll{overflow-x:auto;max-width:100%;margin:10px 0}#pawPetIdAccounting table{width:100%;border-collapse:collapse;min-width:680px;text-align:start}#pawPetIdAccounting th,#pawPetIdAccounting td{padding:10px 8px;border-bottom:1px solid #dbe6ef;text-align:start;white-space:nowrap;font-size:.83rem}#pawPetIdAccounting th{background:#eff5fa}#pawPetIdAccounting .pid-help{font-size:.8rem;color:#4c6176}';
 root.append(style);
 const header=node('div',undefined,'pid-head'),heading=node('div');heading.append(node('h2',T('تقرير اشتراكات Pet ID','Pet ID subscription report')),node('p',T('كشف الدافعين ومواعيد الاشتراكات','Payers and subscription dates'),'pid-help'));header.append(heading);
 const refresh=attr(node('button',T('تحديث البيانات','Refresh data'),'btn soft'),'data-pid-source-refresh');refresh.type='button';refresh.disabled=source.owner===owner&&source.year===state.year&&source.status==='loading';refresh.onclick=()=>loadSource(true);header.append(refresh);
 root.append(header);
 const controls=node('form',undefined,'pid-controls');
 function field(label,input){const wrap=node('label',undefined,'pid-field');wrap.append(node('span',label),input);controls.append(wrap);}
 const mode=attr(node('select'),'data-pid-mode');for(const [v,l] of [['month',T('شهري','Monthly')],['year',T('سنوي','Yearly')]]){const o=node('option',l);o.value=v;mode.append(o)}mode.value=state.mode;field(T('نوع التقرير','Report period'),mode);
 const month=attr(node('input'),'data-pid-month');month.type='month';month.required=true;month.value=state.month;
 const year=attr(node('input'),'data-pid-year');year.type='number';year.min='2000';year.max='2099';year.step='1';year.required=true;year.value=state.year;
 mode.onchange=()=>{state.mode=mode.value;if(state.mode==='year')state.year=state.month.slice(0,4);render()};
 field(state.mode==='month'?T('اختاري الشهر','Month'):T('اختاري السنة','Year'),state.mode==='month'?month:year);
 const apply=attr(node('button',T('عرض التقرير','View report'),'btn primary'),'data-pid-apply');apply.type='submit';controls.append(apply);
 controls.onsubmit=e=>{e.preventDefault();if(!allowed())return render();if(!controls.reportValidity())return;if(state.mode==='month'){state.month=month.value;state.year=month.value.slice(0,4)}else{state.year=year.value;state.month=year.value+'-'+state.month.slice(5)}render()};root.append(controls);
 let result;try{result=window.PawPetIdAccounting.report(null,state.mode==='month'?state.month:state.year)}catch{result={status:'unavailable',summary:null,rows:[]}}
 const available=false; // Distinct payers and transaction history require separate reconciliation.
 const upstream=source.owner===owner&&source.year===state.year&&source.status==='ready'?source.data:null;
 const official=(state.mode==='month'?upstream?.monthly:upstream?.yearly)?.find(r=>r.period===(state.mode==='month'?state.month:state.year))??null;
 const loading=source.owner===owner&&source.year===state.year&&source.status==='loading';
 const message=loading?T('جاري تحميل الملخص المالي من مصدر Pet ID…','Loading Pet ID financial summary…'):official?T('ملخص مالي مباشر من API. تدقيق سجل العمليات وعدد الدافعين لم يكتمل بعد.','Direct API financial summary; transactions and unique payers are not reconciled yet.'):T('البيانات غير متاحة لهذه الفترة. اضغطي تحديث البيانات لإعادة الاتصال.','Data unavailable for this period. Select Refresh data to reconnect.');
 const status=attr(node('p',message,'pid-state'),'data-pid-state',official?'source-summary':loading?'loading':'unavailable');status.setAttribute('role','status');root.append(status);
 const metrics=node('div',undefined,'pid-kpis'),summary=official??result.summary??{};
 const defs=[['people',T('الدافعون (أشخاص)','Unique payers'),summary.people],['monthlyPeople',T('دافعون شهري','Monthly payers'),result.byPlan?.monthly.people],['yearlyPeople',T('دافعون سنوي','Yearly payers'),result.byPlan?.yearly.people],['newPeople',T('دافعون لأول مرة ضمن السجل','Initial-payment payers'),summary.newPeople],['renewedPeople',T('أشخاص جددوا','Renewing payers'),summary.renewedPeople],['payments',T('عدد الدفعات','Payments'),summary.payments],['gross',T('إجمالي المقبوضات (د.ك)','Gross collections (KWD)'),summary.gross],['refunded',T('الاستردادات (د.ك)','Refunds (KWD)'),summary.refunded],['netCollections',T('الصافي بعد الاسترداد (د.ك)','Net collections (KWD)'),summary.netCollections],['newSubscriptions',T('اشتراكات جديدة (عمليات)','New subscriptions (events)'),official?.newSubscriptions],['renewals',T('تجديدات (عمليات)','Renewals (events)'),official?.renewals]];
 for(const [key,label,v] of defs){const card=node('div',undefined,'pid-kpi');card.append(node('small',label),attr(node('strong',value(v)),'data-pid-metric',key));metrics.append(card)}root.append(metrics,node('p',T('الشخص يُحسب مرة واحدة في الإجمالي، حتى لو دفع لأكثر من بطاقة أو خطة. وقد يظهر ضمن أكثر من خطة. الصافي ليس ربحًا أو إيداعًا بنكيًا.','Each payer counts once overall, even across cards or plans, and may appear in multiple plan groups. Net collections are not profit or bank deposits.'),'pid-help'));
 function table(headers,rows){const wrap=node('div',undefined,'pid-scroll');wrap.tabIndex=0;const t=node('table'),head=node('thead'),hr=node('tr');for(const x of headers)hr.append(node('th',x));head.append(hr);t.append(head);const body=node('tbody');for(const [key,cells] of rows){const tr=node('tr');if(key)attr(tr,'data-pid-row',key);for(const c of cells)tr.append(node('td',value(c)));body.append(tr)}t.append(body);wrap.append(t);return wrap}
 const monthSection=node('section');monthSection.setAttribute('aria-label',T('التقارير الشهرية','Monthly reports'));
 monthSection.append(node('h3',T('التقارير الشهرية','Monthly reports')+' — '+state.year),node('p',T('اضغطي على الشهر لعرض تفاصيله. العدد السنوي للأشخاص لا يساوي بالضرورة مجموع الأشهر.','Select a month to view its details. Annual unique payers need not equal the sum of monthly counts.'),'pid-help'));
 const monthly=window.PawPetIdAccounting.monthlySummary(null,state.year).map(m=>{const r=upstream?.monthly?.find(x=>x.period===m.month);return r?{...m,status:'source-summary',summary:r}:m});
 const mw=node('div',undefined,'pid-scroll');mw.tabIndex=0;
 const mt=node('table');mt.setAttribute('aria-label',T('ملخص 12 شهر','12-month summary'));
 const mh=node('thead'),hr=node('tr');
 for(const label of [T('الشهر','Month'),T('الأشخاص','Payers'),T('شهري','Monthly'),T('سنوي','Yearly'),T('الدفعات','Payments'),T('المقبوضات د.ك','Gross KWD'),T('الاستردادات د.ك','Refunds KWD'),T('الصافي د.ك','Net KWD'),T('الحالة','Status')]){const th=node('th',label);th.scope='col';hr.append(th)}
 mh.append(hr);mt.append(mh);const mb=node('tbody');
 const namesAr=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
 const namesEn=['January','February','March','April','May','June','July','August','September','October','November','December'];
 for(const [i,m] of monthly.entries()){
  const tr=attr(node('tr'),'data-pid-month-summary',m.month);attr(tr,'data-status',m.status);
  const th=node('th');th.scope='row';const open=attr(node('button',T(namesAr[i],namesEn[i]),'btn soft'),'data-pid-open-month',m.month);open.type='button';
  open.setAttribute('aria-label',T('فتح تقرير ','Open report ')+T(namesAr[i],namesEn[i])+' '+state.year);
  if(state.mode==='month'&&state.month===m.month){open.setAttribute('aria-current','true');open.style.fontWeight='700'}
  open.onclick=()=>{if(!allowed())return render();state.mode='month';state.month=m.month;state.year=m.month.slice(0,4);render();E('pawPetIdAccounting')?.querySelector('[data-pid-state]')?.scrollIntoView({block:'start'});};
  th.append(open);tr.append(th);
  const cols=[['people',m.summary?.people],['monthlyPeople',m.byPlan?.monthly?.people],['yearlyPeople',m.byPlan?.yearly?.people],['payments',m.summary?.payments],['gross',m.summary?.gross],['refunded',m.summary?.refunded],['netCollections',m.summary?.netCollections]];
  for(const [k,v] of cols)tr.append(attr(node('td',value(v)),'data-pid-month-value',k));
  tr.append(node('td',m.status==='source-summary'?T('ملخص المصدر','Source summary'):T('غير متاح','Unavailable')));mb.append(tr);
 }
 mt.append(mb);mw.append(mt);monthSection.append(mw);root.append(monthSection);
 if(available){
  root.append(node('h3',T('ملخص حسب الخطة','By plan')),table([T('الخطة','Plan'),T('الأشخاص','Payers'),T('الدفعات','Payments'),T('المقبوضات د.ك','Collections KWD'),T('الاستردادات د.ك','Refunds KWD')],Object.entries(result.byPlan).map(([p,x])=>[null,[labelPlan(p),x.people,x.payments,x.gross,x.refunded]])));
  root.append(node('h3',T('تفاصيل الدفعات وتواريخ الاشتراك','Payment and subscription details')),table([T('مرجع الدفعة','Payment reference'),T('معرف الدافع','Payer ID'),T('الخطة','Plan'),T('نوع العملية','Type'),T('تاريخ الدفع / الرد','Payment / refund date'),T('بداية الاشتراك','Subscription start'),T('نهاية الاشتراك','Subscription end'),T('المبلغ د.ك','Amount KWD')],result.rows.map(r=>[r.id,[r.id,r.payerId,labelPlan(r.plan),labelKind(r),fmtDate(r.paidAt),fmtDate(r.startDate),fmtDate(r.endDate),(r.kind==='refund'?'-':'')+r.amount]])));
 }
 if(source.owner!==owner||source.year!==state.year||source.status==='idle')void loadSource();
}
function mount(){render();if(!languageBound){languageBound=true;document.addEventListener('paw-language-change',render)}}
window.PawPetIdReport=Object.freeze({mount});
})();
