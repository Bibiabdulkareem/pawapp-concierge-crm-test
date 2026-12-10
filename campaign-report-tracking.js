(function(root){
'use strict';
const campaignNames={concierge:['Concierge','Concierge'],pet_id:['Pet ID','Pet ID'],other:['حملة أخرى','Other campaign'],unassigned:['حملة غير محددة','Unassigned campaign']};
const channelNames={instagram:['Instagram','Instagram'],facebook:['Facebook','Facebook'],snapchat:['Snapchat','Snapchat'],tiktok:['TikTok','TikTok'],youtube:['YouTube','YouTube'],google:['Google','Google'],whatsapp:['WhatsApp','WhatsApp'],phone:['هاتف','Phone'],referral:['توصية','Referral'],existing:['عميل سابق','Existing customer'],website:['الموقع','Website'],app:['التطبيق','App'],other:['أخرى','Other'],unknown:['غير معروف','Unknown']};
const allowed=role=>role==='admin'||role==='marketing_manager';
const count=x=>Number.isSafeInteger(x)&&x>=0;
const rowValid=r=>r&&count(r.bookings)&&count(r.completed)&&count(r.phones)&&r.completed<=r.bookings&&r.phones<=r.bookings;
function validTrackingCounts(s){return ['manualCount','linkRecordedCount','recordedCount','assigned','unknownChannel'].every(k=>Number.isSafeInteger(s[k])&&s[k]>=0&&s[k]<=s.bookings)&&s.recordedCount===s.manualCount+s.linkRecordedCount&&s.assigned<=s.recordedCount;}
function validReport(s){
 if(!rowValid(s)||!validTrackingCounts(s))return false;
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
function validOutcomes(rows,s){
 if(!Array.isArray(rows)||rows.length!==s.campaigns.length)return false;
 const integer=v=>Number.isSafeInteger(v)&&v>=0, fils=v=>typeof v==='string'&&/^-?\d{1,24}$/.test(v);
 return new Set(rows.map(r=>r?.key)).size===rows.length&&rows.every(r=>{
  const g=s.campaigns.find(x=>x.key===r?.key);
  return !!g&&r.bookings===g.bookings&&r.completed===g.completed&&r.phones===g.phones&&integer(r.paidBookings)&&integer(r.paidPhones)&&r.paidBookings<=r.bookings&&r.paidPhones<=Math.min(r.phones,r.paidBookings)&&fils(r.feeFils)&&fils(r.collectedFils);
 });
}
function outcomeMoney(value,lang){const n=BigInt(value),a=n<0n?-n:n;return (n<0n?'-':'')+(a/1000n).toString()+'.'+(a%1000n).toString().padStart(3,'0')+' '+(lang==='ar'?'\u062f.\u0643':'KWD');}
function renderOutcomeCards(parent,s,outcomes,{el,t,lang,format,campaignNames,channelNames,i}){
 const missing='\u2014',money=v=>v==null?missing:outcomeMoney(v,lang);
 const metric=(p,label,value)=>{const c=el(p,'div',undefined,'pc-metric');el(c,'small',label,'hint');el(c,'strong',String(value));};
 if(!outcomes)el(parent,'p',t('\u062a\u0639\u0630\u0631 \u062a\u062d\u0642\u0642 \u0627\u0644\u0646\u062a\u0627\u0626\u062c \u0627\u0644\u0645\u0627\u0644\u064a\u0629.','Financial outcomes could not be verified.'),'hint');
 for(const key of ['concierge','pet_id','other']){
  const g=s.campaigns.find(r=>r.key===key),o=outcomes?.find(r=>r.key===key);
  if(key==='other'&&!g)continue;
  const card=el(parent,'section',undefined,'pc-outcome');card.style.cssText='margin:10px 0;padding:12px;border:1px solid #dbe2ed;border-radius:12px;border-inline-start:4px solid '+(key==='concierge'?'#193970':key==='pet_id'?'#e9bd26':'#64748b');
  el(card,'h4',campaignNames[key][i]);
  if(!g)el(card,'p',t('\u0644\u0627 \u062a\u0648\u062c\u062f \u0639\u0645\u0644\u064a\u0627\u062a \u0645\u0631\u062a\u0628\u0637\u0629 \u0628\u0627\u0644\u062d\u0645\u0644\u0629 \u0628\u0639\u062f.','No bookings assigned to this campaign yet.'),'hint');
  const grid=el(card,'div',undefined,'pc-grid');
  metric(grid,t('\u062d\u062c\u0648\u0632\u0627\u062a \u0645\u0633\u062c\u0644\u0629','Tagged bookings'),format(g?.bookings??0));
  metric(grid,t('\u0639\u0645\u0644\u0627\u0621 \u0633\u062f\u062f\u0648\u0627 \u0628\u0627\u0644\u0643\u0627\u0645\u0644 (\u0623\u0631\u0642\u0627\u0645 \u0645\u062e\u062a\u0644\u0641\u0629)','Fully paid customers (distinct phones)'),o?format(o.paidPhones):missing);
  metric(grid,t('\u0639\u0645\u0648\u0644\u0627\u062a PawApp \u0627\u0644\u0645\u0633\u062c\u0644\u0629','Recorded PawApp fees'),money(o?.feeFils));
  metric(grid,t('\u062d\u0635\u0629 PawApp \u0627\u0644\u0645\u062d\u0635\u0644\u0629','Collected PawApp share'),money(o?.collectedFils));
  if(key==='pet_id'){
   metric(grid,t('\u0627\u0634\u062a\u0631\u0627\u0643\u0627\u062a Pet ID \u0627\u0644\u0645\u062f\u0641\u0648\u0639\u0629','Paid Pet ID subscriptions'),missing);
   metric(grid,t('\u0625\u064a\u0631\u0627\u062f \u0627\u0634\u062a\u0631\u0627\u0643\u0627\u062a Pet ID','Pet ID subscription revenue'),missing);
  }
  metric(grid,t('\u062a\u0643\u0644\u0641\u0629 \u0627\u0644\u062d\u0645\u0644\u0629','Campaign ad spend'),missing);
  metric(grid,t('\u062a\u0643\u0644\u0641\u0629 \u0627\u0644\u0639\u0645\u064a\u0644 \u0627\u0644\u062c\u062f\u064a\u062f','New customer acquisition cost'),missing);
  metric(grid,t('\u0627\u0644\u0639\u0627\u0626\u062f \u0627\u0644\u0625\u0639\u0644\u0627\u0646\u064a','ROAS'),missing);
  const channels=s.breakdown.filter(r=>r.campaign===key);
  if(channels.length)el(card,'p',channels.map(r=>channelNames[r.channel][i]+': '+format(r.bookings)).join(' \u00b7 '),'pc-hint');
 }
 el(parent,'p',t('\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0644\u0644\u062d\u062c\u0648\u0632\u0627\u062a \u0627\u0644\u0645\u0635\u0646\u0641\u0629 \u0641\u0642\u0637\u060c \u062d\u0633\u0628 \u062a\u0627\u0631\u064a\u062e \u0627\u0644\u062e\u062f\u0645\u0629. \u0644\u0627 \u062a\u0645\u062b\u0644 \u062a\u062d\u0648\u064a\u0644\u0627\u062a \u0625\u0639\u0644\u0627\u0646\u064a\u0629 \u0645\u0624\u0643\u062f\u0629 \u0623\u0648 \u0635\u0627\u0641\u064a \u0627\u0644\u0631\u0628\u062d.','Tagged bookings by service date only; not verified ad conversions or net profit.'),'pc-hint');
 el(parent,'p',t('\u062a\u0643\u0644\u0641\u0629 \u0627\u0644\u0625\u0639\u0644\u0627\u0646 \u0648\u0627\u0644\u0627\u0634\u062a\u0631\u0627\u0643\u0627\u062a \u0648\u062a\u062d\u062f\u064a\u062f \u0627\u0644\u0639\u0645\u064a\u0644 \u0627\u0644\u062c\u062f\u064a\u062f \u062a\u062d\u062a\u0627\u062c \u0631\u0628\u0637\u064b\u0627 \u0645\u0646\u0641\u0635\u0644\u064b\u0627.','Spend, paid subscriptions and new-customer identification require separate verified data.'),'pc-hint');
}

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
 function render(s,outcomes){body.replaceChildren();renderOutcomeCards(body,s,outcomes,{el,t,lang,format,campaignNames,channelNames,i});const coverageDetail=el(body,'details');el(coverageDetail,'summary',t('تغطية تسجيل الحملات والتفاصيل','Campaign recording coverage & details'));{const body=coverageDetail;const g=el(body,'div',undefined,'pc-grid');metric(g,t('العمليات','Cases'),s.bookings);metric(g,t('عمليات مكتملة','Completed cases'),s.completed);metric(g,t('أرقام عملاء مختلفة','Distinct customer phones'),s.phones);metric(g,t('عمليات بحملة محددة','Cases with campaign'),s.assigned);
  el(body,'p',t('تسجيل تلقائي عبر الروابط','Automatic link records')+': '+format(s.linkRecordedCount)+' · '+t('تسجيل يدوي','Manual records')+': '+format(s.manualCount),'hint');
  const coverage=s.bookings?100*s.assigned/s.bookings:0;el(body,'p',t('تغطية تسجيل الحملات','Campaign recording coverage')+': '+(s.bookings?coverage.toFixed(1)+'%':'—'));const progress=el(body,'progress');progress.max=100;progress.value=coverage;progress.setAttribute('aria-label',t('تغطية تسجيل الحملات','Campaign recording coverage'));
  el(body,'p',t('عمليات دون حملة محددة','Unassigned campaign cases')+': '+format(s.bookings-s.assigned)+' · '+t('عمليات دون مصدر معروف','Unknown source cases')+': '+format(s.unknownChannel),'hint');
  if(s.bookings&&!s.assigned)el(body,'p',t('لا توجد حملات محددة محفوظة بعد. سجّلي الحملة من ملف العملية عند معرفة مصدرها.','No campaign assignments have been saved yet. Record a known campaign from the booking profile.'),'hint');
  function table(title,rows,names){el(body,'h4',title);const head=el(body,'div',undefined,'pc-row');[t('الاسم','Name'),t('العمليات','Cases'),t('مكتملة','Completed'),t('أرقام مختلفة','Distinct phones')].forEach(v=>el(head,'b',v));for(const r of rows){const row=el(body,'div',undefined,'pc-row');el(row,'b',names[r.key][i]);[r.bookings,r.completed,r.phones].forEach(n=>el(row,'span',format(n)));}}
  table(t('حسب الحملة','By campaign'),Object.keys(campaignNames).map(key=>s.campaigns.find(r=>r.key===key)||{key,bookings:0,completed:0,phones:0}),campaignNames);
  table(t('حسب مصدر العميل المسجل','By recorded customer source'),s.channels,channelNames);
  if(s.assigned){const detail=el(body,'details');el(detail,'summary',t('تفاصيل المصادر لكل حملة','Sources for each campaign'));for(const key of Object.keys(campaignNames)){const rows=s.breakdown.filter(r=>r.campaign===key);if(!rows.length)continue;el(detail,'h4',campaignNames[key][i]);for(const r of rows)el(detail,'p',channelNames[r.channel][i]+' — '+format(r.bookings)+' '+t('عملية','cases')+' · '+format(r.completed)+' '+t('مكتملة','completed'));}}
  el(body,'p',t('الرقم نفسه قد يظهر في أكثر من مجموعة؛ لا تجمعي أعداد الأرقام المختلفة. المصدر المسجل لا يثبت إعلانًا مدفوعًا. تكلفة الاكتساب والعائد الإعلاني غير محسوبين حتى يتوفر ربط مؤكد.','A phone may appear in multiple groups; distinct counts are not additive. Recorded sources do not prove paid attribution. CAC and ROAS remain uncalculated until attribution is verified.'),'pc-hint');
 }}
 button.onclick=async()=>{if(busy)return;body.replaceChildren();if(!validDate(from)||!validDate(to)||(from&&to&&from>to)){status.textContent=t('الفترة غير صالحة.','Invalid date range.');return;}busy=true;button.disabled=true;status.textContent=t('جاري قراءة التقرير…','Loading report…');try{const args={p_from:from||null,p_to:to||null};const [base,extra]=await Promise.allSettled([rpc('test_campaign_summary_v2',args),rpc('test_campaign_outcomes_v2',args)]);const r=base.status==='fulfilled'?base.value:null;const o=extra.status==='fulfilled'?extra.value:null;if(!r||r.error||!validReport(r.data))throw Error('invalid report');if(!box.isConnected)return;render(r.data,o&&!o.error&&validOutcomes(o.data,r.data)?o.data:null);status.textContent='';button.textContent=t('تحديث تقرير الحملات','Refresh campaign report');}catch{if(box.isConnected)status.textContent=t('تعذر قراءة تقرير الحملات. أعيدي المحاولة.','Campaign report unavailable. Try again.');}finally{busy=false;button.disabled=false;}};
 return box;
}
const api={mount,validReport,allowed,validDate};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PawCampaignReport=api;
})(typeof window==='undefined'?globalThis:window);
