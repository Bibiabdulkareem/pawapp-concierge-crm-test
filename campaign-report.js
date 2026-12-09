(function(root){
'use strict';
const campaignNames={concierge:['Concierge','Concierge'],pet_id:['Pet ID','Pet ID'],other:['حملة أخرى','Other campaign'],unassigned:['حملة غير محددة','Unassigned campaign']};
const channelNames={instagram:['Instagram','Instagram'],facebook:['Facebook','Facebook'],snapchat:['Snapchat','Snapchat'],tiktok:['TikTok','TikTok'],youtube:['YouTube','YouTube'],google:['Google','Google'],whatsapp:['WhatsApp','WhatsApp'],phone:['هاتف','Phone'],referral:['توصية','Referral'],existing:['عميل سابق','Existing customer'],website:['الموقع','Website'],app:['التطبيق','App'],other:['أخرى','Other'],unknown:['غير معروف','Unknown']};
const allowed=role=>role==='admin'||role==='marketing_manager';
const count=x=>Number.isSafeInteger(x)&&x>=0;
const rowValid=r=>r&&count(r.bookings)&&count(r.completed)&&count(r.phones)&&r.completed<=r.bookings&&r.phones<=r.bookings;
function validReport(s){
 if(!rowValid(s)||!['manualCount','assigned','unknownChannel'].every(k=>count(s[k])&&s[k]<=s.bookings)||s.assigned>s.manualCount)return false;
 if(!Array.isArray(s.campaigns)||!Array.isArray(s.channels)||!Array.isArray(s.breakdown))return false;
 function groups(rows,names){return rows.every(r=>rowValid(r)&&Object.hasOwn(names,r.key))&&new Set(rows.map(r=>r.key)).size===rows.length&&rows.reduce((n,r)=>n+r.bookings,0)===s.bookings&&rows.reduce((n,r)=>n+r.completed,0)===s.completed&&rows.every(r=>r.phones<=s.phones);}
 if(!groups(s.campaigns,campaignNames)||!groups(s.channels,channelNames))return false;
 if(s.assigned!==s.bookings-(s.campaigns.find(r=>r.key==='unassigned')?.bookings||0)||s.unknownChannel!==(s.channels.find(r=>r.key==='unknown')?.bookings||0))return false;
 const b=s.breakdown;
 if(!b.every(r=>rowValid(r)&&Object.hasOwn(campaignNames,r.campaign)&&Object.hasOwn(channelNames,r.channel))||new Set(b.map(r=>r.campaign+'|'+r.channel)).size!==b.length)return false;
 if(!b.every(r=>s.campaigns.some(g=>g.key===r.campaign)&&s.channels.some(g=>g.key===r.channel)))return false;
 for(const [key,rows] of [['campaign',s.campaigns],['channel',s.channels]])for(const g of rows){const subset=b.filter(r=>r[key]===g.key);if(subset.reduce((n,r)=>n+r.bookings,0)!==g.bookings||subset.reduce((n,r)=>n+r.completed,0)!==g.completed||subset.some(r=>r.phones>g.phones))return false;}
 return true;
}
function validDate(v){return v===''||typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;}
function mount(parent,{rpc,role,t,from='',to=''}={}){
 if(!allowed(role)||typeof rpc!=='function'||typeof t!=='function')return null;
 const lang=t('ar','en')==='en'?'en':'ar',i=lang==='en'?1:0;
 const format=n=>n.toLocaleString(lang==='en'?'en-KW':'ar-KW');
 const el=(p,tag,value,cls)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=String(value);if(cls)e.className=cls;p.append(e);return e;};
 const box=el(parent,'section',undefined,'card paw-campaign-report');box.lang=lang;box.dir=lang==='ar'?'rtl':'ltr';
 box.style.cssText='min-width:0;margin:12px 0;border-inline-start:4px solid #193970';
 const style=el(box,'style');style.textContent='.paw-campaign-report .pc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;margin:10px 0}.paw-campaign-report .pc-metric{padding:10px;background:#f4f8fd;border:1px solid #dbe2ed;border-radius:12px;min-width:0}.paw-campaign-report .pc-metric strong{display:block;font-size:22px;margin-top:5px;color:#193970}.paw-campaign-report .pc-row{border-bottom:1px solid #dbe2ed;padding:10px 0;display:grid;grid-template-columns:minmax(100px,1.5fr) repeat(3,minmax(48px,1fr));gap:6px;align-items:center;overflow-wrap:anywhere;font-size:13px}.paw-campaign-report h3{margin:0 0 8px}.paw-campaign-report h4{margin:14px 0 4px}.paw-campaign-report button{min-height:42px}.paw-campaign-report .pc-hint{font-size:12px;color:#52627a}.paw-campaign-report progress{width:100%;height:10px;accent-color:#193970}';
 el(box,'h3',t('أداء الحملات المسجلة','Recorded campaign performance'));
 el(box,'p',t('حسب تاريخ الخدمة، لجميع المصادر، مع استبعاد العمليات الملغاة.','Service-date filter across all sources, excluding cancelled cases.'),'hint');
 el(box,'p',(from||to)?(from||t('البداية','Beginning'))+' — '+(to||t('الآن','Present')):t('جميع الفترات','All dates'),'pc-hint');
 const button=el(box,'button',t('عرض تقرير الحملات','Load campaign report'),'btn soft');button.type='button';
 const status=el(box,'p',undefined,'hint');status.setAttribute('role','status');const body=el(box,'div');
 let busy=false;
 const metric=(p,label,n)=>{const c=el(p,'div',undefined,'pc-metric');el(c,'small',label,'hint');el(c,'strong',format(n));};
 function render(s){body.replaceChildren();const g=el(body,'div',undefined,'pc-grid');metric(g,t('العمليات','Cases'),s.bookings);metric(g,t('عمليات مكتملة','Completed cases'),s.completed);metric(g,t('أرقام عملاء مختلفة','Distinct customer phones'),s.phones);metric(g,t('عمليات بحملة محددة','Cases with campaign'),s.assigned);
  const coverage=s.bookings?100*s.assigned/s.bookings:0;el(body,'p',t('تغطية تسجيل الحملات','Campaign recording coverage')+': '+(s.bookings?coverage.toFixed(1)+'%':'—'));const progress=el(body,'progress');progress.max=100;progress.value=coverage;progress.setAttribute('aria-label',t('تغطية تسجيل الحملات','Campaign recording coverage'));
  el(body,'p',t('عمليات دون حملة محددة','Unassigned campaign cases')+': '+format(s.bookings-s.assigned)+' · '+t('عمليات دون مصدر معروف','Unknown source cases')+': '+format(s.unknownChannel),'hint');
  if(s.bookings&&!s.assigned)el(body,'p',t('لا توجد حملات محددة محفوظة بعد. سجّلي الحملة من ملف العملية عند معرفة مصدرها.','No campaign assignments have been saved yet. Record a known campaign from the booking profile.'),'hint');
  function table(title,rows,names){el(body,'h4',title);const head=el(body,'div',undefined,'pc-row');[t('الاسم','Name'),t('العمليات','Cases'),t('مكتملة','Completed'),t('أرقام مختلفة','Distinct phones')].forEach(v=>el(head,'b',v));for(const r of rows){const row=el(body,'div',undefined,'pc-row');el(row,'b',names[r.key][i]);[r.bookings,r.completed,r.phones].forEach(n=>el(row,'span',format(n)));}}
  table(t('حسب الحملة','By campaign'),Object.keys(campaignNames).map(key=>s.campaigns.find(r=>r.key===key)||{key,bookings:0,completed:0,phones:0}),campaignNames);
  table(t('حسب مصدر العميل المسجل','By recorded customer source'),s.channels,channelNames);
  if(s.assigned){const detail=el(body,'details');el(detail,'summary',t('تفاصيل المصادر لكل حملة','Sources for each campaign'));for(const key of Object.keys(campaignNames)){const rows=s.breakdown.filter(r=>r.campaign===key);if(!rows.length)continue;el(detail,'h4',campaignNames[key][i]);for(const r of rows)el(detail,'p',channelNames[r.channel][i]+' — '+format(r.bookings)+' '+t('عملية','cases')+' · '+format(r.completed)+' '+t('مكتملة','completed'));}}
  el(body,'p',t('الرقم نفسه قد يظهر في أكثر من مجموعة؛ لا تجمعي أعداد الأرقام المختلفة. المصدر المسجل لا يثبت إعلانًا مدفوعًا. تكلفة الاكتساب والعائد الإعلاني غير محسوبين حتى يتوفر ربط مؤكد.','A phone may appear in multiple groups; distinct counts are not additive. Recorded sources do not prove paid attribution. CAC and ROAS remain uncalculated until attribution is verified.'),'pc-hint');
 }
 button.onclick=async()=>{if(busy)return;body.replaceChildren();if(!validDate(from)||!validDate(to)||(from&&to&&from>to)){status.textContent=t('الفترة غير صالحة.','Invalid date range.');return;}busy=true;button.disabled=true;status.textContent=t('جاري قراءة التقرير…','Loading report…');try{const r=await rpc('test_campaign_summary',{p_from:from||null,p_to:to||null});if(!r||r.error||!validReport(r.data))throw Error('invalid report');if(!box.isConnected)return;render(r.data);status.textContent='';button.textContent=t('تحديث تقرير الحملات','Refresh campaign report');}catch{if(box.isConnected)status.textContent=t('تعذر قراءة تقرير الحملات. أعيدي المحاولة.','Campaign report unavailable. Try again.');}finally{busy=false;button.disabled=false;}};
 return box;
}
const api={mount,validReport,allowed,validDate};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PawCampaignReport=api;
})(typeof window==='undefined'?globalThis:window);
