/* PawApp TEST: read-only app analytics. No credentials in the browser. */
(function(){
'use strict';
const state={data:null,busy:null,error:false,at:0,views:new Map()};
const allowed=()=>['admin','marketing_manager'].includes(window.PAWAPP_AUTH?.access?.role);
function el(parent,tag,value,cls){const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=String(value);parent.append(e);return e;}
const labels={counts_available:['التنزيلات متاحة','Downloads available'],segment_host_unverified:['بانتظار التحقق من عنوان تحميل التقرير','Report download host not verified'],segment_download_failed:['تعذر تحميل ملف التقرير','Report download failed'],report_validation_failed:['تعذر التحقق من ملف التقرير','Report validation failed'],no_complete_partition:['لا توجد بيانات مكتملة لليوم المطلوب','No complete daily partition'],incomplete_response:['استجابة غير مكتملة','Incomplete response'],ambiguous_report:['تقارير متعارضة','Ambiguous report'],configuration_required:['إعداد الربط غير مكتمل','Configuration required'],not_verified:['بانتظار التحقق من صلاحية Google Play','Google Play access not verified'],no_active_request:['لا يوجد طلب تقارير نشط','No active report request'],awaiting_report:['بانتظار تجهيز التقرير من Apple','Awaiting Apple report'],awaiting_daily_instance:['بانتظار أول ملف يومي','Awaiting first daily file'],provider_error:['تعذر قراءة التقرير من المنصة','Provider report error'],token_error:['تعذر المصادقة مع Google','Google authentication error'],report_available:['التقرير متاح','Report available'],unavailable:['تعذر جلب البيانات','Data unavailable']};
function appleCard(d,t,info,provider,el){
 const a=d.apple,validDate=typeof a?.reportDate==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(a.reportDate)&&Number.isFinite(Date.parse(a.reportDate))&&new Date(a.reportDate).toISOString().slice(0,10)===a.reportDate;
 const validCounts=a?.status==='counts_available'&&validDate&&[a.firstTimeDownloads,a.redownloads,a.totalDownloads].every(v=>Number.isSafeInteger(v)&&v>=0)&&a.firstTimeDownloads+a.redownloads===a.totalDownloads;
 const desc=validCounts?t('آخر يوم مكتمل: ','Latest complete day: ')+a.reportDate:a?.status==='counts_available'?t('تعذر التحقق من أعداد التقرير','Report counts could not be verified'):a?.status==='report_available'?t('ملف التقرير متاح؛ الأعداد لم تُقرأ بعد','Report file available; counts not extracted yet'):info(a);
 const box=provider('App Store',a,'',[[t('التنزيلات لأول مرة','First-time downloads'),validCounts?a.firstTimeDownloads:null],[t('إعادة التنزيل','Redownloads'),validCounts?a.redownloads:null],[t('إجمالي التنزيلات دون التحديثات','Total downloads excluding updates'),validCounts?a.totalDownloads:null],[t('زيارات صفحة المتجر','Product page views'),null]],desc);
 el(box,'p',t('أرقام التنزيلات تخص اليوم الموضح؛ زيارات المتجر تحتاج تقريرًا مستقلًا.','Downloads refer to the displayed day; store visits require a separate report.'),'hint');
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
 for(const [name,r] of [[t('فترة التثبيتات','Installs period'),inst],[t('فترة أداء المتجر','Store performance period'),store]])if(r)el(box,'p',name+': '+(range(r)||info(r)),'hint');
}
function draw(host,t){
 if(!host.isConnected)return;
 host.replaceChildren();host.dir=window.PawI18n?.language==='en'?'ltr':'rtl';
 const css=el(host,'style');css.textContent='.paw-app-metrics{color:var(--text,#10233d);display:grid;gap:12px}.paw-app-metrics .pa-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.paw-app-metrics h2,.paw-app-metrics h3{margin:0}.paw-app-metrics .pa-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;margin-top:10px}.paw-app-metrics .pa-tile{background:var(--bg,#f4f7fb);border:1px solid var(--line,#e3e9f0);border-radius:12px;padding:12px;min-width:0;overflow-wrap:anywhere}.paw-app-metrics .pa-tile strong{display:block;color:var(--blue,#0c3b78);font-size:23px;margin-top:5px;font-variant-numeric:tabular-nums}.paw-app-metrics .pa-tile small{display:block;color:var(--muted,#6f8094)}.paw-app-metrics .pa-provider{border-inline-start:4px solid var(--blue,#0c3b78)}.paw-app-metrics .pa-provider.android{border-inline-start-color:var(--green,#16834f)}.paw-app-metrics .pa-provider.ga{border-inline-start-color:var(--yellow,#ffd400)}';
 const root=el(host,'section',undefined,'paw-app-metrics');const header=el(root,'div',undefined,'pa-head');el(header,'h2',t('إحصائيات التطبيق','App analytics'));const btn=el(header,'button',t('تحديث الإحصائيات','Refresh analytics'),'btn yellow');btn.type='button';btn.disabled=!!state.busy;btn.onclick=()=>void refresh(true);
 const status=el(root,'p',state.busy?t('جاري فحص المصادر…','Checking sources…'):state.error?t('تعذر تحديث الإحصائيات.','Unable to refresh analytics.'):state.data?t('آخر فحص: ','Last checked: ')+new Date(state.data.checkedAt).toLocaleString(host.dir==='rtl'?'ar-KW':'en-GB',{timeZone:'Asia/Kuwait'}):t('لم يتم الفحص بعد','Not checked yet'),'hint');status.setAttribute('role','status');
 const d=state.data||{};const fmt=v=>Number.isSafeInteger(v)&&v>=0?v.toLocaleString(host.dir==='rtl'?'ar-KW':'en-GB'):'—';
 const info=(p,override)=>state.error?t('تعذر التحديث','Refresh unavailable'):state.busy?t('جاري الفحص','Checking'):override||t(...(labels[p?.status]||labels.unavailable));
 function provider(title,p,cls,items,description){const box=el(root,'section',undefined,'card pa-provider '+cls);el(box,'h3',title);el(box,'p',description||info(p),'hint');const grid=el(box,'div',undefined,'pa-grid');for(const [label,value] of items){const tile=el(grid,'div',undefined,'pa-tile');el(tile,'small',label);el(tile,'strong',fmt(value));}return box;}
 appleCard(d,t,info,provider,el);
 playCard(d,t,info,provider,el);
 const g=d.ga;const gaBox=provider('Google Analytics',g,'ga',[],g?.status==='report_available'?t('آخر 28 يومًا مكتملًا بحسب توقيت المصدر','Last 28 complete days in source timezone')+(g.timeZone?' · '+g.timeZone:''):info(g));
 for(const [platform,title] of [['ios','iPhone / iOS'],['android','Android']]){el(gaBox,'h3',title);const values=g?.[platform];if(!values)el(gaBox,'p',t('لا توجد بيانات متحققة لهذا المسار','No verified data for this stream'),'hint');const grid=el(gaBox,'div',undefined,'pa-grid');for(const [label,k] of [[t('المستخدمون النشطون','Active users'),'activeUsers'],[t('المستخدمون الجدد','New users'),'newUsers'],[t('الجلسات','Sessions'),'sessions'],[t('جلسات التفاعل','Engaged sessions'),'engagedSessions'],[t('الأحداث','Events'),'eventCount']]){const tile=el(grid,'div',undefined,'pa-tile');el(tile,'small',label);el(tile,'strong',fmt(values?.[k]));}}
 el(root,'p',t('— تعني أن الرقم غير متاح أو غير متحقق، وليس صفرًا. أرقام الاستخدام تختلف عن تنزيلات المتاجر.','— means unavailable or unverified, not zero. Usage metrics are distinct from store downloads.'),'hint');
}
function renderAll(){for(const [host,t] of state.views){if(!host.isConnected)state.views.delete(host);else draw(host,t)}}
async function refresh(force=false){if(!allowed()||state.busy||(!force&&state.at&&Date.now()-state.at<300000))return;state.error=false;state.data=null;state.at=Date.now();state.busy=(async()=>{try{const r=await window.PAWAPP_AUTH.client.functions.invoke('concierge-app-analytics-test',{body:{}});if(r.error||r.data?.ok!==true||!Number.isFinite(Date.parse(r.data.checkedAt)))throw Error('report');state.data=r.data;}catch{state.error=true;}finally{state.busy=null;renderAll();}})();renderAll();return state.busy;}
window.PawAppAnalytics={mount(host,t){if(!allowed()||!host?.isConnected)return;state.views.set(host,t);renderAll();void refresh();}};
function visible(){return allowed()&&document.visibilityState==='visible'&&Array.from(state.views.keys()).some(host=>host.isConnected&&host.getClientRects().length>0);}
setInterval(()=>{if(visible())void refresh();},300000);
document.addEventListener('visibilitychange',()=>{if(visible())void refresh();});
})();