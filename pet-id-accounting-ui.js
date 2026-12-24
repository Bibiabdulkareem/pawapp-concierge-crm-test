/* TEST-only Pet ID accounting preview. No API, data writes, real records or export. */
(function(){
'use strict';
const E=id=>document.getElementById(id),T=(ar,en)=>window.PawI18n?.t(ar,en)??ar;
let state={owner:'',demo:false,mode:'month',month:'',year:''},languageBound=false;
const allowed=()=>{const a=window.PAWAPP_AUTH;return a?.user?.id&&['admin','accountant'].includes(a.access?.role)&&a.client?.supabaseUrl==='https://fccvnotgsmxirhztveai.supabase.co'&&!/\/live(?:\/|$)/i.test(location.pathname)};
function currentMonth(){const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait',year:'numeric',month:'2-digit'}).formatToParts(new Date());return p.find(x=>x.type==='year').value+'-'+p.find(x=>x.type==='month').value;}
function node(tag,label,cls){const n=document.createElement(tag);if(label!==undefined)n.textContent=String(label);if(cls)n.className=cls;return n}
function attr(n,key,value=''){n.setAttribute(key,value);return n}
function sample(){
 const row=(event_id,payer_id,plan,paid_at,amount,end_date,extra={})=>({event_id,payer_id,plan,paid_at,amount,end_date,start_date:paid_at,kind:'charge',payment_kind:'initial',product:'pet_id',status:'succeeded',currency:'KWD',...extra});
 const records=[row('QA-MONTH-1','QA-01','monthly','2026-12-01','2.000','2027-01-01'),row('QA-MONTH-2','QA-01','monthly','2026-12-02','2.000','2027-01-02'),row('QA-YEAR-1','QA-02','yearly','2026-12-09','20.000','2027-12-09'),row('QA-YEAR-2','QA-01','yearly','2026-12-09','20.000','2027-12-09'),row('QA-RENEW-1','QA-03','monthly','2026-12-20','2.000','2027-01-20',{payment_kind:'renewal'}),row('QA-NOV-1','QA-04','yearly','2026-11-30','20.000','2027-11-30'),row('QA-REFUND-1','QA-02','yearly','2026-12-15','5.000','2027-12-09',{kind:'refund',refund_of:'QA-YEAR-1',start_date:'2026-12-09'})];
 return {source:'synthetic',coverage:{complete:true,from:'2026-01-01',toExclusive:'2027-01-01'},records};
}
const labelPlan=p=>({monthly:T('شهري','Monthly'),yearly:T('سنوي','Yearly'),one_time:T('مرة واحدة','One-time')})[p]||'—';
const labelKind=r=>r.kind==='refund'?T('استرداد','Refund'):r.paymentKind==='initial'?T('اشتراك أول','Initial'):r.paymentKind==='renewal'?T('تجديد','Renewal'):T('غير محدد','Unknown');
const fmtDate=d=>d?d.split('-').reverse().join('/'):'—';
function value(v){return v===null||v===undefined?'—':String(v)}
function render(){
 const root=E('pawPetIdAccounting');if(!root)return;
 if(!allowed()){root.replaceChildren();root.hidden=true;state={owner:'',demo:false,mode:'month',month:'',year:''};return;}
 const owner=window.PAWAPP_AUTH.user.id;
 if(state.owner!==owner){const m=currentMonth();state={owner,demo:false,mode:'month',month:m,year:m.slice(0,4)};}
 root.hidden=false;root.dir=window.PawI18n?.language==='en'?'ltr':'rtl';root.className='card';
 root.replaceChildren();
 const style=node('style');style.textContent='#pawPetIdAccounting{margin:14px 0;min-width:0;padding:18px;overflow:hidden}#pawPetIdAccounting[hidden]{display:none!important}#pawPetIdAccounting .pid-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}#pawPetIdAccounting h2{margin:0 0 5px;color:var(--navy,#073d7e)}#pawPetIdAccounting p{margin:6px 0;line-height:1.65}#pawPetIdAccounting .pid-controls{display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin:14px 0}#pawPetIdAccounting .pid-field{display:grid;gap:5px;flex:1 1 130px;min-width:0}#pawPetIdAccounting select,#pawPetIdAccounting input{width:100%;min-width:0;box-sizing:border-box;min-height:42px;padding:8px;border:1px solid #c6d6e7;border-radius:9px;background:white;color:#173a60}#pawPetIdAccounting button{min-height:42px;white-space:normal}#pawPetIdAccounting .pid-state{padding:10px 12px;border-inline-start:3px solid #bc7d22;background:#fff8e9;border-radius:8px;font-size:.9rem}#pawPetIdAccounting .pid-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr));gap:8px;margin:14px 0}#pawPetIdAccounting .pid-kpi{border:1px solid #dbe6ef;border-radius:12px;padding:12px;min-width:0}#pawPetIdAccounting .pid-kpi strong{display:block;font-size:1.3rem;color:#073d7e;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}#pawPetIdAccounting .pid-kpi small{color:#4c6176;font-size:.8rem}#pawPetIdAccounting .pid-scroll{overflow-x:auto;max-width:100%;margin:10px 0}#pawPetIdAccounting table{width:100%;border-collapse:collapse;min-width:680px;text-align:start}#pawPetIdAccounting th,#pawPetIdAccounting td{padding:10px 8px;border-bottom:1px solid #dbe6ef;text-align:start;white-space:nowrap;font-size:.83rem}#pawPetIdAccounting th{background:#eff5fa}#pawPetIdAccounting .pid-help{font-size:.8rem;color:#4c6176}';
 root.append(style);
 const header=node('div',undefined,'pid-head'),heading=node('div');heading.append(node('h2',T('تقرير اشتراكات Pet ID','Pet ID subscription report')),node('p',T('كشف الدافعين ومواعيد الاشتراكات — TEST','Payers and subscription dates — TEST'),'pid-help'));header.append(heading);
 const demo=attr(node('button',state.demo?T('إغلاق المثال التجريبي','Close sample'):T('معاينة مثال تجريبي','Preview sample'),'btn soft'),'data-pid-demo');demo.type='button';demo.onclick=()=>{if(!allowed())return render();state.demo=!state.demo;if(state.demo){state.month='2026-12';state.year='2026';state.mode='month'}render()};header.append(demo);
 if(window.PAWAPP_AUTH?.session&&window.PAWAPP_AUTH?.client?.functions){
  const probe=attr(node('button',T('فحص ربط التقرير','Verify report connection'),'btn primary'),'data-pid-probe');probe.type='button';
  const message=attr(node('p','','pid-help'),'data-pid-probe-status');message.setAttribute('role','status');
  probe.onclick=async()=>{
   if(!allowed())return render();
   const a=window.PAWAPP_AUTH,actor=a.user.id;probe.disabled=true;message.textContent=T('جاري فحص مصادر التقرير الثلاثة…','Checking three report sources…');
   try{
    const {data,error}=await a.client.functions.invoke('concierge-pet-id-reports-test',{body:{action:'schema'}});
    if(!allowed()||window.PAWAPP_AUTH?.user?.id!==actor)return;
    if(error||data?.environment!=='test')throw Error('unavailable');
    const count=['summary','transactions','subscriptions'].filter(k=>data.reports?.[k]?.ok===true).length;
    message.textContent=count===3?T('نجح اتصال المسارات الثلاثة. جارٍ التحقق من بنية البيانات قبل اعتماد الأرقام.','All three sources connected. Data fields must be verified before financial totals are enabled.'):T('المسارات المستجيبة: ','Responding sources: ')+count+'/3';
   }catch{message.textContent=T('تعذر فحص الاتصال. لم تتغير بيانات التقرير.','Connection check unavailable. Report data is unchanged.')}
   finally{probe.disabled=false;}
  };header.append(probe,message);
 }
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
 let result;try{result=window.PawPetIdAccounting.report(state.demo?sample():null,state.mode==='month'?state.month:state.year)}catch{result={status:'unavailable',summary:null,rows:[]}}
 const available=result.status==='sample';
 const status=attr(node('p',available?T('بيانات تجريبية فقط — ليست دفعات حقيقية أو أسعار PawApp.','Synthetic sample only — not actual PawApp payments or prices.'):T('البيانات غير متاحة: لم يتم ربط سجل دفعات Pet ID الكامل. لا يمكن اعتماد أعداد أو مبالغ حالياً.','Data unavailable: complete Pet ID payment history is not connected. No actual totals can be reported.'),'pid-state'),'data-pid-state',available?'sample':'unavailable');status.setAttribute('role','status');root.append(status);
 const metrics=node('div',undefined,'pid-kpis'),summary=result.summary||{};
 const defs=[['people',T('الدافعون (أشخاص)','Unique payers'),summary.people],['monthlyPeople',T('دافعون شهري','Monthly payers'),result.byPlan?.monthly.people],['yearlyPeople',T('دافعون سنوي','Yearly payers'),result.byPlan?.yearly.people],['newPeople',T('دافعون لأول مرة ضمن السجل','Initial-payment payers'),summary.newPeople],['renewedPeople',T('أشخاص جددوا','Renewing payers'),summary.renewedPeople],['payments',T('عدد الدفعات','Payments'),summary.payments],['gross',T('إجمالي المقبوضات (د.ك)','Gross collections (KWD)'),summary.gross],['refunded',T('الاستردادات (د.ك)','Refunds (KWD)'),summary.refunded],['netCollections',T('الصافي بعد الاسترداد (د.ك)','Net collections (KWD)'),summary.netCollections]];
 for(const [key,label,v] of defs){const card=node('div',undefined,'pid-kpi');card.append(node('small',label),attr(node('strong',value(v)),'data-pid-metric',key));metrics.append(card)}root.append(metrics,node('p',T('الشخص يُحسب مرة واحدة في الإجمالي، حتى لو دفع لأكثر من بطاقة أو خطة. وقد يظهر ضمن أكثر من خطة. الصافي ليس ربحًا أو إيداعًا بنكيًا.','Each payer counts once overall, even across cards or plans, and may appear in multiple plan groups. Net collections are not profit or bank deposits.'),'pid-help'));
 function table(headers,rows){const wrap=node('div',undefined,'pid-scroll');wrap.tabIndex=0;const t=node('table'),head=node('thead'),hr=node('tr');for(const x of headers)hr.append(node('th',x));head.append(hr);t.append(head);const body=node('tbody');for(const [key,cells] of rows){const tr=node('tr');if(key)attr(tr,'data-pid-row',key);for(const c of cells)tr.append(node('td',value(c)));body.append(tr)}t.append(body);wrap.append(t);return wrap}
 const monthSection=node('section');monthSection.setAttribute('aria-label',T('التقارير الشهرية','Monthly reports'));
 monthSection.append(node('h3',T('التقارير الشهرية','Monthly reports')+' — '+state.year),node('p',T('اضغطي على الشهر لعرض تفاصيله. العدد السنوي للأشخاص لا يساوي بالضرورة مجموع الأشهر.','Select a month to view its details. Annual unique payers need not equal the sum of monthly counts.'),'pid-help'));
 const monthly=window.PawPetIdAccounting.monthlySummary(state.demo?sample():null,state.year);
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
  tr.append(node('td',m.status==='sample'?T('تجريبي','Sample'):T('غير متاح','Unavailable')));mb.append(tr);
 }
 mt.append(mb);mw.append(mt);monthSection.append(mw);root.append(monthSection);
 if(available){
  root.append(node('h3',T('ملخص حسب الخطة','By plan')),table([T('الخطة','Plan'),T('الأشخاص','Payers'),T('الدفعات','Payments'),T('المقبوضات د.ك','Collections KWD'),T('الاستردادات د.ك','Refunds KWD')],Object.entries(result.byPlan).map(([p,x])=>[null,[labelPlan(p),x.people,x.payments,x.gross,x.refunded]])));
  root.append(node('h3',T('تفاصيل الدفعات وتواريخ الاشتراك','Payment and subscription details')),table([T('مرجع الدفعة','Payment reference'),T('معرف الدافع','Payer ID'),T('الخطة','Plan'),T('نوع العملية','Type'),T('تاريخ الدفع / الرد','Payment / refund date'),T('بداية الاشتراك','Subscription start'),T('نهاية الاشتراك','Subscription end'),T('المبلغ د.ك','Amount KWD')],result.rows.map(r=>[r.id,[r.id,r.payerId,labelPlan(r.plan),labelKind(r),fmtDate(r.paidAt),fmtDate(r.startDate),fmtDate(r.endDate),(r.kind==='refund'?'-':'')+r.amount]])));
 }
}
function mount(){render();if(!languageBound){languageBound=true;document.addEventListener('paw-language-change',render)}}
window.PawPetIdReport=Object.freeze({mount});
})();
