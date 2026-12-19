(() => {
  'use strict';

  const platforms = [
    ['instagram', 'إنستغرام', 'Instagram', '#EA6857'],
    ['facebook', 'فيسبوك', 'Facebook', '#3478DB'],
    ['metaAds', 'إعلانات Meta', 'Meta Ads', '#19386C'],
    ['whatsapp', 'واتساب', 'WhatsApp', '#2AA76A'],
    ['snapchat', 'سناب شات', 'Snapchat', '#EAC526'],
    ['tiktok', 'تيك توك', 'TikTok', '#7963A6', 'قيد المراجعة', 'In review', 'ناطرين رد تيك توك على طلب التطبيق.', 'Waiting for TikTok to review the application.'],
    ['youtube', 'يوتيوب', 'YouTube', '#E53935', 'بانتظار التفويض', 'Authorization pending', 'بيانات القناة وصلت. باقي تفويض قراءة إحصائيات يوتيوب على LIVE.', 'Channel details received. YouTube Analytics authorization is pending on LIVE.'],
    ['googleAds', 'إعلانات Google', 'Google Ads', '#428F80', 'بانتظار إعداد الربط', 'Setup pending', 'رقم حساب الإعلانات وصل. باقي إعداد تفويض Google Ads وواجهة API على LIVE.', 'Customer ID received. Google Ads API access and authorization setup are pending on LIVE.'],
  ];

  let results;
  let fetching = false;
  let failed = false;
  let lastCheckAt = null, tiktokState = null, checkTimerStarted = false;
  let tiktokProbe=null,tiktokProbeBusy=false,tiktokStartBusy=false,tiktokStartMessage=null;
  const googleStates=Object.create(null), googleBusy=new Set(), googleMessages=Object.create(null);
  let snapState=null,snapBusy=false,snapMessage=null;
  const lastSuccess = new Map();
  const AUTO_CHECK_MS = 15 * 60 * 1000;
  const tiktokMissingLabels={
    activation_disabled:['تفعيل الربط (PAWAPP_LIVE_TIKTOK_ENABLED = true)','Enable authorization (PAWAPP_LIVE_TIKTOK_ENABLED = true)'],
    region_unconfirmed:['السماح بالمنطقة (PAWAPP_LIVE_TIKTOK_REGION_APPROVED = true)','Region approval (PAWAPP_LIVE_TIKTOK_REGION_APPROVED = true)'],
    activation_admin:['معرّف الأدمن المخوّل','Authorized admin ID'],
    advertiser_id:['معرّف حساب الإعلانات','Advertiser account ID'],
    report_date:['تاريخ التقرير','Report date'],
    report_currency:['عملة الحساب','Account currency'],
    app_secret:['مفتاح تطبيق TikTok','TikTok app secret'],
    worker_secret:['مفتاح الحماية الداخلي','Internal worker secret'],
    server_auth:['حماية السيرفر','Server authentication']
  };
  function connectionState(key,p,fetching,failed,checked){
  if(fetching)return 'checking';
  if(key==='youtube'||key==='googleAds'){
    if(p?.status==='connected')return 'connected';
    if(p?.status==='authorized')return 'authorized_unverified';
    if(p?.status==='pending_authorization'||p?.status==='ready')return 'pending_authorization';
    if(p?.status==='configuration_required')return 'credentials_required';
    if(p?.status==='unavailable')return 'unavailable';
    return 'pending_setup';
  }
  if(key==='tiktok'){
    if(p?.status==='connected')return 'connected';
    if(p?.status==='authorization_required')return 'pending_authorization';
    if(p?.status==='authorized')return 'authorized_unverified';
    if(p?.status==='ready')return 'pending_authorization';
    if(p?.status==='credentials_required'||p?.status==='configuration_required')return 'credentials_required';
    return checked?'unavailable':'not_checked';
  }
  if(failed)return 'unavailable';
  if(p?.status==='connected')return 'connected';
  if(key==='whatsapp'&&p?.status==='available')return p.received>0&&p.lastEventAt?'webhook_received':'metrics_available';
  if(key==='snapchat'&&['refresh_disabled','refreshing','refresh_failed','refresh_rejected'].includes(p?.status))return p.status;
  if(p?.status==='authorization_expired')return p?.diagnostic?.apiSubcode===463?'expired':'authorization_invalid';
  if(p?.status==='credentials_required')return 'credentials_required';
  if(p?.status==='authorization_required')return 'pending_authorization';
  if(p?.status==='unavailable'&&p?.phase==='refresh')return 'refresh_failed';
  if(p?.status==='unavailable'||checked)return 'unavailable';
  return 'not_checked';
}
  // Recorded-source comparison only: never infer a paid conversion or profit.
  function alignedReturnRows(reports, inputs) {
    const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v?v:null;
    const sources={metaAds:['instagram','facebook'],snapchat:['snapchat'],tiktok:['tiktok'],googleAds:['google']};
    return reports.map(({key,report,summary:s})=>{
      const complete=report?.status==='connected'&&s&&!report.hasMore&&!s.hasMore&&report.currencyVerified!==false&&s.currencyVerified!==false;
      const currency=complete&&typeof s.currency==='string'&&/^[A-Z]{3}$/.test(s.currency)?s.currency:null;
      const spend=currency&&Number.isFinite(s.spend)&&s.spend>=0?s.spend:null;
      const from=date(s?.from??report?.from),to=date(s?.to??report?.to);
      const matched=!!(complete&&from&&to&&from<=to&&(!s?.from||!report?.from||s.from===report.from)&&(!s?.to||!report?.to||s.to===report.to));
      const crm=matched&&sources[key]&&inputs&&typeof inputs.summarize==='function'&&Array.isArray(inputs.cases)&&Array.isArray(inputs.lines)&&typeof inputs.normalize==='function'
        ?inputs.summarize(inputs.cases,inputs.lines,inputs.normalize,{from,to,sources:sources[key]}):null;
      const installs=spend!==null&&matched&&s?.appInstallTrackingVerified===true&&Number.isSafeInteger(s.appInstalls)&&s.appInstalls>=0?s.appInstalls:null;
      return {key,from:matched?from:null,to:matched?to:null,currency,spend,crm,installs,cpi:installs>0?spend/installs:null,verifiedCAC:null,verifiedROAS:null};
    });
  }
  const needsAttention = state => ['expired','authorization_invalid','credentials_required','pending_authorization','refresh_failed','refresh_disabled','refresh_rejected','unavailable'].includes(state);
  if (typeof module === 'object' && module.exports && typeof window === 'undefined') {
    module.exports = { connectionState, needsAttention, alignedReturnRows };
    return;
  }
  let adPeriod = 'maximum';
  let chartMetric = 'spend';
  let chartCurrency = '';
  const expanded = new Set();
  let crmInputs=null, crmFrom='', crmTo='';

  function add(parent, tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    parent.append(element);
    return element;
  }

  function efficiency(spend, impressions, interactions) {
    const valid = n => Number.isFinite(n) && n >= 0;
    return {
      cpm: valid(spend) && valid(impressions) && impressions > 0 ? spend * 1000 / impressions : null,
      cpc: valid(spend) && valid(interactions) && interactions > 0 ? spend / interactions : null,
      rate: valid(interactions) && valid(impressions) && impressions > 0 ? interactions * 100 / impressions : null,
    };
  }


  function valid(value) {
    return Number.isFinite(value) && value >= 0;
  }

  function placementName(value) {
    const raw=String(value||'').toLowerCase();
    if(raw==='instagram') return 'instagram';
    if(raw==='facebook') return 'facebook';
    if(raw==='messenger') return 'messenger';
    if(raw==='audience_network') return 'audience_network';
    return 'meta_other';
  }

  function chartRows(data, period, metric) {
    const rows=[];
    const snap=data?.snapchat;
    if(snap?.status==='connected' && snap.period===period && !snap.hasMore && valid(snap[metric])) {
      rows.push({key:'snapchat',value:snap[metric],currency:snap.currency});
    }
    const tt=data?.tiktok;
    if(tt?.status==='connected'&&tt.period===period&&valid(tt[metric]))rows.push({key:'tiktok',value:tt[metric],currency:tt.currency});
    const google=data?.googleAds;
    if(google?.status==='connected'&&google.period===period&&valid(google[metric]))rows.push({key:'googleAds',value:google[metric],currency:google.currency});
    const meta=data?.metaAds;
    if(meta?.status==='connected' && meta.period===period) {
      const summary=meta.summary;
      const placements=Array.isArray(meta.placements)?meta.placements:[];
      const complete=placements.length>0 && placements.every(p=>valid(p[metric]) && (metric!=='spend'||typeof p.currency==='string'&&p.currency));
      const amount=complete?placements.reduce((sum,p)=>sum+p[metric],0):null;
      const currencyOk=metric!=='spend'||placements.every(p=>p.currency===summary?.currency);
      // Use individual publishers only when they reconcile with the account total.
      // Otherwise use the Meta total, never both.
      const reconciles=complete && currencyOk && valid(summary?.[metric]) &&
        Math.abs(amount-summary[metric]) <= (metric==='spend'?0.02:0);
      if(reconciles) {
        const grouped=new Map();
        for(const p of placements) {
          const key=placementName(p.platform);
          const entry=grouped.get(key)||{key,value:0,currency:p.currency};
          entry.value+=p[metric];grouped.set(key,entry);
        }
        rows.push(...grouped.values());
      } else if(valid(summary?.[metric])) {
        rows.push({key:'metaAds',value:summary[metric],currency:summary.currency});
      }
    }
    return rows.filter(r=>metric!=='spend'||typeof r.currency==='string'&&r.currency);
  }

  function render(root) {
    const english=window.PawI18n?.language==='en';
    const t=(ar,en)=>english?en:ar;
    const locale=english?'en-KW':'ar-KW';
    const nf=new Intl.NumberFormat(locale);
    const compact=new Intl.NumberFormat(locale,{notation:'compact',maximumFractionDigits:1});
    const mf=new Intl.NumberFormat(locale,{minimumFractionDigits:2,maximumFractionDigits:3});
    const tf=new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kuwait'});
    const number=n=>valid(n)?nf.format(n):'—';
    const kwd=new Intl.NumberFormat(locale,{minimumFractionDigits:3,maximumFractionDigits:3});
    const cash=(n,c)=>valid(n)&&c?(c==='KWD'?kwd:mf).format(n)+' '+c:'—';
    const percent=n=>valid(n)?mf.format(n)+'%':'—';
    const timestamp=value=>{const d=new Date(value);return value&&Number.isFinite(d.getTime())?tf.format(d):'—';};
    const palette=Object.fromEntries(platforms.map(([key,ar,en,color])=>[key,{name:t(ar,en),color}]));
    Object.assign(palette,{messenger:{name:'Messenger',color:'#687EEA'},audience_network:{name:'Audience Network',color:'#8495B5'},meta_other:{name:t('مواضع Meta أخرى','Other Meta placements'),color:'#63748C'}});
    const name=key=>palette[key]?.name||key;
    const color=key=>palette[key]?.color||'#AAB5C5';
    const data=fetching?null:results;
    const isLive=key=>data?.[key]?.status==='connected';
    const ads=key=>isLive(key)&&data[key].period===adPeriod?data[key]:null;
    const snap=ads('snapchat'),meta=ads('metaAds'),tiktokReport=ads('tiktok'),googleReport=ads('googleAds');
    const metaSummary=meta?.summary;
    const snapSummary=snap&&!snap.hasMore?snap:null;

    function disclosure(parent,key,title,cls='pm-disclosure') {
      const node=add(parent,'details','',cls);
      node.open=expanded.has(key);
      add(node,'summary',title);
      node.addEventListener('toggle',()=>{if(node.open)expanded.add(key);else expanded.delete(key);});
      return node;
    }
    function card(parent,title,desc) {
      const box=add(parent,'section','','card pm-card');
      add(box,'h3',title);
      if(desc)add(box,'p',desc,'hint');
      return box;
    }
    function metric(parent,label,value,detail) {
      const tile=add(parent,'div','','pm-metric');
      add(tile,'small',label,'hint');
      add(tile,'strong',value);
      if(detail)add(tile,'small',detail,'hint');
      return tile;
    }
    function dataTable(parent,headers,rows) {
      if(!rows.length)return;
      const table=add(add(parent,'div','','pm-table pm-responsive-table'),'table');
      const hr=add(add(table,'thead'),'tr');
      for(const label of headers)add(hr,'th',label).scope='col';
      const body=add(table,'tbody');
      for(const values of rows) {
        const row=add(body,'tr');
        values.forEach((value,index)=>{const td=add(row,'td',String(value??'—'));td.dataset.label=headers[index];});
      }
    }
    const health = key => connectionState(key,key==='tiktok'?tiktokState:['youtube','googleAds'].includes(key)?googleStates[key]:data?.[key],fetching,failed,!!lastCheckAt);
    const healthLabels = {
      checking:['جاري الفحص…','Checking…'],
      connected:['متصل · بيانات فعلية','Connected · verified data'],
      webhook_received:['تم استقبال الرسائل','Messages received'],
      metrics_available:['العدادات متاحة · الاستقبال غير مؤكد','Metrics available · receipt unverified'],
      expired:['انتهت صلاحية المفتاح','Access token expired'],
      authorization_invalid:['التفويض غير صالح · يحتاج مراجعة','Authorization invalid · review required'],
      credentials_required:['إعدادات التفويض مطلوبة','Credentials required'],
      pending_authorization:['التفويض غير مكتمل','Authorization pending'],
      authorized_unverified:['التفويض محفوظ · البيانات غير مؤكدة','Authorization saved · data unverified'],
      pending_setup:['بانتظار إعداد الربط','Setup pending'],
      refresh_failed:['تعذر تجديد الاتصال · التفويض محفوظ','Refresh failed · authorization saved'],
      refresh_disabled:['التفويض محفوظ · التجديد غير مفعّل','Authorization saved · refresh disabled'],
      refreshing:['جاري تجديد الاتصال تلقائيًا','Automatically renewing connection'],
      refresh_rejected:['رفض مزود الخدمة تجديد التفويض','Provider rejected authorization renewal'],
      unavailable:['تعذر التحقق من الاتصال','Connection could not be verified'],
      not_checked:['لم يُفحص بعد','Not checked yet'],
    };
    function sourceStatus(key) {
      const label=healthLabels[health(key)]||healthLabels.not_checked;
      return t(label[0],label[1]);
    }
    const issueKeys=platforms.map(([key])=>key).filter(key=>needsAttention(health(key)));

    root.replaceChildren();
    const top=add(root,'div','','section');
    add(top,'h3',t('ملخص السوشال ميديا','Social media overview'));
    const refresh=add(top,'button',fetching?t('جاري التحديث…','Refreshing…'):t('تحديث الإحصائيات','Refresh insights'),'btn soft');
    refresh.type='button';refresh.disabled=fetching;refresh.addEventListener('click',refreshMetrics);
    if(failed){const error=add(root,'p',t('تعذّر تحديث الإحصائيات. لا نعرض بيانات قديمة على أنها حديثة.','Refresh failed. Old data is not shown as live.'),'hint');error.setAttribute('role','status');}
    if(!fetching&&lastCheckAt){
      const line=add(top,'p',t('آخر فحص: ','Last check: ')+timestamp(lastCheckAt)+(issueKeys.length?' · '+number(issueKeys.length)+' '+t('اتصالات تحتاج مراجعة','connections need attention'):' · '+t('لا توجد أخطاء اتصال ظاهرة','No reported connection errors')),'hint');
      line.setAttribute('role','status');
      if(issueKeys.length){
        const see=add(top,'button',t('عرض حالة الربط','View connection status'),'btn soft');
        see.type='button';see.onclick=()=>{const target=root.querySelector('[data-paw-connection-status]');if(target){target.open=true;expanded.add('connection-status');target.scrollIntoView({block:'nearest'});}};
      }
    }
    const filters=add(root,'div','','pm-filters');
    const label=add(filters,'label',t('فترة الإعلانات','Ad reporting period'));
    const select=add(label,'select');
    for(const [value,title] of [['maximum',t('السجل المتاح','Available history')],['last_30d',t('آخر ٣٠ يوم','Last 30 days')],['last_90d',t('آخر ٩٠ يوم','Last 90 days')]])add(select,'option',title).value=value;
    select.value=adPeriod;select.disabled=fetching;
    select.addEventListener('change',()=>{adPeriod=select.value;chartCurrency='';void refreshMetrics();});

    const spendRows=chartRows(data,adPeriod,'spend'), impressionRows=chartRows(data,adPeriod,'impressions');
    const byCurrency=new Map();
    for(const r of spendRows)byCurrency.set(r.currency,(byCurrency.get(r.currency)||0)+r.value);
    const impressions=impressionRows.length?impressionRows.reduce((sum,r)=>sum+r.value,0):null;
    const kpis=add(root,'div','','pm-metrics');
    metric(kpis,t('الإنفاق الإعلاني المتاح','Available ad spend'),byCurrency.size?[...byCurrency].map(([c,v])=>cash(v,c)).join(' / '):'—');
    metric(kpis,t('مرات الظهور المتاحة','Available impressions'),number(impressions));
    metric(kpis,t('نقرات Meta','Meta clicks'),number(metaSummary?.clicks));
    metric(kpis,t('السحب للأعلى · سناب','Snapchat swipes'),number(snapSummary?.swipes));
    add(root,'p',t('الملخص يشمل فقط التقارير المتاحة والمؤكدة للفترة المختارة. لا يدمج النقرات والسحب أو العملات المختلفة.','Summary includes verified available reports only. Clicks, swipes and different currencies are not combined.'),'hint');

    const chartCard=card(root,t('أداء الإعلانات حسب المنصة','Ad performance by platform'));
    const controls=add(chartCard,'div','','pm-chart-control');
    for(const [value,title] of [['spend',t('الإنفاق','Spend')],['impressions',t('الظهور','Impressions')]]) {
      const button=add(controls,'button',title,'btn '+(chartMetric===value?'primary':'soft'));
      button.type='button';button.setAttribute('aria-pressed',String(chartMetric===value));
      button.addEventListener('click',()=>{chartMetric=value;render(root);});
    }
    if(chartMetric==='spend'&&byCurrency.size>1) {
      const cLabel=add(chartCard,'label',t('عملة الرسم','Chart currency'));
      const cSelect=add(cLabel,'select');
      for(const c of byCurrency.keys())add(cSelect,'option',c).value=c;
      if(!byCurrency.has(chartCurrency))chartCurrency=byCurrency.keys().next().value;
      cSelect.value=chartCurrency;cSelect.addEventListener('change',()=>{chartCurrency=cSelect.value;render(root);});
    } else if(byCurrency.size===1)chartCurrency=byCurrency.keys().next().value;
    const rows=(chartMetric==='spend'?spendRows.filter(r=>r.currency===chartCurrency):impressionRows).sort((a,b)=>b.value-a.value);
    const total=rows.reduce((sum,r)=>sum+r.value,0);
    const chart=add(chartCard,'div','','pm-chart');
    const donut=add(chart,'div','','pm-donut');
    let pos=0;
    donut.style.background=total>0?'conic-gradient('+rows.filter(r=>r.value>0).map(r=>{const start=pos;pos+=100*r.value/total;return color(r.key)+' '+start+'% '+pos+'%';}).join(',')+')':'#e3e9f0';
    const center=add(donut,'div','','pm-donut-center');
    add(center,'strong',rows.length?(chartMetric==='spend'?compact.format(total)+' '+chartCurrency:compact.format(total)):'—');
    add(center,'small',chartMetric==='spend'?t('الإنفاق المتاح','Available spend'):t('الظهور المتاح','Available impressions'),'hint');
    donut.setAttribute('role','img');
    donut.setAttribute('aria-label',t('توزيع البيانات المؤكدة فقط','Distribution of verified data only')+' '+rows.map(r=>name(r.key)+': '+number(r.value)).join(', '));
    const legend=add(chart,'div','','pm-legend');
    const allKeys=['snapchat','instagram','facebook','tiktok','whatsapp','youtube','googleAds'];
    for(const key of rows.map(r=>r.key))if(!allKeys.includes(key))allKeys.push(key);
    for(const key of allKeys) {
      const item=rows.find(r=>r.key===key);
      const line=add(legend,'div','','pm-legend-line');
      const dot=add(line,'i','','pm-dot');dot.style.background=color(key);dot.setAttribute('aria-hidden','true');
      add(line,'span',name(key));
      let value;
      if(item)value=(chartMetric==='spend'?cash(item.value,item.currency):number(item.value))+(total>0?' · '+nf.format(Math.round(item.value/total*1000)/10)+'%':'');
      else if(key==='whatsapp')value=t('ليس تقرير إعلانات','Not an ads report');
      else if((key==='instagram'||key==='facebook')&&rows.some(r=>r.key==='metaAds'))value=t('ضمن Meta','Included in Meta');
      else if(chartMetric==='spend'&&spendRows.some(r=>r.key===key))value=t('عملة أخرى','Other currency');
      else value=t('لا بيانات مؤكدة','No verified data');
      add(line,'strong',value,'pm-chart-value');
    }
    if(!rows.length)add(chartCard,'p',t('لا توجد بيانات مؤكدة لهذا المؤشر والفترة.','No verified data for this metric and period.'),'hint');
    else add(chartCard,'p',t('الدائرة توزع البيانات المتاحة فقط، ولا تفترض أن المنصات غير المتصلة تساوي صفرًا. وقد تختلف بداية السجل التاريخي بين الحسابات.','The chart shows available data only; unavailable platforms are not treated as zero. Historical coverage may differ across accounts.'),'hint');

    const compare=disclosure(root,'account-comparison',t('إجماليات الحسابات وتفاصيل تكلفة الإعلان','Account totals & advertising cost details'));
    const comparison=add(compare,'div','','pm-compact-list');
    for(const key of ['snapchat','metaAds','tiktok','googleAds']) {
      const report=({snapchat:snap,metaAds:meta,tiktok:tiktokReport,googleAds:googleReport})[key];
      const summary=({snapchat:snapSummary,metaAds:metaSummary,tiktok:tiktokReport,googleAds:googleReport})[key];
      const node=disclosure(comparison,'compare-'+key,name(key),'pm-platform');
      node.style.setProperty('--pm-color',color(key));
      const headline=node.querySelector('summary');
      add(headline,'small',summary?cash(summary.spend,summary.currency)+' · '+number(summary.impressions)+' '+t('ظهور','impressions'):sourceStatus(key),'hint');
      if(!summary) {
        add(node,'p',report?.hasMore?t('التقرير جزئي؛ الإجمالي غير مؤكد.','Partial report; total not verified.'):t('لا توجد نتائج إجمالية مؤكدة.','No verified account totals.'),'hint');
        continue;
      }
      const action=key==='snapchat'?summary.swipes:summary.clicks;
      const e=efficiency(summary.spend,summary.impressions,action);
      const rows=[
        [t('الإنفاق','Spend'),cash(summary.spend,summary.currency)],
        [t('مرات الظهور','Impressions'),number(summary.impressions)],
        [key==='snapchat'?t('السحب للأعلى','Swipes'):t('النقرات','Clicks'),number(action)],
        [t('تكلفة ألف ظهور (CPM)','CPM'),cash(e.cpm,summary.currency)],
        [key==='snapchat'?t('تكلفة السحب','Cost per swipe'):t('تكلفة النقرة (CPC)','CPC'),cash(e.cpc,summary.currency)],
        [key==='snapchat'?t('نسبة السحب','Swipe rate'):t('نسبة النقر (CTR)','CTR'),percent(e.rate)],
      ];
      if(key==='snapchat'||key==='tiktok')rows.push([t('مشاهدات الفيديو','Video views'),number(summary.videoViews)]);
      if(key==='googleAds')rows.push([t('تحويلات المنصة','Provider conversions'),number(summary.providerConversions)]);
      for(const [label,value] of rows)add(node,'small',label+' · '+value);
      if(summary.from&&summary.to)add(node,'small',String(summary.from).slice(0,10)+' – '+String(summary.to).slice(0,10),'hint').dir='ltr';
    }
    if(meta&&Array.isArray(meta.placements)&&meta.placements.length){
      const detail=disclosure(compare,'placements',t('تفاصيل Instagram وFacebook وبقية مواضع Meta','Instagram, Facebook and other Meta placement details'));
      dataTable(detail,[t('المنصة','Platform'),t('الإنفاق','Spend'),t('الظهور','Impressions'),t('النقرات','Clicks'),'CPM','CPC','CTR'],
        meta.placements.map(p=>{const e=efficiency(p.spend,p.impressions,p.clicks);return [name(placementName(p.platform)),cash(p.spend,p.currency),number(p.impressions),number(p.clicks),cash(e.cpm,p.currency),cash(e.cpc,p.currency),percent(e.rate)];}));
      add(detail,'p',t('هذا توزيع داخل Meta وليس إنفاقًا إضافيًا.','This is a breakdown of Meta spend, not additional spend.'),'hint');
    }
    add(compare,'p',t('تكلفة الظهور والنقر ليست ربحًا. لا نحسب عائد الحملة قبل ربط الحجوزات بالإعلان.','Impression and click costs are not profit. Ad returns require verified booking attribution.'),'hint');

    const returns=card(root,t('الإنفاق ونتائج الكونسيرج لنفس الفترة','Spend & Concierge outcomes for matching dates'),t('مقارنة حسب مصدر الطلب وتاريخ الخدمة؛ ليست إسناداً إعلانياً أو صافي ربح.','Recorded source and service dates; not paid attribution or net profit.'));
    returns.setAttribute('data-paw-return','');
    const kwdRecorded=v=>typeof v==='bigint'&&window.PawFinanceCore?.format?window.PawFinanceCore.format(v)+' KWD':'—';
    const returnRows=alignedReturnRows([{key:'metaAds',report:meta,summary:metaSummary},{key:'snapchat',report:snap,summary:snapSummary},{key:'tiktok',report:tiktokReport,summary:tiktokReport},{key:'googleAds',report:googleReport,summary:googleReport}],crmInputs);
    for(const r of returnRows){
      const box=add(returns,'section','','pm-platform');box.style.cssText='margin:8px 0;min-width:0;--pm-color:'+color(r.key);box.setAttribute('data-return-platform',r.key);
      add(box,'b',name(r.key));
      add(box,'p',r.from&&r.to?r.from+' – '+r.to:t('تواريخ التقرير غير مؤكدة؛ اختاري آخر 30 أو 90 يوماً.','Report dates unverified; try Last 30 or 90 days.'),'hint');
      const grid=add(box,'div','','pm-platform-kpis');
      metric(grid,t('إنفاق الإعلان (عملة المصدر)','Ad spend (source currency)'),cash(r.spend,r.currency));
      metric(grid,t('عملاء أكملوا الخدمة ودفعوا بالكامل','Completed, fully paid customers'),number(r.crm?.paidPhones),t('أرقام مختلفة؛ ليسوا بالضرورة عملاء جدد','Distinct phones; not necessarily new customers'));
      metric(grid,t('عمليات مكتملة ومدفوعة','Completed & fully paid cases'),number(r.crm?.paidCases));
      metric(grid,t('مدفوعات العملاء المسجلة','Recorded customer payments'),kwdRecorded(r.crm?.clientPaid),t('حسب تاريخ الخدمة؛ تشمل الدفعات الجزئية','By service date; includes partial payments'));
      metric(grid,t('عمولات PawApp المحصلة المسجلة','Recorded collected PawApp fees'),kwdRecorded(r.crm?.collected));
      metric(grid,t('تنزيلات منسوبة حسب المنصة','Provider-attributed installs'),number(r.installs));
      metric(grid,t('تكلفة التنزيل حسب المنصة','Provider cost per install'),cash(r.cpi,r.currency));
      if(r.crm?.paymentReviewCases>0||r.crm?.paidCasesWithoutPhone>0)add(box,'p',t('مدفوعات تحتاج مراجعة: ','Payments requiring review: ')+number(r.crm.paymentReviewCases)+' · '+t('حالات مدفوعة بلا هاتف صالح: ','Paid cases without valid phone: ')+number(r.crm.paidCasesWithoutPhone),'hint');
      if(r.key==='metaAds')add(box,'p',t('مصادر الكونسيرج Instagram وFacebook فقط؛ الإنفاق لحساب Meta ككل.','Concierge sources are Instagram and Facebook only; spend covers the Meta account.'),'hint');
      if(r.key==='googleAds')add(box,'p',t('مصدر Google قد يشمل مصادر عضوية.','Recorded Google sources may include organic traffic.'),'hint');
    }
    add(returns,'p',t('لا تُجمع العملات أو أعداد العملاء الفريدة بين المنصات. تكلفة اكتساب العميل (CAC) والعائد الإعلاني (ROAS) غير متاحين حتى يثبت ربط الحملة بالعميل الجديد أو البيع.','Do not add currencies or unique customers across platforms. CAC and ROAS require verified campaign attribution to new customers or sales.'),'hint');
    add(returns,'p',t('إيرادات Pet ID واشتراكات التطبيق ليست ضمن هذا التقرير وتحتاج ربطاً مستقلاً.','Pet ID and app subscription revenue are excluded and require separate attribution.'),'hint');

    const acquisition=card(root,t('العملاء والتحويلات حسب المنصة','Customers & conversions by platform'),t('مصدر العملاء من سجلات الكونسيرج، وبيانات الإعلان من المنصة. الفترتان مستقلتان؛ لا تُعتبر الحالات المسجلة تحويلات إعلانية مثبتة.','Customer source is from Concierge records; ad metrics are from the provider. Date filters are independent; recorded cases are not verified ad conversions.'));
    const dateFields=add(acquisition,'div','','pm-acquisition-dates');
    for(const [label,value,update] of [[t('من تاريخ الخدمة','Service date from'),crmFrom,v=>{crmFrom=v;}],[t('إلى تاريخ الخدمة','Service date through'),crmTo,v=>{crmTo=v;}]]) {
      const field=add(dateFields,'label',label,'hint'), input=add(field,'input');input.type='date';input.value=value;
      input.addEventListener('change',()=>{update(input.value);render(root);});
    }
    const resetDates=add(acquisition,'button',t('كل فترات العملاء','All customer dates'),'btn soft');resetDates.type='button';
    resetDates.addEventListener('click',()=>{crmFrom='';crmTo='';render(root);});
    const crmReady=crmInputs&&typeof crmInputs.summarize==='function'&&typeof crmInputs.normalize==='function'&&Array.isArray(crmInputs.cases)&&Array.isArray(crmInputs.lines)&&!(crmFrom&&crmTo&&crmFrom>crmTo);
    const crmStats=crmReady?crmInputs.summarize(crmInputs.cases,crmInputs.lines,crmInputs.normalize,{from:crmFrom,to:crmTo}):null;
    if(crmFrom&&crmTo&&crmFrom>crmTo)add(acquisition,'p',t('تاريخ البداية بعد النهاية.','Start date is after end date.'),'hint');
    const crmGroups=new Map((crmStats?.groups||[]).map(g=>[g.key,g]));
    const outcomeGrid=add(acquisition,'div','','pm-platform-kpis');
    metric(outcomeGrid,t('عملاء دفعوا بالكامل','Fully paid customers'),number(crmStats?.paidPhones),t('أرقام مختلفة · خدمات مكتملة','Distinct phones · completed services'));
    metric(outcomeGrid,t('عمليات مكتملة ومدفوعة','Completed & fully paid cases'),number(crmStats?.paidCases));
    metric(outcomeGrid,t('مدفوعات العملاء المسجلة','Recorded customer payments'),kwdRecorded(crmStats?.clientPaid));
    if(crmStats?.paymentReviewCases>0)add(acquisition,'p',t('عمليات تحتاج مراجعة: ','Cases needing review: ')+number(crmStats.paymentReviewCases),'hint');

    const acquisitionList=add(acquisition,'div','','pm-compact-list');
    const aggregatePlacement=key=>{
      if(!meta||!Array.isArray(meta.placements)||!meta.placements.length)return null;
      const rows=meta.placements.filter(p=>placementName(p.platform)===key);
      if(!rows.length)return null;
      const currency=rows[0].currency;
      const total=k=>rows.every(r=>valid(r[k]))?rows.reduce((a,r)=>a+r[k],0):null;
      return {currency,spend:currency&&rows.every(r=>r.currency===currency)?total('spend'):null,impressions:total('impressions'),clicks:total('clicks'),videoViews:total('videoViews')};
    };
    for(const key of ['snapchat','instagram','facebook','tiktok','whatsapp','youtube','googleAds']){
      const group=crmGroups.get(key==='googleAds'?'google':key);
      const distinct=crmReady?(group?.phones.size??0):null,cases=crmReady?(group?.cases??0):null,completed=crmReady?(group?.completed??0):null;
      const report=key==='snapchat'?snapSummary:key==='tiktok'?tiktokReport:key==='googleAds'?googleReport:['instagram','facebook'].includes(key)?aggregatePlacement(key):null;
      const node=disclosure(acquisitionList,'acquisition-'+key,name(key),'pm-platform');node.style.setProperty('--pm-color',color(key));
      add(node.querySelector('summary'),'small',t('عملاء مسجلون','Recorded customers')+' · '+number(distinct)+' | '+t('عمليات','Cases')+' · '+number(cases),'hint');
      const grid=add(node,'div','','pm-platform-kpis');
      metric(grid,t('أرقام عملاء مختلفة','Distinct customer phones'),number(distinct));
      metric(grid,t('عمليات مكتملة','Completed cases'),number(completed));
      metric(grid,t('عمولات PawApp المسجلة','Recorded PawApp fees'),crmReady&&window.PawFinanceCore?.format?window.PawFinanceCore.format(group?.fee??0n)+' '+t('د.ك','DK'):'—');
      metric(grid,t('عمولات محصلة','Collected fees'),crmReady&&window.PawFinanceCore?.format?window.PawFinanceCore.format(group?.collected??0n)+' '+t('د.ك','DK'):'—');
      if(key==='googleAds')add(node,'p',t('مصدر Google المسجل لا يثبت أن العميل جاء من Google Ads.','Recorded Google source does not prove Google Ads attribution.'),'hint');
      if(key!=='whatsapp'){
        const adGrid=add(node,'div','','pm-platform-kpis');
        const action=key==='snapchat'?report?.swipes:report?.clicks;
        const e=efficiency(report?.spend,report?.impressions,action);
        metric(adGrid,t('إنفاق الحملات','Ad spend'),cash(report?.spend,report?.currency));
        metric(adGrid,t('مرات الظهور','Impressions'),number(report?.impressions));
        metric(adGrid,key==='snapchat'?t('السحب للأعلى','Swipes'):t('النقرات','Clicks'),number(action));
        metric(adGrid,t('مشاهدات الفيديو','Video views'),number(report?.videoViews));
        metric(adGrid,key==='snapchat'?t('تكلفة السحب','Cost per swipe'):t('تكلفة النقرة','Cost per click'),cash(e.cpc,report?.currency));
        metric(adGrid,t('تكلفة ألف ظهور','CPM'),cash(e.cpm,report?.currency));
        // No install count may be inferred from impressions, swipes, clicks or CRM sources.
        const installs=report?.appInstallTrackingVerified===true&&valid(report.appInstalls)?report.appInstalls:null;
        metric(adGrid,t('تنزيلات التطبيق المنسوبة','Attributed app installs'),number(installs),installs===null?t('التتبع غير مؤكد','Tracking unverified'):t('حسب تقرير المنصة','Provider-reported'));
        metric(adGrid,t('تكلفة التنزيل','Cost per install'),cash(installs>0&&valid(report?.spend)?report.spend/installs:null,report?.currency));
        metric(adGrid,t('عملاء من إعلانات مثبتة','Verified ad-acquired customers'),'—');
        metric(adGrid,t('تكلفة اكتساب العميل','Cost per acquired customer'),'—');
        metric(adGrid,t('عائد الحملات','Ad return (ROAS)'),'—');
        if(!report)add(node,'p',t('بيانات الإعلان لهذه المنصة غير متاحة حالياً.','Ad data is currently unavailable for this platform.'),'hint');
      }else add(node,'p',t('واتساب قناة تواصل؛ إحصائيات الرسائل في حالة الربط أدناه.','WhatsApp is a contact channel; message statistics are in connection details below.'),'hint');
    }
    add(acquisition,'p',t('قد يظهر نفس العميل في أكثر من منصة. لا نجمع العملاء الفريدين عبر المنصات، ولا نحسب تكلفة اكتساب العميل أو العائد من مصدر مسجل وحده.','A customer may appear on more than one platform. Do not sum unique customers across channels or calculate ad acquisition cost or return from a recorded source alone.'),'hint');
    root.append(compare);
    const status=disclosure(root,'connection-status',t('حالة الربط وإحصائيات الحسابات','Connection status & account insights'));
    status.setAttribute('data-paw-connection-status','');
    add(status,'p',t('آخر محاولة فحص: ','Last check attempt: ')+timestamp(lastCheckAt),'hint');
    add(status,'p',t('يتحدث الفحص كل ١٥ دقيقة أثناء فتح صفحة التسويق فقط. يتم التفويض من حساب الشركة.','Checks refresh every 15 minutes while Marketing is open. Authorize using the company account.'),'hint');
    const check=add(status,'button',fetching?t('جاري الفحص…','Checking…'):t('فحص الاتصال الآن','Check connections now'),'btn soft');check.type='button';check.disabled=fetching;check.onclick=refreshMetrics;
    if(issueKeys.length){
      const warning=add(status,'p',t('تحتاج مراجعة: ','Needs attention: ')+issueKeys.map(name).join('، '),'hint');warning.setAttribute('role','status');
    }
    const list=add(status,'div','','pm-compact-list');
    for(const [key,ar,en,c,arStatus,enStatus,arDetail,enDetail] of platforms) {
      const p=data?.[key];
      const node=disclosure(list,'platform-'+key,name(key),'pm-platform');
      node.style.setProperty('--pm-color',c);
      add(node.querySelector('summary'),'small',sourceStatus(key),'hint');
      if(key==='tiktok'){
        if(tiktokReport){
          add(node,'small',tiktokReport.reportKind==='empty'?t('تم جلب التقرير بنجاح، ولا توجد سجلات للفترة.','Report retrieved successfully; no records for the period.'):t('تم جلب التقرير باستخدام التفويض المحفوظ.','Report retrieved using saved authorization.'),'hint');
          add(node,'small',t('آخر تحديث','Last fetched')+' · '+timestamp(tiktokReport.updatedAt),'hint');
        }else add(node,'small',health(key)==='authorized_unverified'?t('التفويض محفوظ في LIVE، ولم يُثبت جلب الإحصائيات بعد.','Authorization is stored in LIVE; retrieving insights is not yet verified.'):t('حالة التفويض من خدمة LIVE، وليست إثبات اتصال بحساب الإعلانات.','Authorization status comes from LIVE; it is not proof of ad-account connectivity.'),'hint');
        const probe=add(node,'button',tiktokProbeBusy?t('جاري فحص السيرفر…','Checking server…'):t('فحص سيرفر TikTok','Check TikTok server'),'btn soft');
        probe.type='button';probe.disabled=fetching||tiktokProbeBusy;probe.onclick=()=>void checkTikTokServer();
        add(node,'small',t('الفحص للمنطقة وعنوان الخروج فقط، بدون تفويض أو إرسال طلب إلى TikTok.','This checks the server region and egress only, without authorization or a TikTok request.'),'hint');
        if(tiktokState?.status==='configuration_required'&&Array.isArray(tiktokState.missing)){
          const labels=tiktokState.missing.filter(k=>Object.prototype.hasOwnProperty.call(tiktokMissingLabels,k)).map(k=>t(...tiktokMissingLabels[k]));
          if(labels.length){const missing=add(node,'p',t('الإعدادات الناقصة فقط: ','Only missing settings: ')+labels.join(' • '),'hint');missing.setAttribute('role','status');missing.setAttribute('data-tiktok-missing','');}
        }
        if(tiktokState?.status==='owner_required')add(node,'p',t('الربط متاح للأدمن المخوّل فقط.','Only the designated administrator may authorize.'),'hint');
        if(tiktokState?.status==='attempt_locked')add(node,'p',t('سبق بدء محاولة التفويض. راجعي نتيجتها قبل أي محاولة جديدة.','An authorization attempt already started. Review its outcome before any new attempt.'),'hint');
        if(tiktokProbe){
          const messages={
            configuration_required:t('إعدادات الحماية الداخلية غير مكتملة.','Internal security configuration incomplete.'),
            region_mismatch:t('لم يتم التحقق من منطقة التنفيذ المطلوبة.','Requested execution region could not be verified.'),
            egress_unknown:t('تعذر التحقق من عنوان خروج السيرفر.','Server egress IP could not be verified.'),
            egress_region_unverified:t('عنوان الخروج غير مطابق لنطاقات شبكة كوريا الموثقة.','Egress IP does not match the documented Seoul network ranges.'),
            forbidden:t('الفحص مرفوض. راجعي إعدادات الحماية أو تسجيل الدخول.','Diagnostic denied. Check security settings or sign-in.'),
            unavailable:t('تعذر فحص السيرفر. لم يتم إرسال طلب تفويض.','Server diagnostic unavailable. No authorization was requested.')
          };
          const msg=tiktokProbe.status==='probe_ok'?t('تم فحص منطقة السيرفر: ','Server region checked: ')+tiktokProbe.region+' · IP: '+tiktokProbe.publicIp+(tiktokProbe.rangeVerified?t(' (تم التحقق من نطاق الشبكة؛ قد يتغير العنوان)',' (network range verified; address may change)'):''):messages[tiktokProbe.status]||messages.unavailable;
          const output=add(node,'p',msg,'hint');output.setAttribute('role','status');output.setAttribute('data-tiktok-preflight',tiktokProbe.status);
        }
        if(tiktokState?.status==='authorized'||tiktokState?.status==='connected')continue;
        const start=add(node,'button',tiktokStartBusy?t('جاري فتح التفويض…','Opening authorization…'):t('ربط حساب TikTok','Connect TikTok account'),'btn soft');
        start.type='button';start.disabled=fetching||tiktokStartBusy||tiktokState?.status!=='ready';start.onclick=()=>void startTikTok();
        if(tiktokStartMessage){const msg=add(node,'p',t(...tiktokStartMessage),'hint');msg.setAttribute('role','status');msg.setAttribute('data-tiktok-start-message','');}
        continue;
      }
      if(key==='youtube'||key==='googleAds'){
        const g=googleStates[key];
        add(node,'small',t('ربط LIVE لقراءة الإحصائيات فقط.','LIVE reporting only.'),'hint');
        if(g?.status==='configuration_required')add(node,'p',t('إعدادات السيرفر غير مكتملة.','Server configuration incomplete.'),'hint');
        const btn=add(node,'button',googleBusy.has(key)?t('جاري فتح التفويض…','Opening authorization…'):t('ربط الحساب','Connect account'),'btn soft');
        btn.type='button';btn.disabled=fetching||googleBusy.has(key)||g?.status!=='pending_authorization';btn.onclick=()=>void startGoogle(key);
        if(googleMessages[key]){const msg=add(node,'p',t(...googleMessages[key]),'hint');msg.setAttribute('role','status');}
        if(g?.status==='connected'){
          const grid=add(node,'div','','pm-platform-kpis');
          if(key==='youtube'){metric(grid,t('المشاهدات','Views'),number(g.views));metric(grid,t('دقائق المشاهدة','Watch minutes'),number(g.watchMinutes));metric(grid,t('المشتركون الجدد','Subscribers gained'),number(g.subscribersGained));metric(grid,t('المشتركون المغادرون','Subscribers lost'),number(g.subscribersLost));}
          else{metric(grid,t('الإنفاق','Spend'),cash(g.spend,g.currency));metric(grid,t('الظهور','Impressions'),number(g.impressions));metric(grid,t('النقرات','Clicks'),number(g.clicks));metric(grid,t('تحويلات المنصة','Provider conversions'),number(g.providerConversions));}
          add(node,'small',(g.from&&g.to?g.from+' – '+g.to:g.period==='maximum'?t('السجل المتاح','Available history'):'—')+' · '+timestamp(g.updatedAt),'hint');
        }
        continue;
      }
      if(arStatus){add(node,'small',t(arDetail,enDetail),'hint');continue;}
      if(['expired','authorization_invalid'].includes(health(key)))add(node,'small',t('التفويض النهائي مؤجل إلى LIVE. لا يلزم إصدار مفتاح جديد الآن.','Final authorization is deferred to LIVE. No new key is required now.'),'hint');
      if(key==='snapchat'){
        add(node,'small',t('الربط لقراءة تقارير حساب الشركة فقط.','Connect for company account reporting only.'),'hint');
        if(['authorization_required','refresh_rejected'].includes(p?.status)){
          const btn=add(node,'button',snapBusy?t('جاري فتح التفويض…','Opening authorization…'):t('ربط حساب سناب شات','Connect Snapchat account'),'btn soft');
          btn.type='button';btn.disabled=fetching||snapBusy||snapState?.status!=='ready';btn.onclick=()=>void startSnap();
          if(snapState?.status==='configuration_required')add(node,'p',t('إعدادات السيرفر غير مكتملة.','Server configuration incomplete.'),'hint');
          if(snapState?.status==='unavailable')add(node,'p',t('تعذر التحقق من جاهزية التفويض.','Authorization readiness could not be verified.'),'hint');
          if(snapMessage){const msg=add(node,'p',t(...snapMessage),'hint');msg.setAttribute('role','status');}
        }else if(['refresh_disabled','refreshing','refresh_failed'].includes(p?.status)||p?.phase==='refresh'){
          add(node,'small',t('التفويض محفوظ. لا تعيدي الربط بسبب تأخر التجديد.','Authorization saved. Do not reconnect because renewal is delayed.'),'hint');
        }
      }
      if(p?.status!=='connected'&&lastSuccess.has(key))add(node,'small',t('آخر جلب ناجح في هذه الجلسة','Last successful fetch in this session')+' · '+timestamp(lastSuccess.get(key)),'hint');
      if(key==='whatsapp') {
        if(p?.status==='available'){
          for(const [field,arLabel,enLabel] of [['received','الرسائل الواردة','Incoming messages'],['awaitingDelivery','بانتظار تأكيد التسليم','Awaiting delivery confirmation'],['delivered','تم تسليمها','Delivered'],['failed','تعذّر تسليمها','Delivery failed']])add(node,'small',t(arLabel,enLabel)+' · '+number(p[field]));
          add(node,'small',t('آخر حدث مسجّل','Last recorded event')+' · '+timestamp(p.lastEventAt),'hint');
        }else add(node,'small',t('إحصائيات رقم الشركة غير متاحة.','Company number statistics unavailable.'),'hint');
        continue;
      }
      if(p?.status==='connected')add(node,'small',t('آخر تحديث','Last fetched')+' · '+timestamp(p.updatedAt),'hint');
      if(key==='snapchat'||key==='metaAds'){
        if(p?.status==='connected')add(node,'small',t('تفاصيل الأداء والحملات موجودة في الأقسام أعلاه وأدناه.','Performance and campaign details are in the related sections.'),'hint');
        else add(node,'small',t('لا توجد تقارير إعلانات مؤكدة حالياً.','No verified ad report currently available.'),'hint');
      }else {
        const metrics=p?.status==='connected'?p:null;

        if(valid(metrics?.followers))add(node,'small',t('المتابعون','Followers')+' · '+number(metrics.followers));
        if(Array.isArray(metrics?.daily)&&metrics.daily.length){
          add(node,'small',key==='instagram'?t('الوصول اليومي','Daily reach'):t('مشاهدات المحتوى اليومية','Daily content views'));
          for(const point of metrics.daily)add(node,'small',timestamp(point.endTime)+' · '+number(point.value),'hint');
        }else if(p?.status==='connected')add(node,'small',t('لا توجد قيم يومية مؤكدة.','No verified daily values.'),'hint');
      }
      if(Number.isInteger(p?.diagnostic?.apiCode))add(node,'small','Meta API: '+p.diagnostic.apiCode+(Number.isInteger(p.diagnostic.apiSubcode)?' / '+p.diagnostic.apiSubcode:''),'hint');
    }

    const campaigns=card(root,t('تفاصيل الحملات الإعلانية','Ad campaign details'));
    for(const key of ['snapchat','metaAds','tiktok','googleAds']){
      const report=({snapchat:snap,metaAds:meta,tiktok:tiktokReport,googleAds:googleReport})[key];
      const more=report?.hasMore||report?.campaignsHasMore||report?.campaignStatus==='partial';
      const rows=report?.campaignStatus==='unavailable'?null:report?.campaigns;
      const node=disclosure(campaigns,'campaigns-'+key,name(key)+' · '+(Array.isArray(rows)?nf.format(rows.length)+' '+t('حملة','campaigns'):t('لا تقرير مؤكد','No verified report')));
      node.setAttribute('data-paw-campaign',key);
      const h=[t('الحملة','Campaign'),t('الإنفاق','Spend'),t('الظهور','Impressions'),key==='snapchat'?t('السحب للأعلى','Swipes'):t('النقرات','Clicks')];
      if(key==='snapchat'||key==='tiktok')h.push(t('مشاهدات الفيديو','Video views'));
      if(key==='googleAds')h.push(t('تحويلات المنصة','Provider conversions'));
      h.push('CPM',key==='snapchat'?t('تكلفة السحب','Cost per swipe'):'CPC',key==='snapchat'?t('نسبة السحب','Swipe rate'):'CTR',t('فترة التقرير','Report dates'));
      if(!Array.isArray(rows))add(node,'p',t('لا توجد نتائج مؤكدة للعرض.','No verified results available.'),'hint');
      else if(!rows.length&&!more)add(node,'p',t('لا توجد حملات للفترة المختارة.','No campaigns for the selected period.'),'hint');
      else if(rows.length)dataTable(node,h,rows.map(c=>{
        const action=key==='snapchat'?c.swipes:c.clicks,e=efficiency(c.spend,c.impressions,action);
        const values=[c.name||'—',cash(c.spend,c.currency||report.currency),number(c.impressions),number(action)];
        if(key==='snapchat'||key==='tiktok')values.push(number(c.videoViews));
        if(key==='googleAds')values.push(number(c.providerConversions));
        values.push(cash(e.cpm,c.currency||report.currency),cash(e.cpc,c.currency||report.currency),percent(e.rate));
        const from=c.from||report.from,to=c.to||report.to;
        values.push(from&&to?String(from).slice(0,10)+' – '+String(to).slice(0,10):report.period==='maximum'&&(key==='tiktok'||key==='googleAds')?t('السجل المتاح','Available history'):'—');
        return values;
      }));
      if(more)add(node,'p',t('التقرير جزئي؛ توجد حملات إضافية.','Partial report; more campaigns exist.'),'hint');
    }
  }

  async function tiktokReply(r){
    if(!r?.error)return r?.data;
    try{return await r.error.context?.json?.()||{status:r.error.context?.status===403?'forbidden':'unavailable'};}catch{return {status:'unavailable'};}
  }
  async function startTikTok(){
    if(tiktokStartBusy||fetching||tiktokState?.status!=='ready'||window.PAWAPP_AUTH?.access?.role!=='admin')return;
    tiktokStartBusy=true;tiktokStartMessage=null;
    const current=()=>document.querySelector('[data-paw-platform-insights]');
    if(current())render(current());
    try{
      const p=await tiktokReply(await window.PAWAPP_AUTH.client.functions.invoke('concierge-tiktok-callback-live',{body:{action:'start'}}));
      if(p?.status==='ready'){
        const url=new URL(p.url);
        if(url.origin!=='https://business-api.tiktok.com'||url.pathname!=='/portal/auth'||url.username||url.password)throw Error('Unexpected URL');
        tiktokState={status:'attempt_locked'};window.location.assign(url.href);return;
      }
      if(['configuration_required','owner_required','attempt_locked'].includes(p?.status))tiktokState={status:p.status,missing:p.missing};
      const messages={
        configuration_required:['إعدادات التفويض الناقصة موضحة أعلاه.','Missing authorization settings are shown above.'],
        owner_required:['الربط متاح للأدمن المخوّل فقط.','Only the designated administrator may authorize.'],
        attempt_locked:['توقفت المحاولة الجديدة لأن محاولة سابقة موجودة.','A previous attempt exists; no new attempt was sent.'],
        egress_not_confirmed:['لم يتم التحقق من شبكة الخروج. لم يُرسل طلب تفويض.','Egress network was not verified. No authorization was requested.'],
        forbidden:['تعذر التحقق من الصلاحية.','Authorization check failed.']
      };
      tiktokStartMessage=messages[p?.status]||['تعذر فتح التفويض؛ راجعي نتيجة الفحص.','Could not open authorization; review the diagnostic.'];
    }catch{tiktokStartMessage=['تعذر فتح التفويض؛ راجعي نتيجة الفحص.','Could not open authorization; review the diagnostic.'];}
    finally{tiktokStartBusy=false;if(current())render(current());}
  }
  async function checkTikTokServer(){
    if(tiktokProbeBusy||fetching||window.PAWAPP_AUTH?.access?.role!=='admin')return;
    tiktokProbeBusy=true;tiktokProbe=null;
    const current=()=>document.querySelector('[data-paw-platform-insights]');
    if(current())render(current());
    try{
      const r=await window.PAWAPP_AUTH.client.functions.invoke('concierge-tiktok-callback-live',{body:{action:'preflight'}});
      let p=r?.data;
      if(r?.error){
        // A controlled diagnostic can return a non-2xx status. Read only its allowlisted status.
        p=await r.error.context?.json?.().catch(()=>null);
        if(!p&&r.error.context?.status===403)p={status:'forbidden'};
      }
      const validIp=typeof p?.publicIp==='string'&&/^(?:\d{1,3}\.){3}\d{1,3}$/.test(p.publicIp)&&p.publicIp.split('.').every(x=>Number(x)<=255);
      if(p?.status==='probe_ok'){
        tiktokProbe=p.region==='ap-northeast-2'&&validIp?{status:'probe_ok',region:p.region,publicIp:p.publicIp,rangeVerified:p.rangeVerified===true}:{status:'region_mismatch'};
      }else{
        tiktokProbe={status:['configuration_required','region_mismatch','egress_unknown','egress_region_unverified','forbidden'].includes(p?.status)?p.status:'unavailable'};
      }
    }catch{tiktokProbe={status:'unavailable'};}
    finally{tiktokProbeBusy=false;if(current())render(current());}
  }

  async function snapInvoke(action){
    if(window.PAWAPP_AUTH?.access?.role!=='admin')throw Error('Admin only');
    const r=await window.PAWAPP_AUTH.client.functions.invoke('concierge-snap-callback-live',{body:{action}});
    if(r?.error||typeof r?.data?.status!=='string')throw Error('Snapchat unavailable');
    return r.data;
  }
  async function checkSnap(){try{snapState=await snapInvoke('status');}catch{snapState={status:'unavailable'};}}
  async function startSnap(){
    if(snapBusy||snapState?.status!=='ready'||results?.snapchat?.status==='connected'||window.PAWAPP_AUTH?.access?.role!=='admin')return;
    snapBusy=true;snapMessage=null;
    const current=()=>document.querySelector('[data-paw-platform-insights]');
    if(current())render(current());
    try{
      const r=await snapInvoke('start');
      if(r.status!=='ready'||typeof r.url!=='string')throw Error('Not ready');
      const u=new URL(r.url);
      if(u.origin!=='https://accounts.snapchat.com'||u.pathname!=='/login/oauth2/authorize'||u.username||u.password)throw Error('Unexpected URL');
      window.location.assign(u.href);
    }catch{snapMessage=['تعذر فتح تفويض سناب شات. افحصي الاتصال مرة أخرى.','Could not open Snapchat authorization. Check connection again.'];}
    finally{snapBusy=false;if(current())render(current());}
  }
  async function googleInvoke(platform,action,extra={}){
    if(window.PAWAPP_AUTH?.access?.role!=='admin')throw Error('Admin only');
    const r=await window.PAWAPP_AUTH.client.functions.invoke('concierge-google-callback-live',{body:{platform,action,...extra}});
    if(r?.error||typeof r?.data?.status!=='string')throw Error('Google unavailable');
    return r.data;
  }
  async function checkGoogle(key){
    try{
      const s=await googleInvoke(key,'status');
      if(s.status!=='authorized'){googleStates[key]=s;return;}
      const end=new Date(Date.now()-86400000).toISOString().slice(0,10);
      const days=adPeriod==='last_90d'?90:30;
      const from=new Date(Date.parse(end)-(days-1)*86400000).toISOString().slice(0,10);
      googleStates[key]=s;
      const extra=key==='googleAds'?{period:adPeriod,includeCampaigns:true,...(adPeriod==='maximum'?{}:{from,to:end})}:{from,to:end};
      const r=await googleInvoke(key,'report',extra);
      googleStates[key]=r.status==='connected'?{...r,updatedAt:new Date().toISOString()}:r.status==='unavailable'?{status:'authorized',reportStatus:'unavailable'}:r;
    }catch{googleStates[key]=googleStates[key]?.status==='authorized'?{status:'authorized',reportStatus:'unavailable'}:{status:'unavailable'};}
  }
  async function startGoogle(key){
    if(googleBusy.has(key)||googleStates[key]?.status!=='pending_authorization'||window.PAWAPP_AUTH?.access?.role!=='admin')return;
    googleBusy.add(key);delete googleMessages[key];
    const current=()=>document.querySelector('[data-paw-platform-insights]');
    if(current())render(current());
    try{
      const r=await googleInvoke(key,'start');
      if(r.status!=='ready'||typeof r.url!=='string')throw Error('Not ready');
      const u=new URL(r.url);
      if(u.origin!=='https://accounts.google.com'||u.pathname!=='/o/oauth2/v2/auth'||u.username||u.password)throw Error('Unexpected URL');
      window.location.assign(u.href);
    }catch{googleMessages[key]=['تعذر فتح التفويض. افحصي حالة الاتصال مرة أخرى.','Could not open authorization. Check connection again.'];}
    finally{googleBusy.delete(key);if(current())render(current());}
  }
  async function refreshMetrics() {
    if (fetching || window.PAWAPP_AUTH?.access?.role !== 'admin') return;
    fetching = true;
    failed = false;
    const current = () => document.querySelector('[data-paw-platform-insights]');
    if (current()) render(current());
    try {
      const client=window.PAWAPP_AUTH.client;
      const [insights,tiktok]=await Promise.allSettled([
        client.functions.invoke('concierge-social-insights-live',{body:{adPeriod}}),
        (async()=>{const status=await client.functions.invoke('concierge-tiktok-callback-live',{body:{action:'status'}});if(status.error||status.data?.status!=='authorized')return status;try{const report=await client.functions.invoke('concierge-tiktok-callback-live',{body:{action:'metrics',period:adPeriod,includeCampaigns:true}});return !report.error&&report.data?.status==='connected'?report:status;}catch{return status;}})(),
        checkGoogle('youtube'),checkGoogle('googleAds'),checkSnap()
      ]);
      tiktokState=tiktok.status==='fulfilled'&&!tiktok.value?.error?tiktok.value?.data:null;
      const value=insights.status==='fulfilled'?insights.value:null;
      if(!value||value.error||!value.data?.instagram||!value.data?.facebook)throw new Error('Platform insights unavailable');
      results={...value.data,tiktok:tiktokState,googleAds:googleStates.googleAds};
      for(const key of ['instagram','facebook','metaAds','snapchat','tiktok']){
        const p=results[key];
        if(p?.status==='connected'&&Number.isFinite(Date.parse(p.updatedAt)))lastSuccess.set(key,p.updatedAt);
      }
    } catch {
      failed = true;
      results = undefined;
    } finally {
      lastCheckAt = new Date().toISOString();
      fetching = false;
      if (current()) render(current());
    }
  }

  function maybeCheckVisible(){
    if(document.visibilityState!=='visible'||fetching||window.PAWAPP_AUTH?.access?.role!=='admin')return;
    const root=document.querySelector('[data-paw-platform-insights]');
    if(!root||!root.closest('.page')?.classList.contains('active'))return;
    if(!lastCheckAt||Date.now()-Date.parse(lastCheckAt)>=AUTO_CHECK_MS)void refreshMetrics();
  }

  window.PawPlatformInsights = function(parent, inputs) {
    crmInputs=inputs||null;
    if (window.PAWAPP_AUTH?.access?.role !== 'admin') return;
    const root = add(parent, 'section', '', 'card pm-card');
    root.setAttribute('data-paw-platform-insights', '');
    render(root);
    if(!checkTimerStarted){
      checkTimerStarted=true;
      document.addEventListener('visibilitychange',maybeCheckVisible);
      setInterval(maybeCheckVisible,60*1000);
    }
    maybeCheckVisible();
  };
})();
