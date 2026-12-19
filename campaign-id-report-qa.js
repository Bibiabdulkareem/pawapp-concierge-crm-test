(function(root){
'use strict';
const platforms={metaAds:'Meta Ads',snapchat:'Snapchat',tiktok:'TikTok',googleAds:'Google Ads / YouTube'};
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const count=x=>Number.isSafeInteger(x)&&x>=0;
function valid(rows){
 return Array.isArray(rows)&&new Set(rows.map(r=>[r?.platform,r?.accountKey,r?.campaignId,r?.campaignType].join('|'))).size===rows.length&&rows.every(r=>r&&Object.hasOwn(platforms,r.platform)&&id(r.accountKey)&&id(r.campaignId)&&['concierge','pet_id','other'].includes(r.campaignType)&&['bookings','completed','paidBookings','paidPhones','reviewCases'].every(k=>count(r[k]))&&r.paidPhones<=r.paidBookings&&r.paidBookings<=r.completed&&r.completed<=r.bookings&&r.reviewCases<=r.bookings&&(r.collectedFils===null||typeof r.collectedFils==='string'&&/^\d{1,24}$/.test(r.collectedFils))&&(r.reviewCases===0||r.collectedFils===null));
}
const money=v=>v===null?'—':(BigInt(v)/1000n).toString()+'.'+(BigInt(v)%1000n).toString().padStart(3,'0')+' KWD';
function mount(parent,{role,rpc,t,from='',to=''}={}){
 if(!['admin','marketing_manager'].includes(role)||typeof rpc!=='function'||typeof t!=='function')return null;
 const el=(p,tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=String(txt);if(cls)e.className=cls;p.append(e);return e;};
 const box=el(parent,'section',undefined,'card');box.setAttribute('data-campaign-id-report','');box.dir=t('ar','en')==='ar'?'rtl':'ltr';box.style.cssText='margin:12px 0;min-width:0;border-inline-start:4px solid #19386c;overflow-wrap:anywhere';
 el(box,'h3',t('نتائج روابط الحملات','Campaign-link outcomes'));
 el(box,'p',t('حسب تاريخ الخدمة ورقم الحملة المسجل بالرابط. ليست تحويلات إعلانية مؤكدة.','By service date and recorded campaign link. Not verified paid conversions.'),'hint');
 el(box,'p',(from||t('البداية','Beginning'))+' — '+(to||t('الآن','Present')),'hint');
 const button=el(box,'button',t('عرض نتائج الحملات','Load campaign outcomes'),'btn soft');button.type='button';
 const status=el(box,'p',undefined,'hint');status.setAttribute('role','status');const body=el(box,'div');
 button.onclick=async()=>{
  if(button.disabled)return;body.replaceChildren();
  if(from&&to&&from>to){status.textContent=t('الفترة غير صالحة','Invalid date range');return;}
  button.disabled=true;status.textContent=t('جاري التحميل…','Loading…');
  try{
   const r=await rpc('test_campaign_id_outcomes_qa',{p_from:from||null,p_to:to||null});
   if(r?.error||!valid(r?.data))throw Error('unavailable');
   status.textContent=r.data.length?'':t('لا توجد حجوزات مرتبطة بروابط حملات لهذه الفترة.','No campaign-link bookings for this period.');
   for(const row of r.data){
    const card=el(body,'section',undefined,'card');card.style.cssText='margin:8px 0;min-width:0;padding:12px';
    el(card,'b',platforms[row.platform]+' · '+row.campaignType);
    el(card,'p',t('رقم الحملة: ','Campaign ID: ')+row.campaignId,'hint');
    el(card,'p',t('معرّف الحساب من الرابط (غير متحقق): ','Account tag (unverified): ')+row.accountKey,'hint');
    const grid=el(card,'div');grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,145px),1fr));gap:8px';
    for(const [label,value] of [[t('الحجوزات','Bookings'),row.bookings],[t('المكتملة','Completed'),row.completed],[t('مكتملة ومدفوعة','Completed and fully paid'),row.paidBookings],[t('عملاء مدفوعون مختلفون','Distinct fully paid customers'),row.paidPhones],[t('العمولات المحصلة المسجلة','Recorded collected fees'),money(row.collectedFils)]]){
     const cell=el(grid,'div');cell.style.cssText='background:#f4f8fd;border:1px solid #dbe2ed;border-radius:9px;padding:8px;min-width:0';el(cell,'small',label);el(cell,'strong',value).style.display='block';
    }
    if(row.reviewCases)el(card,'p',t('حالات تحتاج مراجعة مالية: ','Cases requiring financial review: ')+row.reviewCases,'hint');
   }
  }catch{status.textContent=t('تعذر التحقق من بيانات الحملات.','Campaign data unavailable.');}
  finally{button.disabled=false;}
 };
 el(box,'p',t('لا نحسب CAC أو ROAS قبل التحقق من الحساب والإسناد والإنفاق والمدفوعات.','CAC and ROAS require verified account, attribution, spend and payments.'),'hint');
 return box;
}
if(typeof module==='object'&&module.exports)module.exports={valid,money};else root.PawCampaignIdReport={mount};
})(typeof window==='undefined'?globalThis:window);
