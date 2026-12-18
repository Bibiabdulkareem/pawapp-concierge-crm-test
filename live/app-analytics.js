/* PawApp LIVE: read-only app analytics. No credentials in the browser. */
(function(){
'use strict';
const state={data:null,busy:null,error:false,at:0,views:new Map(),mode:'weekly',range:null,draftFrom:'',draftTo:'',rangeError:false,historyMessage:null,historyBusy:false,diagnosticBusy:false,diagnostic:null,diagnosticError:false};
const DAY=86400000,day=n=>new Date(n).toISOString().slice(0,10);
const validDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&day(Date.parse(v))===v;
const yesterday=()=>day(Date.now()+3*3600000-DAY);
const shift=(v,n)=>day(Date.parse(v)+n*DAY);
function preset(mode){
 const end=yesterday();
 if(mode==='daily')return {from:end,to:end};
 if(mode==='weekly')return {from:shift(end,-6),to:end};
 if(mode==='monthly'){const d=new Date(end+'T00:00:00Z');return {from:day(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()-1,1)),to:day(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),0))};}
 if(mode==='yearly'){const y=new Date(end+'T00:00:00Z').getUTCFullYear();return {from:y+'-01-01',to:end};}
 return null;
}
state.range=preset('weekly');state.draftFrom=state.range.from;state.draftTo=state.range.to;
const goodRange=r=>!!r&&validDay(r.from)&&validDay(r.to)&&r.from>='2024-01-01'&&r.to<=yesterday()&&Date.parse(r.to)>=Date.parse(r.from)&&Date.parse(r.to)-Date.parse(r.from)<=365*DAY;
const rangeText=r=>r? r.from+' — '+r.to:'';
function coverageText(r,t){
 if(!r||!Number.isSafeInteger(r.expectedDays)||!Number.isSafeInteger(r.reportedDays))return '';
 return (r.coverage==='complete'?t('الفترة مكتملة','Complete period'):t('بيانات جزئية','Partial coverage'))+' · '+r.reportedDays+'/'+r.expectedDays+' '+t('يوم','days')+(r.firstDate&&r.lastDate?' · '+rangeText({from:r.firstDate,to:r.lastDate}):'');
}

