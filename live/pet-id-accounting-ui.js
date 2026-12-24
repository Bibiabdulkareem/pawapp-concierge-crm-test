/* LIVE Pet ID accounting: verified period summaries, reconciled transaction details and subscription status. */
(function(){
'use strict';
const E=id=>document.getElementById(id),T=(ar,en)=>window.PawI18n?.t(ar,en)??ar;
let state={owner:'',mode:'month',month:'',year:''},languageBound=false;
const allowed=()=>{const a=window.PAWAPP_AUTH;return a?.user?.id&&['admin','accountant'].includes(a.access?.role)&&a.client?.supabaseUrl==='https://faireklbtnbcvvgiyyxd.supabase.co'&&!!a.session&&location.pathname.split('/').includes('live')};
function currentMonth(){const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait',year:'numeric',month:'2-digit'}).formatToParts(new Date());return p.find(x=>x.type==='year').value+'-'+p.find(x=>x.type==='month').value;}
function node(tag,label,cls){const n=document.createElement(tag);if(label!==undefined)n.textContent=String(label);if(cls)n.className=cls;return n}
function attr(n,key,value=''){n.setAttribute(key,value);return n}
const labelPlan=p=>({monthly:T('شهري','Monthly'),yearly:T('سنوي','Yearly'),one_time:T('مرة واحدة','One-time'),other:T('غير مصنف','Unclassified')})[p]||'—';
const labelKind=r=>r.kind==='refund'?T('استرداد','Refund'):r.paymentKind==='initial'?T('اشتراك أول','Initial'):r.paymentKind==='renewal'?T('تجديد','Renewal'):T('غير محدد','Unknown');
const fmtDate=d=>d?d.split('-').reverse().join('/'):'—';
function value(v){return v===null||v===undefined?'—':String(v)}

let source={owner:'',year:'',status:'idle',data:null},revision=0,tablePage={period:'',transactions:0,subscriptions:0};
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
  source={owner,year,status:'ready',data:{monthly:validRows(data.summary?.monthly,year,'month'),yearly:validRows(data.summary?.yearly,year,'year'),detail:data.detail&&typeof data.detail.periods==='object'&&Array.isArray(data.detail.transactions)?data.detail:null}};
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
 style.textContent+="@media(max-width:680px){#pawPetIdAccounting{padding:12px}#pawPetIdAccounting .pid-scroll{overflow:visible}#pawPetIdAccounting .pid-responsive-table{min-width:0;width:100%;display:block}#pawPetIdAccounting .pid-responsive-table thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}#pawPetIdAccounting .pid-responsive-table tbody{display:block}#pawPetIdAccounting .pid-responsive-table tbody tr{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:2px 12px;border:1px solid #dbe6ef;border-radius:11px;padding:10px;margin:9px 0}#pawPetIdAccounting .pid-responsive-table tbody th{grid-column:1/-1;background:transparent;border:0;padding:3px}#pawPetIdAccounting .pid-responsive-table tbody td{display:block;min-width:0;border:0;padding:6px 3px;white-space:normal;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}#pawPetIdAccounting .pid-responsive-table td::before{content:attr(data-label);display:block;font-size:.73rem;color:#4c6176;margin-bottom:3px}}#pawPetIdAccounting .pid-page{display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0}#pawPetIdAccounting .pid-page span{font-size:.84rem}";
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
 const upstream=source.owner===owner&&source.year===state.year&&source.status==='ready'?source.data:null;
 const official=(state.mode==='month'?upstream?.monthly:upstream?.yearly)?.find(r=>r.period===(state.mode==='month'?state.month:state.year))??null;
 const period=state.mode==='month'?state.month:state.year;
 const detail=upstream?.detail?.periods?.[period]??null;
 const available=!!(official&&detail);
 if(tablePage.period!==period)tablePage={period,transactions:0,subscriptions:0};
 if(available)result={...result,summary:{...official,...detail},byPlan:detail.byPlan,rows:upstream.detail.transactions.filter(r=>r.paidAt.startsWith(period))};
 const loading=source.owner===owner&&source.year===state.year&&source.status==='loading';
 const message=loading?T('جاري تحميل الملخص المالي من مصدر Pet ID…','Loading Pet ID financial summary…'):available?T('تمت مطابقة الدفعات والاستردادات مع ملخص المصدر لهذه الفترة.','Payments and refunds reconcile to the source for this period.'):official?T('ملخص مالي مباشر من المصدر. تفاصيل العمليات غير متاحة أو غير متطابقة بعد.','Direct source summary; transaction detail is not available or not reconciled yet.'):T('البيانات غير متاحة لهذه الفترة. اضغطي تحديث البيانات لإعادة الاتصال.','Data unavailable for this period. Select Refresh data to reconnect.');
 const status=attr(node('p',message,'pid-state'),'data-pid-state',available?'reconciled':official?'source-summary':loading?'loading':'unavailable');status.setAttribute('role','status');root.append(status);
 const metrics=node('div',undefined,'pid-kpis'),summary=available?result.summary:official??result.summary??{};
 const defs=[['people',T('الدافعون (أشخاص)','Unique payers'),summary.people],['monthlyPeople',T('دافعون شهري','Monthly payers'),result.byPlan?.monthly?.people],['yearlyPeople',T('دافعون سنوي','Yearly payers'),result.byPlan?.yearly?.people],['oneTimePeople',T('دافعون مرة واحدة','One-time payers'),result.byPlan?.one_time?.people],['newPeople',T('دافعون لأول مرة ضمن السجل','Initial-payment payers'),summary.newPeople],['renewedPeople',T('أشخاص جددوا (مؤكد)','Known renewing payers'),summary.renewedPeople],['payments',T('عدد الدفعات','Payments'),summary.payments],['gross',T('إجمالي المقبوضات (د.ك)','Gross collections (KWD)'),summary.gross],['refunded',T('الاستردادات (د.ك)','Refunds (KWD)'),summary.refunded],['netCollections',T('الصافي بعد الاسترداد (د.ك)','Net collections (KWD)'),summary.netCollections],['newSubscriptions',T('اشتراكات جديدة مؤكدة','Known new subscriptions'),official?.newSubscriptions??detail?.knownInitialSubscriptions],['renewals',T('تجديدات مؤكدة','Known renewals'),official?.renewals??detail?.knownRenewals],['unknownClassification',T('دفعات بلا تصنيف جديد/تجديد','Payments without renewal classification'),detail?.unknownClassification]];
 for(const [key,label,v] of defs){const card=node('div',undefined,'pid-kpi');card.append(node('small',label),attr(node('strong',value(v)),'data-pid-metric',key));metrics.append(card)}root.append(metrics,node('p',T('الدافع يُحسب مرة واحدة، حتى لو دفع لأكثر من بطاقة. أول دفعة محسوبة ضمن سجل المصدر الكامل. الأعداد الجديدة والتجديدات مبنية على التصنيف المؤكد فقط. الصافي ليس ربحًا أو إيداعًا بنكيًا.','Each payer is counted once. First-time payers are based on the complete source history. New/renewal counts use explicit classification only. Net is not profit or bank deposits.'),'pid-help'));
 function table(headers,rows){const wrap=node('div',undefined,'pid-scroll');wrap.tabIndex=0;const t=node('table',undefined,'pid-responsive-table'),head=node('thead'),hr=node('tr');for(const x of headers)hr.append(node('th',x));head.append(hr);t.append(head);const body=node('tbody');for(const [key,cells] of rows){const tr=node('tr');if(key)attr(tr,'data-pid-row',key);for(const [i,c] of cells.entries())tr.append(attr(node('td',value(c)),'data-label',headers[i]));body.append(tr)}t.append(body);wrap.append(t);return wrap}
 const monthSection=node('section');monthSection.setAttribute('aria-label',T('التقارير الشهرية','Monthly reports'));
 monthSection.append(node('h3',T('التقارير الشهرية','Monthly reports')+' — '+state.year),node('p',T('اضغطي على الشهر لعرض تفاصيله. العدد السنوي للأشخاص لا يساوي بالضرورة مجموع الأشهر.','Select a month to view its details. Annual unique payers need not equal the sum of monthly counts.'),'pid-help'));
 const monthly=window.PawPetIdAccounting.monthlySummary(null,state.year).map(m=>{const r=upstream?.monthly?.find(x=>x.period===m.month);const d=upstream?.detail?.periods?.[m.month];return r?{...m,status:d?'reconciled':'source-summary',summary:{...r,...d},byPlan:d?.byPlan}:m});
 const mw=node('div',undefined,'pid-scroll');mw.tabIndex=0;
 const mt=node('table',undefined,'pid-responsive-table');mt.setAttribute('aria-label',T('ملخص 12 شهر','12-month summary'));
 const mh=node('thead'),hr=node('tr');
 const monthLabels=[T('الشهر','Month'),T('الأشخاص','Payers'),T('شهري','Monthly'),T('سنوي','Yearly'),T('مرة واحدة','One-time'),T('الدفعات','Payments'),T('المقبوضات د.ك','Gross KWD'),T('الاستردادات د.ك','Refunds KWD'),T('الصافي د.ك','Net KWD'),T('الحالة','Status')];for(const label of monthLabels){const th=node('th',label);th.scope='col';hr.append(th)}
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
  const cols=[['people',m.summary?.people],['monthlyPeople',m.byPlan?.monthly?.people],['yearlyPeople',m.byPlan?.yearly?.people],['oneTimePeople',m.byPlan?.one_time?.people],['payments',m.summary?.payments],['gross',m.summary?.gross],['refunded',m.summary?.refunded],['netCollections',m.summary?.netCollections]];
  for(const [i,[k,v]] of cols.entries())tr.append(attr(attr(node('td',value(v)),'data-pid-month-value',k),'data-label',monthLabels[i+1]));
  tr.append(attr(node('td',m.status==='reconciled'?T('متطابق','Reconciled'):m.status==='source-summary'?T('ملخص المصدر','Source summary'):T('غير متاح','Unavailable')),'data-label',monthLabels[monthLabels.length-1]));mb.append(tr);
 }
 mt.append(mb);mw.append(mt);monthSection.append(mw);root.append(monthSection);
 function paged(key,headers,rows){
  const size=25,last=Math.max(0,Math.ceil(rows.length/size)-1),p=Math.min(tablePage[key],last);
  tablePage[key]=p;
  if(!rows.length){root.append(node('p',T('لا توجد سجلات لهذه الفترة.','No records for this period.'),'pid-help'));return;}
  root.append(table(headers,rows.slice(p*size,(p+1)*size)));
  const bar=node('div',undefined,'pid-page'),prev=node('button',T('السابق','Previous'),'btn soft'),next=node('button',T('التالي','Next'),'btn soft');prev.type=next.type='button';prev.disabled=p===0;next.disabled=p===last;
  prev.onclick=()=>{tablePage[key]=p-1;render()};next.onclick=()=>{tablePage[key]=p+1;render()};
  bar.append(prev,node('span',String(p*size+1)+'–'+String(Math.min(rows.length,(p+1)*size))+' / '+rows.length),next);root.append(bar);
 }
 if(available){
  root.append(node('h3',T('ملخص حسب الخطة','By plan')),table([T('الخطة','Plan'),T('الأشخاص','Payers'),T('الدفعات','Payments'),T('المقبوضات د.ك','Collections KWD'),T('الاستردادات د.ك','Refunds KWD')],Object.entries(result.byPlan??{}).map(([p,x])=>[null,[labelPlan(p),x.people,x.payments,x.gross,x.refunded]])));
  root.append(node('h3',T('تفاصيل الدفعات والاستردادات','Payment and refund details')));
  paged('transactions',[T('مرجع العملية','Transaction ID'),T('معرف الدافع','Payer ID'),T('الخطة','Plan'),T('نوع العملية','Type'),T('تاريخ العملية','Transaction date'),T('بداية الاشتراك','Subscription start'),T('نهاية الاشتراك','Subscription end'),T('المبلغ د.ك','Amount KWD')],result.rows.map(r=>[r.id,[r.id,r.payerId,labelPlan(r.plan),labelKind(r),fmtDate(r.paidAt),fmtDate(r.startDate),fmtDate(r.endDate),(r.kind==='refund'?'-':'')+r.amount]]));
 }
 if(Array.isArray(upstream?.detail?.subscriptions)){
  const labels={active:T('فعال','Active'),expired:T('منتهي','Expired'),cancelled:T('ملغى','Cancelled'),canceled:T('ملغى','Cancelled'),unpaid:T('غير مدفوع','Unpaid'),paid:T('مدفوع','Paid'),failed:T('فشل','Failed'),pending:T('معلق','Pending'),refunded:T('مسترجع','Refunded'),free:T('مجاني','Free'),completed:T('مكتمل','Completed')};
  const subs=upstream.detail.subscriptions.filter(r=>r.startDate?.startsWith(period));
  root.append(node('h3',T('الاشتراكات التي بدأت في الفترة','Subscriptions started in period')),node('p',T('تشمل المجانية وغير المدفوعة. المبلغ هنا قيمة الاشتراك وليس بالضرورة دفعة مستلمة. الحالة الحالية من المصدر.','Includes free and unpaid subscriptions. The amount is the subscription value, not necessarily a received payment. Current status from source.'),'pid-help'));
  paged('subscriptions',[T('معرف الاشتراك','Subscription ID'),T('معرف العميل','Customer ID'),T('الخطة','Plan'),T('الحالة','Status'),T('حالة الدفع','Payment status'),T('البداية','Start'),T('النهاية','End'),T('المبلغ د.ك','Amount KWD')],subs.map(r=>[r.id,[r.id,r.payerId,labelPlan(r.plan),labels[r.status]??r.status,labels[r.paymentStatus]??r.paymentStatus,fmtDate(r.startDate),fmtDate(r.endDate),r.amount]]));
 }

 if(source.owner!==owner||source.year!==state.year||source.status==='idle')void loadSource();
}
function mount(){render();if(!languageBound){languageBound=true;document.addEventListener('paw-language-change',render)}}
window.PawPetIdReport=Object.freeze({mount});
})();