const allowed=()=>['admin','marketing_manager'].includes(window.PAWAPP_AUTH?.access?.role);
const admin=()=>window.PAWAPP_AUTH?.access?.role==='admin';
const sameRange=(a,b)=>!!a&&!!b&&a.from===b.from&&a.to===b.to;
function el(parent,tag,value,cls){const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=String(value);parent.append(e);return e;}
const labels={counts_available:['التنزيلات متاحة','Downloads available'],segment_host_unverified:['بانتظار التحقق من عنوان تحميل التقرير','Report download host not verified'],segment_download_failed:['تعذر تحميل ملف التقرير','Report download failed'],report_validation_failed:['تعذر التحقق من ملف التقرير','Report validation failed'],no_complete_partition:['لا توجد بيانات مكتملة للفترة المطلوبة','No complete data for requested period'],partial_report:['بعض البيانات متاحة','Some data available'],incomplete_response:['استجابة غير مكتملة','Incomplete response'],ambiguous_report:['تقارير متعارضة','Ambiguous report'],configuration_required:['إعداد الربط غير مكتمل','Configuration required'],not_verified:['بانتظار التحقق من صلاحية Google Play','Google Play access not verified'],no_active_request:['لا يوجد طلب تقارير نشط','No active report request'],awaiting_report:['بانتظار تجهيز التقرير من Apple','Awaiting Apple report'],awaiting_daily_instance:['بانتظار أول ملف يومي','Awaiting first daily file'],provider_error:['تعذر قراءة التقرير من المنصة','Provider report error'],token_error:['تعذر المصادقة مع Google','Google authentication error'],report_available:['التقرير متاح','Report available'],unavailable:['تعذر جلب البيانات','Data unavailable']};
function appleCard(d,t,info,provider,el){
 const a=d.apple,validDate=typeof a?.reportDate==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(a.reportDate)&&Number.isFinite(Date.parse(a.reportDate))&&new Date(a.reportDate).toISOString().slice(0,10)===a.reportDate;
 const validCounts=a?.status==='counts_available'&&validDate&&[a.firstTimeDownloads,a.redownloads,a.totalDownloads].every(v=>Number.isSafeInteger(v)&&v>=0)&&a.firstTimeDownloads+a.redownloads===a.totalDownloads;
 const desc=validCounts?(coverageText(a,t)||t('آخر يوم مكتمل: ','Latest complete day: ')+a.reportDate):a?.status==='counts_available'?t('تعذر التحقق من أعداد التقرير','Report counts could not be verified'):a?.status==='report_available'?t('ملف التقرير متاح؛ الأعداد لم تُقرأ بعد','Report file available; counts not extracted yet'):info(a);
 const box=provider('App Store',a,'',[[t('التنزيلات لأول مرة','First-time downloads'),validCounts?a.firstTimeDownloads:null],[t('إعادة التنزيل','Redownloads'),validCounts?a.redownloads:null],[t('إجمالي التنزيلات دون التحديثات','Total downloads excluding updates'),validCounts?a.totalDownloads:null],[t('زيارات صفحة المتجر','Product page views'),null]],desc);
 el(box,'p',t('التنزيلات تخص الأيام المتاحة فقط؛ زيارات المتجر تحتاج تقريرًا مستقلًا.','Downloads cover available days only; store visits require a separate report.'),'hint');
 const history=a?.historyStatus;
 if(history&&history!=='complete'){
  const messages={snapshot_required:['السجل التاريخي غير مطلوب من Apple بعد.','Historical snapshot has not been requested from Apple.'],snapshot_pending_or_unavailable:['طلب السجل التاريخي موجود، لكن الملفات غير متاحة حاليًا.','Historical snapshot exists; files are not currently available.'],snapshot_available_partial:['بعض ملفات السجل التاريخي متاحة؛ التغطية ليست كاملة.','Some historical files are available; coverage is incomplete.']};
  el(box,'p',t(...(messages[history]||['التغطية التاريخية غير مكتملة.','Historical coverage is incomplete.'])),'hint');
  if(history==='snapshot_required'&&window.PAWAPP_AUTH?.access?.role==='admin'){
   const button=el(box,'button',t('طلب السجل التاريخي من Apple','Request Apple historical data'),'btn primary');button.type='button';button.disabled=!!state.busy||state.historyBusy||state.diagnosticBusy;
   button.onclick=()=>void requestHistory(t);
  }
 }
 if(state.historyMessage){const p=el(box,'p',t(...state.historyMessage),'hint');p.setAttribute('role','status');}
}
function playInfo(p,t,info){
 const reports=Object.values(p?.reports??{});
 if(p?.status==='partial_report')return t('بعض التقارير متاحة','Some reports available');
 if(p?.httpStatus===403||(reports.length>0&&reports.every(r=>r?.httpStatus===403)))return t('Google Play ترفض الوصول للتقارير (403)','Google Play report access denied (403)');
 return info(p);
}
function playCard(d,t,info,provider,el){
 const p=d.android,inst=p?.reports?.installs,store=p?.reports?.store_performance;
 const counts=(r,k)=>r?.status==='report_available'?r.counts?.[k]:null;
 const range=r=>r?.status==='report_available'&&/^\d{4}-\d{2}-\d{2}$/.test(r.firstDate??'')&&/^\d{4}-\d{2}-\d{2}$/.test(r.lastDate??'')?r.firstDate+' — '+r.lastDate:null;
 const box=provider('Google Play – Android',p,'android',[[t('تثبيتات الأجهزة (مجموع يومي)','Device installs (daily sum)'),counts(inst,'Daily Device Installs')],[t('تثبيتات المستخدمين (مجموع يومي)','User installs (daily sum)'),counts(inst,'Daily User Installs')],[t('إزالة التثبيت من الأجهزة','Device uninstalls (daily sum)'),counts(inst,'Daily Device Uninstalls')],[t('زوار المتجر (مجموع يومي)','Store listing visitors (daily sum)'),counts(store,'Store listing visitors')],[t('اكتساب من صفحة المتجر','Store listing acquisitions (daily sum)'),counts(store,'Store listing acquisitions')]],playInfo(p,t,info));
 for(const [name,r] of [[t('فترة التثبيتات','Installs period'),inst],[t('فترة أداء المتجر','Store performance period'),store]])if(r)el(box,'p',name+': '+(coverageText(r,t)||range(r)||info(r))+(r.status!=='report_available'?' · '+info(r):''),'hint');
 if(store?.metricCoverage)for(const [k,ar,en] of [['Store listing visitors','زوار المتجر','Store visitors'],['Store listing acquisitions','اكتساب المتجر','Store acquisitions']]){const c=store.metricCoverage[k];if(c&&c.coverage!=='complete')el(box,'p',t(ar,en)+': '+coverageText(c,t),'hint');}
}
function draw(host,t){
 if(!host.isConnected)return;
 host.replaceChildren();host.dir=window.PawI18n?.language==='en'?'ltr':'rtl';
 const css=el(host,'style');css.textContent='.paw-app-metrics{color:var(--text,#10233d);display:grid;gap:12px}.paw-app-metrics .pa-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.paw-app-metrics h2,.paw-app-metrics h3{margin:0}.paw-app-metrics .pa-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;margin-top:10px}.paw-app-metrics .pa-tile{background:var(--bg,#f4f7fb);border:1px solid var(--line,#e3e9f0);border-radius:12px;padding:12px;min-width:0;overflow-wrap:anywhere}.paw-app-metrics .pa-tile strong{display:block;color:var(--blue,#0c3b78);font-size:23px;margin-top:5px;font-variant-numeric:tabular-nums}.paw-app-metrics .pa-tile small{display:block;color:var(--muted,#6f8094)}.paw-app-metrics .pa-provider{border-inline-start:4px solid var(--blue,#0c3b78)}.paw-app-metrics .pa-provider.android{border-inline-start-color:var(--green,#16834f)}.paw-app-metrics .pa-provider.ga{border-inline-start-color:var(--yellow,#ffd400)}';
 const root=el(host,'section',undefined,'paw-app-metrics');const header=el(root,'div',undefined,'pa-head');el(header,'h2',t('إحصائيات التطبيق','App analytics'));const btn=el(header,'button',t('تحديث الإحصائيات','Refresh analytics'),'btn yellow');btn.type='button';btn.disabled=!!state.busy||state.historyBusy||state.diagnosticBusy;btn.onclick=()=>void refresh(true);
 const controls=el(root,'div',undefined,'card');controls.style.cssText='display:grid;gap:10px;min-width:0';
 const label=el(controls,'label',t('فترة التقرير الموحدة','Shared report period'));label.htmlFor='paw-app-range-mode';
 // Avoid wide native RTL popups on desktop browsers; preserve the native touch picker.
 const ranges=[['daily','يومي — أمس','Daily — yesterday'],['weekly','أسبوعي — آخر 7 أيام','Weekly — last 7 days'],['monthly','شهري — الشهر السابق','Monthly — previous month'],['yearly','سنوي — من بداية السنة','Yearly — year to date'],['custom','فترة مخصصة','Custom range']];
 const busy=!!state.busy||state.historyBusy||state.diagnosticBusy;
 function chooseMode(mode){if(state.busy||state.historyBusy||state.diagnosticBusy||!ranges.some(([v])=>v===mode)||mode===state.mode)return;state.diagnostic=null;state.diagnosticError=false;state.mode=mode;state.rangeError=false;if(state.mode==='custom'){renderAll();return;}state.range=preset(state.mode);state.draftFrom=state.range.from;state.draftTo=state.range.to;void refresh(true);}
 const select=el(controls,'select',undefined,'pa-range-native');select.id='paw-app-range-mode';select.disabled=busy;
 const desktop=el(controls,'div',undefined,'pa-range-desktop');desktop.setAttribute('role','group');desktop.setAttribute('aria-label',t('فترة التقرير الموحدة','Shared report period'));
 for(const [v,ar,en] of ranges){const caption=t(ar,en);const o=el(select,'option',caption);o.value=v;const choice=el(desktop,'button',caption,'pa-range-choice');choice.type='button';choice.dataset.mode=v;choice.disabled=busy;choice.setAttribute('aria-pressed',String(state.mode===v));choice.onclick=()=>chooseMode(v);}
 select.value=state.mode;select.onchange=()=>chooseMode(select.value);
 css.textContent+='.paw-app-metrics .pa-range-native{width:100%;min-height:42px;max-width:100%;min-width:0;box-sizing:border-box;background:#fff;color:#10233d;border:1px solid #d9e2ec;border-radius:9px;padding:8px;font:inherit}.paw-app-metrics .pa-range-native option{color:#10233d;background:#fff}.paw-app-metrics .pa-range-desktop{display:none}.paw-app-metrics .pa-range-choice{min-width:0;min-height:44px;box-sizing:border-box;white-space:normal;overflow-wrap:anywhere;background:#fff;color:#19386c;border:1px solid #d9e2ec;border-radius:9px;padding:8px 10px;font:inherit;font-weight:600;cursor:pointer}.paw-app-metrics .pa-range-choice[aria-pressed="true"]{background:#19386c;color:#fff;border-color:#19386c}.paw-app-metrics .pa-range-choice:focus-visible{outline:3px solid #91acd0;outline-offset:2px}.paw-app-metrics .pa-range-choice:disabled{opacity:.65;cursor:wait}@media (min-width:900px) and (hover:hover) and (pointer:fine){.paw-app-metrics .pa-range-native{display:none}.paw-app-metrics .pa-range-desktop{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;min-width:0}}';
 const dates=el(controls,'div');dates.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,145px),1fr));gap:8px';
 if(state.mode==='custom'){
  for(const [id,key,ar,en] of [['paw-app-from','draftFrom','من تاريخ','From'],['paw-app-to','draftTo','إلى تاريخ','To']]){const wrap=el(dates,'div');wrap.style.minWidth='0';const l=el(wrap,'label',t(ar,en));l.htmlFor=id;const input=el(wrap,'input');input.type='date';input.id=id;input.value=state[key];input.min='2024-01-01';input.max=yesterday();input.disabled=!!state.busy;input.style.cssText='display:block;box-sizing:border-box;width:100%;max-width:100%;min-width:0;min-height:42px;';input.onchange=()=>{state[key]=input.value;};}
  const apply=el(controls,'button',t('عرض الفترة','Apply dates'),'btn primary');apply.type='button';apply.disabled=!!state.busy||state.historyBusy||state.diagnosticBusy;apply.onclick=()=>{if(state.busy||state.historyBusy||state.diagnosticBusy)return;state.diagnostic=null;state.diagnosticError=false;const next={from:state.draftFrom,to:state.draftTo};if(!goodRange(next)){state.rangeError=true;renderAll();return;}state.rangeError=false;state.range=next;void refresh(true);};
 }
 if(state.rangeError){const warning=el(controls,'p',t('اختاري فترة صحيحة لا تزيد عن 366 يومًا وتنتهي قبل اليوم.','Choose a valid period of up to 366 days ending before today.'),'hint');warning.setAttribute('role','alert');}
 el(controls,'p',t('الفترة المطلوبة: ','Requested period: ')+rangeText(state.range),'hint');
 el(controls,'p',t('إذا تأخرت البيانات يظهر عدد الأيام المتاحة؛ لا نعتبر الأيام الناقصة صفرًا.','Delayed data is marked with available-day coverage; missing days are not treated as zero.'),'hint');
 const status=el(root,'p',state.busy?t('جاري فحص المصادر…','Checking sources…'):state.error?t('تعذر تحديث الإحصائيات.','Unable to refresh analytics.'):state.data?t('آخر فحص: ','Last checked: ')+new Date(state.data.checkedAt).toLocaleString(host.dir==='rtl'?'ar-KW':'en-GB',{timeZone:'Asia/Kuwait'}):t('لم يتم الفحص بعد','Not checked yet'),'hint');status.setAttribute('role','status');
 const d=state.data||{};const fmt=v=>Number.isSafeInteger(v)&&v>=0?v.toLocaleString(host.dir==='rtl'?'ar-KW':'en-GB'):'—';
 const info=(p,override)=>state.error?t('تعذر التحديث','Refresh unavailable'):state.busy?t('جاري الفحص','Checking'):override||t(...(labels[p?.status]||labels.unavailable));
 function provider(title,p,cls,items,description){const box=el(root,'section',undefined,'card pa-provider '+cls);el(box,'h3',title);el(box,'p',description||info(p),'hint');const grid=el(box,'div',undefined,'pa-grid');for(const [label,value] of items){const tile=el(grid,'div',undefined,'pa-tile');el(tile,'small',label);el(tile,'strong',fmt(value));}return box;}
 appleCard(d,t,info,provider,el);
 playCard(d,t,info,provider,el);
 const g=d.ga;const gaBox=provider('Google Analytics',g,'ga',[],['report_available','partial_report'].includes(g?.status)?(typeof g.range==='object'&&g.range?rangeText(g.range):t('آخر 28 يومًا بحسب توقيت المصدر','Last 28 days in source timezone'))+(g.timeZone?' · '+g.timeZone:''):info(g));
 for(const [platform,title] of [['ios','iPhone / iOS'],['android','Android']]){el(gaBox,'h3',title);const values=g?.[platform];if(!values)el(gaBox,'p',t('لا توجد بيانات متحققة لهذا المسار','No verified data for this stream'),'hint');
 const quality=g?.quality?.[platform];if(values&&quality&&quality!=='complete'){const q={sampled:['الأرقام تقديرية من عينة Google Analytics.','Estimated figures based on GA sampling.'],thresholded:['قد تخضع البيانات لحدود الخصوصية لدى Google.','Google privacy thresholds may limit the data.'],sampled_thresholded:['الأرقام تقديرية وقد تخضع لحدود الخصوصية.','Sampled estimates subject to privacy thresholds.']};el(gaBox,'p',t(...(q[quality]||['تغطية غير مكتملة.','Incomplete coverage.'])),'hint');}const grid=el(gaBox,'div',undefined,'pa-grid');for(const [label,k] of [[t('المستخدمون النشطون','Active users'),'activeUsers'],[t('المستخدمون الجدد','New users'),'newUsers'],[t('الجلسات','Sessions'),'sessions'],[t('جلسات التفاعل','Engaged sessions'),'engagedSessions'],[t('الأحداث','Events'),'eventCount']]){const tile=el(grid,'div',undefined,'pa-tile');el(tile,'small',label);el(tile,'strong',fmt(values?.[k]));}}
 if(admin()){
  const panel=el(gaBox,'div');panel.style.cssText='display:grid;gap:8px;min-width:0;margin-top:12px';
  el(panel,'h3',t('فحص تتبع Android','Android tracking check'));
  el(panel,'p',t('فحص للقراءة فقط لمسارات التطبيق وأحداث أول تشغيل والجلسات والتفاعل، دون تغيير الإعدادات.','Read-only check of app streams, first-open, session and engagement events. No configuration changes.'),'hint');
  const check=el(panel,'button',state.diagnosticBusy?t('جاري الفحص…','Checking…'):t('فحص تتبع Android','Check Android tracking'),'btn primary');check.type='button';check.disabled=!!state.busy||state.historyBusy||state.diagnosticBusy;check.onclick=()=>void diagnoseAndroid();
  const r=state.diagnostic;
  if(state.diagnosticError){const p=el(panel,'p',t('تعذر فحص التتبع؛ لم تتغير الإحصائيات.','Tracking check failed; analytics remain unchanged.'),'hint');p.setAttribute('role','status');}
  if(r&&sameRange(r.range,state.range)){
   const messages={report_available:['نتيجة الفحص للفترة المختارة','Check results for selected period'],catalog_unavailable:['تعذر الوصول إلى قائمة مسارات Google.','Google stream catalog unavailable.'],catalog_incomplete:['قائمة المسارات غير مكتملة.','Stream catalog is incomplete.'],catalog_unverified:['تعذر التحقق من قائمة المسارات.','Stream catalog could not be verified.'],no_matching_stream:['لم نجد مسار Android مطابقًا لحزمة التطبيق.','No Android stream matches the app package.'],events_limited:['بيانات الأحداث مقيدة أو تقديرية؛ لا نعتمدها.','Event data is restricted or sampled; counts are not verified.'],events_unavailable:['تعذر جلب أحداث التطبيق.','App events unavailable.'],events_unverified:['تعذر التحقق من الأحداث.','App events could not be verified.']};
   const p=el(panel,'p',t(...(messages[r.status]||['تعذر إكمال الفحص.','Check unavailable.']))+' · '+rangeText(r.range),'hint');p.setAttribute('role','status');
   const identities={matches:['المسار الحالي مطابق لحزمة التطبيق.','Configured stream matches the app package.'],wrong_app_or_type:['المسار الحالي يخص تطبيقًا أو نوعًا آخر.','Configured stream belongs to another app or type.'],not_found:['المسار الحالي غير موجود في القائمة.','Configured stream not found.']};
   if(identities[r.configuredStream])el(panel,'p',t(...identities[r.configuredStream]),'hint');
   if(r.status==='report_available'&&Array.isArray(r.streams))for(const v of r.streams){
    if(typeof v.id!=='string'||!/^[0-9]+$/.test(v.id))continue;
    const item=el(panel,'section',undefined,'pa-tile');el(item,'small',t('مسار','Stream')+' '+v.id);
    for(const [k,ar,en] of [['first_open','أول تشغيل','First opens'],['session_start','بداية الجلسة','Session starts'],['user_engagement','أحداث التفاعل','Engagement events']]){const line=el(item,'p',t(ar,en)+': '+fmt(v.events?.[k]),'hint');line.style.margin='4px 0';}
   }
   el(panel,'p',t('عدم ظهور حدث لا يعني صفرًا. لا تُجمع أعداد المستخدمين من مسارات متعددة.','A missing event is not zero. User counts are not summed across streams.'),'hint');
  }
 }
 el(root,'p',t('— تعني أن الرقم غير متاح أو غير متحقق، وليس صفرًا. أرقام الاستخدام تختلف عن تنزيلات المتاجر.','— means unavailable or unverified, not zero. Usage metrics are distinct from store downloads.'),'hint');
}
async function diagnoseAndroid(){
 if(!admin()||state.busy||state.historyBusy||state.diagnosticBusy||!goodRange(state.range))return;
 const range={...state.range},client=window.PAWAPP_AUTH.client;
 state.diagnosticBusy=true;state.diagnosticError=false;state.diagnostic=null;renderAll();
 try{const r=await client.functions.invoke('concierge-app-analytics-live',{body:{action:'diagnose_android_tracking',range}});
  if(!admin()||window.PAWAPP_AUTH.client!==client||!sameRange(range,state.range))return;
  if(r.error||r.data?.ok!==true||!sameRange(r.data?.diagnostic?.range,range))throw Error('diagnostic');
  state.diagnostic=r.data.diagnostic;
 }catch{if(admin()&&window.PAWAPP_AUTH.client===client&&sameRange(range,state.range))state.diagnosticError=true;}
 finally{state.diagnosticBusy=false;renderAll();}
}
async function requestHistory(t){
 if(!allowed()||!admin()||state.historyBusy||state.diagnosticBusy||state.busy)return;
 if(!window.confirm(t('طلب سجل تنزيلات PawApp التاريخي من Apple؟','Request the PawApp historical download report from Apple?')))return;
 state.historyBusy=true;state.historyMessage=['جاري طلب التقرير التاريخي…','Requesting historical report…'];renderAll();
 try{const r=await window.PAWAPP_AUTH.client.functions.invoke('concierge-app-analytics-live',{body:{action:'request_apple_history'}});
  if(r.error||r.data?.ok!==true)throw Error('request');
  const status=r.data.history?.status;
  const messages={snapshot_requested:['تم قبول طلب التقرير من Apple. البيانات تظهر عند تجهيزها من المصدر.','Apple accepted the request. Data will appear when available from the source.'],snapshot_exists:['يوجد طلب تاريخي مسبق. نتحقق من توفر ملفاته عند التحديث.','A historical request already exists. Refresh to check its files.'],snapshot_permission_required:['مفتاح Apple الحالي لا يملك صلاحية طلب التقرير.','The current Apple API key cannot request reports.'],snapshot_conflict:['Apple رفضت تكرار الطلب؛ حدّثي البيانات للتحقق من الطلب الموجود.','Apple rejected a duplicate request; refresh to check the existing request.']};
  state.historyMessage=messages[status]||['تعذر طلب التقرير التاريخي؛ لم تتغير بيانات الربط.','Historical report request unavailable; connection settings were not changed.'];
  if(['snapshot_requested','snapshot_exists','snapshot_conflict'].includes(status)&&state.data?.apple)state.data.apple.historyStatus='snapshot_pending_or_unavailable';
 }catch{state.historyMessage=['تعذر طلب التقرير التاريخي؛ تحققي من صلاحية الاتصال.','Unable to request the historical report; check connection access.'];}
 finally{state.historyBusy=false;renderAll();}
}
function renderAll(){for(const [host,t] of state.views){if(!host.isConnected)state.views.delete(host);else draw(host,t)}}
async function refresh(force=false){if(!allowed()||state.busy||state.historyBusy||state.diagnosticBusy||!goodRange(state.range)||(!force&&state.at&&Date.now()-state.at<300000))return;state.error=false;state.data=null;state.at=Date.now();state.busy=(async()=>{try{const r=await window.PAWAPP_AUTH.client.functions.invoke('concierge-app-analytics-live',{body:{range:{...state.range}}});if(r.error||r.data?.ok!==true||!Number.isFinite(Date.parse(r.data.checkedAt))||r.data.range?.from!==state.range.from||r.data.range?.to!==state.range.to)throw Error('report');state.data=r.data;}catch{state.error=true;}finally{state.busy=null;renderAll();}})();renderAll();return state.busy;}
window.PawAppAnalytics={mount(host,t){if(!allowed()||!host?.isConnected)return;state.views.set(host,t);renderAll();void refresh();}};
function visible(){return allowed()&&document.visibilityState==='visible'&&Array.from(state.views.keys()).some(host=>host.isConnected&&host.getClientRects().length>0);}
setInterval(()=>{if(visible())void refresh();},300000);
document.addEventListener('visibilitychange',()=>{if(visible())void refresh();});
})();