/* settlement refresh 3.2 */
/* integrated finance 3.1 */
/* LIVE-only finance integration. The legacy layout remains; monetary reads/writes use finance v3 RPCs. */
window.PawFinanceInstall=async function(){
'use strict';
if(window.__pawFinanceInstalled)return;
if(!window.PAWAPP_AUTH?.client||!window.PawFinanceCore)throw Error('Finance dependencies missing');
window.__pawFinanceInstalled=true;
const F=window.PawFinanceCore,el=id=>document.getElementById(id),v=id=>el(id)?.value??'',set=(id,value)=>{if(el(id))el(id).textContent=String(value)},html=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const t=(ar,en)=>window.PawI18n?.t(ar,en)??ar;
const cash=x=>F.format(x)+' '+t('د.ك','DK'),num=x=>Number(F.format(x)),caseCode=id=>'PAW-'+String(id).padStart(4,'0');
const mayWrite=()=>['admin','operations'].includes(window.PAWAPP_AUTH?.access?.role);
const maySettle=()=>['admin','operations','accountant'].includes(window.PAWAPP_AUTH?.access?.role);
const NO_EXTERNAL_REFERENCE='بدون مرجع خارجي - تسوية مؤكدة داخل النظام';
const mayActOnLine=l=>mayWrite()||(maySettle()&&['provider_paid','commission_received'].includes(l?.action));
let snapshot=null,model=null,loading=null,selectedProvider=null,activeAction=null,saving=false,editorRevision=null;
function liveWebsiteSession(){const a=window.PAWAPP_AUTH;return a?.client?.supabaseUrl==='https://faireklbtnbcvvgiyyxd.supabase.co'&&!!a.session&&!!a.user?.id&&location.pathname.split('/').includes('live');}
function websiteLiveRpc(name,args={}){if(!liveWebsiteSession()||!mayWrite()||!['paw_live_website_case_ids','paw_live_save_website_bundle','paw_live_discard_unpriced_website_request'].includes(name))throw Error('Website permission required');return window.PAWAPP_AUTH.client.rpc(name,args);}
const W=window.PawWebsiteRequests;
let compactWebsite=null,forceFullWebsite=false;
let websiteIds=null,websiteSourceError=false;
async function loadWebsiteSources(){
 if(!mayWrite()||!liveWebsiteSession()||!W){websiteIds=null;return;}
 try{
  const q=await websiteLiveRpc('paw_live_website_case_ids');
  if(q.error||!Array.isArray(q.data)||!q.data.every(v=>/^\d+$/.test(String(v))))throw Error('Website source lookup failed');
  websiteIds=new Set(q.data.map(String));websiteSourceError=false;
 }catch(e){websiteIds=null;websiteSourceError=true;console.warn('Website request sources unavailable');}
}
const websiteCase=c=>!!W&&W.isWebsite(c,websiteIds);
const websiteSource=c=>websiteCase(c)?t('الموقع الإلكتروني','Website'):(typeof sourceLabel==='function'?sourceLabel(c.source):c.source||'');
function websiteOutstanding(c){return websiteCase(c)&&window.PawWebsiteBookingUI?.outstanding?window.PawWebsiteBookingUI.outstanding(c,linesFor(c.id)):[];}
function webOutstandingLabels(issues){return issues.map(k=>({details:t('بيانات الحجز ناقصة','Booking details missing'),unpriced:t('السعر غير محدد','Price missing'),payment:t('متبقي على العميل','Client payment outstanding'),settlement:t('التسوية معلقة','Settlement pending'),review:t('الحسابات تحتاج مراجعة','Accounts need review')})[k]).filter(Boolean).join(' · ');}
function renderWebsiteQueue(){
 const host=el('followupWebsiteList'),section=el('followupWebsiteSection');
 if(!host||!section)return [];
 section.hidden=!mayWrite();
 if(!mayWrite())return [];
 const initial=W?.queue(snapshot?.cases,websiteIds)||[];
 const outstandingById=new Map();
 for(const c of snapshot?.cases||[]){if(websiteCase(c)){const issues=websiteOutstanding(c);if(issues.length)outstandingById.set(String(c.id),issues);}}
 const rows=[...new Map([...initial,...(snapshot?.cases||[]).filter(c=>outstandingById.has(String(c.id)))].map(c=>[String(c.id),c])).values()];
 set('fuWebsite',websiteIds===null?'—':rows.length);
 if(websiteIds===null){host.innerHTML='<p class="hint">'+html(t('تعذر تحديد طلبات الموقع. حدّثي الصفحة.','Website requests unavailable. Refresh to retry.'))+'</p>';return [];}
 const label=c=>c.workflow_status==='new_request'?t('يحتاج تواصل','Contact needed'):c.appointment_at?webOutstandingLabels(outstandingById.get(String(c.id))||[])||t('موعد يحتاج متابعة','Appointment follow-up'):t('بانتظار استكمال وتأكيد الموعد','Awaiting completion and confirmation');
 host.innerHTML=rows.length?rows.map(c=>'<article class="card provider" style="min-width:0;overflow-wrap:anywhere"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><h3 style="margin:0">'+html(c.client_name||t('عميل','Customer'))+'</h3><span class="status partial">'+html(label(c))+'</span></div><div class="hint">WEB-'+html(c.id)+'</div><div data-followup-requested-service style="margin:7px 0;line-height:1.5"><span class="hint">'+html(t('الخدمة المطلوبة','Requested service'))+': </span><b>'+html(c.requested_service||c.service_name||t('غير محددة','Not specified'))+'</b></div>'+(W?.requestDetails(c,t,html,false)||'')+'<div class="hint">'+html(c.client_phone||'—')+' · '+html(db.staff.find(e=>String(e.id)===String(c.employee_id))?.name||t('غير معيّنة','Unassigned'))+'</div><button type="button" class="btn primary" data-web-request="'+html(c.id)+'" style="margin-top:10px;width:100%">'+html(t('استكمال الطلب','Complete request'))+'</button><button type="button" class="btn soft" data-web-schedule="'+html(c.id)+'" style="margin-top:8px;width:100%">'+html(t('تأكيد الموعد والتقويم','Confirm appointment'))+'</button></article>').join(''):'<p class="hint">'+html(t('لا توجد طلبات موقع تحتاج استكمالاً حالياً.','No website requests awaiting action.'))+'</p>';
 host.querySelectorAll('[data-web-request]').forEach(b=>b.onclick=()=>{if(mayWrite()&&rows.some(c=>String(c.id)===b.dataset.webRequest))window.openCaseDetails(Number(b.dataset.webRequest));});
 host.querySelectorAll('[data-web-schedule]').forEach(b=>b.onclick=()=>openWebsiteAppointment(b.dataset.webSchedule));
 return rows;
}
let periodSettlements=[];
let recordedPayments=null;
async function loadRecordedPayments(){
 try{
  const client=window.PAWAPP_AUTH.client, rows=[],size=500;
  for(let offset=0;;offset+=size){
   const q=await client.from('test_client_payments').select('id,case_id,component,amount,paid_at').order('id').range(offset,offset+size-1);
   if(q.error)throw q.error;
   rows.push(...(q.data||[]));
   if((q.data||[]).length<size)break;
  }
  recordedPayments=rows;
 }catch(e){recordedPayments=null;console.warn('Payment-date ledger unavailable',e?.message||e);}
}

async function loadPeriodSettlements(){const q=await window.PAWAPP_AUTH.client.from('test_provider_period_settlements').select('id,provider_id,period_from,period_to,direction,amount,paid_at,method,reference,approved_at');if(q.error){console.warn('Settlement records unavailable',q.error.message);periodSettlements=[];}else periodSettlements=q.data||[];}

const requests=new Map();
let septemberReviewRows=[];
async function loadSeptemberReviews(){
  const result=await window.PAWAPP_AUTH.client.from('test_referral_import_review')
    .select('source_key,source_row,source_data')
    .eq('sheet_name','Sep - 2026')
    .eq('review_status','employee_followup_financials_pending')
    .order('source_row');
  if(result.error){console.warn('September reviews:',result.error.message);septemberReviewRows=[];return;}
  septemberReviewRows=result.data||[];
}
function renderSeptemberReviews(){
  const finance=el('followupFinanceList');
  if(!finance)return;
  let box=el('septemberFinanceReviews');
  if(!box){box=document.createElement('section');box.id='septemberFinanceReviews';finance.before(box);}
  box.innerHTML=false&&septemberReviewRows.length?
    '<h3>استكمال البيانات المالية — '+septemberReviewRows.length+' عمليات</h3>'+
    septemberReviewRows.map(r=>{
      const v=r.source_data?.values||[];
      const identity=v[0]&&String(v[0]).trim().toUpperCase()!=='N/A'?v[0]:(v[1]||'عميل غير مسجل');
      const original=(label,value)=>'<span>'+label+': <b>'+html(value==null||value===''?'غير مسجل':value)+' '+t('د.ك','DK')+'</b></span>';
      return '<div class="card provider"><h3>'+html(identity)+'</h3>'+
      '<div class="hint">'+html(v[6]||'مقدم خدمة غير مسجل')+' • '+html(v[4]||'نوع غير مسجل')+
      (v[11]?' • '+html(v[11]):'')+'</div>'+
      '<div class="hint">سبتمبر 2026 • صف الإكسل: '+r.source_row+'</div>'+
      '<div class="hint">المبالغ المسجلة سابقاً: '+original('الإجمالي',v[10])+' | '+original('PawApp',v[8])+' | '+original('مقدم الخدمة',v[9])+'</div>'+
      '<div class="actions"><button class="btn primary" onclick="pawReviewSeptember('+r.source_row+')"><!--paw-i18n-->استكمال البيانات المالية</button></div></div>';
    }).join(''):'';
}
window.pawCloseSeptemberReview=function(){const modal=el('septemberReviewModal');if(modal)modal.style.display='none';};
window.pawReviewSeptember=function(row){
  const r=septemberReviewRows.find(x=>x.source_row===row);if(!r)return;
  const v=r.source_data?.values||[],saved=r.source_data?.financial_review||{};
  let modal=el('septemberReviewModal');
  if(!modal){document.body.insertAdjacentHTML('beforeend','<div id="septemberReviewModal" class="modalBg"><div class="modal"><div class="modalHead"><h3><!--paw-i18n-->استكمال البيانات المالية</h3><button class="close" onclick="pawCloseSeptemberReview()">×</button></div><div id="septemberReviewBody"></div></div></div>');modal=el('septemberReviewModal');}
  const field=(key,label,source)=>'<div class="field"><label>'+html(t(label))+'</label><input type="number" min="0" step="0.001" id="sep_'+key+'" value="'+html(saved[key]??'')+'" placeholder="'+html(source==null?'غير مسجل':'المصدر: '+source)+'"></div>';
  el('septemberReviewBody').innerHTML='<div class="hint"><b>سبتمبر 2026 — صف الإكسل '+row+'</b></div>'+
    '<div class="hint">العميل: '+html(v[0]||'غير مسجل')+' | الهاتف: '+html(v[1]||'غير مسجل')+' | تاريخ الخدمة: '+html(v[11]||'غير مسجل')+' | الخدمة: '+html(v[6]||'غير محددة')+'</div>'+
    '<div class="grid2" style="margin-top:12px">'+field('total','إجمالي العميل',v[10])+field('paw','حصة PawApp',v[8])+field('provider','حصة مقدم الخدمة',v[9])+field('collected','المبلغ المحصل لـ PawApp',null)+'</div>'+
    '<div class="field" style="margin-top:12px"><label><!--paw-i18n-->جهة استلام دفعة العميل</label><select id="sep_recipient"><option value=""><!--paw-i18n-->اختاري</option><option value="pawapp">PawApp</option><option value="provider"><!--paw-i18n-->مقدم الخدمة</option></select></div>'+
    '<div class="field" style="margin-top:12px"><label><!--paw-i18n-->ملاحظات وإثبات التحصيل</label><textarea id="sep_note" rows="2">'+html(saved.note||'')+'</textarea></div>'+
    '<div class="hint"><!--paw-i18n-->المبالغ المصدرية للرجوع فقط؛ لا يتم افتراض أي قيمة أو اعتمادها تلقائياً.</div>'+
    '<button class="btn primary" style="width:100%;margin-top:12px" onclick="pawSaveSeptemberReview('+row+')"><!--paw-i18n-->حفظ واعتماد وإقفال المتابعة</button>';
  el('sep_recipient').value=saved.recipient||'';
  modal.style.display='flex';
};
window.pawSaveSeptemberReview=async function(row){
  if(!mayWrite()){alert('الحفظ للأدمن والعمليات فقط');return;}
  const r=septemberReviewRows.find(x=>x.source_row===row);if(!r)return;
  const value=k=>el('sep_'+k)?.value.trim()||'';
  const keys=['total','paw','provider','collected'],values={};
  for(const k of keys){values[k]=value(k);if(values[k]!==''&&(!Number.isFinite(Number(values[k]))||Number(values[k])<0)){alert('راجعي المبلغ');return;}}
  if(['total','paw','provider'].every(k=>values[k]!=='')&&Math.abs(Number(values.total)-Number(values.paw)-Number(values.provider))>0.001){alert('الإجمالي لا يساوي مجموع حصة PawApp ومقدم الخدمة');return;}
  values.recipient=value('recipient');values.note=value('note');
  const complete=keys.every(k=>values[k]!=='')&&values.recipient!=='';
  if(!complete){alert('أكملي جميع المبالغ وجهة استلام دفعة العميل قبل الاعتماد والإقفال.');return;}
  if(!confirm('هل تؤكدين اعتماد البيانات المصححة وإقفال متابعة الصف '+row+'؟\\nالإجمالي: '+values.total+' د.ك\\nPawApp: '+values.paw+' د.ك\\nمقدم الخدمة: '+values.provider+' د.ك\\nالمحصّل لـ PawApp: '+values.collected+' د.ك\\nجهة الدفع: '+values.recipient+'\\nسيتم حفظ التصحيح مع بقاء المصدر الأصلي.'))return;
  values.updated_at=new Date().toISOString();
  values.approved=complete;
  const next={...r.source_data,financial_review:values};
  const nextStatus='financial_review_completed_pending_accounting';
  const {data,error}=await window.PAWAPP_AUTH.client.from('test_referral_import_review')
    .update({source_data:next,review_status:nextStatus})
    .eq('source_key',r.source_key).eq('review_status','employee_followup_financials_pending')
    .select('source_key');
  if(error){alert('تعذر الحفظ: '+error.message);return;}
  if(!data?.length){alert('لم يتم تحديث المتابعة. أعيدي تحميل الصفحة للتحقق من حالتها.');return;}
  r.source_data=next;
  septemberReviewRows=septemberReviewRows.filter(x=>x.source_key!==r.source_key);
  el('septemberReviewModal').style.display='none';
  await refresh();
  toast('تم اعتماد العملية وترحيلها للحسابات وتحديث التقارير تلقائياً');
};
const notes={transport_payment_unknown:'ناقص تأكيد سداد النقل وجهة الاستلام',payment_route_missing:'ناقص تحديد من استلم دفعة العميل',direct_provider_and_payout:'مسجل دفع مباشر للشركة ومعه تحويل للشركة؛ راجعي التسجيلين',duplicate_commission_route:'مسجل استلام كامل لدى PawApp ومعه استلام عمولة من الشركة',client_overpaid:'الدفعات تتجاوز إجمالي الخدمة',provider_overpaid:'التحويلات تتجاوز حصة الشركة',commission_overpaid:'المستلم يتجاوز عمولة PawApp',paid_flag_mismatch:'حالة السداد لا تطابق سجل الدفعات',price_split_mismatch:'تقسيم السعر يحتاج مراجعة',invalid_price:'السعر أو النسبة غير صحيح',unpriced_service:'أكملي السعر',provider_missing:'اختاري مقدم الخدمة',cancelled_case_requires_review:'عملية ملغاة؛ راجعي أثرها المالي قبل إصدار التقرير'};
const review=l=>l.issues.map(i=>t(notes[i]||i)).join(' — ');
// Archive only previously imported Jul/Aug/Sep 2026 cases that are paid and closed.
 // Never exempt new/backdated cases without the exact import marker.
const archivedHistorical=l=>{
  const c=(snapshot?.cases||[]).find(x=>String(x.id)===String(l.caseId))||l.raw||{};
  const tag=/\[BULK_IMPORT:2026:(?:7|8|9):ROW:\d+\]/;
  return tag.test(String(c.notes||'')) &&
    String(c.workflow_status||'').toLowerCase()==='closed' &&
    (c.client_paid===true||String(c.client_paid).toLowerCase()==='true');
};
const actionable=l=>!archivedHistorical(l)&&Boolean(l.action||l.issues.length);
function requestFor(key,payload){const signature=JSON.stringify(payload);const old=requests.get(key);if(old?.signature===signature)return old.id;const id=crypto.randomUUID();requests.set(key,{id,signature});return id;}
async function rpc(name,args={}){if(!name.startsWith('test_finance_'))throw Error('LIVE finance calls only');const {data,error}=await window.PAWAPP_AUTH.client.rpc(name,args);if(error)throw Error(error.message||'تعذر حفظ العملية');return data;}
function message(error){const text=String(error?.message||error);const rules=[['Case changed','الحالة تعدلت من جهاز آخر. أغلقيها وافتحيها من جديد قبل الحفظ.'],['Paid service price/provider','الخدمة فيها دفعات مسجلة؛ لا نغيّر سعرها أو مقدمها بدون تصحيح موثق.'],['Paid transport price/provider','النقل فيه دفعات مسجلة؛ لا نغيّر سعره أو الشركة بدون تصحيح موثق.'],['Cannot change received payment','المبلغ مسجل كمستلم. لا يمكن تحويله إلى غير مدفوع بدون تصحيح موثق.'],['Cannot change a paid transaction recipient','لا يمكن تغيير مستلم دفعة مسجلة بدون مراجعة.'],['Cannot clear recorded commission','العمولة مستلمة ومسجلة؛ لا يمكن مسح استلامها.'],['Choose payment recipient','اختاري جهة استلام دفعة العميل.'],['No permission','ما عندج صلاحية لتعديل الحسابات.'],['Invalid amount','المبلغ غير صحيح أو أكبر من المتبقي.']];return rules.find(r=>text.includes(r[0]))?.[1]||text;}
function hydrate(){if(!snapshot)return;db.staff=snapshot.employees||[];db.providers=(snapshot.providers||[]).map(p=>({...p,type:p.provider_type,feeType:p.default_fee_type||'percent',feeValue:Number(p.default_fee_value||0),services:(snapshot.services||[]).filter(s=>String(s.provider_id)===String(p.id)).map(s=>s.name)}));db.cases=snapshot.cases.map(c=>({...c,providerId:c.provider_id,service:c.service_name,amount:Number(c.total_amount),staff:db.staff.find(e=>String(e.id)===String(c.employee_id))?.name||'',providerPaid:Number(c.main_provider_paid||0),clientPaidAmount:Number(c.main_paid_recorded||0),schedule:[]}));db.followups=snapshot.followups||[];}
async function refresh(){
 const previous=loading;
 const job=(async()=>{
  if(previous){try{await previous}catch(e){}}
  lastRefreshAt=null;
  const next=await rpc('test_finance_snapshot');
  const projected=F.project(next);
  // All reads remain after the authoritative post-write snapshot. Independent
  // auxiliary reads can overlap; no extra network round trip for website IDs.
  await Promise.all([loadSeptemberReviews(),loadPeriodSettlements(),loadRecordedPayments(),loadMonthlyTargets(),epLoadTargets(),loadWebsiteSources()]);
  snapshot=next;model=projected;render();
  lastRefreshAt=Date.now();
  return next;
 })();
 loading=job;try{return await job}finally{if(loading===job)loading=null}
}
// Only navigation may reuse a recent in-memory snapshot. Explicit and
// post-write refreshes continue to read the server after earlier reads finish.
let lastRefreshAt=null;
function refreshForNavigation(){
 if(loading)return loading;
 if(snapshot&&lastRefreshAt!==null&&Date.now()-lastRefreshAt<15000)return Promise.resolve(snapshot);
 return refresh();
}
const legacyFollowups=window.renderAutomaticFollowups,legacyCases=window.renderCases,legacyOpen=window.openCaseDetails,legacyShowPage=window.showPage,legacyNewCase=window.openNewCase;
let indexedModel=null,indexedLines=new Map();
function linesFor(id){
 if(indexedModel!==model){
  indexedLines=new Map();
  for(const line of model?.lines||[]){const key=line.caseId;let group=indexedLines.get(key);if(!group){group=[];indexedLines.set(key,group);}group.push(line);}
  indexedModel=model;
 }
 return (indexedLines.get(String(id))||[]).slice();
}
function findLine(id,component){return linesFor(id).find(l=>l.component===component)}
function providerName(id){return snapshot?.providers.find(p=>String(p.id)===String(id))?.name||'غير محدد'}
function pawClinicOf(id){return window.PawProviderAffiliations?.clinicFor(id)||''}
function pawClinicTag(id){const clinic=pawClinicOf(id);return clinic?'<span class="paw-clinic-label">تابع لعيادة '+html(clinic.replace('عيادة ',''))+'</span>':'';}
function actionLabel(l){if(l.unknown)return t('تأكيد سداد النقل');if(l.action==='client_paid')return t(l.isPaid?'تحديد جهة استلام الدفعة':'تحصيل من العميل');if(l.action==='provider_paid')return t('دفع مستحق الشركة');if(l.action==='commission_received')return t('تحصيل حصة PawApp');return t('مراجعة التسجيل');}
function detail(l){if(l.unknown)return t('سعر النقل ','Transport price: ')+cash(l.total)+t(' — لم تُحدد حالة سداده بعد',' — payment not confirmed');if(l.action==='client_paid')return l.isPaid?t('العميل دافع؛ المطلوب فقط تحديد جهة الاستلام'):t('متبقي على العميل ','Customer balance: ')+cash(l.unpaid);if(l.action==='provider_paid')return t('للشركة عندنا ','Due to provider: ')+cash(l.theirs);if(l.action==='commission_received')return t('لنا عند الشركة ','Due from provider: ')+cash(l.ours);return review(l)||t('مكتمل ماليًا');}
function actionButton(l){if(!mayActOnLine(l))return '';return '<button class="btn primary" type="button" onclick="pawFinanceOpen(\''+l.caseId+'\',\''+l.component+'\')">'+html(actionLabel(l))+'</button>';}
function metric(label,id,value,hint=''){return '<div class="card stat"><span>'+html(t(label))+'</span><b id="'+id+'">'+html(value)+'</b>'+(hint?'<small class="hint">'+html(t(hint))+'</small>':'')+'</div>';}
function summaryCards(s,prefix){return metric('إجمالي الخدمات شامل النقل',prefix+'Total',cash(s.total))+metric('حصة PawApp المحسوبة',prefix+'Share',cash(s.paw),'الحصة لا تتغير عند تحصيلها')+metric('حصص مقدمي الخدمات',prefix+'ProviderShare',cash(s.provider))+metric('حصة PawApp المحصّلة',prefix+'Collected',cash(s.pawCollected))+metric('المدفوع من العملاء',prefix+'Paid',cash(s.paid))+metric('غير المدفوع من العملاء',prefix+'Unpaid',cash(s.unpaid),s.unknownCount?'بالإضافة إلى '+s.unknownCount+' خدمة نقل لم يتأكد سدادها':'')+metric('لنا عند الشركات',prefix+'Ours',cash(s.ours))+metric('للشركات عندنا',prefix+'Theirs',cash(s.theirs));}

/* Home analytics V2: read-only projection of the existing finance model. */
/* LIVE monthly Concierge target: shared per calendar month; read-only finance projection. */
let targetMonth='',targetRows=null,targetError=false,targetSaving=false;
async function loadMonthlyTargets(){
 try{
  const q=await window.PAWAPP_AUTH.client.from('test_monthly_targets').select('month,amount').order('month');
  if(q.error)throw q.error;
  targetRows=new Map((q.data||[]).map(r=>[String(r.month).slice(0,7),F.minor(r.amount)]));targetError=false;
 }catch(e){targetRows=null;targetError=true;console.warn('Monthly target unavailable',e?.message||e);}
}
// Financial scope is shared with the official accounting report. Operational
// workflow status remains independent of whether a customer has paid.
function paidReportRows(lines,from,to,includeHistorical=false){
 const scope=window.PawAccountingPaidScope;
 if(!scope)throw Error('Accounting paid scope unavailable');
 if(from&&to&&from>to)return [];
 return lines.filter(l=>{
  const month=scope.monthOf(l);
  if(!month||!scope.include(l,month))return false;
  if(l.date)return (!from||l.date>=from)&&(!to||l.date<=to);
  // Undated accounting exceptions have a known month, never an invented day.
  return includeHistorical&&(!from||from<=month+'-01')&&(!to||to>=srEnd(month));
 });
}
function monthlyTargetStats(lines,month,today,goal){
 const [y,m]=month.split('-').map(Number);
 const last=new Date(Date.UTC(y,m,0)).getUTCDate(),end=month+'-'+String(last).padStart(2,'0');
 const rows=paidReportRows(lines,month+'-01',end<today?end:today,true);
 const earned=rows.reduce((sum,l)=>sum+l.paw,0n);
 const collected=rows.reduce((sum,l)=>sum+l.pawCollected,0n);
 const remaining=goal>earned?goal-earned:0n;
 const days=today<month+'-01'?last:today>end?0:last-Number(today.slice(8,10))+1;
 const percent=Number(earned*1000n/goal)/10;
 return {earned,collected,remaining,days,percent,daily:days>0?(remaining+BigInt(days)-1n)/BigInt(days):null};
}

/* Booking target calculator: planning only, same paid accounting scope as the saved target. */
let targetBookingMonth='',targetBookingManual='';
function targetBookingEstimate(lines,month,today,stats,manual){
 const end=month+'-'+String(new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate()).padStart(2,'0');
 const rows=paidReportRows(lines,month+'-01',end<today?end:today,true);
 const n=new Set(rows.map(l=>String(l.caseId))).size;
 const earned=rows.reduce((a,l)=>a+l.paw,0n);
 const ceil=(a,b)=>(a+b-1n)/b;
 const avg=n?earned/BigInt(n):null;
 const numerator=manual!==null?manual:earned,denominator=manual!==null?1n:BigInt(n);
 const needed=stats.remaining===0n?0n:numerator>0n&&denominator>0n?ceil(stats.remaining*denominator,numerator):null;
 const daily=needed===null||stats.days<=0?null:ceil(needed,BigInt(stats.days));
 return {n,avg,needed,daily};
}
function targetBookingHtml(lines,month,today,stats){
 if(targetBookingMonth!==month){targetBookingMonth=month;targetBookingManual='';}
 const raw=targetBookingManual,valid=!raw||/^\d{1,9}(?:\.\d{1,3})?$/.test(raw)&&F.minor(raw)>0n;
 const manual=raw&&valid?F.minor(raw):null;
 const x=targetBookingEstimate(lines,month,today,stats,manual);
 const show=n=>n===null||!valid?'—':String(n);
 return '<details id="pawBookingTargetCalc" style="margin-top:12px;border:1px solid #e0e7f0;border-radius:12px;padding:12px"><summary style="cursor:pointer;font-weight:700;color:#17345e">'+html(t('حاسبة الحجوزات لتحقيق الهدف','Booking target calculator'))+'</summary><p class="hint">'+html(t('تقدير حسب متوسط حصة PawApp لكل عملية مدفوعة، وليس سعر العميل.','Estimate based on average PawApp share per paid booking, not the customer price.'))+'</p><div class="grid2"><div><span class="hint">'+html(t('متوسط الحصة الفعلية','Historical average share'))+'</span><b style="display:block;color:#17345e">'+(x.avg===null?'—':html(cash(x.avg)))+'</b><small class="hint">'+x.n+' '+html(t('عملية مدفوعة في الشهر المختار','paid bookings in selected month'))+'</small></div><label class="hint">'+html(t('متوسط حصة افتراضي (اختياري)','Assumed average share (optional)'))+'<input id="pawBookingAvg" type="number" min="0.001" max="999999999.999" step="0.001" value="'+html(raw)+'" placeholder="'+html(t('اتركيه فارغاً للمتوسط الفعلي','Blank uses actual average'))+'" style="display:block;width:100%;box-sizing:border-box"></label></div><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px"><div style="background:#eff6ff;border-radius:10px;padding:10px"><small>'+html(t('الحجوزات الإضافية المطلوبة','Additional bookings needed'))+'</small><b id="pawBookingNeeded" style="display:block;font-size:22px">'+show(x.needed)+'</b></div><div style="background:#edf9f2;border-radius:10px;padding:10px"><small>'+html(t('الحجوزات المطلوبة يومياً','Bookings needed per day'))+'</small><b id="pawBookingDaily" style="display:block;font-size:22px">'+show(x.daily)+'</b></div></div><p class="hint" id="pawBookingCalcNote">'+html(!valid?t('أدخلي مبلغاً موجباً صالحاً.','Enter a valid positive amount.'):stats.days===0?t('الفترة انتهت؛ لا توجد أيام متبقية.','The period has ended; no days remain.'):x.needed===null?t('لا يوجد متوسط موجب لهذا الشهر؛ أدخلي متوسطاً افتراضياً.','No positive average for this month; enter an assumed average.'):t('تقدير تخطيطي مقرب للأعلى، يشمل حصة النقل دون احتساب النقل كحجز منفصل.','Planning estimate rounded up; includes transport share without counting transport as another booking.'))+'</p></details>';
}

function renderMonthlyTarget(){
 const dashboard=el('dashboard'),host=el('admin');if(!dashboard||!host||!model)return;
 let summary=el('pawHomeTargetSummary');if(!summary){summary=document.createElement('section');summary.id='pawHomeTargetSummary';summary.className='card exec-section';dashboard.append(summary);}
 let panel=el('pawMonthlyTarget');
 if(!panel){panel=document.createElement('section');panel.id='pawMonthlyTarget';panel.className='card';panel.style.cssText='margin:0 0 16px;padding:clamp(12px,2vw,22px);min-width:0';const title=host.querySelector('.title');if(!title)return;title.after(panel);}
 const today=localDate();if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(targetMonth))targetMonth=today.slice(0,7);
 const canEdit=window.PAWAPP_AUTH?.access?.role==='admin';
 panel.hidden=!canEdit;
 const heading='<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><h2 style="margin:0">'+html(t('الهدف الشهري للكونسيرج','Concierge monthly target'))+'</h2><label class="hint">'+html(t('الشهر','Month'))+' <input type="month" id="pawTargetMonth" value="'+html(targetMonth)+'" min="2000-01" max="2099-12" style="max-width:155px"></label></div>';
 if(targetError||!targetRows){summary.innerHTML='<h2>'+html(t('الهدف الشهري','Monthly target'))+'</h2><p class="hint">'+html(t('الهدف غير متاح حالياً','Target currently unavailable'))+'</p>';panel.innerHTML=heading+'<p class="hint">'+html(t('تعذر تحميل الأهداف الشهرية. حدّثي الصفحة للمحاولة مرة أخرى.','Monthly targets unavailable. Refresh to retry.'))+'</p>';el('pawTargetMonth').onchange=e=>{targetMonth=e.target.value;renderMonthlyTarget()};return;}
 const configured=targetRows.has(targetMonth),goal=targetRows.get(targetMonth)??10000000n;
 const x=monthlyTargetStats(model.lines,targetMonth,today,goal);
 const pct=Math.min(100,x.percent);
 summary.innerHTML='<div class="exec-target-head"><h2 style="margin:0">'+html(t('الهدف الشهري','Monthly target'))+'</h2><span class="hint">'+html(targetMonth)+'</span></div><div class="exec-target-head" style="margin-top:8px"><b style="font-size:22px;color:#19386c">'+x.percent.toFixed(1)+'%</b><span style="font-size:12px">'+html(cash(x.earned))+' / '+html(cash(goal))+'</span></div><div role="progressbar" aria-label="'+html(t('تحقيق الهدف الشهري','Monthly target progress'))+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct+'" style="height:8px;background:#e5edf8;border-radius:9px;overflow:hidden;margin:8px 0"><div style="height:100%;width:'+pct+'%;background:#16834f"></div></div><div class="exec-target-meta"><span>'+html(t('المتبقي: ','Remaining: '))+'<b>'+html(cash(x.remaining))+'</b></span>'+(canEdit?'<button type="button" class="btn soft" id="pawOpenTargetAdmin" style="font-size:12px;padding:6px 9px">'+html(t('إدارة الهدف','Manage target'))+'</button>':'')+'</div>';
 if(el('pawOpenTargetAdmin'))el('pawOpenTargetAdmin').onclick=async()=>{epTab='settings';await window.showPage('admin');el('pawMonthlyTarget')?.scrollIntoView({block:'start'});};
 const calcWasOpen=el('pawBookingTargetCalc')?.open||false;
 const cell=(ar,en,value)=>'<div style="background:#f3f6fa;padding:12px;border-radius:10px;min-width:0"><div class="hint">'+html(t(ar,en))+'</div><b style="display:block;font-size:clamp(15px,2vw,22px);overflow-wrap:anywhere;margin-top:5px">'+html(value)+'</b></div>';
 panel.innerHTML=heading+
 '<div style="display:flex;justify-content:space-between;align-items:end;gap:10px;flex-wrap:wrap;margin-top:12px"><div><div class="hint">'+html(t('حصة PawApp من الخدمات المدفوعة','PawApp share of paid services'))+'</div><b style="font-size:clamp(22px,3vw,32px);color:#0c3b78">'+html(cash(x.earned))+'</b><span class="hint"> / '+html(cash(goal))+'</span></div><b style="font-size:22px;color:#166534">'+x.percent.toFixed(1)+'%</b></div>'+
 '<div role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct+'" style="height:12px;background:#e5edf8;border-radius:9px;overflow:hidden;margin:12px 0"><div style="height:100%;width:'+pct+'%;background:#16834f;border-radius:9px"></div></div>'+
 '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px">'+cell('المتبقي للهدف','Remaining to target',cash(x.remaining))+cell('الأيام المتاحة (تشمل اليوم)','Days available (including today)',String(x.days))+cell('المطلوب يومياً','Required daily',x.daily===null?'—':cash(x.daily))+cell('الحصة المحصلة حسب السجلات','Collected share per records',cash(x.collected))+'</div>'+
 '<p class="hint">'+html(t('حسب نفس أساس تقرير المحاسب: العمليات المسددة بالكامل بجهة دفع محددة، مع الاستثناءات الشهرية المعتمدة. يشمل النقل ولا يعني اكتمال التنفيذ أو صافي الربح أو التحصيل البنكي. مستقل عن الفلاتر أدناه.','Same paid accounting scope: fully paid services with known payment recipient and existing monthly exceptions. Includes transport, not proof of completion, net profit or bank receipts. Independent of filters below.'))+'</p>'+
 '<p class="hint">'+html(configured?t('الهدف محفوظ لهذا الشهر.','Saved target for this month.'):t('الهدف الافتراضي لهذا الشهر: 10,000 د.ك.','Default target for this month: 10,000 DK.'))+'</p>'+
 (canEdit?'<div style="display:flex;gap:8px;align-items:end;flex-wrap:wrap"><label class="hint" style="flex:1;min-width:130px">'+html(t('تعديل هدف الشهر','Edit monthly target'))+'<input id="pawTargetAmount" type="number" min="0.001" max="999999999.999" step="0.001" value="'+F.format(goal)+'" style="display:block;width:100%;box-sizing:border-box"></label><button id="pawTargetSave" class="btn primary" type="button"'+(targetSaving?' disabled':'')+'>'+html(t('حفظ الهدف','Save target'))+'</button></div><div id="pawTargetMessage" class="hint" role="status"></div>':'');
 panel.insertAdjacentHTML('beforeend',targetBookingHtml(model.lines,targetMonth,today,x));
 if(el('pawBookingTargetCalc'))el('pawBookingTargetCalc').open=calcWasOpen;
 if(el('pawBookingAvg'))el('pawBookingAvg').onchange=e=>{targetBookingManual=e.target.value;renderMonthlyTarget();if(el('pawBookingTargetCalc'))el('pawBookingTargetCalc').open=true;};
 el('pawTargetMonth').onchange=e=>{targetMonth=e.target.value;renderMonthlyTarget()};
 if(el('pawTargetSave'))el('pawTargetSave').onclick=async()=>{
  if(targetSaving||window.PAWAPP_AUTH?.access?.role!=='admin')return;
  const month=targetMonth,raw=v('pawTargetAmount');let amount;
  try{if(!/^\d+(?:\.\d{1,3})?$/.test(raw))throw Error();amount=F.minor(raw);if(amount<=0n||amount>999999999999n)throw Error();}catch(e){set('pawTargetMessage',t('أدخلي هدفاً صحيحاً أكبر من صفر وبحد أقصى ثلاث منازل عشرية.','Enter a positive target with at most three decimal places.'));return;}
  targetSaving=true;el('pawTargetSave').disabled=true;
  try{const q=await window.PAWAPP_AUTH.client.from('test_monthly_targets').upsert({month:month+'-01',amount:F.format(amount),updated_at:new Date().toISOString()},{onConflict:'month'});if(q.error)throw q.error;await loadMonthlyTargets();renderMonthlyTarget();if(targetMonth===month)set('pawTargetMessage',t('تم حفظ الهدف لهذا الشهر.','Monthly target saved.'));}catch(e){set('pawTargetMessage',t('تعذر حفظ الهدف.','Unable to save target.'));}finally{targetSaving=false;if(el('pawTargetSave'))el('pawTargetSave').disabled=false;}
 };
}


/* Customer demand analytics: read-only, based on distinct bookings and normalized phones. */
function caNormalize(value){
 return String(value??'').normalize('NFKC').toLowerCase().replace(/[\u064b-\u065f\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
const caAreas=[
 ['capital','العاصمة','Capital',[
 ['قرطبة','Qurtuba','qortuba','قرطبه'],['الشويخ','Shuwaikh','shweikh'],['العديلية','Adailiya','adailiyah'],['الروضة','Rawda','rawdah'],['كيفان','Kaifan','keifan'],['الدسمة','Dasma','dasmah'],['الدعية','Daiya','daiyah'],['الفيحاء','Faiha','faihaa'],['الخالدية','Khaldiya','khaldiyah'],['اليرموك','Yarmouk'],['السرة','Surra','surrah'],['النزهة','Nuzha'],['الشامية','Shamiya','shamiyah'],['الدوحة','Doha'],['الصليبيخات','Sulaibikhat','sulaibikhat'],['بنيد القار','Bneid Al Gar','bneid al qar'],['شرق','Sharq'],['الدسور','Dasour']]],
 ['hawalli','حولي','Hawalli',[
 ['حولي','Hawalli','hawally'],['السالمية','Salmiya','salmiyah'],['الرميثية','Rumaithiya','rumaithiyah'],['الجابرية','Jabriya','jabriya'],['بيان','Bayan'],['مشرف','Mishref','mushrif'],['سلوى','Salwa'],['الشعب','Shaab'],['السلام','Salam'],['حطين','Hateen','hitteen'],['الزهراء','Zahra','zahraa'],['الشهداء','Shuhada'],['الصديق','Siddiq'],['البدع','Bidaa','bida']]],
 ['farwaniya','الفروانية','Farwaniya',[
 ['الفروانية','Farwaniya','farwaniyah'],['خيطان','Khaitan','khetan'],['جليب الشيوخ','Jleeb Al Shuyoukh','jleeb'],['العارضية','Ardiya','ardhiya'],['الرابية','Rabiya'],['الرحاب','Rehab'],['العمرية','Omariya','omariyah'],['الأندلس','Andalus'],['الفردوس','Firdous'],['إشبيلية','Ishbiliya','ishbiliyah'],['صباح الناصر','Sabah Al Nasser'],['عبدالله المبارك','Abdullah Al Mubarak']]],
 ['mubarak','مبارك الكبير','Mubarak Al-Kabeer',[
 ['مبارك الكبير','Mubarak Al Kabeer','mubarak al kabir'],['القرين','Qurain','qareen'],['القصور','Qusour','qusor'],['العدان','Adan'],['صباح السالم','Sabah Al Salem'],['المسيلة','Messila','masayel'],['الفنيطيس','Funaitees','fnaitees'],['أبو الحصانية','Abu Al Hasaniya'],['أبو فطيرة','Abu Fatira','abu fatirah']]],
 ['ahmadi','الأحمدي','Ahmadi',[
 ['الأحمدي','Ahmadi'],['الفحيحيل','Fahaheel','fahahel'],['المنقف','Mangaf'],['الفنطاس','Fintas'],['العقيلة','Egaila','aqeela'],['أبو حليفة','Abu Halifa','abu hulaifa'],['المهبولة','Mahboula','mahbula'],['الرقة','Riqqa'],['هدية','Hadiya'],['الصباحية','Sabahiya'],['الظهر','Dhaher','daher'],['علي صباح السالم','Ali Sabah Al Salem','um al hayman','أم الهيمان'],['الوفرة','Wafra'],['الخيران','Khiran'],['صباح الأحمد','Sabah Al Ahmad'],['جابر العلي','Jaber Al Ali'],['فهد الأحمد','Fahad Al Ahmad']]],
 ['jahra','الجهراء','Jahra',[
 ['الجهراء','Jahra'],['سعد العبدالله','Saad Al Abdullah','saad al abdullah'],['العيون','Oyoun','ayoun'],['النسيم','Naseem'],['النعيم','Naeem'],['القصر','Qasr'],['تيماء','Taima'],['الصليبية','Sulaibiya','sulaibiyah'],['كبد','Kabd','kabad']]]
];
function caArea(value){
 const raw=caNormalize(value);
 if(!raw)return null;
 const padded=' '+raw+' ',hits=[];
 for(const [gov,ga,ge,areas] of caAreas)for(const [ar,en,...aliases] of areas){
  const words=[ar,en,...aliases].map(caNormalize).filter(Boolean);
  const match=words.filter(w=>padded.includes(' '+w+' ')).sort((a,b)=>b.length-a.length)[0];
  if(match)hits.push({gov,ga,ge,ar,en,match});
 }
 // Prefer the full name over a shorter contained locality, never guess between unrelated matches.
 const best=hits.filter(h=>!hits.some(k=>k!==h&&k.match.length>h.match.length&&(' '+k.match+' ').includes(' '+h.match+' ')));
 return best.length===1?best[0]:null;
}
function caSpecies(value){
 const raw=caNormalize(value).replace(/\d+/g,' ').replace(/\s+/g,' ').trim();
 if(!raw||/^(unknown|n a|null|غير محدد|غير معروف)$/.test(raw))return 'unknown';
 const found=[];
 if(/(?:^| )(?:cat|cats|قط|قطه|قطط|بس|بسه|بساس)(?: |$)/.test(raw))found.push('cat');
 if(/(?:^| )(?:dog|dogs|كلب|كلبه|كلاب)(?: |$)/.test(raw))found.push('dog');
 if(/(?:^| )(?:bird|birds|brid|طير|طيور|طائر|عصفور)(?: |$)/.test(raw))found.push('bird');
 if(/(?:^| )(?:rabbit|rabbits|rubbit|ارنب|ارانب)(?: |$)/.test(raw))found.push('rabbit');
 return found.length>1?'mixed':found[0]||'other';
}
function caBuild(cases,caseIds,from,to,phoneKey){
 const history=new Map(),selected=new Map(),species=new Map(),areas=new Map(),govs=new Map();
 const bump=(map,key,label)=>{if(!map.has(key))map.set(key,{...label,n:0});map.get(key).n++;};
 let unknownPhone=0,unknownArea=0,missingArea=0,breedCount=0;
 for(const c of cases){
  if(c.workflow_status==='cancelled')continue;
  const p=phoneKey(c.client_phone),day=String(c.service_date||'').slice(0,10),valid=/^\d{4}-\d{2}-\d{2}$/.test(day);
  if(p&&(!to||!valid||day<=to)){if(!history.has(p))history.set(p,{first:'',undated:false,n:0});const h=history.get(p);h.n++;if(!valid)h.undated=true;else if(!h.first||day<h.first)h.first=day;}
  if(!caseIds.has(String(c.id)))continue;
  if(p)selected.set(p,(selected.get(p)||0)+1);else unknownPhone++;
  bump(species,caSpecies(c.pet_type),{});
  const a=caArea(c.location);
  if(a){bump(areas,a.gov+'|'+a.en,a);bump(govs,a.gov,a);}
  else if(!String(c.location||'').trim())missingArea++;else unknownArea++;
  if(String(c.breed||'').trim())breedCount++;
 }
 let fresh=0,returning=0,uncertain=0,repeated=0;
 for(const [p,n] of selected){const h=history.get(p);if(n>1)repeated++;if(!h||h.undated||!h.first){uncertain++;continue;}if(from&&h.first<from)returning++;else fresh++;}
 const sort=m=>[...m.entries()].map(([key,x])=>({key,...x})).sort((a,b)=>b.n-a.n||a.key.localeCompare(b.key));
 return {customers:selected.size,fresh,returning,uncertain,repeated,unknownPhone,species:sort(species),areas:sort(areas),govs:sort(govs),unknownArea,missingArea,breedCount,cases:caseIds.size};
}
function caRender(ca,from,to,tr){
 const labels={cat:['قطط','Cats'],dog:['كلاب','Dogs'],bird:['طيور','Birds'],rabbit:['أرانب','Rabbits'],mixed:['أكثر من نوع','Mixed species'],other:['أخرى / غير مصنفة','Other / unclassified'],unknown:['غير محدد','Unknown']};
 const small=(a,b,n,tone='total')=>'<div class="ha-kpi" data-tone="'+tone+'"><span class="hint">'+html(tr(a,b))+'</span><b>'+n+'</b></div>';
 const bars=(items,label,color)=>items.map(x=>'<div style="display:flex;justify-content:space-between;gap:8px;font-size:13px"><span>'+html(label(x))+'</span><b>'+x.n+'</b></div><div class="ha-bar"><i style="width:'+(100*x.n/Math.max(1,ca.cases))+'%;background:'+color+'"></i></div>').join('')||'<p class="hint">'+html(tr('لا توجد بيانات','No data'))+'</p>';
 const geo=ca.areas.slice(0,8),rest=ca.areas.slice(8);
 return '<details id="pawCustomerAnalytics" class="ha-block" style="margin-top:14px"><summary style="cursor:pointer;font-weight:800;font-size:17px;color:#17345e">'+html(tr('تحليل العملاء والحيوانات والمناطق','Customers, pets & areas'))+'</summary><p class="hint">'+html(tr('حسب الفلاتر أعلاه، من العمليات غير الملغاة. لا تُحسب خدمة النقل كعملية إضافية.','Uses the filters above, non-cancelled cases only. Transport is not counted as another booking.'))+'</p><div class="ha-kpis">'+small('عملاء مختلفون','Distinct customers',ca.customers)+small('أكثر من عملية بالفترة','Multiple bookings in period',ca.repeated,'collected')+(from?small('جدد حسب أول سجل','New by first recorded booking',ca.fresh,'collected')+small('راجعون من فترة سابقة','Returning from earlier periods',ca.returning,'paw'):small('بداية الفترة غير محددة','No start date selected','—','remain'))+'</div><p class="hint">'+html(tr('عمليات بدون هاتف صالح: ','Cases without valid phone: '))+ca.unknownPhone+' · '+html(tr('عملاء بتاريخ غير مكتمل: ','Customers with incomplete dates: '))+ca.uncertain+'</p><div class="ha-grid"><div class="ha-block"><h3>'+html(tr('الطلبات حسب نوع الحيوان','Bookings by pet type'))+'</h3>'+bars(ca.species,x=>tr(...labels[x.key]),'#83cba5')+'<p class="hint">'+html(tr('عدد العمليات وليس عدد الحيوانات الفريدة. السلالة مسجلة في ','Booking counts, not unique pets. Breed recorded in '))+ca.breedCount+' / '+ca.cases+'</p></div><div class="ha-block"><h3>'+html(tr('الطلبات حسب المحافظة المسجلة','Bookings by recorded governorate'))+'</h3>'+bars(ca.govs,x=>tr(x.ga,x.ge),'#80b5ed')+'<p class="hint">'+html(tr('موقع غير مصنف: ','Unclassified location: '))+ca.unknownArea+' · '+html(tr('موقع غير مسجل: ','Missing location: '))+ca.missingArea+'</p></div></div><div class="ha-block" style="margin-top:10px"><h3>'+html(tr('أكثر المناطق طلباً','Top recorded areas'))+'</h3>'+bars(geo,x=>tr(x.ar,x.en),'#b5a0e5')+(rest.length?'<details><summary>'+html(tr('بقية المناطق','More areas'))+'</summary>'+bars(rest,x=>tr(x.ar,x.en),'#b5a0e5')+'</details>':'')+'<p class="hint">'+html(tr('تصنيف من خانة المنطقة/الموقع فقط، وليس عنوان سكن موثقاً. المواقع غير الواضحة لا تُخمن.','Classification uses the recorded location field, not a verified home address. Ambiguous locations are not guessed.'))+'</p></div></details>';
}


/* Historical provider/service comparison, read-only; no tariff or settlement changes. */
let paService='',paSort='price';
function paBuild(lines,today){
 const demand=new Map(),offers=new Map(),seen=new Set(),invalid=new Set();
 for(const l of lines){
  if(l.cancelled||l.component!=='main'||!l.caseId)continue;
  const id=String(l.caseId);if(seen.has(id))continue;seen.add(id);
  const name=String(l.service||'').trim(),key=name.toLowerCase().replace(/\s+/g,' ');
  if(!key)continue;
  if(!demand.has(key))demand.set(key,{key,name,n:0,completed:0});const d=demand.get(key);d.n++;
  if(!['appointment_completed','payment_completed','closed'].includes(l.raw?.workflow_status)||!l.date||l.date>today)continue;
  d.completed++;
  if(!l.providerId||typeof l.total!=='bigint'||l.total<=0n||l.issues?.some(x=>['invalid_price','price_split_mismatch','unpriced_service'].includes(x))){invalid.add(id);continue;}
  if(!offers.has(key))offers.set(key,new Map());const providers=offers.get(key),pid=String(l.providerId);
  if(!providers.has(pid))providers.set(pid,{pid,n:0,total:0n,paw:0n,provider:0n,min:l.total,max:l.total,latest:''});
  const p=providers.get(pid);p.n++;p.total+=l.total;p.paw+=l.paw;p.provider+=l.provider;
  if(l.total<p.min)p.min=l.total;if(l.total>p.max)p.max=l.total;if(l.date>p.latest)p.latest=l.date;
 }
 const services=[...demand.values()].sort((a,b)=>b.n-a.n||a.name.localeCompare(b.name));
 const avg=(sum,n)=>(sum+BigInt(n)/2n)/BigInt(n);
 const groups=new Map([...offers].map(([key,m])=>[key,[...m.values()].map(p=>({...p,avg:avg(p.total,p.n),avgPaw:avg(p.paw,p.n),avgProvider:avg(p.provider,p.n)}))]));
 return {services,groups,invalid:invalid.size};
}
function paRender(data,tr){
 const opts=data.services.filter(x=>data.groups.has(x.key));
 if(!opts.some(x=>x.key===paService))paService=opts.find(x=>data.groups.get(x.key).length>1)?.key||opts[0]?.key||'';
 const rows=(data.groups.get(paService)||[]).slice().sort((a,b)=>paSort==='demand'?b.n-a.n:paSort==='share'?(a.avgPaw>b.avgPaw?-1:a.avgPaw<b.avgPaw?1:0):(a.avg<b.avg?-1:a.avg>b.avg?1:0));
 const td=x=>'<td style="padding:8px;white-space:normal">'+html(x)+'</td>';
 const name=p=>providerName(p.pid)+(pawClinicOf(p.pid)?' — '+pawClinicOf(p.pid):'');
 const top=data.services.slice(0,5),more=data.services.slice(5);
 const demandRow=x=>'<div style="display:flex;justify-content:space-between;gap:8px;font-size:13px"><span>'+html(x.name)+'</span><b>'+x.n+'</b></div><div class="ha-bar"><i style="width:'+100*x.n/Math.max(1,top[0]?.n||1)+'%;background:#80b5ed"></i></div>';
 return '<details id="pawProviderAnalytics" class="ha-block" style="margin-top:14px"><summary style="cursor:pointer;font-weight:800;font-size:17px;color:#17345e">'+html(tr('تحليل الشركات والأطباء والخدمات','Provider, doctor & service analytics'))+'</summary><p class="hint">'+html(tr('حسب الفلاتر أعلاه. الخدمة الأساسية فقط، من دون النقل.','Uses the filters above. Main service only, excluding transport.'))+'</p><div class="ha-block"><h3>'+html(tr('الخدمات الأكثر طلباً','Most requested services'))+'</h3>'+(top.map(demandRow).join('')||'<p class="hint">'+html(tr('لا توجد بيانات','No data'))+'</p>')+(more.length?'<details><summary>'+html(tr('عرض بقية الخدمات','More services'))+'</summary>'+more.map(demandRow).join('')+'</details>':'')+'</div><h3 style="margin-top:16px">'+html(tr('مقارنة أسعار الخدمة المسجلة','Recorded service price comparison'))+'</h3><div class="grid2"><label class="field">'+html(tr('الخدمة','Service'))+'<select id="paServiceSelect" '+(opts.length?'':'disabled')+'>'+(opts.length?opts.map(x=>'<option value="'+html(x.key)+'" '+(x.key===paService?'selected':'')+'>'+html(x.name)+'</option>').join(''):'<option value="">'+html(tr('لا توجد خدمات مكتملة للمقارنة','No completed services to compare'))+'</option>')+'</select></label><label class="field">'+html(tr('ترتيب حسب','Sort by'))+'<select id="paSortSelect">'+[['price','السعر الأقل','Lowest average price'],['share','أعلى متوسط حصة PawApp','Highest average PawApp share'],['demand','عدد العمليات','Booking count']].map(([k,a,b])=>'<option value="'+k+'" '+(k===paSort?'selected':'')+'>'+html(tr(a,b))+'</option>').join('')+'</select></label></div>'+(rows.length?'<div style="overflow-x:auto;max-width:100%"><table style="width:100%;min-width:660px;text-align:start"><thead><tr>'+[['مقدم الخدمة','Provider'],['عمليات مكتملة','Completed'],['متوسط سعر العميل','Avg. customer price'],['نطاق السعر','Price range'],['متوسط حصة المزوّد','Avg. provider share'],['متوسط حصة PawApp','Avg. PawApp share'],['آخر خدمة','Latest service']].map(([a,b])=>'<th style="padding:8px;text-align:start">'+html(tr(a,b))+'</th>').join('')+'</tr></thead><tbody>'+rows.map(p=>'<tr>'+[name(p),p.n,cash(p.avg),cash(p.min)+' – '+cash(p.max),cash(p.avgProvider),cash(p.avgPaw),calDate(p.latest)].map(td).join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="hint">'+html(tr('لا توجد حجوزات مكتملة بأسعار صالحة للمقارنة.','No completed bookings with valid prices to compare.'))+'</p>')+(rows.length===1?'<p class="hint">'+html(tr('مقدم واحد فقط ضمن الفلاتر الحالية؛ لا توجد مقارنة بين مزودين.','Only one provider matches the current filters. No cross-provider comparison.'))+'</p>':'')+'<p class="hint">'+html(tr('متوسطات تاريخية للحجوزات المكتملة ذات التسعير الصالح، وليست عروض أسعار حالية. قد تختلف الباقات والتفاصيل حتى لو تطابق الاسم. الحصة ليست صافي ربح. عمليات مكتملة مستبعدة لنقص السعر أو المزوّد: ','Historical averages of completed, valid-priced bookings, not current quotes. Package details may differ even when the service name matches. Share is not net profit. Completed cases excluded for missing/invalid prices or providers: '))+data.invalid+'</p></details>';
}

// One shared, read-only classification for the executive and marketing views.
function pawAnalyticsSourceKey(value){
 const raw=String(value||'').trim().toLowerCase().replace(/[\s_-]+/g,'');
 const aliases={tiktok:'tiktok',instagram:'instagram',facebook:'facebook',snapchat:'snapchat',youtube:'youtube',whatsapp:'whatsapp',whatsappquick:'whatsapp',phonecall:'phone','استشارههاتفيه':'phone','استشارةهاتفية':'phone',manualtest:'manual',manual:'manual',historicalexcel:'excel',referral:'referral',existingcustomer:'existing',google:'google',googleads:'google',bookingform:'form',bookingformtest:'form',petinfo:'form',petinformationform:'form',template:'form','واتساب':'whatsapp','واتسآب':'whatsapp','انستقرام':'instagram','إنستغرام':'instagram','إنستقرام':'instagram','فيسبوك':'facebook','سنابشات':'snapchat','تيكتوك':'tiktok','يوتيوب':'youtube','توصية':'referral'};
 return Object.prototype.hasOwnProperty.call(aliases,raw)?aliases[raw]:'unknown';
}
function pawAnalyticsSourceGroup(key){
 if(['tiktok','instagram','facebook','snapchat','youtube'].includes(key))return 'social';
 if(['manual','excel'].includes(key))return 'internal';
 return key;
}
window.PawAnalyticsSourceKey=pawAnalyticsSourceKey;
window.PawAnalyticsSourceGroup=pawAnalyticsSourceGroup;

let execRankKey='providerFees';
function execMount(id,page,markup,allowed=true){
 const host=el(page);let pane=el(id);
 if(!allowed||!host){pane?.remove();return null;}
 if(!pane){pane=document.createElement('section');pane.id=id;pane.className='card exec-secondary';pane.style.cssText='margin:12px 0;padding:14px;min-width:0';const title=host.querySelector('.title');if(title)title.after(pane);else host.append(pane);}
 const opened=[...pane.querySelectorAll('details')].map(d=>d.open);
 pane.dir=(window.PawI18n?.language||'ar')==='en'?'ltr':'rtl';pane.innerHTML=markup;
 [...pane.querySelectorAll('details')].forEach((d,i)=>{if(opened[i])d.open=true;});
 return pane;
}
function renderHomeAnalytics(){
 const host=el('dashboard');if(!host||!model)return;
 let panel=el('pawHomeAnalytics');
 if(!panel){
  panel=document.createElement('section');panel.id='pawHomeAnalytics';panel.className='card';
  panel.style.cssText='margin:0 0 20px;padding:clamp(12px,2vw,24px);min-width:0;max-width:100%;overflow:hidden';
  const title=host.querySelector('.title');if(!title)return;title.after(panel);
  panel.innerHTML='<style>#pawHomeAnalytics .ha-controls{display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:12px 0}#pawHomeAnalytics .ha-controls label{display:grid;gap:4px;font-size:12px;flex:1;min-width:115px}#pawHomeAnalytics select,#pawHomeAnalytics input{width:100%;min-width:0;padding:8px;border:1px solid #dbe2ed;border-radius:8px;background:white;color:#10233d}#pawHomeAnalytics .ha-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}#pawHomeAnalytics .ha-kpi{background:#f4f7fb;border-radius:12px;padding:12px;min-width:0}#pawHomeAnalytics .ha-kpi b{display:block;font-size:19px;margin-top:8px;overflow-wrap:anywhere}#pawHomeAnalytics .ha-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:16px}:is(#pawHomeAnalytics,#pawHomeSources) .ha-block{border:1px solid #e3e9f0;border-radius:12px;padding:12px;min-width:0}#pawHomeAnalytics .ha-bar{height:8px;background:#e5edf8;border-radius:8px;overflow:hidden;margin:5px 0 12px}#pawHomeAnalytics .ha-bar i{display:block;height:100%;background:#0c3b78;border-radius:8px}#pawHomeAnalytics .ha-chart{display:flex;gap:8px;overflow-x:auto;align-items:end;padding:12px 0;direction:ltr}#pawHomeAnalytics .ha-col{flex:1 0 48px;text-align:center;font-size:10px;min-width:48px}#pawHomeAnalytics .ha-bars{height:110px;display:flex;align-items:end;justify-content:center;gap:3px}#pawHomeAnalytics .ha-bars i{width:14px;display:block;border-radius:4px 4px 0 0;background:#0c3b78}#pawHomeAnalytics .ha-bars i+ i{background:#16834f}@media(max-width:650px){#pawHomeAnalytics .ha-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}#pawHomeAnalytics .ha-grid{grid-template-columns:1fr}}#dashboard{max-width:1500px;margin-inline:auto;min-width:0}#pawHomeAnalytics .ha-controls{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px;background:#f5f7fa;padding:12px;border-radius:12px}#pawHomeAnalytics .ha-controls label{min-width:0}#pawHomeAnalytics .ha-controls input,#pawHomeAnalytics .ha-controls select{min-height:42px;font-size:14px;box-sizing:border-box}#pawHomeAnalytics .ha-kpis{gap:12px}#pawHomeAnalytics .ha-kpi{border-top:4px solid #64748b;padding:14px}#pawHomeAnalytics .ha-kpi b{font-size:clamp(15px,1.65vw,25px);font-variant-numeric:tabular-nums}#pawHomeAnalytics .ha-kpi[data-tone=total]{background:#eff6ff;border-color:#3267ae;color:#24538a}#pawHomeAnalytics .ha-kpi[data-tone=paw]{background:#eaf2ff;border-color:#0c3b78;color:#0c3b78}#pawHomeAnalytics .ha-kpi[data-tone=collected]{background:#edf9f2;border-color:#16834f;color:#166534}#pawHomeAnalytics .ha-kpi[data-tone=remain]{background:#fff9db;border-color:#e0b400;color:#715b00}:is(#pawHomeAnalytics,#pawHomeSources) .ha-block{padding:16px;min-width:0}:is(#pawHomeAnalytics,#pawHomeSources) .ha-block h3{font-size:15px;line-height:1.5}#pawHomeAnalytics .ha-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}#pawHomeAnalytics .ha-chart{max-width:100%;scrollbar-width:thin;overscroll-behavior-inline:contain}#pawHomeAnalytics .ha-col{flex:1 0 65px;font-variant-numeric:tabular-nums;font-size:11px}#pawHomeAnalytics .ha-bars{height:155px}#pawHomeAnalytics .ha-bars i{background:#0c3b78;width:18px}#pawHomeAnalytics .ha-bars i+i{background:#83cba5}#pawHomeAnalytics .ha-rank{border-top:4px solid var(--rank)}#pawHomeAnalytics .ha-rank .ha-bar i{background:var(--rank)}#pawHomeAnalytics .ha-rank .ha-bar{height:9px;margin-bottom:14px}#pawHomeAnalytics .ha-rank summary,#pawHomeAnalytics .ha-comparison summary,#pawHomeDetails summary{cursor:pointer;font-weight:700;padding:6px 0;line-height:1.6}#pawHomeAnalytics .ha-rank details{border-top:1px solid #e3e9f0;margin-top:8px;padding-top:6px}#pawHomeAnalytics .ha-rank .ha-rank-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:13px}#pawHomeAnalytics .ha-rank .ha-rank-row span{min-width:0;overflow-wrap:anywhere}#pawHomeAnalytics .ha-rank .ha-rank-row b{white-space:nowrap;font-size:12px}#pawHomeDetails>.cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}#pawHomeDetails>.card{margin-top:10px}#dashboard>.cards .card{min-width:0;overflow-wrap:anywhere}@media(max-width:1050px){#pawHomeAnalytics .ha-controls{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:650px){#pawHomeAnalytics .ha-controls{grid-template-columns:repeat(2,minmax(0,1fr));padding:8px;gap:8px}#pawHomeAnalytics .ha-grid{grid-template-columns:minmax(0,1fr);gap:10px}#pawHomeAnalytics .ha-kpis,#pawHomeDetails>.cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#pawHomeAnalytics .ha-kpi{padding:10px}:is(#pawHomeAnalytics,#pawHomeSources) .ha-block{padding:12px}#pawHomeAnalytics .ha-bars{height:125px}#pawHomeAnalytics .ha-col{flex-basis:58px}#pawHomeAnalytics .ha-controls input[type=date]{font-size:12px}#dashboard>.cards{grid-template-columns:repeat(2,minmax(0,1fr))!important}}@media(max-width:360px){#pawHomeAnalytics .ha-controls{grid-template-columns:minmax(0,1fr)}#pawHomeAnalytics .ha-kpi b{font-size:14px}}:is(#pawHomeAnalytics,#pawHomeSources) .ha-source-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr);align-items:center;gap:20px;padding:16px 0}:is(#pawHomeAnalytics,#pawHomeSources) .ha-donut{width:min(230px,100%);aspect-ratio:1;border-radius:50%;display:grid;place-items:center;margin:auto}:is(#pawHomeAnalytics,#pawHomeSources) .ha-donut>div{width:68%;aspect-ratio:1;background:white;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center}:is(#pawHomeAnalytics,#pawHomeSources) .ha-donut b{font-size:32px;color:#0c3b78}:is(#pawHomeAnalytics,#pawHomeSources) .ha-legend>div{display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid #e3e9f0;font-size:13px}:is(#pawHomeAnalytics,#pawHomeSources) .ha-legend i,:is(#pawHomeAnalytics,#pawHomeSources) .ha-source-dot{display:inline-block;width:12px;height:12px;border-radius:3px;flex:none;margin-inline-end:4px}:is(#pawHomeAnalytics,#pawHomeSources) .ha-legend span{flex:1;overflow-wrap:anywhere}:is(#pawHomeAnalytics,#pawHomeSources) .ha-legend b{white-space:nowrap}:is(#pawHomeAnalytics,#pawHomeSources) .ha-source-table{overflow-x:auto;max-width:100%;margin-top:12px}:is(#pawHomeAnalytics,#pawHomeSources) .ha-source-table table{min-width:560px}:is(#pawHomeAnalytics,#pawHomeSources) .ha-source-table th,:is(#pawHomeAnalytics,#pawHomeSources) .ha-source-table td{text-align:start} @media(max-width:650px){:is(#pawHomeAnalytics,#pawHomeSources) .ha-source-layout{grid-template-columns:minmax(0,1fr);gap:12px}:is(#pawHomeAnalytics,#pawHomeSources) .ha-donut{width:185px}}</style><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h2 id="haTitle" style="margin:0;font-size:20px"></h2></div><div class="ha-controls"><label><span id="haPeriodLabel"></span><select id="haPeriod"></select></label><label><span id="haFromLabel"></span><input id="haFrom" type="date"></label><label><span id="haToLabel"></span><input id="haTo" type="date"></label><label><span id="haProviderLabel"></span><select id="haProvider"></select></label><label><span id="haServiceLabel"></span><select id="haService"></select></label><label><span id="haGroupLabel"></span><select id="haGroup"></select></label></div><div id="haResults"></div>';
  panel.querySelector('style').textContent=panel.querySelector('style').textContent.replaceAll('#pawHomeAnalytics .ha-',':is(#pawHomeAnalytics,#pawHomeRankings) .ha-');
  panel.querySelector('style').textContent+='#pawHomeRankings .ha-block{border:1px solid #e3e9f0;border-radius:12px;padding:14px;min-width:0}#dashboard .exec-disclosure{margin:12px 0;border:1px solid #dbe2ed;border-radius:12px;padding:14px;min-width:0}#dashboard .exec-disclosure>summary{font-weight:750;cursor:pointer;color:#19386c}#dashboard .exec-disclosure[open]>summary{margin-bottom:12px}#pawHomeAnalytics .ha-controls input[type=date]{display:block;box-sizing:border-box;max-width:100%;min-width:0;-webkit-min-logical-width:0}#pawHomeAnalytics .ha-controls label{min-width:0}#dashboard .exec-disclosure .card{margin:8px 0}#dashboard .exec-disclosure .cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}#dashboard .exec-disclosure .cards .card{min-width:0;overflow-wrap:anywhere}#pawHomeAnalytics .ha-controls{grid-template-columns:repeat(3,minmax(0,1fr))}#pawHomeAnalytics .ha-controls label[data-advanced]{display:none}#pawHomeAnalytics .ha-controls[data-advanced=true] label[data-advanced]{display:grid}#pawHomeAnalytics .ha-controls .btn{min-width:0;align-self:end}#pawHomeRankings .ha-grid{margin-top:8px}#pawHomeSources .ha-donut{width:min(170px,100%)}#dashboard .exec-section{margin:12px 0;min-width:0}@media(max-width:650px){#dashboard .exec-disclosure .cards{grid-template-columns:repeat(2,minmax(0,1fr))}#pawHomeAnalytics .ha-controls{grid-template-columns:repeat(2,minmax(0,1fr))}#pawHomeAnalytics .ha-controls input[type=date]{font-size:16px;min-width:0}#pawHomeRankings .ha-grid{grid-template-columns:1fr}#pawHomeSources .ha-donut{width:min(170px,100%)}}';
  const shared=panel.querySelector('style');
  shared.textContent=shared.textContent.replaceAll(':is(#pawHomeAnalytics,#pawHomeRankings)',':is(#pawHomeAnalytics,#pawHomeRankings,#pawFinanceTrends,#pawCustomerAnalysisPane,#pawProviderAnalysisPane)').replaceAll(':is(#pawHomeAnalytics,#pawHomeSources)',':is(#pawHomeAnalytics,#pawHomeSources,#pawFinanceTrends,#pawCustomerAnalysisPane,#pawProviderAnalysisPane)');
  shared.textContent+='#dashboard>.title{display:flex;flex-direction:row;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}#dashboard>.title>div{flex:1;min-width:0}#dashboard>.title h1{font-size:clamp(20px,3vw,26px);line-height:1.3;margin:0}#dashboard>.title p{font-size:12px;margin:3px 0}#dashboard>.title>.btn.yellow{width:auto!important;min-height:40px;padding:8px 10px;font-size:13px}#dashboard>.card,#dashboard>.exec-section{margin:0 0 12px!important;padding:clamp(12px,2vw,18px)!important;box-shadow:none;border-radius:14px}#dashboard h2{font-size:18px!important;line-height:1.4}#pawHomeAnalytics .ha-controls{margin:9px 0 12px;padding:7px;gap:7px;grid-template-columns:repeat(2,minmax(0,1fr))}#pawHomeAnalytics .ha-controls .btn{min-height:40px;padding:6px 9px;font-size:13px}#pawHomeAnalytics .ha-kpis{gap:8px}#pawHomeAnalytics .ha-kpi{border-top-width:3px;padding:11px 9px;min-height:0}#pawHomeAnalytics .ha-kpi .hint{font-size:12px;line-height:1.4}#pawHomeAnalytics .ha-kpi b{margin-top:6px;font-size:clamp(16px,2vw,23px);line-height:1.3}#pawHomeAnalytics .ha-quick{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:12px;border-top:1px solid #e0e7ef;padding-top:12px}#pawHomeAnalytics .ha-quick>div{text-align:center;min-width:0}#pawHomeAnalytics .ha-quick b{display:block;color:#19386c;font-size:20px;font-variant-numeric:tabular-nums}#pawHomeAnalytics .ha-quick span{display:block;color:#526785;font-size:11px;margin-top:3px}#pawHomeAnalytics .ha-customer-strip{display:flex;flex-wrap:wrap;gap:5px 14px;font-size:12px;color:#526785;border-top:1px solid #e0e7ef;margin-top:10px;padding-top:10px}#pawHomeAnalytics .ha-customer-strip b{color:#166534}#pawHomeSources .ha-source-layout{grid-template-columns:minmax(90px,135px) minmax(0,1fr);align-items:center;gap:10px;padding:10px 0 0}#pawHomeSources .ha-donut{width:100%;max-width:135px}#pawHomeSources .ha-donut b{font-size:25px}#pawHomeSources .ha-donut small{font-size:10px}#pawHomeSources .ha-legend>div{gap:5px;padding:6px 0;font-size:12px;border:0}#pawHomeSources .ha-legend b{font-size:12px;text-align:end;line-height:1.25;white-space:normal}#pawHomeSources .ha-legend b small{display:block;font-size:10px;font-weight:500;color:#526785}#pawHomeSources .ha-legend i{width:9px;height:9px;margin-inline-end:0}#pawHomeRankings .exec-rank-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;margin:12px 0 8px;padding:4px;background:#edf2f8;border-radius:10px}#pawHomeRankings .exec-rank-tabs button{font-size:12px;min-height:42px;white-space:normal;padding:6px 3px;min-width:0;border:0;border-radius:8px;background:transparent;color:#526785;font-weight:700;cursor:pointer}#pawHomeRankings .exec-rank-tabs button[aria-pressed=true]{background:#19386c;color:white}#pawHomeRankings .ha-grid{display:block;margin:0}#pawHomeRankings .ha-rank{padding:10px 0;border:0;border-radius:0;box-shadow:none}#pawHomeRankings .ha-rank[hidden]{display:none!important}#pawHomeRankings .ha-rank h3{font-size:13px!important;color:#526785;margin:0 0 8px!important}#pawHomeRankings .ha-rank .ha-bar{height:5px;margin:4px 0 10px}#pawHomeRankings .ha-rank .ha-rank-row{font-size:13px}#pawHomeRankings .ha-rank .ha-rank-row b{font-size:13px}#pawHomeRankings .ha-rank summary,#pawHomeRankings .ha-rank .hint{font-size:11px}#pawHomeTargetSummary .exec-target-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}#pawHomeTargetSummary .exec-target-meta{display:flex;gap:8px;justify-content:space-between;align-items:center;flex-wrap:wrap;font-size:12px;color:#526785}#pawHomeTargetSummary .exec-target-meta b{color:#19386c}#pawHomeDetails{margin:12px 0;padding:14px;min-width:0}#pawHomeDetails>summary{font-weight:700;cursor:pointer;color:#19386c}#pawHomeDetails .cards{gap:8px}#pawHomeDetails .cards .card{min-width:0;overflow-wrap:anywhere}.exec-secondary .ha-block>summary{cursor:pointer}.exec-secondary .ha-block{margin-top:8px}.exec-secondary .exec-filter-ref{font-size:12px;color:#526785;display:flex;align-items:center;gap:8px;flex-wrap:wrap}.exec-secondary .exec-filter-ref button{font-size:12px;padding:6px 9px}.exec-secondary .ha-kpis{margin:8px 0}#pawHomeDetails[hidden],#pawMonthlyTarget[hidden]{display:none!important}@media(min-width:900px){#pawHomeSources .ha-source-layout{grid-template-columns:minmax(120px,180px) minmax(0,1fr)}#pawHomeSources .ha-donut{max-width:180px}#pawHomeSources .ha-legend>div{font-size:13px}}@media(max-width:360px){#pawHomeSources .ha-source-layout{grid-template-columns:minmax(85px,105px) minmax(0,1fr)}#pawHomeSources .ha-legend>div{font-size:11px}#pawHomeRankings .exec-rank-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}#pawHomeAnalytics .ha-kpi b{font-size:15px}}';
  const controls=panel.querySelector('.ha-controls');
  for(const id of ['haFrom','haTo','haProvider','haService','haGroup'])el(id).closest('label').dataset.advanced='true';
  const filterToggle=document.createElement('button');filterToggle.id='haMoreFilters';filterToggle.type='button';filterToggle.className='btn soft';
  filterToggle.setAttribute('aria-expanded','false');filterToggle.onclick=()=>{controls.dataset.advanced=controls.dataset.advanced==='true'?'false':'true';filterToggle.setAttribute('aria-expanded',controls.dataset.advanced);filterToggle.textContent=controls.dataset.advanced==='true'?t('إخفاء الفلاتر','Hide filters'):t('فلاتر إضافية','More filters');};controls.append(filterToggle);
  panel.dataset.lang=window.PawI18n?.language||'ar';
  el('haPeriod').innerHTML='<option value="month"><!--paw-i18n-->هذا الشهر</option><option value="today"><!--paw-i18n-->اليوم</option><option value="week"><!--paw-i18n-->آخر 7 أيام</option><option value="year"><!--paw-i18n-->هذه السنة</option><option value="all"><!--paw-i18n-->كل الفترات</option><option value="custom"><!--paw-i18n-->مخصص</option>';
  el('haGroup').innerHTML='<option value="day">Daily</option><option value="month">Monthly</option><option value="year">Yearly</option>';
  el('haPeriod').value='all';el('haGroup').value='month';

  for(const id of ['haPeriod','haFrom','haTo','haProvider','haService','haGroup'])el(id).onchange=()=>{if(id==='haFrom'||id==='haTo')el('haPeriod').value='custom';renderHomeAnalytics()};
 }
 const en=(window.PawI18n?.language||'ar')==='en',tr=(a,b)=>en?b:a;
 panel.dataset.lang=en?'en':'ar';
 panel.dir=en?'ltr':'rtl';set('haTitle',tr('نظرة عامة على الشركة','Executive overview'));set('haMoreFilters',panel.querySelector('.ha-controls').dataset.advanced==='true'?tr('إخفاء الفلاتر','Hide filters'):tr('فلاتر إضافية','More filters'));
 for(const [id,a,b] of [['haPeriodLabel','الفترة','Period'],['haFromLabel','من','From'],['haToLabel','إلى','To'],['haProviderLabel','مقدم الخدمة','Provider'],['haServiceLabel','الخدمة','Service'],['haGroupLabel','عرض المخطط','Chart grouping']])set(id,tr(a,b));
 const period=el('haPeriod').value||'all',group=el('haGroup').value||'month',provider=el('haProvider').value;
 const options=(id,items,current)=>{el(id).innerHTML=items.map(([v,a,b])=>'<option value="'+html(v)+'">'+html(tr(a,b))+'</option>').join('');el(id).value=current;};
 options('haPeriod',[['month','هذا الشهر','This month'],['today','اليوم','Today'],['week','آخر 7 أيام','Last 7 days'],['year','هذه السنة','This year'],['all','كل الفترات','All time'],['custom','مخصص','Custom']],period);
 options('haGroup',[['day','يومي','Daily'],['month','شهري','Monthly'],['year','سنوي','Yearly']],group);
 options('haProvider',[['','الكل','All providers'],...model.providers.map(p=>[String(p.id),p.name,p.name])],provider||'');
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const part=k=>today.find(p=>p.type===k).value;const now=part('year')+'-'+part('month')+'-'+part('day');
 const prior=new Date(now+'T12:00:00Z');prior.setUTCDate(prior.getUTCDate()-6);
 if(period!=='custom'){el('haTo').value=period==='all'?'':now;el('haFrom').value=period==='all'?'':period==='today'?now:period==='week'?prior.toISOString().slice(0,10):period==='year'?now.slice(0,4)+'-01-01':now.slice(0,7)+'-01';}
 if(period==='custom'){panel.querySelector('.ha-controls').dataset.advanced='true';el('haMoreFilters').setAttribute('aria-expanded','true');set('haMoreFilters',tr('إخفاء الفلاتر','Hide filters'));}
 const from=el('haFrom').value,to=el('haTo').value,selected=el('haProvider').value;
 if(from&&to&&from>to){const error=tr('تاريخ البداية بعد النهاية','Start date is after end date');for(const id of ['haResults','pawHomeSources','pawHomeRankings','pawFinanceTrends','pawCustomerAnalysisPane','pawProviderAnalysisPane'])if(el(id))el(id).textContent=error;return;}
 const eligible=model.lines.filter(l=>!l.cancelled&&(!selected||l.providerId===selected));
 const serviceKey=l=>String(l.service||'').trim().toLowerCase();
 const serviceNames=new Map();for(const l of eligible){if(serviceKey(l)&&!serviceNames.has(serviceKey(l)))serviceNames.set(serviceKey(l),String(l.service).trim());}
 const chosen=el('haService').value||'';
 options('haService',[['','الكل','All services'],...[...serviceNames].sort((a,b)=>a[1].localeCompare(b[1])).map(([k,n])=>[k,n,n])],serviceNames.has(chosen)?chosen:'');
 const service=el('haService').value;
 const active=eligible.filter(l=>!service||serviceKey(l)===service);
 const rows=active.filter(l=>(!from||l.date&&l.date>=from)&&(!to||l.date&&l.date<=to));
 const sum=F.summarize(rows),money=x=>F.format(x)+' '+tr('د.ك','DK'),remain=sum.paw>sum.pawCollected?sum.paw-sum.pawCollected:0n;
 const kpi=(a,b,x,tone)=>'<div class="ha-kpi" data-tone="'+tone+'"><span class="hint">'+html(tr(a,b))+'</span><b>'+html(money(x))+'</b></div>';
 let out='<div class="ha-kpis">'+kpi('قيمة العمليات','Service value',sum.total,'total')+kpi('عمولات PawApp المستحقة','Earned PawApp fees',sum.paw,'paw')+kpi('العمولات المحصلة حسب السجلات','Collected fees per records',sum.pawCollected,'collected')+kpi('عمولات غير محصلة','Uncollected fees',remain,'remain')+'</div>';
 const primaryHtml=out;out='';
 out+='<div class="ha-block" style="margin-top:12px"><h3>'+html(tr('مصدر بيانات سداد العملاء','Customer payment evidence'))+'</h3><div class="ha-kpis">'+kpi('دفعات مسجلة في السجل','Recorded payment entries',sum.recordedPaid,'collected')+kpi('مسددة حسب الحالة التاريخية فقط','Paid by historical status only',sum.legacyPaid,'remain')+'</div><p class="hint">'+html(tr('المبالغ حسب تاريخ الخدمة المختار. حالة السداد التاريخية ليست قيد دفعة أو إثباتاً بنكياً. لا تُجمع هذه المؤشرات مرة أخرى مع المدفوع من العملاء.','Amounts follow the selected service dates. Historical paid status is not a payment entry or bank evidence. Do not add these indicators again to total customer payments.'))+'</p></div>';
 if(from&&to){
  const start=new Date(from+'T12:00:00Z'),end=new Date(to+'T12:00:00Z'),days=Math.round((end-start)/86400000)+1;
  const prevEnd=new Date(start.getTime()-86400000).toISOString().slice(0,10),prevStart=new Date(start.getTime()-days*86400000).toISOString().slice(0,10);
  const prev=F.summarize(active.filter(l=>l.date&&l.date>=prevStart&&l.date<=prevEnd));
  const change=(a,b)=>b===0n?tr('لا توجد قاعدة مقارنة','No comparison baseline'):((Number(a-b)/Number(b)*100)>=0?'+':'')+(Number(a-b)/Number(b)*100).toFixed(1)+'%';
  out+='<details class="ha-block ha-comparison" style="margin-top:12px"><summary>'+html(tr('مقارنة بالفترة السابقة المماثلة','Previous equal-length period'))+'</summary><p class="hint">'+html(prevStart+' — '+prevEnd)+'</p><div class="ha-kpis">'+[['قيمة العمليات','Service value','total'],['عمولات PawApp','PawApp fees','paw'],['العمولات المحصلة','Collected fees','pawCollected']].map(([a,b,k])=>'<div class="ha-kpi"><span class="hint">'+html(tr(a,b))+'</span><b>'+html(change(sum[k],prev[k]))+'</b><small>'+html(tr('سابقاً: ','Previously: ')+money(prev[k]))+'</small></div>').join('')+'</div></details>';
 }
 const groups=new Map();for(const l of rows){if(!l.date)continue;const key=l.date.slice(0,group==='year'?4:group==='month'?7:10);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(l);}
 const points=[...groups].sort((a,b)=>a[0].localeCompare(b[0])).map(([key,ls])=>[key,F.summarize(ls)]);const max=points.reduce((m,[,x])=>Math.max(m,Number(x.paw),Number(x.pawCollected)),1);
 out+='<div class="ha-block" style="margin-top:12px"><h3 style="margin:0">'+html(tr('حركة عمولات PawApp','PawApp fee trend'))+'</h3><div class="hint">'+html(tr('أزرق: مستحقة • أخضر: محصلة حالياً حسب تاريخ الخدمة','Blue: earned • Green: currently collected, grouped by service date'))+'</div><div class="ha-chart">'+points.map(([key,x])=>'<div class="ha-col"><div class="ha-bars"><i title="'+html(money(x.paw))+'" style="height:'+Number(x.paw)/max*100+'%"></i><i title="'+html(money(x.pawCollected))+'" style="height:'+Number(x.pawCollected)/max*100+'%"></i></div><div>'+html(key)+'</div><div>'+html(F.format(x.paw))+'</div><div style="color:#16834f">'+html(F.format(x.pawCollected))+'</div></div>').join('')+'</div>'+(points.length?'':'<p class="hint">'+html(tr('لا توجد عمليات مؤرخة في الفترة','No dated services in period'))+'</p>')+'</div>';


 // Dated ledger: actual payment rows, not a reconstruction of historic flags.
 out+='<div class="ha-block" style="margin-top:12px"><h3>'+html(tr('مدفوعات العملاء حسب تاريخ الدفع المسجل','Recorded client payments by payment date'))+'</h3><p class="hint">'+html(tr('سجل الدفعات فقط. الفلتر حسب تاريخ الدفع، وليس تاريخ الخدمة. لا يشمل العمليات القديمة المسجلة كمدفوعة دون قيد دفعة، ولا يمثل صافي ربح أو تحصيل PawApp البنكي.','Payment ledger only. Filtered by recorded payment date, not service date. Historic paid flags without a payment row are excluded. Not net profit or PawApp bank receipts.'))+'</p>';
 if(recordedPayments===null)out+='<p class="hint">'+html(tr('تعذر تحميل سجل الدفعات؛ لم يتم افتراض أن قيمته صفر.','Payment ledger unavailable; no zero value is assumed.'))+'</p>';
 else {
  try{
   const allowed=new Set(active.map(l=>l.caseId+':'+l.component));
   const matches=recordedPayments.filter(p=>allowed.has(String(p.case_id)+':'+p.component));
   const dated=matches.filter(p=>/^\d{4}-\d{2}-\d{2}$/.test(String(p.paid_at||'')));
   const selectedPayments=dated.filter(p=>(!from||p.paid_at>=from)&&(!to||p.paid_at<=to));
   const amounts=new Map();let total=0n;
   for(const p of selectedPayments){const amount=F.minor(p.amount),key=p.paid_at.slice(0,group==='year'?4:group==='month'?7:10);total+=amount;amounts.set(key,(amounts.get(key)||0n)+amount);}
   const chart=[...amounts].sort((a,b)=>a[0].localeCompare(b[0])),peak=chart.reduce((m,[,v])=>Math.max(m,Number(v)),1);
   out+='<div class="ha-kpis" style="grid-template-columns:repeat(auto-fit,minmax(125px,1fr))">'+kpi('الدفعات المسجلة','Recorded payments',total,'collected')+'<div class="ha-kpi"><span class="hint">'+html(tr('عدد قيود الدفعات','Payment records'))+'</span><b>'+selectedPayments.length+'</b></div></div>';
   out+='<div class="ha-chart">'+chart.map(([key,v])=>'<div class="ha-col"><div class="ha-bars"><i title="'+html(money(v))+'" style="height:'+Number(v)/peak*100+'%;background:#83cba5"></i></div><div>'+html(key)+'</div><div>'+html(F.format(v))+'</div></div>').join('')+'</div>';
   if(!chart.length)out+='<p class="hint">'+html(tr('لا توجد دفعات مؤرخة في الفترة المختارة.','No dated payment records in this period.'))+'</p>';
   out+='<p class="hint">'+html(tr('قيود بلا تاريخ ضمن الخدمات المطابقة: ','Undated payment rows for matching services: '))+(matches.length-dated.length)+'</p>';
  }catch(e){out+='<p class="hint">'+html(tr('توجد مبالغ تحتاج مراجعة؛ لم يتم عرض إجمالي غير مؤكد.','Payment amounts require review; no unverified total is shown.'))+'</p>';}
 }
 out+='</div>';

 // Source analytics count distinct cases, never service/transport lines twice.
 const sourceLabels={social:['السوشال ميديا','Social media'],whatsapp:['WhatsApp','WhatsApp'],phone:['الاتصالات والاستشارات الهاتفية','Calls & phone consultations'],internal:['الإدخال الداخلي / Excel','Internal entry / Excel'],form:['النماذج والتمبلت','Forms & templates'],google:['Google','Google'],referral:['توصية','Referral'],existing:['عميل سابق','Existing customer'],unknown:['غير محدد','Unknown']};
 const palette={social:'#7963A6',whatsapp:'#2AA76A',phone:'#E5A46B',internal:'#AAB5C5',form:'#3478DB',google:'#428F80',referral:'#B78A60',existing:'#7ACDC8',unknown:'#64748B'};
 const caseIndex=new Map((snapshot?.cases||[]).map(c=>[String(c.id),c]));
 const analyticsPhone=l=>F.validPhone(l.phone);
 const sourceGroups=new Map(),allCases=new Set(),knownPhones=new Set();
 for(const l of rows){
  const id=String(l.caseId),record=caseIndex.get(id);
  const key=pawAnalyticsSourceGroup(pawAnalyticsSourceKey(record?.source??l.raw?.source));
  if(!sourceGroups.has(key))sourceGroups.set(key,{key,label:tr(...(sourceLabels[key]||sourceLabels.unknown)),lines:[],cases:new Set(),phones:new Set()});
  const g=sourceGroups.get(key);g.lines.push(l);g.cases.add(id);allCases.add(id);
  const phone=analyticsPhone(l);if(phone){g.phones.add(phone);knownPhones.add(phone);}

 }
 const sources=[...sourceGroups.values()].sort((a,b)=>b.cases.size-a.cases.size);
 let pos=0;const slices=sources.map(g=>{const a=pos;pos+=100*g.cases.size/(allCases.size||1);return (palette[g.key]||'#64748B')+' '+a+'% '+pos+'%';});
 const gradient=slices.length?'conic-gradient('+slices.join(',')+')':'#e3e9f0';
 const displayed=[...sources,...['social','whatsapp','phone','internal','form','unknown'].filter(key=>!sourceGroups.has(key)).map(key=>({key,label:tr(...sourceLabels[key]),cases:new Set()}))];
 const sourceHtml='<div class="ha-source-layout"><div class="ha-donut" role="img" aria-label="'+html(tr('توزيع مصادر العمليات المسجلة','Recorded case source distribution'))+'" style="background:'+gradient+'"><div><b>'+allCases.size+'</b><small>'+html(tr('عملية','Cases'))+'</small></div></div><div class="ha-legend">'+displayed.map(g=>'<div><i style="background:'+palette[g.key]+'"></i><span>'+html(g.label)+'</span><b>'+g.cases.size+'<small>'+(100*g.cases.size/(allCases.size||1)).toFixed(1)+'%</small></b></div>').join('')+'</div></div>';
 let sourcePanel=el('pawHomeSources');if(!sourcePanel){sourcePanel=document.createElement('section');sourcePanel.id='pawHomeSources';sourcePanel.className='card exec-section';sourcePanel.style.cssText='margin:12px 0;min-width:0;padding:clamp(12px,2vw,24px)';host.appendChild(sourcePanel);}
 sourcePanel.dir=panel.dir;sourcePanel.innerHTML='<h2 style="margin:0;font-size:20px">'+html(tr('مصادر الطلبات','Order sources'))+'</h2><p class="hint">'+html(tr('حسب مصدر الطلب المسجل، لا الإعلانات.','By recorded request source, not ad attribution.'))+'</p>'+sourceHtml;
 const completed=[...allCases].filter(id=>['appointment_completed','payment_completed','closed'].includes(caseIndex.get(id)?.workflow_status)).length;
 const customer=srAllowed()?caBuild(snapshot?.cases||[],allCases,from,to,F.validPhone):null;
 const advancedHtml=out;
 const q=(a,b,n)=>'<div><b>'+html(n)+'</b><span>'+html(tr(a,b))+'</span></div>';
 out=primaryHtml+'<div class="ha-quick">'+q('العملاء','Customers',knownPhones.size)+q('العمليات','Cases',allCases.size)+q('نسبة الاكتمال','Completion',allCases.size?(100*completed/allCases.size).toFixed(1)+'%':'—')+'</div>';
 if(customer)out+='<div class="ha-customer-strip"><span>'+html(tr('مكتملة: ','Completed: '))+'<b>'+completed+'</b></span>'+(from?'<span>'+html(tr('جدد: ','New: '))+'<b>'+customer.fresh+'</b></span><span>'+html(tr('عائدون: ','Returning: '))+'<b>'+customer.returning+'</b></span>':'<span>'+html(tr('حددي الفترة لعرض الجدد والعائدين.','Choose a dated period for new and returning customers.'))+'</span>')+'</div>';
 const filterText=(from||to?((from||'—')+' — '+(to||'—')):tr('كل الفترات','All time'))+(selected?' · '+providerName(selected):'')+(service?' · '+String(serviceNames.get(service)||service):'');
 const filterRef='<div class="exec-filter-ref">'+html(tr('فترة التحليل: ','Analysis period: ')+filterText)+' <button type="button" class="btn soft" data-exec-filter>'+html(tr('تغيير الفلاتر','Change filters'))+'</button></div>';
 const bindFilter=pane=>{if(pane)for(const btn of pane.querySelectorAll('[data-exec-filter]'))btn.onclick=async()=>{await window.showPage('dashboard');el('haPeriod')?.focus();};};
 bindFilter(execMount('pawFinanceTrends','reports','<h2>'+html(tr('حركة العمولات والمدفوعات والمقارنة','Fee trends, payments & comparison'))+'</h2>'+filterRef+advancedHtml+'<p class="hint">'+html(tr('الأرقام حسب تاريخ الخدمة وليست التحصيل البنكي. عمليات بلا تاريخ: ','Service dates, not bank collection dates. Undated cases: '))+new Set(active.filter(l=>!l.date).map(l=>l.caseId)).size+'</p>',srAllowed()));
 bindFilter(execMount('pawCustomerAnalysisPane','crm',filterRef+(customer?caRender(customer,from,to,tr).replace(tr('حسب الفلاتر أعلاه، من العمليات غير الملغاة.','Uses the filters above, non-cancelled cases only.'),tr('حسب الفترة والفلاتر المختارة من الرئيسية، من العمليات غير الملغاة.','Uses the executive filters, non-cancelled cases only.')):''),!!customer));
 function rank(keyFn,nameFn,metric){const m=new Map();for(const l of rows){const k=keyFn(l);if(!k)continue;if(!m.has(k))m.set(k,{name:nameFn(l),lines:[]});m.get(k).lines.push(l);}return [...m.values()].map(x=>({...x,s:F.summarize(x.lines)})).sort((a,b)=>a.s[metric]>b.s[metric]?-1:a.s[metric]<b.s[metric]?1:0).filter(x=>x.s[metric]>0n).slice(0,10);}
 function ranking(a,b,items,metric,tone){const max=Number(items[0]?.s[metric]||1n);const row=(x,i)=>'<div class="ha-rank-row"><span>'+String(i+1)+'. '+html(x.name)+'</span><b>'+html(money(x.s[metric]))+'</b></div><div class="hint">'+x.s.caseCount+' '+html(tr('عمليات','cases'))+'</div><div class="ha-bar"><i style="width:'+Number(x.s[metric])/max*100+'%"></i></div>';return '<div class="ha-block ha-rank" style="--rank:'+tone+'"><h3 style="margin:0 0 12px">'+html(tr(a,b))+'</h3>'+(items.slice(0,3).map(row).join('')||'<p class="hint">'+html(tr('لا توجد بيانات','No data'))+'</p>')+(items.length>3?'<details><summary>'+html(tr('عرض بقية الترتيب','Show more'))+'</summary>'+items.slice(3).map((x,i)=>row(x,i+3)).join('')+'</details>':'')+'</div>';}
 const providerKey=l=>pawClinicOf(l.providerId)||l.providerId,providerLabel=l=>pawClinicOf(l.providerId)?tr('عيادة مينا عبدالله','Mina Abdullah Clinic'):providerName(l.providerId);
 const rankingHtml='<div class="ha-grid">'+ranking('أعلى الشركات حسب عمولة PawApp','Top providers by PawApp fees',rank(providerKey,providerLabel,'paw'),'paw','#80b5ed')+ranking('أكثر العملاء إنفاقاً (حسب الهاتف)','Top customers by actual payments (phone grouped)',rank(l=>analyticsPhone(l),l=>l.client||tr('عميل','Customer'),'paid'),'paid','#83cba5')+ranking('أعلى الشركات حسب قيمة العمليات','Top providers by service value',rank(providerKey,providerLabel,'total'),'total','#b5a0e5')+ranking('أعلى الخدمات حسب عمولات PawApp','Top services by PawApp fees',rank(serviceKey,l=>String(l.service||'').trim(),'paw'),'paw','#f8d449')+'</div>';
 let rankingPanel=el('pawHomeRankings');if(!rankingPanel){rankingPanel=document.createElement('section');rankingPanel.id='pawHomeRankings';rankingPanel.className='card exec-section';rankingPanel.style.cssText='padding:clamp(12px,2vw,24px)';host.appendChild(rankingPanel);}
 rankingPanel.dir=panel.dir;
 const openRankings=[...rankingPanel.querySelectorAll('details')].map(d=>d.open);
 rankingPanel.innerHTML='<h2 style="margin:0">'+html(tr('الأفضل أداءً','Top performers'))+'</h2><div class="exec-rank-tabs" role="group" aria-label="'+html(tr('نوع الترتيب','Ranking category'))+'">'+[['providerFees','الشركات','Companies'],['customers','العملاء','Customers'],['providerValue','قيمة الشركات','Company value'],['services','الخدمات','Services']].map(([k,a,b])=>'<button type="button" data-exec-rank="'+k+'" aria-pressed="false">'+html(tr(a,b))+'</button>').join('')+'</div>'+rankingHtml;
 const rankKeys=['providerFees','customers','providerValue','services'];
 const pickRank=key=>{execRankKey=rankKeys.includes(key)?key:'providerFees';rankingPanel.querySelectorAll('[data-exec-rank]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.execRank===execRankKey)));rankingPanel.querySelectorAll('.ha-rank').forEach((r,i)=>{r.hidden=rankKeys[i]!==execRankKey;});};
 rankingPanel.querySelectorAll('[data-exec-rank]').forEach(b=>b.onclick=()=>pickRank(b.dataset.execRank));pickRank(execRankKey);
 [...rankingPanel.querySelectorAll('details')].forEach((d,i)=>{if(openRankings[i])d.open=true;});
 bindFilter(execMount('pawProviderAnalysisPane','providers',filterRef+(srAllowed()?paRender(paBuild(rows,now),tr).replace(tr('حسب الفلاتر أعلاه.','Uses the filters above.'),tr('حسب الفترة والفلاتر المختارة من الرئيسية.','Uses the executive filters.')):''),srAllowed()));
 out+='<p class="hint" style="font-size:11px;margin:10px 0 0">'+html(tr('حسب تاريخ الخدمة؛ العمولات ليست صافي الربح.','By service date; fees are not net profit.'))+'</p>';
 el('haResults').innerHTML=out;
 const paChoice=el('paServiceSelect'),paOrder=el('paSortSelect');if(paChoice)paChoice.onchange=()=>{paService=paChoice.value;renderHomeAnalytics();if(el('pawProviderAnalytics'))el('pawProviderAnalytics').open=true;};if(paOrder)paOrder.onchange=()=>{paSort=paOrder.value;renderHomeAnalytics();if(el('pawProviderAnalytics'))el('pawProviderAnalytics').open=true;};
}

function renderDashboard(){if(!model)return;const s=model.summary;try{renderHomeAnalytics()}catch(e){console.warn('Home analytics unavailable',e);}try{renderMonthlyTarget()}catch(e){console.warn('Monthly target unavailable',e);}set('kOps',s.caseCount);set('kCustomers',new Set((snapshot.cases||[]).filter(c=>c.workflow_status!=='cancelled').map(c=>F.validPhone(c.client_phone)).filter(Boolean)).size);set('kProviders',model.providers.length);
const identified=new Set(),unidentified=new Set();
for(const c of snapshot.cases||[]){
 if(c.workflow_status==='cancelled')continue;
 const p=F.validPhone(c.client_phone);
 if(p)identified.add(p);else unidentified.add(String(c.id));
}
let customerAudit=el('pawCustomerCountAudit');
if(!customerAudit){customerAudit=document.createElement('div');customerAudit.id='pawCustomerCountAudit';customerAudit.className='hint';customerAudit.style.cssText='margin:8px 0;padding:10px;border:1px solid #dbe2ed;border-radius:12px';const customerCard=el('kCustomers')?.closest('.card');if(customerCard)customerCard.appendChild(customerAudit);}
if(customerAudit){const grid=el('kCustomers')?.closest('.cards');if(grid&&customerAudit.previousElementSibling!==grid)grid.after(customerAudit);customerAudit.textContent=t('عملاء بأرقام صالحة مختلفة: ','Customers with distinct valid phones: ')+identified.size+t(' | عمليات بلا رقم صالح: ',' | Bookings without a valid phone: ')+unidentified.size+t(' (للمراجعة، غير داخلة في عدد العملاء).',' (excluded from the customer count; review required).');}set('kClientPaidTotal',cash(s.paid));set('kClientUnpaidTotal',cash(s.unpaid));set('kOursFromProviders',cash(s.ours));set('kOweProviders',cash(s.theirs));
let settlementsDashboard=el('pawSettlementsDashboard');
if(!settlementsDashboard){settlementsDashboard=document.createElement('section');settlementsDashboard.id='pawSettlementsDashboard';settlementsDashboard.className='card';el('dashboard')?.appendChild(settlementsDashboard);}
const settledTotal=periodSettlements.reduce((a,x)=>a+Number(x.amount||0),0);
if(settlementsDashboard)settlementsDashboard.innerHTML='<h3><!--paw-i18n-->تسويات الشركات — LIVE</h3><div class="miniGrid"><div class="mini"><span><!--paw-i18n-->تسويات معتمدة</span><b>'+periodSettlements.length+'</b></div><div class="mini"><span><!--paw-i18n-->إجمالي التحويلات المعتمدة</span><b>'+settledTotal.toFixed(3)+' '+t('د.ك','DK')+'</b></div><div class="mini"><span><!--paw-i18n-->Pending للشركات على PawApp</span><b>'+cash(s.theirs)+'</b></div><div class="mini"><span><!--paw-i18n-->Pending لـ PawApp على الشركات</span><b>'+cash(s.ours)+'</b></div></div><div class="hint"><!--paw-i18n-->الأرصدة الحالية من سجل المالية نفسه؛ التحويلات المعتمدة لا تُضاف مرة ثانية للإيرادات.</div>';
let statsBox=el('pawDashboardStats');
if(!statsBox){statsBox=document.createElement('div');statsBox.id='pawDashboardStats';statsBox.className='card';statsBox.style.margin='10px 0';el('dashboard')?.appendChild(statsBox);}
const uniqueServices=new Set((snapshot.cases||[]).map(c=>String(c.service_name||c.requested_service||'').trim().toLowerCase()).filter(Boolean));
const registeredServices=(snapshot.services||[]).length;
const unknownDates=(snapshot.cases||[]).filter(c=>!c.service_date).length;
const outOfPeriod=(snapshot.cases||[]).filter(c=>c.service_date&&(c.service_date<'2026-07-01'||c.service_date>'2026-09-30')).length;
if(statsBox)statsBox.innerHTML='<b><!--paw-i18n-->إحصائيات جميع العمليات — بدون فلتر تاريخ</b><div class="miniGrid"><div class="mini"><span><!--paw-i18n-->العمليات</span><b>'+s.caseCount+'</b></div><div class="mini"><span><!--paw-i18n-->الشركات / الفريلانسر</span><b>'+model.providers.length+'</b></div><div class="mini"><span><!--paw-i18n-->أنواع الخدمات المنفذة</span><b>'+uniqueServices.size+'</b></div><div class="mini"><span><!--paw-i18n-->الخدمات المسجلة بالكتالوج</span><b>'+registeredServices+'</b></div></div><div class="hint">'+html(t('عملاء معروفون: ','Identified customers: '))+identified.size+html(t(' | حالات بلا هوية: ',' | Unidentified bookings: '))+unidentified.size+html(t(' | عمليات بلا تاريخ خدمة: ',' | Bookings without a service date: '))+unknownDates+html(t(' | عمليات مؤرخة خارج يوليو–سبتمبر 2026: ',' | Bookings dated outside July–September 2026: '))+outOfPeriod+'</div>';
let box=el('financeDashboardCards');if(!box){box=document.createElement('div');box.id='financeDashboardCards';box.className='cards';box.style.cssText='margin-top:10px;grid-template-columns:repeat(2,minmax(0,1fr))';const old=el('kClientPaidTotal')?.closest('.cards');if(old)old.replaceWith(box);else el('dashboard')?.appendChild(box);}box.innerHTML=summaryCards(s,'finDash');
let issueBreakdown=el('pawIssueBreakdown');
if(!issueBreakdown){issueBreakdown=document.createElement('div');issueBreakdown.id='pawIssueBreakdown';issueBreakdown.className='card';issueBreakdown.style.margin='10px 0';el('dashboard')?.appendChild(issueBreakdown);}
const issueNames={provider_missing:'مقدم الخدمة غير محدد',payment_route_missing:'جهة دفع العميل غير محددة',price_split_mismatch:'اختلاف تقسيم السعر',invalid_price:'سعر أو عمولة غير صالح',transport_payment_unknown:'تحصيل النقل غير مؤكد',unpriced_service:'خدمة بدون سعر',commission_overpaid:'عمولة محصلة أكثر من المستحق',client_overpaid:'سداد عميل أكثر من الإجمالي',provider_overpaid:'تحويل لمقدم الخدمة أكبر من حصته',duplicate_commission_route:'عمولة مكررة حسب جهة الدفع',direct_provider_and_payout:'تحويل مزدوج محتمل',paid_flag_mismatch:'اختلاف حالة الدفع',cancelled_case_requires_review:'عملية ملغاة تحتاج مراجعة'};
const issueNamesEn={"provider_missing":"Provider not specified","payment_route_missing":"Customer payment recipient not specified","price_split_mismatch":"Price allocation mismatch","invalid_price":"Invalid price or fee","transport_payment_unknown":"Transport payment unconfirmed","unpriced_service":"Service without a price","commission_overpaid":"Collected fee exceeds amount due","client_overpaid":"Customer payment exceeds total","provider_overpaid":"Provider transfer exceeds share","duplicate_commission_route":"Duplicate commission payment route","direct_provider_and_payout":"Potential duplicate transfer","paid_flag_mismatch":"Payment status mismatch","cancelled_case_requires_review":"Cancelled booking requires review"};
const issueCounts=new Map();
for(const line of model.lines||[])for(const issue of line.issues||[])issueCounts.set(issue,(issueCounts.get(issue)||0)+1);
if(issueBreakdown)issueBreakdown.innerHTML='<b><!--paw-i18n-->تفاصيل البنود المالية التي تحتاج مراجعة</b>'+(issueCounts.size?'<div class="hint">'+[...issueCounts].sort((a,b)=>b[1]-a[1]).map(([key,n])=>html(t(issueNames[key]||key,issueNamesEn[key]||key))+': '+n).join(' | ')+'</div>':'<div class="hint"><!--paw-i18n-->لا توجد تنبيهات مالية.</div>')+'<div class="hint"><!--paw-i18n-->هذه تنبيهات تدقيق، وليست متابعات موظفين. لا تُغلق تلقائياً دون تصحيح البيانات المصدرية.</div>';
let status=el('financeStatus');if(!status){status=document.createElement('div');status.id='financeStatus';status.className='card';status.style.marginTop='10px';box.after(status);}status.innerHTML='<b><!--paw-i18n-->حسابات LIVE — شامل الخدمة والنقل</b><div class="hint">'+(s.issueCount?html(s.issueCount+t(' بند يحتاج تأكيدًا أو مراجعة قبل إصدار التقرير. الأرقام لا تفترض أن النقل مدفوع.',' item(s) require confirmation or review before reporting. Figures do not assume transport has been paid.')):html(t('تمت مطابقة إجمالي الأسعار مع مجموع حصة PawApp وحصص الشركات.','Total prices match the combined PawApp and provider shares.')))+'</div>';
const recent=el('dashboardRecentCards');if(recent)recent.replaceChildren();
el('pawHomeEmployees')?.remove();orderHomeSections();
}

let homeStaffMonth='';
function renderHomeEmployeeOverview(){
 const host=el('dashboard');let panel=el('pawHomeEmployees');
 if(!host||!epAdmin()||!snapshot||!model){panel?.remove();return;}
 if(!panel){panel=document.createElement('section');panel.id='pawHomeEmployees';panel.className='card';panel.style.cssText='margin:16px 0;min-width:0;padding:clamp(12px,2vw,24px)';host.appendChild(panel);}
 const today=localDate(),current=today.slice(0,7);if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(homeStaffMonth)||homeStaffMonth>current)homeStaffMonth=current;
 const month=homeStaffMonth,end=srEnd(month),to=end<today?end:today,stats=epMetrics(snapshot,model,month+'-01',to,today);
 const groups=stats.groups.filter(g=>g.id!=='unassigned'||g.total||g.followPending||g.followDone||g.paidCases.size);
 const kpi=(a,b,x,bg)=>'<div style="padding:12px;border-radius:12px;background:'+bg+';min-width:0"><small class="hint">'+html(t(a,b))+'</small><b style="display:block;margin-top:5px;font-size:clamp(16px,2vw,23px);overflow-wrap:anywhere">'+html(x)+'</b></div>';
 const rows=groups.map(g=>{const goal=epTargetRows?.get(g.id+'|'+month),pct=goal>0n?epGoalStats(g.fee,goal).percent:null;
 const cell=(a,b,x)=>'<div><small class="hint">'+html(t(a,b))+'</small><b style="display:block;margin-top:4px">'+html(x)+'</b></div>';
 return '<div class="phe-row"><div><b>'+html(g.name||t('غير معيّن','Unassigned'))+'</b><div class="hint">'+html(t('مكتملة','Completed'))+': '+g.completed+' / '+g.total+'</div></div>'+cell('حصة PawApp','PawApp share',cash(g.fee))+cell('الهدف الشهري','Monthly target',goal>0n?cash(goal):'—')+'<div><small class="hint">'+html(t('تحقيق الهدف','Target achievement'))+' · '+(pct===null?'—':pct.toFixed(1)+'%')+'</small><div style="height:8px;border-radius:8px;background:#e5edf5;margin-top:5px;overflow:hidden"><div style="height:100%;background:#16834f;width:'+(pct===null?0:Math.max(0,Math.min(100,pct)))+'%"></div></div></div>'+cell('متابعات متأخرة','Overdue follow-ups',g.followOverdue)+'</div>';}).join('');
 panel.innerHTML='<style>#pawHomeEmployees .phe-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:12px 0}#pawHomeEmployees .phe-row{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;align-items:center;border:1px solid #e3e9f0;border-radius:12px;padding:12px;margin-top:8px}#pawHomeEmployees .phe-row>*{min-width:0;overflow-wrap:anywhere}@media(max-width:700px){#pawHomeEmployees .phe-grid,#pawHomeEmployees .phe-row{grid-template-columns:repeat(2,minmax(0,1fr))}#pawHomeEmployees .phe-row>div:first-child{grid-column:1/-1}}</style><div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><h2 style="margin:0;font-size:20px">'+html(t('تحليل أداء الموظفات','Employee performance analytics'))+'</h2><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label class="hint">'+html(t('الشهر','Month'))+' <input id="pheMonth" type="month" min="2000-01" max="'+current+'" value="'+month+'" style="max-width:155px"></label><button id="pheOpen" type="button" class="btn soft">'+html(t('عرض التفاصيل','View details'))+'</button></div></div><p class="hint">'+html(t('حسب تاريخ الخدمة · الأهداف الشهرية الفردية · للإدارة فقط','By service date · Individual monthly targets · Admin only'))+'</p><div class="phe-grid">'+kpi('إجمالي العمليات','Total cases',stats.team.total,'#edf2ff')+kpi('المكتملة','Completed',stats.team.completed,'#e8f6ed')+kpi('حصة PawApp من المدفوع','Paid-scope PawApp share',cash(stats.team.fee),'#f0eafa')+kpi('متابعات متأخرة','Overdue follow-ups',stats.team.followOverdue,'#fff5dc')+'</div>'+(!epTargetRows?'<p class="hint">'+html(t('الأهداف الفردية غير متاحة حالياً.','Individual targets currently unavailable.'))+'</p>':'')+'<details class="exec-disclosure"><summary>'+html(t('تفاصيل أداء كل موظف','Individual employee performance'))+'</summary>'+(rows||'<p class="hint">'+html(t('لا توجد بيانات للفترة.','No data for this period.'))+'</p>')+'</details>';
 el('pheMonth').onchange=e=>{if(/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)&&e.target.value>='2000-01'&&e.target.value<=current){homeStaffMonth=e.target.value;renderHomeEmployeeOverview();}else e.target.value=month;};
 el('pheOpen').onclick=()=>{epTab='performance';window.showPage('admin');};
}

// Mirror the existing follow-up screen after its authoritative render.
// The archived intake queue is deliberately separate from actionable work.
function homeFollowupCounts(read){
 const count=id=>{const raw=String(read(id)??'').trim();return /^\d+$/.test(raw)&&Number.isSafeInteger(Number(raw))?Number(raw):null;};
 return {website:count('fuWebsite'),finance:count('fuFinance'),appointments:count('fuAppointments'),missing:count('fuMissing'),intake:count('fuIntake'),urgent:count('kNeedsFollowup')};
}
function renderFollowupSummary(){
 const host=el('followups');if(!host||!snapshot||!model)return;
 const role=window.PAWAPP_AUTH?.access?.role;
 let card=el('pawFollowupSummary');
 const oldStats=el('fuAppointments')?.closest('.cards');
 if(!window.PAWAPP_AUTH?.session||!['admin','operations','accountant'].includes(role)){card?.remove();oldStats?.removeAttribute('data-paw-summary-duplicate');return;}
 if(!card){card=document.createElement('section');card.id='pawFollowupSummary';card.className='card';card.style.cssText='margin:0 0 16px;min-width:0;padding:clamp(12px,2vw,20px)';const title=host.querySelector('.title');if(title)title.after(card);else host.prepend(card);}
 const counts=homeFollowupCounts(id=>el(id)?.textContent),today=localDate();
 const item=(key,a,b,n,color)=>'<button type="button" data-pau="'+key+'" style="display:flex;flex-direction:column;align-items:flex-start;gap:5px;text-align:start;padding:12px;min-width:0;border:1px solid #e0e7f0;border-radius:12px;background:'+color+';color:#17345e;cursor:pointer"><span class="hint">'+html(t(a,b))+'</span><b style="font-size:23px">'+(n??'—')+'</b><small>'+html(t('عرض التفاصيل','View details'))+'</small></button>';
 card.innerHTML='<style>#followups [data-paw-summary-duplicate="true"]{display:none!important}</style><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><h2 style="margin:0;font-size:18px">'+html(t('يحتاج إجراء الآن','Needs attention now'))+'</h2><span class="hint">'+html(calDate(today))+'</span></div><p class="hint" style="margin:6px 0">'+html(t('إجمالي العمليات التي تحتاج متابعة: ','Distinct cases requiring follow-up: '))+'<b>'+(counts.urgent??'—')+'</b></p><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-top:10px">'+ (mayWrite()?item('website','طلبات الموقع الإلكتروني','Website requests',counts.website,'#fff5d6'):'')+item('finance','الإجراءات المالية المطلوبة','Financial actions required',counts.finance,counts.finance?'#fff0ee':'#f3f6fa')+item('appointments','مواعيد تحتاج متابعة','Appointments requiring follow-up',counts.appointments,'#eff6ff')+item('missing','بيانات مهمة ناقصة','Missing essential information',counts.missing,counts.missing?'#fff2de':'#f3f6fa')+'</div><button type="button" data-pau="intake" style="margin-top:9px;width:100%;display:flex;justify-content:space-between;align-items:center;gap:10px;text-align:start;padding:9px 12px;border:1px solid #e0e7f0;background:#f8fafc;border-radius:10px;color:#526785;cursor:pointer"><span>'+html(t('استكمال بيانات الحيوانات — قائمة محفوظة للمراجعة','Pet information — saved review list'))+'<small style="display:block">'+html(t('ليست من مهام المتابعة العاجلة','Excluded from urgent follow-up tasks'))+'</small></span><b>'+(counts.intake??'—')+'</b></button><p class="hint" style="margin:8px 0 0">'+html(t('قد تظهر العملية في أكثر من فئة؛ الإجمالي يحسب العمليات المختلفة.','A case can appear in more than one category; the total counts distinct cases.'))+'</p>';
 const destinations={website:'followupWebsiteSection',finance:'followupFinanceList',appointments:'followupAppointmentList',missing:'followupMissingList',intake:'followupIntakeDetails'};
 oldStats?.setAttribute('data-paw-summary-duplicate','true');
 card.querySelectorAll('[data-pau]').forEach(b=>{b.setAttribute('aria-controls',destinations[b.dataset.pau]);b.onclick=()=>{const key=b.dataset.pau;const node=el(destinations[key]);if(!node)return;if(key==='intake')node.open=true;node.style.scrollMarginTop='120px';node.scrollIntoView({block:'start',behavior:'auto'});};});
}
function orderHomeSections(){
 const host=el('dashboard'),reports=el('reports');if(!host)return;
 const legacy=el('legacyDashboardMetrics'),oldGrid=el('kOps')?.closest('.cards');
 if(legacy&&oldGrid&&oldGrid.parentElement!==legacy)legacy.append(oldGrid);
 const audit=el('pawCustomerCountAudit'),crm=el('crm');if(audit&&crm&&audit.parentElement!==crm)crm.querySelector('.title')?.after(audit);
 let detail=el('pawHomeDetails');
 if(reports&&!detail){detail=document.createElement('details');detail.id='pawHomeDetails';detail.className='card exec-disclosure';const heading=document.createElement('summary');detail.append(heading);reports.append(detail);}
 if(detail){detail.hidden=!srAllowed();detail.querySelector('summary').textContent=t('تفاصيل الأرصدة والتسويات والتدقيق','Balances, settlements & audit details');
 for(const node of [el('financeDashboardCards'),el('financeStatus'),el('pawSettlementsDashboard'),el('pawDashboardStats'),el('pawIssueBreakdown')])if(node&&node!==detail&&node.parentElement!==detail)detail.append(node);}
 for(const id of ['pawHomeEmployees','pawHomeUrgent','pawHomePlatformCounts'])el(id)?.remove();
 const order=['pawHomeAnalytics','pawHomeSources','pawHomeTargetSummary','pawHomeRankings','pawMarketingShortcut'];
 for(const id of order){const node=el(id);if(node?.parentElement===host)host.append(node);}
}

function renderProviders(){if(!model)return;const q=v('providerSearch').toLowerCase();el('providerList').innerHTML=model.providers.filter(p=>p.name.toLowerCase().includes(q)).map(p=>{const s=p.summary;return '<div class="card provider"><h3>'+html(p.name)+pawClinicTag(p.id)+'</h3><div class="miniGrid"><div class="mini"><span><!--paw-i18n-->العمليات</span><b>'+s.caseCount+'</b></div><div class="mini"><span><!--paw-i18n-->العملاء</span><b>'+s.customerCount+'</b></div><div class="mini"><span><!--paw-i18n-->الخدمات مع النقل</span><b>'+s.lineCount+'</b></div></div><div class="miniGrid"><div class="mini"><span><!--paw-i18n-->لنا عندهم</span><b>'+cash(s.ours)+'</b></div><div class="mini"><span><!--paw-i18n-->لهم عندنا</span><b>'+cash(s.theirs)+'</b></div><div class="mini"><span><!--paw-i18n-->حصة الشركة</span><b>'+cash(s.provider)+'</b></div></div>'+(p.lines.some(l=>l.issues.length&&!(l.date>='2026-07-01'&&l.date<'2026-10-01'))?'<div class="hint">'+p.lines.filter(l=>l.issues.length&&!(l.date>='2026-07-01'&&l.date<'2026-10-01')).length+' بند يحتاج مراجعة أو تأكيد.</div>':'')+'<div class="actions"><button class="btn primary" onclick="openProviderCRM(\''+p.id+'\')"><!--paw-i18n-->التفاصيل والتقرير</button>'+(mayWrite()?'<button class="btn soft" onclick="openServiceManager(\''+p.id+'\')"><!--paw-i18n-->الخدمات</button>':'')+'</div></div>';}).join('')||'<div class="card"><!--paw-i18n-->لا توجد شركات</div>';}
function pawSettlementSource(){return v('pawProviderSettlementSource')||'all'}
function pawSourceMatchesLine(l){
 const source=(snapshot?.cases||[]).find(c=>String(c.id)===String(l.caseId))?.source;
 const filter=pawSettlementSource();
 return filter==='all'||(filter==='pet_information_form'?source==='pet_information_form':source!=='pet_information_form');
}
function renderProviderSettlementPeriod(){
 const host=el('pawProviderSettlementPeriod');if(!host||!model||!selectedProvider)return;
 const p=model.providers.find(x=>String(x.id)===String(selectedProvider));if(!p)return;
 const from=v('pawSettlementFrom'),to=v('pawSettlementTo');
 if(!from||!to){host.innerHTML='<p class="hint"><!--paw-i18n-->اختاري تاريخ البداية والنهاية لعرض تسويات هذه الشركة. ما تم اختيار أي شهر تلقائياً.</p>';return;}
 if(from>to){host.innerHTML='<p class="hint"><!--paw-i18n-->تاريخ البداية لازم يكون قبل تاريخ النهاية.</p>';return;}
 const lines=p.lines.filter(l=>(!from||l.date>=from)&&(!to||l.date<=to)&&pawSourceMatchesLine(l));
 const sum=F.summarize(lines);
 const cases=(snapshot?.cases||[]).filter(c=>lines.some(l=>l.caseId===String(c.id)));
 const historical=from>='2026-07-01'&&to<'2026-10-01';
 const pending=historical?[]:lines.filter(l=>l.ours>0n||l.theirs>0n);
 const unresolved=historical?[]:lines.filter(l=>l.issues.length);
 const unlinkedServices=historical?[]:lines.filter(l=>{
    if(!l.isPaid||l.component!=='main')return false;
    const c=(snapshot?.cases||[]).find(c=>String(c.id)===l.caseId);
    return !c?.service_id||!(snapshot?.services||[]).some(s=>String(s.id)===String(c.service_id)&&String(s.provider_id)===l.providerId);
 });
 const settled=historical?lines:lines.filter(l=>l.isPaid&&l.ours===0n&&l.theirs===0n&&!l.issues.length);
 const approved=pawSettlementSource()==='all'?periodSettlements.filter(x=>String(x.provider_id)===String(selectedProvider)&&(!from||x.period_to>=from)&&(!to||x.period_from<=to)):[];
 const settlementCards=['pawapp_to_provider','provider_to_pawapp'].map(dir=>{
   const title=dir==='pawapp_to_provider'?'مستحق للشركة على PawApp':'مستحق لـ PawApp على الشركة';
   const rows=approved.filter(x=>x.direction===dir);
   const amount=rows.reduce((a,x)=>a+Number(x.amount||0),0);
   const due=historical?0n:dir==='pawapp_to_provider'?sum.theirs:sum.ours;
   const relevant=lines.filter(l=>l.isPaid&&l.route===(dir==='pawapp_to_provider'?'pawapp':'provider'));
   const unknown=relevant.some(l=>l.issues.length)||unlinkedServices.some(l=>relevant.includes(l));
   const label=historical?'إقفال تاريخي — ليس اعتماد تحويل':rows.length&&due===0n?'تسوية معتمدة وموثقة':due>0n?'مستحقات مفتوحة — لم تتم التسوية':relevant.length?'مقفلة مالياً — تم تسجيل سداد الحصص بالكامل':lines.length&&unresolved.length?'تحتاج مراجعة البيانات':'لا يوجد مبلغ مستحق بهذا الاتجاه';
   const canApprove=['admin','operations','accountant'].includes(window.PAWAPP_AUTH?.access?.role)&&from&&to&&from<=to&&due>0n&&!unknown&&!rows.length&&!historical&&pawSettlementSource()==='all';
   const canReconcile=pawSettlementSource()==='all'&&!historical&&['admin','operations','accountant'].includes(window.PAWAPP_AUTH?.access?.role)&&due===0n&&rows.length===0&&relevant.length>0&&unresolved.length===0&&relevant.every(l=>l.isPaid&&l.component==='main'&&l.total>0n);
   return '<div class="mini"><span>'+title+'</span><b>'+label+'</b><div class="hint">المعتمد: '+amount.toFixed(3)+' '+t('د.ك','DK')+t(' • المتبقي: ',' • Outstanding: ')+cash(due)+'</div>'+
     (canApprove?'<button class="btn primary" onclick="pawConfirmPeriodSettlement(\''+dir+'\')"><!--paw-i18n-->تمت التسوية — تأكيد الدفع/التحصيل</button>':'')+
     (canReconcile?'<button class="btn" onclick="pawConfirmZeroSettlement(\''+dir+'\')"><!--paw-i18n-->اعتماد تسوية سابقة موثقة</button>':'')+
     (unknown?'<div class="hint"><!--paw-i18n-->يلزم مراجعة البنود قبل الاعتماد</div>':'')+'</div>';
 }).join('');
 const status=historical?'إقفال تاريخي — لا يثبت اعتماد تحويل':pending.length?'مستحقات مفتوحة — بانتظار التسوية':approved.length?'توجد تسوية معتمدة ولا مستحقات معلقة':lines.some(l=>l.isPaid)?'مقفلة مالياً — جميع حصص مقدمي الخدمة مسددة بالسجل':unresolved.length?'تحتاج مراجعة البيانات':'لا توجد مستحقات معلقة';
 host.innerHTML='<div class="hint">'+(pawSettlementSource()==='all'?'كل مصادر الشركة':'المصدر المختار فقط؛ لتسوية كل عملية استخدمي زر المستحق في تفاصيلها، واعتماد الفترة الشامل معطّل حتى لا تختلط المصادر')+'</div><div class="hint">إجمالي الفترة وحصص الطرفين تظهر دائماً، حتى لو المتبقي صفر. حالة الإقفال لا تثبت التحويل وحدها.</div>'+
 '<div class="miniGrid"><div class="mini"><span>عمليات الفترة</span><b>'+sum.caseCount+'</b></div>'+
 '<div class="mini"><span>إجمالي العمليات</span><b>'+cash(sum.total)+'</b></div>'+
 '<div class="mini"><span><!--paw-i18n-->حصة PawApp</span><b>'+cash(sum.paw)+'</b></div>'+
 '<div class="mini"><span><!--paw-i18n-->حصة الشركة</span><b>'+cash(sum.provider)+'</b></div>'+
 '<div class="mini"><span>المحصّل من العمولة</span><b>'+cash(sum.pawCollected)+'</b></div>'+
 '<div class="mini"><span><!--paw-i18n-->المحوّل للشركة</span><b>'+cash(sum.providerPaid)+'</b></div>'+
 '<div class="mini"><span>المتبقي على الشركة</span><b>'+cash(historical?0n:sum.ours)+'</b></div>'+
 '<div class="mini"><span>المتبقي على PawApp</span><b>'+cash(historical?0n:sum.theirs)+'</b></div></div>'+
 '<div class="miniGrid">'+settlementCards+'</div>'+
 (unlinkedServices.length?'<p class="hint" style="font-weight:700;color:#9e5220">يوجد '+unlinkedServices.length+' دفعة مؤكدة لكن الخدمة الفعلية ناقصة. المبلغ يبقى ظاهرًا كمستحق، ولا تُعتمد تسوية مجمعة قبل استكمال الخدمة.</p>':'')+
 '<div style="overflow-x:auto;margin:12px 0"><b>تفاصيل العمليات لهذا المصدر والفترة</b><table style="min-width:620px;width:100%"><thead><tr><th>رقم الحالة</th><th><!--paw-i18n-->العميل</th><th>الخدمة المطلوبة / الفعلية</th><th>إجمالي د.ك</th><th><!--paw-i18n-->حصة PawApp</th><th><!--paw-i18n-->حصة الشركة</th><th>المتبقي للشركة</th><th><!--paw-i18n-->الحالة</th></tr></thead><tbody>'+lines.map(l=>{
   const c=(snapshot?.cases||[]).find(c=>String(c.id)===l.caseId);
   const noService=l.component==='main'&&(!c?.service_id||!(snapshot?.services||[]).some(s=>String(s.id)===String(c.service_id)&&String(s.provider_id)===l.providerId));
   const requested=Array.isArray(c?.intake_details?.requested_services)?c.intake_details.requested_services.join('، '):'';
   const serviceText=(c?.service_name||'الخدمة الفعلية غير مربوطة')+(requested?' | الطلب: '+requested:'');
   return '<tr><td><button class="btn soft" type="button" onclick="openCaseDetails(\''+l.caseId+'\')">'+caseCode(l.caseId)+'</button></td><td>'+html(l.client)+'</td><td>'+html(serviceText)+(noService&&c?.source==='pet_information_form'&&mayWrite()?'<div><button class="btn soft" type="button" onclick="pawBookingReview(\''+l.caseId+'\')">ربط الخدمة</button></div>':'')+'</td><td>'+cash(l.total)+'</td><td>'+cash(l.paw)+'</td><td>'+cash(l.provider)+'</td><td>'+cash(l.theirs)+'</td><td>'+html(!l.isPaid?'بانتظار دفع العميل':noService?'مدفوع — الخدمة تحتاج ربط':l.theirs>0n?'مدفوع — تسوية مفتوحة':'لا يوجد متبقٍ')+'</td></tr>';
 }).join('')+'</tbody></table></div>'+
 '<button class="btn" onclick="pawPrintProviderReport()">طباعة تقرير رسمي بالشعار / حفظ PDF</button><p><b>التسوية: '+html(status)+'</b> • عمليات مستوفية: '+(historical?lines.length:settled.length)+' • بنود تحتاج مراجعة: '+(historical?0:unresolved.length)+'</p>'+
 '<div class="hint">'+(historical?'الفترة مقفلة خارج النظام؛ بيانات التحويلات الفعلية تظهر أعلاه كما هي ويمكن توثيقها بشكل مستقل.':'البنود الناقصة تحتاج مراجعة قبل اعتماد تسوية جديدة.')+'</div>';
}
window.pawProviderSettlementPeriodChanged=renderProviderSettlementPeriod;
let periodSettlementBusy=false;
window.pawConfirmPeriodSettlement=async function(direction){
 if(pawSettlementSource()!=='all')return alert('التسوية المجمعة لا تفصل المصادر؛ اعتمدي تسوية كل عملية من تفاصيلها حتى لا تختلط طلبات Pet Information بباقي أكتوبر.');
 if(periodSettlementBusy)return;
 if(!['admin','operations','accountant'].includes(window.PAWAPP_AUTH?.access?.role))return alert('صلاحية الإدارة أو العمليات أو المحاسبة فقط');
 if(!['pawapp_to_provider','provider_to_pawapp'].includes(direction))return alert('اتجاه التسوية غير صحيح');
 const from=v('pawSettlementFrom'),to=v('pawSettlementTo'),provider=selectedProvider;
 if(!provider||!from||!to||from>to)return alert('حددي تاريخ البداية والنهاية');
 if(from<'2026-10-01')return alert('يوليو وأغسطس وسبتمبر مقفلة؛ تسجيل التسويات الجديدة يبدأ من أكتوبر.');
 periodSettlementBusy=true;
 try{
  // Always fetch fresh server data before displaying a payable amount.
  await refresh();
  const p=model?.providers.find(x=>String(x.id)===String(provider));
  if(!p)throw Error('الشركة غير موجودة');
  const rows=p.lines.filter(l=>l.date>=from&&l.date<=to);
  const relevant=rows.filter(l=>l.isPaid&&l.route===(direction==='pawapp_to_provider'?'pawapp':'provider'));
  const missingService=relevant.some(l=>l.component==='main'&&!(snapshot?.services||[]).some(s=>String(s.provider_id)===l.providerId&&String(s.id)===String(l.raw.service_id||'')));
  if(missingService)return alert('توجد دفعة مؤكدة تحتاج ربط الخدمة الفعلية قبل اعتماد التسوية. افتحي تفاصيل الحالة.');
  const due=direction==='pawapp_to_provider'?F.summarize(rows).theirs:F.summarize(rows).ours;
  if(due<=0n)return alert('هذه التسوية مسجلة أو لا توجد مستحقات مفتوحة. لن يتم تسجيل دفع مكرر.');
  if(relevant.some(l=>l.issues.length))return alert('توجد بيانات مالية تحتاج مراجعة قبل التسوية.');
  const existing=periodSettlements.some(x=>String(x.provider_id)===String(provider)&&x.direction===direction&&x.period_from<=to&&x.period_to>=from);
  if(existing)return alert('توجد تسوية معتمدة متداخلة مع هذه الفترة. راجعيها قبل أي اعتماد إضافي.');
  // No settlement may be approved based on customer payment alone.
  const methodInput=prompt('طريقة التحويل الفعلي (مثلاً تحويل بنكي أو KNET):','');
  if(methodInput===null)return;
  const method=methodInput.trim();
  if(!method)return alert('طريقة التحويل الفعلي مطلوبة لاعتماد التسوية.');
  const referenceInput=prompt('رقم إيصال أو مرجع التحويل (اختياري، اتركيه فارغاً إذا ما عندج رقم):','');
  if(referenceInput===null)return;
  const reference=referenceInput.trim()||NO_EXTERNAL_REFERENCE;
  const dateInput=prompt('تاريخ التحويل الفعلي YYYY-MM-DD:','');
  if(dateInput===null)return;
  const paidAt=dateInput.trim();
  const parsed=new Date(paidAt+'T00:00:00');
  const validDate=/^\d{4}-\d{2}-\d{2}$/.test(paidAt) && !Number.isNaN(parsed.getTime())
    && [parsed.getFullYear(),String(parsed.getMonth()+1).padStart(2,'0'),String(parsed.getDate()).padStart(2,'0')].join('-')===paidAt;
  if(!validDate)return alert('تاريخ التحويل غير صحيح. اكتبيه بصيغة YYYY-MM-DD.');
  if(paidAt>localDate())return alert('لا يمكن اعتماد تحويل بتاريخ مستقبلي.');
  if(!confirm('هل تؤكدين أن التسوية تمت فعلياً بقيمة '+cash(due)+'؟\nالطريقة: '+method+'\nالتوثيق: '+reference+'\nالتاريخ: '+paidAt+'\nبدون مرجع خارجي سيظهر تأكيد داخلي باسم مستخدم النظام.'))return;
  const result=await window.PAWAPP_AUTH.client.rpc('test_confirm_provider_period_settlement',{
    p_provider:provider,p_from:from,p_to:to,p_direction:direction,
    p_method:method,p_reference:reference,p_paid_at:paidAt,p_expected:Number(F.format(due))
  });
  if(result.error)throw result.error;
  await refresh();
  if(el('pawSettlementFrom'))el('pawSettlementFrom').value=from;
  if(el('pawSettlementTo'))el('pawSettlementTo').value=to;
  renderProviderSettlementPeriod();
  toast('تم اعتماد التسوية وتحديث الحسابات');
 }catch(e){alert('تعذر اعتماد التسوية: '+e.message)}
 finally{periodSettlementBusy=false;}
};

window.pawConfirmZeroSettlement=async function(direction){
 if(pawSettlementSource()!=='all')return alert('اعتماد إقفال الفترة عام وليس حسب المصدر. استخدمي مراجعة كل عملية أولاً.');
 if(!['admin','operations','accountant'].includes(window.PAWAPP_AUTH?.access?.role))return alert('للإدارة والعمليات والمحاسبة فقط');
 const from=v('pawSettlementFrom'),to=v('pawSettlementTo');
 if(!from||!to||from>to)return alert('اختاري الفترة');
 const ref=prompt('مرجع التسوية السابقة (اختياري؛ يمكن تركه فارغاً):','');
 if(ref===null)return;
 const date=prompt('تاريخ التسوية الفعلي YYYY-MM-DD:','');
 if(!date||!/^\\d{4}-\\d{2}-\\d{2}$/.test(date))return alert('تاريخ غير صحيح');
 if(!confirm('هل راجعتي إثبات الدفع الفعلي؟ سيُعتمد الإقفال برصيد صفر بدون تسجيل تحويل جديد.'))return;
 try{
 const q=await window.PAWAPP_AUTH.client.rpc('test_confirm_zero_balance_period',{p_provider:selectedProvider,p_from:from,p_to:to,p_direction:direction,p_reference:ref.trim()||NO_EXTERNAL_REFERENCE,p_paid_at:date});
 if(q.error)throw q.error;
 await refresh();el('pawSettlementFrom').value=from;el('pawSettlementTo').value=to;renderProviderSettlementPeriod();
 toast('تم اعتماد التسوية السابقة دون احتساب مبلغ جديد');
 }catch(e){alert('لم تُعتمد التسوية: '+e.message);}
};
function renderProvider(){if(!selectedProvider||!model)return;
const savedFrom=v('pawSettlementFrom'),savedTo=v('pawSettlementTo'),savedSource=v('pawProviderSettlementSource')||'all';const p=model.providers.find(x=>String(x.id)===String(selectedProvider));if(!p)return;const s=p.summary;set('providerDetailName',p.name+(pawClinicOf(p.id)?' — '+pawClinicOf(p.id):''));set('providerDetailType','الخدمة الأساسية والنقل — كل مبلغ محسوب مرة واحدة');set('pdClients',s.customerCount);set('pdOps',s.caseCount);const pendingCases=new Set(p.lines.filter(actionable).map(l=>l.caseId));set('pdPending',pendingCases.size);set('pdComplete',s.caseCount-pendingCases.size);set('pdSales',cash(s.total));set('pdPaw',cash(s.paw));set('pdOurs',cash(s.ours));set('pdTheirs',cash(s.theirs));
let extra=el('financeProviderCards');if(!extra){extra=document.createElement('div');extra.id='financeProviderCards';extra.className='cards';extra.style.cssText='grid-template-columns:repeat(2,minmax(0,1fr));margin-top:10px';el('pdSales').closest('.cards').after(extra);}extra.innerHTML=metric('حصة الشركة','finProviderShare',cash(s.provider))+metric('حُوّل للشركة','finProviderPaid',cash(s.providerPaid))+metric('المحصّل من العمولة','finProviderCollected',cash(s.pawCollected))+metric('بنود تحتاج مراجعة','finProviderIssues',p.lines.filter(l=>l.issues.length&&!(l.date>='2026-07-01'&&l.date<'2026-10-01')).length);
let period=el('pawProviderSettlementSection');
if(!period){period=document.createElement('section');period.id='pawProviderSettlementSection';period.className='card';period.style.margin='12px 0';el('pdServices').before(period);}
period.innerHTML='<h3>تسويات الشركة حسب الفترة — LIVE</h3><div class="field" style="margin:10px 0"><label><!--paw-i18n-->المصدر</label><select id="pawProviderSettlementSource" onchange="renderProviderSettlementPeriod();renderProviderSourceCases()"><option value="all">جميع عمليات الشركة</option><option value="pet_information_form"><!--paw-i18n-->Pet Information فقط</option><option value="other">باقي عمليات الكونسيرج فقط</option></select></div><div class="grid2"><div class="field"><label>من تاريخ</label><input id="pawSettlementFrom" type="date" onchange="pawProviderSettlementPeriodChanged()"></div><div class="field"><label>إلى تاريخ</label><input id="pawSettlementTo" type="date" onchange="pawProviderSettlementPeriodChanged()"></div></div><div id="pawProviderSettlementPeriod"></div>';
if(savedFrom)el('pawSettlementFrom').value=savedFrom;if(savedTo)el('pawSettlementTo').value=savedTo;if(el('pawProviderSettlementSource'))el('pawProviderSettlementSource').value=savedSource;
renderProviderSettlementPeriod();
const counts=new Map();p.lines.forEach(l=>counts.set(l.service,(counts.get(l.service)||0)+1));el('pdServices').innerHTML=[...counts].map(([name,n])=>'<div class="kpi-line"><span>'+html(name)+'</span><b>'+n+'</b></div>').join('');
el('pdClientList').innerHTML=p.lines.filter(pawSourceMatchesLine).map(l=>'<div class="card provider"><h3>'+html(l.client)+'</h3><div class="hint">'+caseCode(l.caseId)+' • '+html(t(l.service))+'</div><div class="miniGrid"><div class="mini"><span>السعر</span><b>'+cash(l.total)+'</b></div><div class="mini"><span>PawApp</span><b>'+cash(l.paw)+'</b></div><div class="mini"><span><!--paw-i18n-->الشركة</span><b>'+cash(l.provider)+'</b></div></div><p>'+html(detail(l))+'</p><div class="actions">'+(actionable(l)?actionButton(l):'')+'<button class="btn soft" onclick="openCaseDetails(\''+l.caseId+'\')"><!--paw-i18n-->العملية</button></div></div>').join('')||'<div class="card"><!--paw-i18n-->لا توجد عمليات</div>';el('pdExportBtn').onclick=()=>window.exportProviderFullReport(p.id);
}
window.renderProviderSourceCases=function(){if(selectedProvider)renderProvider()};
// Secondary intake archive: derived from the LIVE finance snapshot, NOT the
// employee follow-up/debt queue. A form remains discoverable until its core
// client, pet, provider, service, and pricing fields are actually complete.
let formArchiveRows=[];
function incompleteFormIssues(c){
 const issues=[];
 if(!['booking_form','booking_form_test','pet_information_form'].includes(c.source)
    ||String(c.workflow_status||'').toLowerCase()==='cancelled')return issues;
 const name=String(c.client_name||'').trim();
 const phone=String(c.client_phone||'').replace(/[^0-9]/g,'');
 if(!name||/^(unknown|غير معروف|بدون اسم|n[/]a|null)$/i.test(name))issues.push('اسم العميل');
 if(phone.length<8)issues.push('رقم الهاتف');
 if(!String(c.pet_type||'').trim())issues.push('نوع الحيوان');
 if(!c.provider_id)issues.push('العيادة / الطبيب');
 const serviceLinked=!!c.service_id&&(snapshot?.services||[]).some(x=>
   String(x.id)===String(c.service_id)&&String(x.provider_id)===String(c.provider_id));
 if(!serviceLinked)issues.push('الخدمة الفعلية');
 if(!(Number(c.total_amount||0)>0))issues.push('السعر والعمولة');
 return issues;
}
function renderIncompleteFormArchiveList(){
 const host=el('followupIntakeList');
 if(!host)return;
 const term=String(el('followupIntakeSearch')?.value||'').trim().toLocaleLowerCase();
 const digits=term.replace(/[^0-9]/g,'');
 const matching=formArchiveRows.filter(({c})=>{
   if(!term)return true;
   const words=[
     c.client_name,c.client_phone,c.pet_name,c.pet_type,c.requested_service,c.service_name,
     c.intake_details?.staff_listed_name,c.intake_details?.staff_listed_phone,
     'PAW-'+String(c.id).padStart(4,'0'),String(c.id)
   ].filter(Boolean).join(' ').toLocaleLowerCase();
   return words.includes(term)||(digits.length>=4&&String(c.client_phone||'').replace(/[^0-9]/g,'').includes(digits));
 });
 const found=el('followupIntakeFound');
 if(found)found.textContent='المعروض: '+matching.length+' من '+formArchiveRows.length+' طلب';
 host.innerHTML=matching.length?matching.map(({c,issues})=>{
   const id=Number(c.id);
   const request=String(c.requested_service||c.service_name||'الخدمة المطلوبة غير محددة');
   const isPaid=c.client_paid===true;
   const status=isPaid?'العميل مسدّد — استكمال بيانات فقط':'نموذج يحتاج استكمال';
   return '<div class="card provider" style="min-width:0">'+
     '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap">'+
       '<h3 style="margin:0">'+html(c.client_name||'عميل بدون اسم')+'</h3>'+
       '<span class="status partial">'+status+'</span></div>'+
     '<div class="hint">'+caseCode(c.id)+' • '+html(c.client_phone||'بدون رقم')+
       ' • '+html(c.source==='pet_information_form'?'Pet Information':'Concierge Booking')+'</div>'+
     '<div class="hint" style="margin-top:6px">'+html(request)+'</div>'+
     '<div class="hint" style="margin-top:6px"><b>الناقص:</b> '+html(issues.join('، '))+'</div>'+
     '<div class="actions" style="flex-wrap:wrap">'+
       '<button type="button" class="btn primary" onclick="pawOpenArchivedForm('+id+')">استكمال بيانات العميل</button>'+
       '<button type="button" class="btn soft" onclick="openCaseDetails('+id+')">عرض العملية</button>'+
     '</div></div>';
 }).join(''):'<div class="card"><div class="hint">'+(formArchiveRows.length?'ما في عميل مطابق للبحث.':'لا توجد نماذج ناقصة حالياً.')+'</div></div>';
}
window.pawSearchIncompleteFormArchive=renderIncompleteFormArchiveList;
window.pawOpenIncompleteForms=function(){
 const section=el('followupIntakeDetails');
 if(!section)return;
 section.open=true;
 renderIncompleteFormArchiveList();
 section.scrollIntoView({behavior:'smooth',block:'start'});
};
window.pawOpenArchivedForm=function(id){
 const record=formArchiveRows.find(r=>String(r.c.id)===String(id));
 if(!record)return alert('الحالة لم تعد ضمن قائمة الاستكمال. حدّثي الصفحة.');
 if(typeof window.pawBookingReview==='function')window.pawBookingReview(id);
 else window.openCaseDetails(id);
};
function renderIncompleteFormArchive(){
 formArchiveRows=(snapshot?.cases||[]).filter(c=>!websiteCase(c)).map(c=>({c,issues:incompleteFormIssues(c)}))
   .filter(x=>x.issues.length>0)
   .sort((a,b)=>Number(b.c.id)-Number(a.c.id));
 set('fuIntake',formArchiveRows.length);
 set('fuIntakeSummary',formArchiveRows.length);
 renderIncompleteFormArchiveList();
}

function paymentReminder(l,today=localDate()){
 if(l.cancelled||l.component!=='main'||l.isPaid||!(l.unpaid>0n)||!l.raw?.client_due_date)return null;
 const date=String(l.raw.client_due_date).slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
 return {date,state:date<today?'overdue':date===today?'today':'upcoming'};
}
function paymentReminderText(l){
 const r=paymentReminder(l);if(!r)return '';
 const label=r.state==='overdue'?t('دفعة متأخرة','Overdue payment'):r.state==='today'?t('دفعة مستحقة اليوم','Payment due today'):t('دفعة قادمة','Upcoming payment');
 return '<div style="margin-top:8px"><span class="status '+(r.state==='upcoming'?'partial':'unpaid')+'">'+html(label)+'</span> <b>'+html(r.date)+'</b><div class="hint">'+html(t('المتبقي: ','Outstanding: '))+cash(l.unpaid)+'</div></div>';
}
function renderFollowups(){
 if(!model)return;
 // The legacy intake renderer owns the collapsed bottom section. Do not inject
 // booking intake cards before the urgent financial queue.
 const staleIntake=el('pawBookingIntakeReview');
 if(staleIntake)staleIntake.remove();
 const pendingBookings=(snapshot?.cases||[]).filter(c=>
   ['booking_form_test','booking_form','pet_information_form'].includes(c.source)
   &&c.workflow_status!=='closed'&&c.workflow_status!=='cancelled'
   &&intakeMissing(c).length>0);
 // Price/receipt exists: treat missing service/provider data as an important
 // operational correction. Unpriced form submissions belong ONLY in the
 // collapsed, bottom "طلبات النماذج" section.
 const importantBookings=pendingBookings.filter(c=>
   Number(c.total_amount||0)>0 || c.client_paid===true);
 if(legacyFollowups)legacyFollowups();
 renderIncompleteFormArchive();
 const websiteRows=renderWebsiteQueue();
 renderSeptemberReviews();

 const financialReviewIssues=new Set([
   'payment_route_missing','direct_provider_and_payout','duplicate_commission_route',
   'client_overpaid','provider_overpaid','commission_overpaid','paid_flag_mismatch',
   'price_split_mismatch','invalid_price','unpriced_service','transport_payment_unknown'
 ]);
 const lines=model.lines.filter(l=>
   !pendingBookings.some(c=>String(c.id)===l.caseId)
   &&actionable(l)&&!(l.date>='2026-07-01'&&l.date<'2026-10-01')
   &&(l.action==='client_paid'||(l.date>='2026-10-01'
     &&l.issues.some(issue=>financialReviewIssues.has(issue))))
 );
 const criticalCards=importantBookings.map(c=>{
   const missing=intakeMissing(c);
   return '<div class="card provider" style="border:1px solid #e8b960">'+
     '<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap">'+
       '<h3 style="margin:0">'+html(c.client_name||'عميل')+'</h3>'+
       '<span class="status unpaid">بيانات مالية تحتاج تصحيح</span></div>'+
     '<div class="hint">'+caseCode(c.id)+' • '+html(c.client_phone||'')+
       ' • '+html(c.requested_service||c.service_name||'الخدمة غير محددة')+'</div>'+
     '<div class="hint">السعر المسجل: '+cash(Number(c.total_amount||0))+
       ' • المطلوب: '+html(missing.join('، '))+'</div>'+
     '<div class="actions"><button class="btn primary" type="button" onclick="pawBookingReview('+Number(c.id)+')">استكمال بيانات العملية</button></div></div>';
 }).join('');
 const orderedLines=lines.slice().sort((a,b)=>{const rank=l=>({overdue:0,today:1,upcoming:3}[paymentReminder(l)?.state]??2);return rank(a)-rank(b)||(paymentReminder(a)?.date||'').localeCompare(paymentReminder(b)?.date||'');});
 const actionCards=orderedLines.map(l=>
   '<div class="card provider">'+
     '<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap">'+
       '<h3 style="margin:0">'+html(l.client)+'</h3>'+
       '<span class="status unpaid">' +t(l.issues.length?'تأكيد / مراجعة':'مستحقات')+'</span></div>'+
     '<div class="hint">'+caseCode(l.caseId)+' • '+html(providerName(l.providerId))+
       ' • ' +t(l.component==='transport'?'النقل':'الخدمة')+'</div>'+
     '<h3>'+html(actionLabel(l))+'</h3>'+
     '<div class="hint">'+html(detail(l))+'</div>'+paymentReminderText(l)+
     '<div class="actions">'+(
       l.issues.includes('unpriced_service')
         ?'<button class="btn primary" onclick="pawBookingReview(\''+l.caseId+'\')"><!--paw-i18n-->استكمال السعر في العملية</button>'
         :(String(l.caseId)==='384'&&l.action==='client_paid'
           ?'<button class="btn soft" onclick="openCaseDetails(\''+l.caseId+'\')">مراجعة الاسترجاع 47 د.ك — لا تسجلي تحصيل</button>'
           :actionButton(l))
     )+'</div></div>'
 ).join('');
 const box=el('followupFinanceList');
 if(box)box.innerHTML=(criticalCards+actionCards)||
   '<div class="card"><b class="green"><!--paw-i18n-->تمام ✓</b><div class="hint"><!--paw-i18n-->لا توجد إجراءات مالية مطلوبة حالياً. مستحقات الشركات تظهر في لوحة التسويات.</div></div>';
 const importantIds=new Set([...importantBookings.map(c=>String(c.id)),...lines.map(l=>l.caseId)]);
 set('fuFinance',importantIds.size);
 // Badge counts only work requiring immediate attention; form-only intake is separate.
 const pending=W?W.pendingIds([...importantIds],websiteRows):new Set(importantIds);
 if(mayWrite()&&W?.appointmentAttention)for(const row of W.appointmentAttention(snapshot?.cases,localDate()))pending.add(row.caseId);
 for(const id of ['followupAppointmentList','followupMissingList']){
   el(id)?.querySelectorAll('[onclick]').forEach(b=>{
     const m=b.getAttribute('onclick')?.match(/\('([^']+)'/);
     if(m)pending.add(m[1]);
   });
 }
 set('followupNavBadge',pending.size);
 if(el('followupNavBadge'))el('followupNavBadge').style.display=pending.size?'inline-block':'none';
 set('kNeedsFollowup',pending.size);
 try{renderFollowupSummary();orderHomeSections();}catch(e){console.warn('Follow-up summary unavailable',e);}
}
function isArchivedHistoricalCaseForTable(c){return String(c.workflow_status)==='closed'&&c.client_paid===true&&/\[BULK_IMPORT:2026:(?:7|8|9):ROW:\d+\]/.test(String(c.notes||''));}
function renderCases(){
 if(!model)return;
 const q=v('caseSearch').toLowerCase(),pf=v('caseProviderFilter')||'all',sf=v('caseStatusFilter')||'all',origin=v('caseSourceFilter')||'all';
 const rows=snapshot.cases.slice().reverse().filter(c=>{
  const ls=linesFor(c.id),s=F.summarize(ls);
  if(mayWrite()&&websiteIds!==null&&W){if(!W.sourceMatches(c,origin,websiteIds))return false;}else{if(origin==='website')return false;if(origin==='booking'&&!['booking_form','booking_form_test'].includes(c.source))return false;if(origin==='pet_information_form'&&c.source!=='pet_information_form')return false;if(origin==='other'&&['booking_form','booking_form_test','pet_information_form'].includes(c.source))return false;}
  if(q&&![caseCode(c.id),c.client_name,c.client_phone,...ls.map(l=>providerName(l.providerId)),...ls.map(l=>l.service),c.pet_type,c.breed,c.requested_service,c.service_name,websiteSource(c),db.staff.find(e=>String(e.id)===String(c.employee_id))?.name].join(' ').toLowerCase().includes(q))return false;
  if(pf!=='all'&&!ls.some(l=>l.providerId===pf))return false;
  if(sf==='client_paid'&&(s.unpaid>0n||s.unknownCount))return false;
  if(sf==='client_unpaid'&&s.unpaid===0n&&!s.unknownCount)return false;
  if(sf==='vendor_unpaid'&&s.theirs===0n)return false;
  if(sf==='vendor_paid'&&s.theirs>0n)return false;
  return true;
 });
 const yesNo=x=>x===true?t('نعم'):x===false?t('لا'):'—';
 el('caseRows').innerHTML=rows.map(c=>{
  const ls=linesFor(c.id),s=F.summarize(ls),employee=db.staff.find(e=>String(e.id)===String(c.employee_id));
  const clientTasks=isArchivedHistoricalCaseForTable(c)?[]:ls.filter(l=>l.action==='client_paid'||l.unknown);
  const partnerTasks=isArchivedHistoricalCaseForTable(c)?[]:ls.filter(l=>l.action==='provider_paid'||l.action==='commission_received'||(!l.action&&l.issues.length));
  const isUnpricedIntake=(websiteCase(c)||['booking_form','pet_information_form'].includes(c.source))&&Number(c.total_amount||0)<=0;
  const paidText=s.unpaid>0n&&s.paid>0n&&!isUnpricedIntake?t('مدفوع جزئياً','Partially paid'):t(isUnpricedIntake?'السعر غير محدد':s.unknownCount?'نقل غير مؤكد':s.unpaid>0n?'غير مدفوع':'تم السداد');
  const button='<button class="btn soft" onclick="openCaseDetails(\''+c.id+'\')"><!--paw-i18n-->فتح العملية</button>';
  return '<tr><td>'+caseCode(c.id)+'</td><td>'+html(c.client_name)+'</td><td>'+html(t(c.pet_type||'—'))+'</td><td>'+html(c.breed||'—')+'</td><td>'+yesNo(c.vaccinated)+'</td><td>'+yesNo(c.microchipped)+'</td><td>'+ls.map(l=>html(providerName(l.providerId))).join('<br>')+'</td><td>'+ls.map(l=>html(t(l.service))).join('<br>')+'</td>'+['total','paw','provider'].map(k=>'<td>'+cash(s[k])+'</td>').join('')+'<td><span class="status '+(isUnpricedIntake?'partial':s.unpaid>0n||s.unknownCount?'unpaid':'paid')+'">'+paidText+'</span></td><td>'+html(c.client_due_date||'—')+'</td><td>'+t('لنا: ','Due to us: ')+cash(s.ours)+'<br>'+t('علينا: ','Due from us: ')+''+cash(s.theirs)+(s.issueCount?'<br><span class="hint"><!--paw-i18n-->يحتاج مراجعة</span>':'')+'</td><td>'+html(employee?.name||'—')+'<br>'+html(websiteSource(c))+'</td><td><span class="hint">'+html(window.PawI18n?.workflow(c.workflow_status)||c.workflow_status||'new_request')+'</span><br>'+button+'</td><td>'+clientTasks.map(l=>'<div class="hint">'+html(t(l.service))+'</div>'+actionButton(l)).join('')+'</td><td>'+partnerTasks.map(l=>'<div class="hint">'+html(t(l.service))+'</div>'+actionButton(l)).join('')+'</td></tr>';
 }).join('')||'<tr><td colspan="18"><!--paw-i18n-->لا توجد عمليات</td></tr>';
}

// Smart Calendar — read-only projection of the same LIVE finance snapshot.
const calKinds={booking:['الحجوزات','Bookings','#326bd7'],completed:['الخدمات المكتملة','Completed services','#168349'],transport:['النقل','Transport','#8754c0'],followup:['المتابعات','Follow-ups','#b48109'],payment:['الدفعات المستحقة','Payments due','#c63d4c']};
const calFinished=new Set(['appointment_completed','payment_completed','closed']);
function calStamp(value){
 if(!value)return null;const raw=String(value);
 if(/^\d{4}-\d{2}-\d{2}$/.test(raw)){const d=new Date(raw+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===raw?{day:raw,time:''}:null;}
 const d=new Date(raw);if(!Number.isFinite(d.getTime()))return null;
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuwait',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d);
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return {day:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute};
}
function calDate(day){return day.slice(8,10)+'/'+day.slice(5,7)+'/'+day.slice(0,4);}
function calShift(day,n){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function calWeek(day){const d=new Date(day+'T12:00:00Z');return calShift(day,-d.getUTCDay());}
function calMonthShift(day,n){const d=new Date(day.slice(0,7)+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,10);}
function calBuild(snap,fin,today){
 const events=[],seen=new Set(),byId=new Map((snap?.cases||[]).map(c=>[String(c.id),c]));
 const add=(c,kind,at,id,extra={})=>{const stamp=calStamp(at);if(!stamp||seen.has(id))return;seen.add(id);events.push({id,caseId:String(c.id),kind,day:stamp.day,time:stamp.time,employeeId:String(c.employee_id||''),providerId:String(c.provider_id||''),client:c.client_name||'',service:c.service_name||c.requested_service||'',...extra});};
 for(const c of byId.values()){
  if(c.workflow_status==='cancelled')continue;
  const done=calFinished.has(c.workflow_status);
  // A service date is not an appointment time; preserve that distinction.
  if(done){add(c,'completed',c.appointment_at||c.service_date,'complete:'+c.id);}
  else if(c.appointment_at){add(c,'booking',c.appointment_at,'booking:'+c.id,{confirmed:websiteCase(c)?W.confirmed(c):['provider_confirmed','doctor_confirmed'].includes(c.workflow_status)});}
  else if(c.preferred_date){add(c,'booking',c.preferred_date,'preferred:'+c.id,{preferred:true});}
  else if(c.service_date&&!websiteCase(c)){add(c,'booking',c.service_date,'service:'+c.id,{dateOnly:true});}
  if(c.transport_at&&c.transport_provider_id)add(c,'transport',c.transport_at,'transport:'+c.id,{providerId:String(c.transport_provider_id),direction:c.transport_direction||'',completed:done});
  if(!done&&c.appointment_reminder_at){const at=new Date(c.appointment_reminder_at),followed=c.appointment_followed_up_at?new Date(c.appointment_followed_up_at):null;if(!followed||at>followed)add(c,'followup',c.appointment_reminder_at,'reminder:'+c.id,{reminder:true});}
 }
 for(const f of snap?.followups||[]){const c=byId.get(String(f.case_id));if(!c||['cancelled','closed'].includes(c.workflow_status)||['done','cancelled'].includes(f.status))continue;add(c,'followup',f.followup_at,'followup:'+f.id,{employeeId:String(f.employee_id||c.employee_id||''),reason:f.reason||''});}
 for(const l of fin?.lines||[]){const c=byId.get(String(l.caseId));if(!c||c.workflow_status==='cancelled')continue;const due=paymentReminder(l,today);if(due)add(c,'payment',due.date,'payment:'+l.caseId,{amount:l.unpaid,overdue:due.state==='overdue'});}
 return events.sort((a,b)=>a.day.localeCompare(b.day)||a.time.localeCompare(b.time)||a.id.localeCompare(b.id));
}
let calSelected='',calView='month',calEmployee='all',calProvider='all',calType='all',calWholeMonth=true,calFocusCase='';
function calInitialDay(events,today){
 const dated=events.map(e=>e.day).sort();
 const current=dated.filter(day=>day.slice(0,7)===today.slice(0,7));
 if(current.length)return today;
 return dated.at(-1)||today;
}
function calFiltered(events,employee,provider,kind){return events.filter(e=>(employee==='all'||e.employeeId===employee)&&(provider==='all'||e.providerId===provider)&&(kind==='all'||e.kind===kind));}
function calRange(day,view){if(view==='day')return [day];if(view==='week'){const start=calWeek(day);return Array.from({length:7},(_,i)=>calShift(start,i));}const start=day.slice(0,7)+'-01',next=calMonthShift(start,1),days=[];for(let d=start;d<next;d=calShift(d,1))days.push(d);return days;}
function calInstall(){
 if(el('smartcalendar'))return;
 const main=document.querySelector('main'),nav=document.querySelector('.bottom .nav[data-p="followups"]');if(!main||!nav)return;
 const page=document.createElement('section');page.id='smartcalendar';page.className='page';main.appendChild(page);
 const btn=document.createElement('button');btn.type='button';btn.className='nav';btn.dataset.p='smartcalendar';btn.id='pawCalendarNav';btn.innerHTML='<b aria-hidden="true">▦</b><span></span>';btn.onclick=()=>window.showPage('smartcalendar');nav.after(btn);
 const style=document.createElement('style');style.id='pawCalendarStyle';style.textContent=
 '#smartcalendar{color:#17345e} .cal-head{display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap;margin:12px 0}.cal-head h1{margin:0;color:#143875}.cal-head p{margin:5px 0;color:#65758b;font-size:12px}.cal-btn{font:inherit;cursor:pointer;border:1px solid #dce5f2;background:white;color:#183e79;border-radius:10px;padding:9px 12px;font-weight:700}.cal-btn.active{background:#15396f;color:white;border-color:#15396f}.cal-tools{display:flex;gap:7px;flex-wrap:wrap;align-items:center}.cal-filters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:10px 0}.cal-filters label{display:grid;gap:5px;color:#526785;font-size:12px;min-width:0}.cal-filters select{width:100%;min-width:0}.cal-layout{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);gap:12px;align-items:start}.cal-panel{border:1px solid #e0e7f0;border-radius:15px;padding:12px;background:white;min-width:0}.cal-month-head{display:flex;align-items:center;justify-content:space-between;gap:7px;margin-bottom:10px}.cal-month-head h2{font-size:16px;margin:0}.cal-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}.cal-weekday{text-align:center;font-size:11px;color:#5e708a;padding:5px 0;overflow:hidden}.cal-day{min-width:0;min-height:70px;padding:5px;border:1px solid #e5ebf3;background:#fff;border-radius:9px;color:#193866;display:flex;flex-direction:column;align-items:center;gap:5px;cursor:pointer;font:inherit}.cal-day.today{border:1px solid #e5ba38}.cal-day.selected{background:#e8efff;border:2px solid #315ec0}.cal-dots{display:flex;flex-wrap:wrap;gap:3px;justify-content:center}.cal-dot{width:7px;height:7px;border-radius:50%;display:inline-block;flex:none}.cal-count{font-size:10px;color:#586e89}.cal-legend{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;font-size:11px;color:#536785}.cal-legend span{display:flex;gap:4px;align-items:center}.cal-summary{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:7px;margin:10px 0}.cal-summary button{min-width:0;border:1px solid #e1e7ef;background:white;border-radius:12px;padding:10px;text-align:start;cursor:pointer;color:#17345e;font:inherit}.cal-summary button.active{box-shadow:inset 0 0 0 2px #254c9d}.cal-summary small{display:block;font-size:11px;overflow-wrap:anywhere}.cal-summary b{font-size:21px}.cal-event{display:flex;align-items:flex-start;gap:9px;padding:10px 0;border-bottom:1px solid #e6ebf3}.cal-event:last-child{border:0}.cal-mark{width:4px;min-height:40px;align-self:stretch;border-radius:4px;flex:none}.cal-info{flex:1;min-width:0;overflow-wrap:anywhere}.cal-info b{font-size:14px;color:#18376b}.cal-info small{display:block;line-height:1.5;color:#5f738a}.cal-event .cal-btn{font-size:11px;padding:7px}.cal-empty{padding:20px 4px;text-align:center;color:#66788e}.cal-group{margin:10px 0 3px;font-weight:700;color:#18376b;font-size:13px}.cal-overdue{color:#a72e40;font-weight:700}.cal-period{font-size:12px;color:#566c85}.cal-panel h2{margin:0 0 8px;font-size:16px}.cal-list{max-height:650px;overflow:auto}.cal-nav-label{white-space:normal} @media(max-width:800px){.cal-layout{grid-template-columns:1fr}.cal-list{max-height:none}.cal-day{min-height:47px;padding:4px 1px}.cal-summary{grid-template-columns:repeat(3,minmax(0,1fr))}.cal-summary button{padding:7px}.cal-filters{grid-template-columns:repeat(2,minmax(0,1fr))}.cal-filters label:last-child{grid-column:span 2}.cal-panel{padding:9px}.cal-head h1{font-size:20px}.cal-btn{padding:7px 9px;font-size:12px}}';
 style.textContent += '@media(min-width:900px){.bottom:has(#pawCalendarNav){display:flex;overflow-x:auto;overflow-y:hidden;scrollbar-width:thin;gap:3px}.bottom:has(#pawCalendarNav) .nav{flex:1 0 78px;min-width:78px}}';
 document.head.appendChild(style);
}
function renderCalendar(){
 const nav=el('pawCalendarNav');if(nav)nav.querySelector('span').textContent=t('التقويم','Calendar');
 const root=el('smartcalendar');if(!root||!root.classList.contains('active')||!snapshot||!model)return;
 const today=localDate();
 const kinds=Object.keys(calKinds),events=calBuild(snapshot,model,today);if(!calSelected)calSelected=calInitialDay(events,today);
 const latest=events.at(-1)?.day||'',base=calFiltered(events,calEmployee,calProvider,'all'),filtered=calFiltered(base,'all','all',calType);
 const days=calRange(calSelected,calView),period=new Set(days),periodEvents=base.filter(e=>period.has(e.day));
 const display=calView==='month'&&!calWholeMonth?filtered.filter(e=>e.day===calSelected):filtered.filter(e=>period.has(e.day));
 const kindLabel=k=>t(calKinds[k][0],calKinds[k][1]),labelDay=d=>calDate(d);
 const options=(rows,current,allLabel)=>'<option value="all">'+html(allLabel)+'</option>'+rows.map(x=>'<option value="'+html(x.id)+'" '+(String(x.id)===current?'selected':'')+'>'+html(x.name)+'</option>').join('');
 const navLabel=calView==='month'?new Intl.DateTimeFormat(window.PawI18n?.language==='en'?'en-GB':'ar-KW',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(calSelected.slice(0,7)+'-01T12:00:00Z')):labelDay(days[0])+(days.length>1?' – '+labelDay(days[days.length-1]):'');
 const h=(action,text,active=false)=>'<button type="button" class="cal-btn'+(active?' active':'')+'" data-cal-action="'+action+'" '+(active?'aria-pressed="true"':'')+'>'+html(text)+'</button>';
 const stats=kinds.map(k=>'<button type="button" class="'+(calType===k?'active':'')+'" data-cal-kind="'+k+'"><small><span class="cal-dot" style="background:'+calKinds[k][2]+'"></span> '+html(kindLabel(k))+'</small><b style="color:'+calKinds[k][2]+'">'+periodEvents.filter(e=>e.kind===k).length+'</b></button>').join('');
 const weekNames=[t('أحد','Sun'),t('اثنين','Mon'),t('ثلاثاء','Tue'),t('أربعاء','Wed'),t('خميس','Thu'),t('جمعة','Fri'),t('سبت','Sat')];
 const blanks=calView==='month'?new Date(days[0]+'T12:00:00Z').getUTCDay():0;
 const grid=calView==='day'?'<div class="cal-period">'+html(labelDay(calSelected))+'</div>':'<div class="cal-grid">'+weekNames.map(x=>'<div class="cal-weekday">'+html(x)+'</div>').join('')+'<span></span>'.repeat(blanks)+days.map(d=>{const ev=filtered.filter(e=>e.day===d),dots=[...new Set(ev.map(e=>e.kind))];return '<button type="button" class="cal-day'+(d===today?' today':'')+(d===calSelected?' selected':'')+'" data-cal-day="'+d+'" aria-label="'+html(labelDay(d)+' · '+ev.length)+'" aria-pressed="'+(d===calSelected)+'"><b>'+Number(d.slice(-2))+'</b><span class="cal-dots">'+dots.map(k=>'<span class="cal-dot" style="background:'+calKinds[k][2]+'"></span>').join('')+'</span>'+(ev.length?'<span class="cal-count">'+ev.length+'</span>':'')+'</button>';}).join('')+'</div>';
 const eventHtml=e=>{
 const provider=(snapshot.providers||[]).find(p=>String(p.id)===e.providerId)?.name||t('غير محدد','Unspecified');
 const employee=(snapshot.employees||[]).find(p=>String(p.id)===e.employeeId)?.name||t('غير محدد','Unassigned');
 const desc=e.kind==='payment'?cash(e.amount)+(e.overdue?' · '+t('متأخرة','Overdue'):''):e.kind==='followup'?(e.reason||t('تذكير بالموعد','Appointment reminder')):e.kind==='transport'?(e.direction==='pickup'?t('استلام','Pickup'):e.direction==='dropoff'?t('توصيل','Drop-off'):e.direction==='both'?t('استلام وتوصيل','Pickup & drop-off'):t('نقل','Transport')):e.preferred?t('موعد مفضل غير مؤكد','Preferred date, unconfirmed'):e.dateOnly?t('تاريخ خدمة بلا وقت','Service date, no time'):e.kind==='booking'?(e.confirmed?t('موعد مؤكد','Confirmed appointment'):t('موعد مسجل','Recorded appointment')):t('خدمة مكتملة','Service completed');
 return '<div class="cal-event" data-booking-id="'+html(e.caseId)+'" '+(calFocusCase===e.caseId&&e.kind==='booking'?'style="border:2px solid #2454a2;border-radius:12px;background:#edf4ff;padding:10px"':'')+'><span class="cal-mark" style="background:'+calKinds[e.kind][2]+'"></span><div class="cal-info"><b>'+html(e.client||t('بدون اسم','Unnamed'))+'</b><small>'+html(kindLabel(e.kind)+' · '+(e.time||t('بدون وقت محدد','No time specified')))+'</small><small>'+html([e.service,provider,employee,websiteIds?.has(String(e.caseId))?t('الموقع الإلكتروني','Website'):'',caseCode(e.caseId)].filter(Boolean).join(' · '))+'</small><small class="'+(e.overdue?'cal-overdue':'')+'">'+html(desc)+'</small></div><button class="cal-btn" type="button" data-cal-case="'+html(e.caseId)+'" data-cal-event="'+html(e.kind)+'">'+html(e.kind==='payment'&&mayWrite()?t('الدفعة','Payment'):t('فتح','Open'))+'</button></div>';
 };
 let last='',agenda='';for(const e of display){if(e.day!==last&&(calView!=='month'||calWholeMonth)){last=e.day;agenda+='<div class="cal-group">'+html(labelDay(e.day))+'</div>';}agenda+=eventHtml(e);}
 const attention=mayWrite()&&W?.appointmentAttention?W.appointmentAttention(snapshot.cases,today,calEmployee,calProvider):[];
 const attentionHtml=mayWrite()?'<section id="calAppointmentAttention" class="cal-panel" style="margin:10px 0"><h2>'+html(t('مواعيد اليوم والمتابعات المتأخرة','Today’s appointments and overdue follow-ups'))+' ('+attention.length+')</h2><p class="hint">'+html(t('حسب الموظفة ومقدم الخدمة المحددين. الموعد لا يعتبر منجزاً إلا بعد تسجيل إتمامه.','Uses the selected employee and provider. Appointments remain open until completion is recorded.'))+'</p>'+(attention.map(row=>{
  const c=snapshot.cases.find(x=>String(x.id)===row.caseId),stamp=calStamp(row.dueAt),employee=(snapshot.employees||[]).find(x=>String(x.id)===row.employeeId)?.name||'—';
  return '<div class="cal-event"><div class="cal-info"><b>'+html(c?.client_name||'—')+'</b> <span class="status '+(row.state==='overdue'?'unpaid':'partial')+'">'+html(row.state==='overdue'?t('متأخرة','Overdue'):t('اليوم','Today'))+'</span><small>'+html([calDate(stamp.day),stamp.time,employee,c?.requested_service||c?.service_name||'',websiteCase(c)?'Website':''].filter(Boolean).join(' · '))+'</small></div><button type="button" class="cal-btn" data-cal-case="'+html(row.caseId)+'" data-cal-event="booking">'+html(t('متابعة','Follow up'))+'</button></div>';
 }).join('')||'<p class="hint">'+html(t('لا توجد مواعيد مستحقة للمتابعة حالياً.','No appointments currently due for follow-up.'))+'</p>')+'</section>':'';
 const pendingWeb=mayWrite()?(snapshot.cases||[]).filter(c=>c.appointment_at&&websiteOutstanding(c).length&&(calEmployee==='all'||String(c.employee_id)===calEmployee)&&(calProvider==='all'||String(c.provider_id)===calProvider)):[];
 const pendingWebHtml=pendingWeb.length?'<section id="calWebsiteOutstanding" class="cal-panel" style="margin:10px 0"><h2>'+html(t('حجوزات الموقع — بيانات ومستحقات تحتاج استكمال','Website bookings — outstanding details and accounts'))+' ('+pendingWeb.length+')</h2>'+pendingWeb.map(c=>'<div class="cal-event"><div class="cal-info"><b>'+html(c.client_name||'—')+'</b><small>'+html([caseCode(c.id),calDate(calStamp(c.appointment_at).day),(snapshot.employees||[]).find(x=>String(x.id)===String(c.employee_id))?.name||t('غير معيّنة','Unassigned'),webOutstandingLabels(websiteOutstanding(c))].join(' · '))+'</small></div><button class="cal-btn" type="button" data-cal-case="'+html(c.id)+'" data-cal-event="booking">'+html(t('استكمال العملية','Complete booking'))+'</button></div>').join('')+'</section>':'';
 const overdue=filtered.filter(e=>e.kind==='payment'&&e.overdue);
 const monthCounts=new Map();for(const e of events){const month=e.day.slice(0,7);monthCounts.set(month,(monthCounts.get(month)||0)+1);}
 const months=[...new Set([today.slice(0,7),calSelected.slice(0,7),...monthCounts.keys()])].sort().reverse();
 const monthPicker='<label class="cal-period">'+html(t('انتقلي إلى شهر','Jump to month'))+' <select id="calMonthPicker" style="width:auto;max-width:100%">'+months.map(m=>'<option value="'+m+'" '+(m===calSelected.slice(0,7)?'selected':'')+'>'+m.slice(5)+'/'+m.slice(0,4)+' · '+(monthCounts.get(m)||0)+'</option>').join('')+'</select></label>';
 const monthEmpty=!monthCounts.get(today.slice(0,7));
 const note=monthEmpty&&latest?'<div class="cal-panel" style="margin-bottom:10px;background:#fffaf0;color:#785817">'+html(t('لا توجد أحداث مسجلة في الشهر الحالي ضمن TEST. آخر تاريخ فيه بيانات: ','No events recorded in the current TEST month. Latest recorded date: ')+labelDay(latest)+t(' — يمكنك عرض الأشهر السابقة.',' — earlier months are available.'))+'</div>':'';
 const summary='<div class="cal-period" style="margin:8px 0">'+html(t('أحداث الفترة: ','Events in period: ')+periodEvents.length+' · '+t('بعد الفلترة: ','Filtered: ')+filtered.filter(e=>period.has(e.day)).length)+'</div>';
 root.innerHTML='<div class="cal-head"><div><h1>'+html(t('التقويم الذكي','Smart Calendar'))+'</h1><p>'+html(t('الحجوزات والمتابعات والدفعات · توقيت الكويت','Bookings, follow-ups & payments · Kuwait time'))+'</p></div><div class="cal-tools">'+h('today',t('اليوم','Today'))+(latest?h('latest',t('آخر بيانات','Latest data')):'')+h('refresh',t('تحديث','Refresh'))+'</div></div>'+note+'<div class="cal-tools" style="margin:8px 0">'+monthPicker+'</div>'+summary+'<div class="cal-summary">'+stats+'</div><div class="cal-filters"><label>'+html(t('الموظفة','Employee'))+'<select id="calEmployee">'+options(snapshot.employees||[],calEmployee,t('كل الموظفين','All staff'))+'</select></label><label>'+html(t('مقدم الخدمة','Provider'))+'<select id="calProvider">'+options(snapshot.providers||[],calProvider,t('كل مقدمي الخدمات','All providers'))+'</select></label><label>'+html(t('نوع الموعد','Event type'))+'<select id="calType"><option value="all">'+html(t('الكل','All'))+'</option>'+kinds.map(k=>'<option value="'+k+'" '+(calType===k?'selected':'')+'>'+html(kindLabel(k))+'</option>').join('')+'</select></label></div>'+attentionHtml+pendingWebHtml+'<div class="cal-layout"><div class="cal-panel"><div class="cal-month-head">'+h('prev',t('السابق','Prev'))+'<h2>'+html(navLabel)+'</h2>'+h('next',t('التالي','Next'))+'</div><div class="cal-tools" style="margin-bottom:10px">'+h('month',t('شهري','Month'),calView==='month')+h('week',t('أسبوعي','Week'),calView==='week')+h('day',t('يومي','Day'),calView==='day')+'</div>'+grid+'<div class="cal-legend">'+kinds.map(k=>'<span><i class="cal-dot" style="background:'+calKinds[k][2]+'"></i>'+html(kindLabel(k))+'</span>').join('')+'</div></div><div class="cal-panel"><h2>'+html(calView==='month'?(calWholeMonth?t('جدول الشهر','Month agenda'):t('جدول يوم ','Agenda for ')+labelDay(calSelected)):t('جدول الفترة','Period agenda'))+'</h2>'+(calView==='month'?'<div class="cal-tools" style="margin:6px 0">'+h('whole',t('كل الشهر','Whole month'),calWholeMonth)+h('selected',t('اليوم المحدد','Selected day'),!calWholeMonth)+'</div>':'')+'<div class="cal-list">'+(agenda||'<div class="cal-empty">'+html(t('لا توجد مواعيد مسجلة في هذه الفترة.','No recorded events in this period.'))+'</div>')+'</div></div></div>'+(overdue.length?'<details class="cal-panel" style="margin-top:12px"><summary class="cal-overdue">'+html(t('دفعات متأخرة من جميع الفترات','Overdue payments across all periods')+' ('+overdue.length+')')+'</summary>'+overdue.map(e=>'<div class="cal-group">'+html(labelDay(e.day))+'</div>'+eventHtml(e)).join('')+'</details>':'');
 el('calMonthPicker').onchange=e=>{calSelected=e.target.value+'-01';calView='month';calWholeMonth=true;renderCalendar();};
 for(const [id,fn] of [['calEmployee',x=>calEmployee=x],['calProvider',x=>calProvider=x],['calType',x=>calType=x]]){el(id).onchange=e=>{fn(e.target.value);renderCalendar();};}
 root.querySelectorAll('[data-cal-action]').forEach(b=>b.onclick=async()=>{const a=b.dataset.calAction;if(a==='today'){calSelected=localDate();calWholeMonth=false;}else if(a==='latest'){calSelected=latest||localDate();calView='month';calWholeMonth=true;calEmployee='all';calProvider='all';calType='all';}else if(a==='whole')calWholeMonth=true;else if(a==='selected')calWholeMonth=false;else if(a==='prev'||a==='next'){const n=a==='next'?1:-1;calSelected=calView==='month'?calMonthShift(calSelected,n):calShift(calSelected,n*(calView==='week'?7:1));if(calView==='month')calWholeMonth=true;}else if(a==='refresh'){try{b.disabled=true;await refresh();}catch(e){toast(t('تعذر تحديث التقويم','Calendar refresh failed'));}finally{b.disabled=false;}return;}else {calView=a;if(a==='month')calWholeMonth=true;}renderCalendar();});
 root.querySelectorAll('[data-cal-day]').forEach(b=>b.onclick=()=>{calSelected=b.dataset.calDay;calWholeMonth=false;renderCalendar();});
 root.querySelectorAll('[data-cal-kind]').forEach(b=>b.onclick=()=>{calType=calType===b.dataset.calKind?'all':b.dataset.calKind;renderCalendar();});
 root.querySelectorAll('[data-cal-case]').forEach(b=>b.onclick=()=>{if(b.dataset.calEvent==='payment'&&mayWrite()&&!websiteIds?.has(String(b.dataset.calCase)))window.pawFinanceOpen(b.dataset.calCase,'main');else window.openCaseDetails(b.dataset.calCase);});
}


// LIVE employee performance: attributed to the assigned employee, not the payment actor.
let epTargetRows=null,epTargetMonth='',epTargetSaving=false,epTargetMessage='';
async function epLoadTargets(){
 epTargetRows=null;if(!epAdmin())return;
 try{const q=await window.PAWAPP_AUTH.client.from('test_employee_monthly_targets').select('employee_id,month,amount');if(q.error)throw q.error;
 epTargetRows=new Map((q.data||[]).map(r=>[String(r.employee_id)+'|'+String(r.month).slice(0,7),F.minor(r.amount)]));
 }catch(e){console.warn('Employee targets unavailable',e);}
}
function epGoalStats(earned,goal){return {remaining:goal>earned?goal-earned:0n,percent:goal>0n?Number(earned*1000n/goal)/10:null};}
function epTargetPanel(snap,fin,month,today){
 if(!epTargetRows||!targetRows)return '<div class="ep-panel"><h2>'+html(t('الأهداف الشهرية','Monthly targets'))+'</h2><p>'+html(t('تعذر تحميل الأهداف. اضغطي تحديث.','Targets unavailable. Refresh to retry.'))+'</p></div>';
 const stats=epMetrics(snap,fin,month+'-01',calShift(calMonthShift(month+'-01',1),-1),today);
 const goal=targetRows.get(month)??10000000n,company=monthlyTargetStats(fin.lines,month,today,goal);
 const employees=stats.groups.filter(g=>g.id!=='unassigned');
 const assigned=employees.reduce((sum,g)=>sum+(epTargetRows.get(g.id+'|'+month)??0n),0n);
 const unassigned=stats.groups.find(g=>g.id==='unassigned')?.fee??0n;
 const val=x=>html(cash(x)),percent=x=>x===null?'—':x.toFixed(1)+'%';
 const bar=x=>'<div class="ep-track"><div class="ep-fill" style="background:#26a469;width:'+Math.max(0,Math.min(100,x??0))+'%"></div></div>';
 return '<div class="ep-panel" style="margin:12px 0"><div class="ep-head"><h2>'+html(t('الأهداف الشهرية للموظفات','Employee monthly targets'))+'</h2><label>'+html(t('شهر الهدف','Target month'))+' <input id="epTargetMonth" type="month" value="'+html(month)+'"></label></div>'+
 '<div class="ep-grid">'+[[t('هدف الشركة','Company target'),goal],[t('حصة الشركة من المدفوع','Company paid-scope share'),company.earned],[t('مجموع أهداف الموظفات','Allocated targets'),assigned],[assigned>goal?t('تجاوز توزيع الهدف','Overallocated'):t('هدف لم يوزع','Unallocated target'),assigned>goal?assigned-goal:goal-assigned]].map(([label,n])=>'<div class="ep-kpi" style="background:#edf2ff;color:#244b9b"><small>'+html(label)+'</small><strong>'+val(n)+'</strong></div>').join('')+'</div>'+
 '<p class="ep-note">'+html(t('نسبة هدف الشركة: ','Company achievement: ')+percent(company.percent)+' · '+t('حصة عمليات غير معيّنة: ','Unassigned case share: '))+val(unassigned)+'</p>'+bar(company.percent)+
 '<p class="ep-note">'+html(t('الأهداف مستقلة لكل موظفة ولكل شهر. لا يُنسب الإيراد غير المعيّن لأي موظفة.','Targets are individual and monthly. Unassigned revenue is not credited to any employee.'))+'</p>'+
 '<div class="ep-tablewrap"><table class="ep-table"><thead><tr>'+[t('الموظفة','Employee'),t('الهدف','Target'),t('المحقق','Earned'),t('المتبقي','Remaining'),t('النسبة','Achievement'),t('حفظ','Save')].map(x=>'<th>'+html(x)+'</th>').join('')+'</tr></thead><tbody>'+
 employees.map(g=>{const v=epTargetRows.get(g.id+'|'+month),x=epGoalStats(g.fee,v??0n);return '<tr><td>'+html(g.name)+'</td><td><input type="number" min="0" max="999999999.999" step="0.001" data-ep-goal="'+html(g.id)+'" value="'+(v===undefined?'':F.format(v))+'" placeholder="'+html(t('غير محدد','Not set'))+'" style="width:115px"></td><td>'+val(g.fee)+'</td><td>'+(v>0n?val(x.remaining):'—')+'</td><td>'+percent(x.percent)+bar(x.percent)+'</td><td><button type="button" data-ep-save-goal="'+html(g.id)+'">'+html(t('حفظ','Save'))+'</button></td></tr>';}).join('')+'</tbody></table></div><p id="epTargetMessage" class="ep-note">'+html(epTargetMessage)+'</p></div>';
}
async function epSaveGoal(id,month,raw){
 if(!epAdmin()||epTargetSaving)return;
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!/^\d{1,9}(\.\d{1,3})?$/.test(raw)||!(snapshot.employees||[]).some(e=>String(e.id)===id)){el('epTargetMessage').textContent=t('أدخلي مبلغاً صالحاً (حتى 3 منازل عشرية).','Enter a valid amount (up to 3 decimals).');return;}
 epTargetSaving=true;try{const q=await window.PAWAPP_AUTH.client.from('test_employee_monthly_targets').upsert({employee_id:id,month:month+'-01',amount:raw,updated_at:new Date().toISOString()},{onConflict:'employee_id,month'});if(q.error)throw q.error;await epLoadTargets();epTargetMessage=t('تم حفظ الهدف.','Target saved.');renderEmployeePerformance();}catch(e){el('epTargetMessage').textContent=t('تعذر حفظ الهدف.','Could not save target.');}finally{epTargetSaving=false;}
}
const epDone=new Set(['appointment_completed','payment_completed','closed']);
const epPalette=['#326bd7','#26a469','#e5b62c','#8754c0','#d45c8b','#438ca2'];
let epTab='performance',epMode='month',epFrom='',epTo='',epEmployee='all',epProfile='';
const epAdmin=()=>window.PAWAPP_AUTH?.access?.role==='admin'&&window.pawIsAdmin?.()===true;
function epDate(value){return calStamp(value)?.day||'';}
function epBetween(day,from,to){return !!day&&(!from||day>=from)&&(!to||day<=to);}
function epPeriod(mode,today,latest=''){
 const day=mode==='latest'?(latest||today):today;
 if(mode==='all')return ['',''];
 if(mode==='day')return [day,day];
 if(mode==='week')return [calWeek(day),calShift(calWeek(day),6)];
 return [day.slice(0,7)+'-01',calShift(calMonthShift(day,1),-1)];
}
function epMetrics(snap,fin,from,to,today,includeHistorical=true){
 const cases=snap?.cases||[],staff=snap?.employees||[],byCase=new Map(cases.map(c=>[String(c.id),c]));
 const staffById=new Map(staff.map(e=>[String(e.id),e]));
 const key=c=>staffById.has(String(c?.employee_id))?String(c.employee_id):'unassigned';
 const newGroup=(id,name)=>({id,name,total:0,completed:0,pending:0,cancelled:0,customers:new Set(),fresh:new Set(),returning:new Set(),unknownPhone:0,fee:0n,collected:0n,outstanding:0n,review:0,followDone:0,followPending:0,followOverdue:0,undated:0,paidCases:new Set()});
 const groups=new Map(staff.map(e=>[String(e.id),newGroup(String(e.id),e.name)]));
 groups.set('unassigned',newGroup('unassigned',''));
 const team=newGroup('all','');
 const first=new Map(),unknownFirst=new Set(),included=new Map(),reviewed=new Set();
 for(const c of cases){
  if(c.workflow_status==='cancelled')continue;
  const p=F.validPhone(c.client_phone),day=epDate(c.service_date);
  if(p&&!day)unknownFirst.add(p);
  if(p&&day&&(!first.has(p)||day<first.get(p)))first.set(p,day);
 }
 function forGroups(id,fn){fn(team);fn(groups.get(id)||groups.get('unassigned'));}
 for(const c of cases){
  const id=key(c),day=epDate(c.service_date);
  if(!day){forGroups(id,g=>g.undated++);if(from||to)continue;}
  else if(!epBetween(day,from,to))continue;
  included.set(String(c.id),c);
  const cancelled=c.workflow_status==='cancelled',done=epDone.has(c.workflow_status);
  forGroups(id,g=>{
   g.total++;if(cancelled){g.cancelled++;return;}if(done)g.completed++;else g.pending++;
   const p=F.validPhone(c.client_phone);if(!p){g.unknownPhone++;return;}
   g.customers.add(p);
   if(unknownFirst.has(p)||!first.has(p)||!day)return;
   if(first.get(p)<day)g.returning.add(p);
   if(epBetween(first.get(p),from,to)&&first.get(p)===day)g.fresh.add(p);
  });
 }
 for(const l of fin?.lines||[]){
  const c=included.get(String(l.caseId));if(!c||l.cancelled||c.workflow_status==='cancelled')continue;
  const id=key(c);
  if(l.unknown||l.issues?.length){if(!reviewed.has(String(c.id))){reviewed.add(String(c.id));forGroups(id,g=>g.review++);}}
  if(l.unpaid!=null&&l.unpaid>0n)forGroups(id,g=>g.outstanding+=l.unpaid);
 }
 for(const l of paidReportRows(fin?.lines||[],from,to&&to<today?to:today,includeHistorical)){
  const c=byCase.get(String(l.caseId));if(!c)continue;
  forGroups(key(c),g=>{g.fee+=l.paw;g.collected+=l.pawCollected;g.paidCases.add(String(l.caseId));});
 }
 // Follow-up attribution uses the explicitly assigned follow-up employee, or the case owner.
 for(const f of snap?.followups||[]){
  const c=byCase.get(String(f.case_id)),day=epDate(f.followup_at);
  if(!c||c.workflow_status==='cancelled'||f.status==='cancelled'||!day||!epBetween(day,from,to))continue;
  if(f.status!=='done'&&c.workflow_status==='closed')continue;
  const id=staffById.has(String(f.employee_id))?String(f.employee_id):key(c);
  forGroups(id,g=>{if(f.status==='done')g.followDone++;else{g.followPending++;if(day<today||(day===today&&Number.isFinite(Date.parse(f.followup_at))&&Date.parse(f.followup_at)<Date.now()))g.followOverdue++;}});
 }
 // A customer who is new in this period is counted once, not also as returning.
 for(const g of [team,...groups.values()])for(const p of g.fresh)g.returning.delete(p);
 return {team,groups:[...groups.values()].sort((a,b)=>b.completed-a.completed||b.total-a.total||String(a.name).localeCompare(String(b.name)))};
}
function epInstall(){
 const host=el('admin');if(!host)return;
 let tabs=el('pawEmployeeTabs');if(!tabs){tabs=document.createElement('div');tabs.id='pawEmployeeTabs';tabs.className='ep-tabs';host.prepend(tabs);}
 let pane=el('pawEmployeePerformance');if(!pane){pane=document.createElement('section');pane.id='pawEmployeePerformance';pane.hidden=true;tabs.after(pane);}
 if(el('pawEmployeeStyle'))return;
 const style=document.createElement('style');style.id='pawEmployeeStyle';style.textContent=
 '#admin.ep-performance> :not(#pawEmployeeTabs):not(#pawEmployeePerformance){display:none!important}#pawEmployeePerformance[hidden],#pawEmployeeTabs[hidden]{display:none!important}.ep-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.ep-button{border:1px solid #dce5f2;background:white;color:#17396d;border-radius:10px;padding:9px 14px;font:inherit;font-weight:700;cursor:pointer}.ep-button.active{background:#17396d;color:white;border-color:#17396d}#pawEmployeePerformance{min-width:0;color:#17345e}.ep-head{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin:14px 0}.ep-head h1{color:#15396f;margin:0}.ep-head p{font-size:12px;color:#61728b;margin:5px 0}.ep-filters{display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin:12px 0}.ep-filters label{display:grid;gap:5px;font-size:12px;color:#526785;flex:1;min-width:120px}.ep-filters input,.ep-filters select{width:100%;min-width:0;box-sizing:border-box}.ep-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.ep-kpi{border-radius:13px;padding:14px;min-width:0;overflow-wrap:anywhere}.ep-kpi small{display:block;font-size:12px;line-height:1.4}.ep-kpi strong{display:block;font-size:clamp(19px,3vw,29px);margin-top:7px}.ep-layout{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:12px;margin:12px 0;align-items:start}.ep-panel{background:#fff;border:1px solid #e0e7f0;border-radius:15px;padding:16px;min-width:0}.ep-panel h2{font-size:17px;margin:0 0 12px}.ep-bars{display:grid;gap:12px}.ep-barbtn{display:block;width:100%;text-align:start;border:0;background:none;color:#17345e;font:inherit;cursor:pointer;padding:4px 0}.ep-barlabel{display:flex;justify-content:space-between;gap:10px;align-items:center;margin-bottom:5px;font-size:13px}.ep-track{height:10px;background:#edf1f6;border-radius:20px;overflow:hidden}.ep-fill{height:100%;border-radius:20px}.ep-detail-head{display:flex;align-items:center;gap:10px;margin:0 0 12px}.ep-avatar{border-radius:50%;width:42px;height:42px;display:grid;place-items:center;font-weight:800;background:#e6edff;color:#3159a5;flex:none}.ep-detail-row{display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-bottom:1px solid #edf0f5;font-size:13px}.ep-detail-row span{color:#5e708a}.ep-detail-row b{text-align:end;overflow-wrap:anywhere}.ep-tablewrap{overflow-x:auto}.ep-table{width:100%;border-collapse:collapse;min-width:700px}.ep-table th,.ep-table td{padding:10px;text-align:start;white-space:nowrap;border-bottom:1px solid #e5ebf3;font-size:12px}.ep-table th{color:#526785}.ep-table button{font:inherit;border:0;background:none;color:#2459af;font-weight:700;cursor:pointer;padding:0}.ep-note{font-size:12px;line-height:1.6;color:#61728b}.ep-empty{padding:18px;text-align:center;color:#61728b}.ep-progress{margin-top:12px}.ep-error{color:#a42c39}.ep-table tr.selected{background:#f0f5ff}@media(max-width:850px){.ep-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ep-layout{grid-template-columns:1fr}.ep-panel{padding:12px}.ep-kpi{padding:10px}.ep-filters label{min-width:110px}.ep-head h1{font-size:20px}}';
 document.head.appendChild(style);
}
let tikTokStatus='loading',tikTokLoading=false,tikTokChecked=false,tikTokStarting=false,tikTokOutcome='';
const tikTokRequest=action=>window.PAWAPP_AUTH.client.functions.invoke('concierge-tiktok-callback-live',{body:{action}});
function renderTikTokConnection(tabs,isAdmin){
 let card=el('pawTikTokConnection');
 if(!isAdmin){card?.remove();return;}
 if(!card){
  card=document.createElement('section');
  card.id='pawTikTokConnection';card.className='card ep-panel';
  card.innerHTML='<h2>TikTok</h2><p class="ep-note" role="status"></p><button type="button" class="ep-button active"></button>';
  tabs.after(card);
  card.querySelector('button').onclick=async()=>{
   if(tikTokStarting||!epAdmin())return;
   tikTokStarting=true;tikTokOutcome='';
   renderTikTokConnection(tabs,true);
   try{
    const {data,error}=await tikTokRequest('start');
    if(error)throw error;
    if(data?.status==='credentials_required'){tikTokStatus='credentials_required';return;}
    const url=new URL(data?.url);
    if(url.origin!=='https://business-api.tiktok.com'||url.pathname!=='/portal/auth')throw Error('Invalid TikTok authorization URL');
    window.location.assign(url.href);
   }catch{tikTokOutcome='failed';}
   finally{tikTokStarting=false;renderTikTokConnection(tabs,epAdmin());}
  };
 }
 const labels={
  loading:t('جاري فحص إعداد الربط…','Checking connection setup…'),
  ready:t('التطبيق معتمد · جاهز لتفويض حساب الإعلانات على LIVE','App approved · ready to authorize the ad account on LIVE'),
  credentials_required:t('بانتظار مفتاح التطبيق في أسرار LIVE','Waiting for the app secret on LIVE'),
  authorized:t('تم تفويض حساب الإعلانات · جلب التقارير بانتظار الاختبار','Ad account authorized · reporting still needs verification'),
  unavailable:t('تعذّر فحص حالة الربط. جربي زر الربط مرة ثانية.','Could not check connection status. Try the connect button again.')
 };
 card.querySelector('p').textContent=tikTokOutcome==='failed'
  ? t('تعذّر إكمال تفويض TikTok. تقدرين تجربين الربط مرة ثانية.','TikTok authorization could not be completed. You can try connecting again.')
  : labels[tikTokStatus];
 const button=card.querySelector('button');
 button.textContent=tikTokStarting?t('جاري فتح TikTok…','Opening TikTok…')
  :tikTokStatus==='authorized'?t('إعادة ربط TikTok','Reconnect TikTok'):t('ربط TikTok','Connect TikTok');
 button.disabled=tikTokStarting||tikTokStatus==='loading';
 if(!tikTokChecked&&!tikTokLoading&&el('admin')?.classList.contains('active')&&epTab==='settings'){
  tikTokLoading=true;
  void (async()=>{
   try{
    const {data,error}=await tikTokRequest('status');
    tikTokStatus=error||!['ready','authorized','credentials_required'].includes(data?.status)?'unavailable':data.status;
   }catch{tikTokStatus='unavailable';}
   finally{tikTokChecked=true;tikTokLoading=false;renderTikTokConnection(tabs,epAdmin());}
  })();
 }
}
function renderEmployeePerformance(){
 epInstall();const host=el('admin'),tabs=el('pawEmployeeTabs'),pane=el('pawEmployeePerformance');if(!host||!tabs||!pane)return;
 const isAdmin=epAdmin();
 renderTikTokConnection(tabs,isAdmin);
 if(!isAdmin){tabs.hidden=true;pane.hidden=true;pane.replaceChildren();host.classList.remove('ep-performance');epTab='performance';return;}
 tabs.hidden=false;
 tabs.innerHTML='<button type="button" data-ep-tab="settings" class="ep-button '+(epTab==='settings'?'active':'')+'">'+html(t('إعدادات الإدارة','Administration settings'))+'</button><button type="button" data-ep-tab="performance" class="ep-button '+(epTab==='performance'?'active':'')+'">'+html(t('أداء الموظفات','Employee Performance'))+'</button>';
 tabs.querySelectorAll('[data-ep-tab]').forEach(b=>b.onclick=()=>{epTab=b.dataset.epTab;renderEmployeePerformance();});
 host.classList.toggle('ep-performance',epTab==='performance');pane.hidden=epTab!=='performance';
 if(pane.hidden||!host.classList.contains('active')||!snapshot||!model){pane.replaceChildren();return;}
 const today=localDate(),dates=(snapshot.cases||[]).map(c=>epDate(c.service_date)).filter(Boolean).sort(),latest=dates.at(-1)||'';
 if(!epFrom&&!epTo&&epMode!=='all'&&epMode!=='custom'){epMode=dates.some(d=>d.slice(0,7)===today.slice(0,7))?'month':latest?'latest':'month';[epFrom,epTo]=epPeriod(epMode,today,latest);}
 if(!epTargetMonth)epTargetMonth=(epFrom||today).slice(0,7);
 const stats=epMetrics(snapshot,model,epFrom,epTo,today),groups=stats.groups;
 if(epEmployee!=='all'&&!groups.some(g=>g.id===epEmployee))epEmployee='all';
 const scope=epEmployee==='all'?stats.team:groups.find(g=>g.id===epEmployee),rows=groups.filter(g=>(epEmployee==='all'||g.id===epEmployee)&&(g.id!=='unassigned'||g.total||g.followDone||g.followPending||g.undated||g.paidCases.size));
 const name=g=>g.id==='unassigned'?t('غير معيّن','Unassigned'):g.name||t('بدون اسم','Unnamed');
 if(!rows.some(g=>g.id===epProfile))epProfile=rows.find(g=>g.total||g.followDone||g.followPending)?.id||rows[0]?.id||'';
 const profile=rows.find(g=>g.id===epProfile);
 const pct=g=>g.total?Math.round(g.completed/g.total*100):0;
 const kpi=(label,value,bg,color)=>'<div class="ep-kpi" style="background:'+bg+';color:'+color+'"><small>'+html(label)+'</small><strong>'+html(value)+'</strong></div>';
 const item=(label,value)=>'<div class="ep-detail-row"><span>'+html(label)+'</span><b>'+html(value)+'</b></div>';
 const dateLabel=d=>d?calDate(d):'—';
 const max=Math.max(1,...rows.map(g=>g.completed));
 const chart=rows.map((g,i)=>'<button type="button" class="ep-barbtn" data-ep-profile="'+html(g.id)+'"><div class="ep-barlabel"><span>'+html(name(g))+'</span><b>'+g.completed+' '+html(t('عملية','cases'))+'</b></div><div class="ep-track"><div class="ep-fill" style="width:'+(g.completed/max*100)+'%;background:'+epPalette[i%epPalette.length]+'"></div></div></button>').join('');
 const detail=profile?'<div class="ep-detail-head"><div class="ep-avatar">'+html(name(profile).slice(0,1))+'</div><div><b>'+html(name(profile))+'</b><div class="ep-note">'+html(t('ملف الأداء للفترة المحددة','Performance for selected period'))+'</div></div></div>'+
 item(t('العملاء المختلفون (هاتف موحّد)','Distinct customers (normalized phone)'),profile.customers.size)+
 item(t('إجمالي العمليات','Total cases'),profile.total)+item(t('العمليات المكتملة','Completed cases'),profile.completed)+item(t('قيد التنفيذ','In progress'),profile.pending)+item(t('العمليات الملغاة','Cancelled cases'),profile.cancelled)+
 item(t('المتابعات المنجزة','Completed follow-ups'),profile.followDone)+item(t('المتابعات المتأخرة','Overdue follow-ups'),profile.followOverdue)+item(t('المتابعات المعلقة (تشمل المتأخرة)','Pending follow-ups (incl. overdue)'),profile.followPending)+
 item(t('حصة PawApp من العمليات المدفوعة','PawApp share from paid cases'),cash(profile.fee))+item(t('حصة PawApp المحصّلة','Collected PawApp share'),cash(profile.collected))+item(t('المبالغ المتبقية على العملاء','Outstanding client balances'),cash(profile.outstanding))+
 item(t('عملاء جدد حسب أول خدمة مسجلة','New customers by first recorded service'),profile.fresh.size)+item(t('عملاء متكررون','Returning customers'),profile.returning.size)+item(t('عمليات بدون رقم صالح','Cases without valid phone'),profile.unknownPhone)+item(t('عمليات تحتاج مراجعة مالية','Cases requiring finance review'),profile.review)+
 '<div class="ep-progress"><div class="ep-barlabel"><b>'+html(t('نسبة إنجاز العمليات','Completion rate'))+'</b><b style="color:#16834b">'+(profile.total?pct(profile)+'%':'—')+'</b></div><div class="ep-track"><div class="ep-fill" style="background:#26a469;width:'+pct(profile)+'%"></div></div></div>':'<div class="ep-empty">'+html(t('لا توجد بيانات موظفات في هذه الفترة.','No staff data for this period.'))+'</div>';
 const modes=[['day',t('اليوم','Today')],['week',t('هذا الأسبوع','This week')],['month',t('هذا الشهر','This month')],['latest',t('آخر شهر فيه بيانات','Latest recorded month')],['all',t('كل الفترات','All time')],['custom',t('فترة مخصصة','Custom period')]];
 const opts=(items,selected)=>items.map(([v,n])=>'<option value="'+html(v)+'" '+(v===selected?'selected':'')+'>'+html(n)+'</option>').join('');
 pane.innerHTML='<div class="ep-head"><div><h1>'+html(t('أداء الموظفات','Employee Performance'))+'</h1><p>'+html(t('للإدارة فقط · بيانات LIVE · توقيت الكويت','Admin only · LIVE data · Kuwait time'))+'</p></div><button type="button" class="ep-button" id="epRefresh">'+html(t('تحديث','Refresh'))+'</button></div>'+
 '<div class="ep-filters"><label>'+html(t('الفترة','Period'))+'<select id="epMode">'+opts(modes,epMode)+'</select></label><label>'+html(t('من','From'))+'<input type="date" id="epFrom" value="'+html(epFrom)+'"></label><label>'+html(t('إلى','To'))+'<input type="date" id="epTo" value="'+html(epTo)+'"></label><label>'+html(t('الموظفة','Employee'))+'<select id="epEmployee">'+opts([['all',t('جميع الموظفات','All staff')],...groups.map(g=>[g.id,name(g)])],epEmployee)+'</select></label></div>'+
 '<p class="ep-note" id="epStatus">'+html((epFrom||epTo)?dateLabel(epFrom)+' – '+dateLabel(epTo):t('كل الفترات، بما فيها العمليات غير المؤرخة','All periods, including undated cases'))+' · '+html(t('تاريخ الخدمة أساس الفترة؛ حالة العملية الحالية هي المستخدمة.','Service date defines period; current case status is used.'))+'</p>'+
 '<div class="ep-grid">'+kpi(t('إجمالي العمليات','Total cases'),scope.total,'#edf2ff','#244b9b')+kpi(t('العمليات المكتملة','Completed cases'),scope.completed,'#e8f6ed','#198249')+kpi(t('قيد التنفيذ','In progress'),scope.pending,'#fff5dc','#9a7317')+kpi(t('حصة PawApp من المدفوع','Paid-scope PawApp share'),cash(scope.fee),'#f0eafa','#7951af')+'</div>'+
 epTargetPanel(snapshot,model,epTargetMonth,today)+
 '<div class="ep-layout"><div class="ep-panel"><h2>'+html(t('مقارنة إنجاز العمليات','Completed cases comparison'))+'</h2><div class="ep-bars">'+(chart||'<div class="ep-empty">'+html(t('لا توجد عمليات','No cases'))+'</div>')+'</div><p class="ep-note">'+html(t('اضغطي على اسم الموظفة لعرض التفاصيل.','Select an employee to view details.'))+'</p></div><div class="ep-panel" id="epProfile"><h2>'+html(t('ملف أداء الموظفة','Employee profile'))+'</h2>'+detail+'</div></div>'+
 '<div class="ep-panel"><h2>'+html(t('ملخص الفريق','Team summary'))+'</h2><div class="ep-tablewrap"><table class="ep-table"><thead><tr>'+[t('الموظفة','Employee'),t('العمليات','Cases'),t('مكتملة','Completed'),t('معلقة','Pending'),t('ملغاة','Cancelled'),t('الإنجاز','Completion'),t('حصة PawApp','PawApp share'),t('المحصّلة','Collected'),t('متابعات متأخرة','Overdue follow-ups')].map(x=>'<th>'+html(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(g=>'<tr class="'+(g.id===epProfile?'selected':'')+'"><td><button type="button" data-ep-profile="'+html(g.id)+'">'+html(name(g))+'</button></td><td>'+g.total+'</td><td>'+g.completed+'</td><td>'+g.pending+'</td><td>'+g.cancelled+'</td><td>'+(g.total?pct(g)+'%':'—')+'</td><td>'+html(cash(g.fee))+'</td><td>'+html(cash(g.collected))+'</td><td>'+g.followOverdue+'</td></tr>').join('')+'</tbody></table></div></div>'+
 '<p class="ep-note">'+html(t('الإنجاز = المكتملة ÷ جميع العمليات بما فيها الملغاة. الحصة المالية والمحصّلة وفق نفس نطاق العمليات المسددة في تقرير المحاسب؛ ليست دليلاً على اكتمال التنفيذ أو صافي الربح أو تحصيل الموظفة بنفسها. العملاء محسوبون بالهاتف الصالح وقد يشتركون بين الموظفات. سرعة الإنجاز تحتاج سجل تواريخ المراحل.','Completion = completed ÷ all cases including cancelled. Financial and collected shares use the paid scope used by the accountant; not proof of completion, net profit or who collected. Customers are deduplicated by valid phone and may overlap across staff. Completion speed requires stage timestamps.'))+' '+html(t('عمليات غير مؤرخة: ','Undated cases: ')+scope.undated+' · '+t('تحتاج مراجعة مالية: ','Finance review: ')+scope.review)+'</p>';
 if(el('epTargetMonth'))el('epTargetMonth').onchange=e=>{if(/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)){epTargetMonth=e.target.value;epTargetMessage='';renderEmployeePerformance();}};
 pane.querySelectorAll('[data-ep-save-goal]').forEach(b=>b.onclick=()=>{const id=b.dataset.epSaveGoal,input=[...pane.querySelectorAll('[data-ep-goal]')].find(x=>x.dataset.epGoal===id);if(input)epSaveGoal(id,epTargetMonth,input.value.trim());});
 const bind=()=>{el('epFrom').value=epFrom;el('epTo').value=epTo;};
 el('epMode').onchange=e=>{epMode=e.target.value;if(epMode!=='custom')[epFrom,epTo]=epPeriod(epMode,today,latest);renderEmployeePerformance();};
 for(const id of ['epFrom','epTo'])el(id).onchange=()=>{const from=el('epFrom').value,to=el('epTo').value;if(from&&to&&from>to){el('epStatus').textContent=t('تاريخ البداية يجب أن يسبق النهاية.','Start date must not follow end date.');el('epStatus').className='ep-note ep-error';bind();return;}epMode='custom';epFrom=from;epTo=to;renderEmployeePerformance();};
 el('epEmployee').onchange=e=>{epEmployee=e.target.value;epProfile='';renderEmployeePerformance();};
 el('epRefresh').onclick=async()=>{try{await refresh();}catch(e){toast(t('تعذر تحديث الأداء','Could not refresh performance'));}};
 pane.querySelectorAll('[data-ep-profile]').forEach(b=>b.onclick=()=>{epProfile=b.dataset.epProfile;renderEmployeePerformance();el('epProfile')?.scrollIntoView({block:'nearest',behavior:'smooth'});});
}

window.pawEmployeePerformanceOpen=async function(){
 if(!epAdmin())return;
 epTab='performance';
 if(!el('admin')?.classList.contains('active'))await window.showPage('admin');
 else renderEmployeePerformance();
};

/* LIVE Smart Reports — independent management report, no accounting writes. */
let srTab='accounting',srMonth='',srLast=null,srMode='month',srDay='',srFrom='',srTo='';
const srAllowed=()=>['admin','accountant'].includes(window.PAWAPP_AUTH?.access?.role);
function srEnd(m){return calShift(calMonthShift(m+'-01',1),-1);}

function srRange(mode,month,day,from,to,today){
 const valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&epDate(d)===d;
 if(mode==='month')return null;
 if(mode==='day'||mode==='week'){
  if(!valid(day)||day>today)return null;
  return {mode,from:mode==='day'?day:calShift(day,-6),to:day};
 }
 if(mode==='custom'&&valid(from)&&valid(to)&&from<=to&&to<=today)return {mode,from,to};
 return null;
}
function srPeriodLabel(mode){return mode==='day'?t('يومي','Daily'):mode==='week'?t('أسبوعي (7 أيام)','Weekly (7 days)'):mode==='custom'?t('فترة مخصصة','Custom period'):t('شهري','Monthly');}
function srFilePeriod(r){return r.mode==='month'?r.month:r.from+'_'+r.to;}

function srBuild(snap,fin,month,today,goals,employeeGoals,range=null){
 const mode=range?.mode||'month',from=range?.from||month+'-01',end=range?.to||srEnd(month),to=end<today?end:today;
 const isMonthly=mode==='month';
 const done=new Set(['appointment_completed','payment_completed','closed']);
 const inRange=l=>l.date>=from&&l.date<=to;
 const rows=paidReportRows(fin.lines,from,to,isMonthly);
 const total=F.summarize(rows),stats=epMetrics(snap,fin,from,to,today,isMonthly);
 const goal=isMonthly&&goals?(goals.get(month)??10000000n):null,target=goal!==null?monthlyTargetStats(fin.lines,month,today,goal):null;
 const prevMonth=calMonthShift(from,-1).slice(0,7),prevEnd=srEnd(prevMonth),prevTo=to===end?prevEnd:calShift(prevMonth+'-01',Math.min(Number(today.slice(8,10)),Number(prevEnd.slice(8,10)))-1);
 const span=Math.round((Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000)+1;
 const priorFrom=isMonthly?prevMonth+'-01':calShift(from,-span),priorEnd=isMonthly?prevTo:calShift(from,-1);
 const prior=isMonthly?monthlyTargetStats(fin.lines,prevMonth,prevTo,1n).earned:paidReportRows(fin.lines,priorFrom,priorEnd,false).reduce((a,l)=>a+l.paw,0n);
 const growth=from<=today&&prior>0n?Number((total.paw-prior)*1000n/prior)/10:null;
 const trend=Array.from({length:6},(_,i)=>{const m=calMonthShift(to.slice(0,7)+'-01',i-5).slice(0,7),x=monthlyTargetStats(fin.lines,m,to,1n);return{month:m,earned:x.earned,collected:x.collected};});
 const providers=new Map((snap.providers||[]).map(p=>[String(p.id),p.name])),prov=new Map(),services=new Map();
 for(const l of rows){const id=l.providerId||'missing';if(!prov.has(id))prov.set(id,{id,name:providers.get(id)||'',cases:new Set(),total:0n,paw:0n,collected:0n});const g=prov.get(id);g.cases.add(l.caseId);g.total+=l.total;g.paw+=l.paw;g.collected+=l.pawCollected;}
 for(const l of fin.lines){if(l.component!=='main'||l.cancelled||!inRange(l))continue;const name=String(l.service||l.raw?.service_name||'').trim(),key=name.toLowerCase();if(!services.has(key))services.set(key,{name,cases:new Set(),completed:0});const g=services.get(key);g.cases.add(l.caseId);if(done.has(l.raw?.workflow_status))g.completed++;}
 const staff=stats.groups.filter(g=>g.id!=='unassigned'||g.total||g.followPending||g.followDone||g.paidCases.size).map(g=>({...g,goal:isMonthly&&employeeGoals&&g.id!=='unassigned'?employeeGoals.get(g.id+'|'+month)??null:null}));
 const issues=new Set(fin.lines.filter(l=>inRange(l)&&!l.cancelled&&l.issues.length).map(l=>l.caseId)).size,undated=(snap.cases||[]).filter(c=>!epDate(c.service_date)&&c.workflow_status!=='cancelled').length;
 return{mode,month,from,to,end,prevMonth,prevTo,total,stats:stats.team,goal,target,prior,growth,trend,providers:[...prov.values()].sort((a,b)=>a.paw>b.paw?-1:a.paw<b.paw?1:0),services:[...services.values()].sort((a,b)=>b.cases.size-a.cases.size),staff,issues,undated,unassigned:staff.find(g=>g.id==='unassigned'),excess:total.pawCollected>total.paw,remaining:total.paw>total.pawCollected?total.paw-total.pawCollected:0n,employeeGoalsAvailable:isMonthly&&!!employeeGoals};
}
function srTables(r){
 const unit=t('د.ك','DK'),amt=(a,b)=>t(a,b)+' ('+unit+')';
 const staffHead=[t('الموظفة','Employee'),t('العمليات','Cases'),t('المكتملة','Completed'),amt('الحصة','Paid-scope share'),amt('المحصلة','Collected share'),t('متابعات متأخرة','Overdue follow-ups')];
 if(r.employeeGoalsAvailable)staffHead.push(amt('الهدف','Target'),t('نسبة الهدف','Target achievement'));
 staffHead.push(t('عمليات مدفوعة','Paid cases'));
 const staff=r.staff.map(g=>{const a=[g.name||t('غير معيّن','Unassigned'),g.total,g.completed,g.fee,g.collected,g.followOverdue];if(r.employeeGoalsAvailable)a.push(g.goal,g.goal>0n?epGoalStats(g.fee,g.goal).percent/100:null);a.push(g.paidCases.size);return a;});
 return [{name:t('المقارنة الشهرية','Monthly comparison'),header:[t('الشهر','Month'),amt('الحصة من المدفوع','Paid-scope share'),amt('المحصلة','Collected share')],rows:r.trend.map(x=>[x.month,x.earned,x.collected])},
 {name:t('مقدمو الخدمة','Providers'),header:[t('مقدم الخدمة','Provider'),t('عمليات مدفوعة','Paid cases'),amt('قيمة الخدمات المدفوعة','Paid service value'),amt('حصة PawApp','Paid-scope share'),amt('المحصلة','Collected')],rows:r.providers.map(g=>[g.name||t('غير محدد','Unspecified'),g.cases.size,g.total,g.paw,g.collected])},
 {name:t('الخدمات الأكثر طلباً','Most requested services'),header:[t('الخدمة','Service'),t('طلبات غير ملغاة','Non-cancelled cases'),t('المكتملة','Completed')],rows:r.services.map(g=>[g.name||t('غير محددة','Unspecified'),g.cases.size,g.completed])},
 {name:t('أداء الموظفات','Employee performance'),header:staffHead,rows:staff,pctCols:r.employeeGoalsAvailable?[7]:[]}];
}
function srSummary(r){
 return [[t('الفترة من','Period from'),calDate(r.from)],[t('حتى','Through'),calDate(r.to)],[t('إجمالي قيمة الخدمات المدفوعة','Paid service value'),r.total.total],[t('حصة PawApp من المدفوع','Paid-scope PawApp share'),r.total.paw],[t('حصة PawApp المحصّلة','Collected PawApp share'),r.total.pawCollected],[t('الحصة المتبقية','Remaining share'),r.remaining],[t('الهدف الشهري','Monthly target'),r.goal],[t('نسبة الهدف','Target achievement'),r.target?r.target.percent/100:null,'pct'],[t('المتبقي للهدف','Target gap'),r.target?.remaining??null],[t('إجمالي العمليات','Cases'),r.stats.total],[t('مكتملة','Completed'),r.stats.completed],[t('قيد التنفيذ','In progress'),r.stats.pending],[t('ملغاة','Cancelled'),r.stats.cancelled],[t('عملاء جدد حسب أول خدمة مسجلة','New recorded customers'),r.stats.fresh.size],[t('عملاء متكررون','Returning customers'),r.stats.returning.size],[t('عمليات بدون هاتف صالح','Cases without valid phone'),r.stats.unknownPhone],[t('النمو مقابل الفترة السابقة المماثلة','Growth vs comparable prior period'),r.growth==null?null:r.growth/100,'pct'],[t('عمليات تحتاج مراجعة مالية','Cases requiring finance review'),r.issues],[t('عمليات غير مؤرخة (كل النظام)','Undated cases (all data)'),r.undated],[t('حصة عمليات غير معيّنة','Unassigned paid share'),r.unassigned?.fee??0n],[t('العمليات المدفوعة','Paid cases'),r.total.caseCount],[t('حصة مقدمي الخدمات','Provider share'),r.total.provider],[t('تحصيل العملاء المسجل','Recorded client payments'),r.total.paid],[t('المدفوع لمقدمي الخدمات','Provider payouts'),r.total.providerPaid],[t('عمولة محصلة من الجهات','Commission received from providers'),r.total.commissionReceived],[t('لنا على الجهات','Due from providers'),r.total.ours],[t('للجهات علينا','Due to providers'),r.total.theirs]];
}
function srMethod(){return t('تقرير إداري وليس دفتر تسويات أو صافي ربح. المؤشرات المالية تستخدم نفس قواعد تقرير المحاسب: الخدمات المسددة بالكامل بجهة دفع محددة والاستثناءات المعتمدة، بما فيها استثناءات الشهر التاريخية عند عرض الشهر كاملاً. تاريخ الخدمة يحدد الفترة؛ لا يثبت السداد اكتمال التنفيذ. العمليات غير المؤرخة لا تدخل إحصاءات التنفيذ أو الفترات اليومية. المحصّل وفق سجلات النظام وليس إثباتاً بنكياً. قد تتداخل أعداد مقدمي الخدمة بسبب النقل. العملاء حسب الهاتف الموحّد وأول خدمة مسجلة.','Management view, not a settlement ledger or net profit. Finance follows the fully paid, known-recipient scope used by the accountant and existing exceptions, including historical month exceptions in full monthly reports. Service date defines the period; payment does not prove completion. Undated cases are excluded from workflow counts and daily periods. Collection follows recorded system data, not bank evidence. Provider counts may overlap due to transport. Customers use normalized phone and earliest recorded service.');}
function srInsights(r){
 const x=[],fmt=cash;
 if(r.growth!==null)x.push(t('تغير الحصة مقارنة بالفترة السابقة المماثلة: ','Share change vs comparable prior period: ')+r.growth.toFixed(1)+'%');
 if(r.target)x.push(r.target.remaining>0n?t('المبلغ اللازم لتحقيق الهدف: ','Remaining to reach goal: ')+fmt(r.target.remaining):t('تم تحقيق الهدف الشهري.','Monthly goal reached.'));
 if(r.remaining>0n)x.push(t('حصة عمليات مدفوعة غير محصلة وفق النموذج: ','Paid-scope share not collected per model: ')+fmt(r.remaining));
 if(r.unassigned?.total)x.push(t('عمليات غير معيّنة لموظفة: ','Unassigned cases: ')+r.unassigned.total);
 if(r.issues)x.push(t('عمليات تحتاج مراجعة مالية: ','Cases requiring finance review: ')+r.issues);
 if(r.excess)x.push(t('المحصّل يتجاوز الحصة من المدفوع؛ يلزم مراجعة.','Collected exceeds paid-scope share; review needed.'));
 return x.length?x:[t('لا توجد مؤشرات إضافية.','No additional insights.')];
}
function srDisplay(v,pct=false){return v==null?'—':typeof v==='bigint'?cash(v):pct?(v*100).toFixed(1)+'%':String(v);}
function srReportHtml(r){
 const kpi=(name,v,bg,color)=>'<div class="sr-kpi" style="background:'+bg+';color:'+color+'"><span>'+html(name)+'</span><strong>'+html(srDisplay(v))+'</strong></div>';
 const block=(name,b)=>'<section class="sr-block"><h2>'+html(name)+'</h2>'+b+'</section>';
 const item=(name,v,p)=>'<div class="sr-item"><span>'+html(name)+'</span><b>'+html(srDisplay(v,p))+'</b></div>';
 const max=r.trend.reduce((m,x)=>x.earned>m?x.earned:m,1n);
 const chart='<div class="sr-chart">'+r.trend.map(x=>'<div class="sr-col"><span>'+html(F.format(x.earned))+'</span><div class="sr-barbox"><div class="sr-bar" style="height:'+Math.max(0,Number(x.earned*100n/max))+'%"></div></div><small>'+html(x.month)+'</small></div>').join('')+'</div>';
 const tables=srTables(r).slice(1).map(x=>block(x.name,'<div class="sr-scroll"><table><thead><tr>'+x.header.map(y=>'<th>'+html(y)+'</th>').join('')+'</tr></thead><tbody>'+x.rows.map(row=>'<tr>'+row.map((v,i)=>'<td>'+html(srDisplay(v,x.pctCols?.includes(i)))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>')).join('');
 const summary=srSummary(r);
 return '<div class="sr-title"><h1>PawApp | '+html(t('التقرير التنفيذي الذكي','Executive Smart Report'))+'</h1><p>'+html(t('LIVE · تاريخ الخدمة · توقيت الكويت','LIVE · service date · Kuwait time')+' · '+srPeriodLabel(r.mode)+' · '+calDate(r.from)+' – '+calDate(r.to))+'</p></div>'+
 '<div class="sr-grid">'+kpi(summary[2][0],r.total.total,'#edf2ff','#244b9b')+kpi(summary[3][0],r.total.paw,'#e8f6ed','#198249')+kpi(summary[4][0],r.total.pawCollected,'#f0eafa','#7951af')+kpi(summary[5][0],r.remaining,'#fff5dc','#9a7317')+'</div>'+
 (r.mode==='month'?block(t('الهدف الشهري','Monthly goal'),r.target?'<div class="sr-target"><strong>'+html(r.target.percent.toFixed(1)+'%')+'</strong><span>'+html(cash(r.total.paw)+' / '+cash(r.goal))+'</span></div><div class="sr-track"><div style="width:'+Math.min(100,Math.max(0,r.target.percent))+'%"></div></div>'+item(t('المتبقي للهدف','Target gap'),r.target.remaining):html(t('تعذر تحميل الهدف الشهري','Monthly goal unavailable'))):'')+
 block(t('مقارنة الأشهر الستة — الحصة من المدفوع','Six-month comparison — paid-scope share'),chart+'<p class="sr-note">'+html(r.mode==='month'?t('الشهر الجاري حتى اليوم؛ النمو يقارن نفس عدد الأيام من الشهر السابق عندما يكون الشهر غير مكتمل.','Current month through today; growth compares matching elapsed days when the month is incomplete.'):t('المخطط سياق شهري حتى نهاية الفترة المختارة؛ النمو يقارن الفترة السابقة بنفس عدد الأيام.','Chart provides monthly context through the selected end date; growth compares the immediately preceding equal-length period.'))+'</p>')+
 '<div class="sr-two">'+block(t('ملخص العمليات والعملاء','Operations & customers'),[...summary.slice(9,17),[t('العمليات المدفوعة','Paid cases'),r.total.caseCount]].map(x=>item(x[0],x[1],x[2]==='pct')).join(''))+block(t('ملاحظات ذكية','Smart insights'),'<ul class="sr-insights">'+srInsights(r).map(x=>'<li>'+html(x)+'</li>').join('')+'</ul>')+'</div>'+
 block(t('المؤشرات المالية وفق تقرير المحاسب','Accounting-aligned financial metrics'),summary.slice(-6).map(x=>item(x[0],x[1],x[2]==='pct')).join(''))+tables+(r.mode==='month'&&!r.employeeGoalsAvailable?'<p class="sr-note">'+html(t('الأهداف الفردية متاحة للإدارة فقط؛ المحاسب يرى أداء الموظفات والحصص.','Individual targets are admin-only; the accountant sees employee performance and shares.'))+'</p>':'')+
 '<p class="sr-note">'+html(srMethod()+' '+t('عمليات غير مؤرخة (كل النظام): ','Undated cases (all data): ')+r.undated)+'</p>';
}
const srCss='.sr-tabs,.sr-controls{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0}.sr-btn{padding:10px 14px;border-radius:10px;border:1px solid #dce5f2;background:#fff;color:#17396d;font:inherit;font-weight:700;cursor:pointer}.sr-btn.active{background:#17396d;color:white;border-color:#17396d}.sr-title h1{color:#15396f;margin:10px 0 4px;font-size:23px}.sr-title p,.sr-note{font-size:12px;line-height:1.7;color:#53667e}.sr-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.sr-kpi{padding:14px;border-radius:12px;min-width:0;overflow-wrap:anywhere}.sr-kpi span{display:block;font-size:12px}.sr-kpi strong{display:block;font-size:clamp(17px,2.5vw,26px);margin-top:7px}.sr-block{border:1px solid #e0e7f0;background:white;border-radius:14px;padding:14px;margin:12px 0;min-width:0}.sr-block h2{font-size:16px;color:#15396f;margin:0 0 10px}.sr-target,.sr-item{display:flex;justify-content:space-between;align-items:center;gap:12px}.sr-target strong{font-size:25px;color:#198249}.sr-track{height:10px;border-radius:12px;background:#e9eef4;overflow:hidden;margin:10px 0}.sr-track div{height:100%;background:#26a469;border-radius:12px}.sr-chart{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:7px;direction:ltr;text-align:center}.sr-col{min-width:0;font-size:10px;overflow-wrap:anywhere}.sr-barbox{height:110px;display:flex;align-items:flex-end;justify-content:center;background:#f4f7fc;border-radius:6px;margin:4px 0}.sr-bar{width:65%;background:#3159a5;border-radius:5px 5px 0 0}.sr-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}.sr-item{padding:7px 0;border-bottom:1px solid #edf0f5;font-size:13px}.sr-insights{padding-inline-start:20px;font-size:13px;line-height:1.7}.sr-insights li{margin:8px 0}.sr-scroll{overflow-x:auto}.sr-scroll table{width:100%;border-collapse:collapse;min-width:480px}.sr-scroll td,.sr-scroll th{padding:8px;border-bottom:1px solid #e5ebf3;font-size:12px;text-align:start;white-space:nowrap}.sr-scroll th{color:#53667e;background:#f4f7fb}#reports.sr-show> :not(#pawSmartTabs):not(#pawSmartReport){display:none!important}#reports.sr-petid>:not(#pawSmartTabs):not(#pawPetIdAccounting){display:none!important}#pawPetIdAccounting[hidden],#pawSmartReport[hidden],#pawSmartTabs[hidden]{display:none!important}@media(max-width:780px){.sr-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.sr-two{grid-template-columns:1fr}.sr-block{padding:10px}.sr-kpi{padding:10px}}';
function srInstall(){
 const host=el('reports');if(!host)return;
 if(!el('pawSmartTabs')){const tabs=document.createElement('div');tabs.id='pawSmartTabs';tabs.className='sr-tabs';host.prepend(tabs);}
 if(!el('pawSmartReport')){const pane=document.createElement('section');pane.id='pawSmartReport';pane.hidden=true;el('pawSmartTabs').after(pane);}
 if(!el('pawSmartStyle')){const style=document.createElement('style');style.id='pawSmartStyle';style.textContent=srCss;document.head.appendChild(style);}
}
function srExportData(r){
 const conv=v=>v==null?'':typeof v==='bigint'?Number(F.format(v)):v;
 const rows=srSummary(r),summary={name:t('الملخص','Summary'),rows:[[t('المؤشر','Metric'),t('القيمة (د.ك للمبالغ)','Value (DK for amounts)')],...rows.map(x=>[x[0],conv(x[1])]),[t('المنهجية','Method'),srMethod()]],pctCells:rows.flatMap((x,i)=>x[2]==='pct'?[{r:i+1,c:1}]:[]),moneyCells:rows.flatMap((x,i)=>typeof x[1]==='bigint'?[{r:i+1,c:1}]:[])};
 const tables=srTables(r).map(x=>({name:x.name,rows:[x.header,...x.rows.map(row=>row.map(conv))],pctCells:x.rows.flatMap((row,i)=>(x.pctCols||[]).map(c=>({r:i+1,c}))),moneyCells:x.rows.flatMap((row,i)=>row.flatMap((v,c)=>typeof v==='bigint'?[{r:i+1,c}]:[]))}));
 return [summary,...tables];
}
function srExportExcel(){
 if(!srAllowed()||!srLast)return;
 if(!window.PawReportExport){toast(t('حدثي الصفحة لإتاحة التصدير','Refresh the page to enable export'));return;}
 try{
  const sheets=srExportData(srLast).map((sheet,i)=>({...sheet,noFilter:i===0,freezeCols:i===0?0:1,widths:i===0?[48,64]:undefined}));
  window.PawReportExport.save(window.PawReportExport.workbook(sheets,window.PawI18n?.language!=='en'),'PawApp-Executive-LIVE-'+srFilePeriod(srLast)+'.xlsx');
 }catch(err){console.error('Smart Excel export failed',err);toast(t('تعذر تنزيل ملف Excel','Unable to download Excel'));}
}
function srDownloadPdf(){
 if(!srAllowed()||!srLast)return;
 if(!window.PawReportExport){toast(t('حدثي الصفحة لإتاحة التصدير','Refresh the page to enable export'));return;}
 try{
  const pdf=window.PawReportExport.reportPdf(srReportHtml(srLast),window.PawI18n?.language!=='en');
  window.PawReportExport.save(pdf,'PawApp-Executive-LIVE-'+srFilePeriod(srLast)+'.pdf');
 }catch(err){console.error('Smart PDF export failed',err);toast(t('تعذر تنزيل ملف PDF. يمكنك استخدام الطباعة.','Unable to download PDF. You can use Print.'));}
}
function srPrint(){
 if(!srAllowed()||!srLast)return;
 const w=window.open('','_blank');if(!w){toast(t('اسمحي بفتح نافذة الطباعة.','Allow the print window to open.'));return;}
 const lang=window.PawI18n?.language==='en'?'en':'ar';
 w.document.open();w.document.write('<!doctype html><html lang="'+lang+'" dir="'+(lang==='en'?'ltr':'rtl')+'"><head><meta charset="utf-8"><title>PawApp Executive LIVE '+html(srFilePeriod(srLast))+'</title><style>'+srCss+' body{font:13px Arial,sans-serif;color:#17345e;margin:16px} .sr-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.sr-scroll{overflow:visible}.sr-scroll table{min-width:0}.sr-scroll td,.sr-scroll th{white-space:normal}.sr-block{break-inside:auto}.sr-kpi,tr,.sr-chart{break-inside:avoid} @page{size:A4;margin:12mm}@media print{body{margin:0}.sr-print-button{display:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body><button class="sr-btn sr-print-button" onclick="window.print()">'+html(t('طباعة / حفظ PDF','Print / Save as PDF'))+'</button>'+srReportHtml(srLast)+'</body></html>');w.document.close();w.focus();
}
function renderSmartReports(){
 srInstall();const host=el('reports'),tabs=el('pawSmartTabs'),pane=el('pawSmartReport');if(!host||!tabs||!pane)return;
 if(!srAllowed()){tabs.hidden=true;pane.hidden=true;pane.replaceChildren();host.classList.remove('sr-show');host.classList.remove('sr-petid');window.PawPetIdReport?.mount();srLast=null;srTab='accounting';return;}
 const a=window.PAWAPP_AUTH,petAllowed=!!el('pawPetIdAccounting')&&!!a?.user?.id&&!!a.session&&a.client?.supabaseUrl==='https://faireklbtnbcvvgiyyxd.supabase.co'&&location.pathname.split('/').includes('live')&&!!window.PawPetIdReport;
 if(srTab==='petid'&&!petAllowed)srTab='accounting';
 tabs.hidden=false;tabs.innerHTML='<button type="button" data-sr-tab="accounting" class="sr-btn '+(srTab==='accounting'?'active':'')+'">'+html(t('تقرير المحاسب','Accountant report'))+'</button><button type="button" data-sr-tab="smart" class="sr-btn '+(srTab==='smart'?'active':'')+'">'+html(t('التقارير الذكية','Smart Reports'))+'</button>'+(petAllowed?'<button type="button" data-sr-tab="petid" class="sr-btn '+(srTab==='petid'?'active':'')+'">'+html(t('تقرير Pet ID','Pet ID report'))+'</button>':'');
 tabs.querySelectorAll('[data-sr-tab]').forEach(b=>b.onclick=()=>{srTab=b.dataset.srTab;renderSmartReports();});
 host.classList.toggle('sr-show',srTab==='smart');host.classList.toggle('sr-petid',srTab==='petid');pane.hidden=srTab!=='smart';window.PawPetIdReport?.mount();
 if(pane.hidden||!host.classList.contains('active')||!snapshot||!model){pane.replaceChildren();srLast=null;return;}
 const today=localDate();
 if(!srMonth){const dates=(snapshot.cases||[]).map(c=>epDate(c.service_date)).filter(d=>d&&d<=today).sort();srMonth=dates.some(d=>d.slice(0,7)===today.slice(0,7))?today.slice(0,7):(dates.at(-1)||today).slice(0,7);}
 if(!srDay||srDay>today)srDay=today;
 if(!srFrom)srFrom=srMonth+'-01';if(!srTo||srTo>today)srTo=today;
 const range=srRange(srMode,srMonth,srDay,srFrom,srTo,today);
 const invalid=srMode!=='month'&&!range;
 srLast=invalid?null:srBuild(snapshot,model,srMonth,today,targetError?null:targetRows,epAdmin()?epTargetRows:null,range);
 const modes=['month','day','week','custom'];
 const dateField=(id,label,val)=>'<label>'+html(label)+' <input id="'+id+'" type="date" min="2000-01-01" max="'+today+'" value="'+html(val)+'"></label>';
 const selectors=srMode==='month'?'<label>'+html(t('الشهر','Month'))+' <input id="srMonth" type="month" min="2000-01" max="'+today.slice(0,7)+'" value="'+html(srMonth)+'"></label>':srMode==='custom'?dateField('srFrom',t('من','From'),srFrom)+dateField('srTo',t('إلى','To'),srTo):dateField('srDay',srMode==='week'?t('نهاية الأسبوع','Week ending'):t('اليوم','Day'),srDay);
 pane.innerHTML='<div class="sr-controls"><label>'+html(t('نوع التقرير','Report period'))+' <select id="srMode">'+modes.map(m=>'<option value="'+m+'" '+(m===srMode?'selected':'')+'>'+html(srPeriodLabel(m))+'</option>').join('')+'</select></label>'+selectors+'<button id="srRefresh" type="button" class="sr-btn">'+html(t('تحديث','Refresh'))+'</button><button id="srExcel" type="button" class="sr-btn active" '+(invalid?'disabled':'')+'>'+html(t('تصدير Excel','Export Excel'))+'</button><button id="srPdf" type="button" class="sr-btn" '+(invalid?'disabled':'')+'>'+html(t('تحميل PDF','Download PDF'))+'</button><button id="srPrint" type="button" class="sr-btn" '+(invalid?'disabled':'')+'>'+html(t('طباعة','Print'))+'</button></div>'+(invalid?'<p class="sr-note" role="alert">'+html(t('اختاري فترة صحيحة لا تتجاوز اليوم.','Select a valid period ending no later than today.'))+'</p>':srReportHtml(srLast));
 el('srMode').onchange=e=>{srMode=modes.includes(e.target.value)?e.target.value:'month';renderSmartReports();};
 if(el('srMonth'))el('srMonth').onchange=e=>{if(/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)&&e.target.value<=today.slice(0,7)){srMonth=e.target.value;renderSmartReports();}else e.target.value=srMonth;};
 for(const [id,assign] of [['srDay',x=>srDay=x],['srFrom',x=>srFrom=x],['srTo',x=>srTo=x]])if(el(id))el(id).onchange=e=>{assign(e.target.value);renderSmartReports();};
 el('srRefresh').onclick=async()=>{try{await refresh();}catch(e){toast(t('تعذر تحديث التقرير','Unable to refresh report'));}};
 el('srExcel').onclick=srExportExcel;el('srPdf').onclick=srDownloadPdf;el('srPrint').onclick=srPrint;
}

function render(){if(!snapshot)return;hydrate();renderDashboard();renderProviders();renderProvider();renderCases();renderFollowups();try{renderCalendar();}catch(e){console.warn('Calendar rendering unavailable',e);}try{renderEmployeePerformance();}catch(e){console.warn('Employee performance unavailable',e);}try{renderSmartReports();}catch(e){console.warn('Smart reports unavailable',e);}if(el('crm')?.classList.contains('active')&&typeof window.renderCRM==='function')window.renderCRM();try{window.PawMarketingRender?.(snapshot,model);}catch(e){console.warn('Marketing render unavailable',e);}}
function dialog(){if(el('financeActionModal'))return;document.body.insertAdjacentHTML('beforeend','<div id="financeActionModal" class="modalBg"><div class="modal"><div class="modalHead"><h3 id="financeActionTitle"></h3><button class="close" onclick="closeModal(\'financeActionModal\')">×</button></div><div id="financeActionBody"></div><div id="financeActionError" class="hint" style="color:#b42318;margin:10px 0" role="alert"></div><button id="financeActionSave" class="btn primary" style="width:100%" onclick="pawFinanceSaveAction()"><!--paw-i18n-->حفظ وتحديث الحسابات</button></div></div>');}
// Form intake is a separate, deliberately minimal flow: do not resubmit
// the entire case and accidentally overwrite information from customer forms.
let intakeId=null,intakeBusy=false,intakeRequestId=null;
const intakeCases=new Set(['booking_form','booking_form_test','pet_information_form']);
const intakeCase=()=>snapshot?.cases.find(c=>String(c.id)===String(intakeId));
function intakeInput(id){return el('pawIntake'+id);}
function intakeVal(id){return String(intakeInput(id)?.value??'').trim();}
function intakeMissing(c){
 if(c.source==='pet_information_form'&&c.client_paid===true&&c.client_paid_to==='pawapp'&&Number(c.total_amount||0)>0){
   // Payment is confirmed: intake is over. Incomplete provider/service data
   // remains visible in settlement review, never silently treated as settled.
   return [];
 }
 const service=(snapshot?.services||[]).find(s=>String(s.provider_id)===String(c.provider_id)&&String(s.id)===String(c.service_id)&&s.name===c.service_name);
 const isPetInfo=c.source==='pet_information_form';
 // Appointment staff work under the existing shared Firebase login. A CRM
 // employee assignment is not required to close Pet Information intake.
 // Do not confuse customer payment closure with partner settlement.
 return [
   !isPetInfo&&!c.employee_id?'الموظف المسؤول':null,
   !c.provider_id?'الشركة / الفريلانسر':null,
   !service?'الخدمة الفعلية':null,
   Number(c.total_amount||0)<=0?'السعر والعمولة':null,
   isPetInfo&&Number(c.total_amount||0)>0&&(!c.client_paid||c.client_paid_to!=='pawapp')?'تأكيد وصول الدفع إلى PawApp من لوحة المواعيد':null
 ].filter(Boolean);
}
function ensureIntakeModal(){
 if(el('pawQuickIntakeModal'))return;
 const m=document.createElement('div');m.id='pawQuickIntakeModal';m.className='modalBg';
 m.innerHTML='<div class="modal" style="max-height:88vh;overflow-y:auto;overscroll-behavior:contain">'+
 '<div class="modalHead"><h3>استكمال الطلب — البيانات الناقصة فقط</h3><button class="close" type="button" onclick="closeModal(\'pawQuickIntakeModal\')">×</button></div>'+
 '<div id="pawIntakeSummary" class="card" style="box-shadow:none;margin-bottom:12px"></div>'+
 '<div id="pawIntakeMissing" class="hint" style="margin:8px 0"></div>'+
 '<div class="grid2">'+
 '<div class="field"><label><!--paw-i18n-->الموظف المسؤول</label><select id="pawIntakeEmployee"></select></div>'+
 '<div class="field"><label><!--paw-i18n-->الشركة / الفريلانسر</label><select id="pawIntakeProvider" onchange="pawIntakeProviderChanged()"></select></div>'+
 '<div class="field full"><label>الخدمة الفعلية لدى الشركة</label><select id="pawIntakeService" onchange="pawIntakeServiceChanged()"></select><div id="pawIntakeServiceHint" class="hint"></div><input id="pawIntakeNewService" placeholder="اسم الخدمة الجديدة" style="display:none;margin-top:8px"></div>'+
 '<div class="field"><label>إجمالي سعر الخدمة على العميل (د.ك)</label><input id="pawIntakePrice" type="number" min="0.001" step="0.001" inputmode="decimal" oninput="pawIntakeRecalculate()"></div>'+
 '<div class="field"><label><!--paw-i18n-->طريقة حصة PawApp</label><select id="pawIntakeFeeType" onchange="pawIntakeRecalculate()"><option value="percent"><!--paw-i18n-->نسبة %</option><option value="fixed">مبلغ ثابت من الإجمالي</option></select></div>'+
 '<div class="field"><label id="pawIntakeFeeLabel"><!--paw-i18n-->نسبة PawApp %</label><input id="pawIntakeFee" type="number" min="0" step="0.001" inputmode="decimal" oninput="pawIntakeRecalculate()"></div>'+
 '<div class="field full"><div id="pawIntakeQuote" class="hint"></div></div>'+
 '<div class="field"><label><!--paw-i18n-->العميل دفع؟</label><select id="pawIntakePaid" onchange="pawIntakePaidChanged()"><option value="no">لا، لم يدفع</option><option value="yes">نعم، دفع كامل المبلغ</option></select></div>'+
 '<div class="field" id="pawIntakeAmountWrap" style="display:none"><label>المبلغ اللي دفعه العميل (د.ك)</label><input id="pawIntakePaidAmount" type="number" min="0.001" step="0.001" inputmode="decimal"></div>'+
 '<div class="field" id="pawIntakeRecipientWrap" style="display:none"><label><!--paw-i18n-->العميل دفع لمن؟</label><select id="pawIntakeRecipient"><option value=""><!--paw-i18n-->اختاري جهة الاستلام</option><option value="pawapp">PawApp</option><option value="provider">الشركة / الفريلانسر مباشرة</option></select></div>'+
 '<div class="field" id="pawIntakeMethodWrap" style="display:none"><label><!--paw-i18n-->طريقة الدفع</label><select id="pawIntakeMethod"><option>KNET</option><option value="رابط دفع"><!--paw-i18n-->رابط دفع</option><option value="كاش"><!--paw-i18n-->كاش</option><option value="تحويل بنكي"><!--paw-i18n-->تحويل بنكي</option><option>دفع للعيادة مباشرة</option></select></div>'+
 '<div class="field" id="pawIntakeDueWrap"><label>موعد متابعة الدفع (اختياري)</label><input id="pawIntakeDueDate" type="date"></div>'+
 '</div><div id="pawIntakeError" role="alert" style="color:#a4262c;margin:10px 0"></div>'+
 '<button id="pawIntakeSaveBtn" type="button" class="btn primary" style="width:100%;margin-top:12px" onclick="pawIntakeSave()">حفظ البيانات الناقصة وتحديث الحسابات</button>'+
 '<button type="button" class="btn soft" style="width:100%;margin-top:8px" onclick="pawIntakeShowFullCase()">عرض باقي بيانات الحالة</button></div>';
 document.body.appendChild(m);
}
function intakeOptions(list,selected){
 const s=selected==null?'':String(selected);
 return list.map(([value,label])=>'<option value="'+html(value)+'"'+(String(value)===s?' selected':'')+'>'+html(label)+'</option>').join('');
}
window.pawIntakeProviderChanged=function(){
 const c=intakeCase(),p=(snapshot?.providers||[]).find(x=>String(x.id)===intakeVal('Provider'));
 const services=(snapshot?.services||[]).filter(x=>String(x.provider_id)===String(p?.id));
 const previous=intakeVal('Service');
 const desired=c&&String(c.provider_id)===String(p?.id)?(services.find(s=>s.name===c.service_name)?.id||''):previous;
 intakeInput('Service').innerHTML=intakeOptions([['','اختاري الخدمة'],...services.map(s=>[s.id,s.name]),['__new__','+ إضافة خدمة جديدة لهذه الشركة']],desired);
 if(desired&&!services.some(s=>String(s.id)===desired))intakeInput('Service').value='';
 intakeInput('Service').disabled=!p;
 intakeInput('ServiceHint').textContent=!p?'اختاري الشركة أولاً حتى تظهر خدماتها':!services.length?'لا توجد خدمات للشركة حالياً؛ اختاري إضافة خدمة جديدة.':'اختاري من خدمات الشركة المسجلة';
 if(p && (String(c?.provider_id)!==String(p.id)||(Number(c?.total_amount||0)<=0&&Number(c?.fee_value||0)===0))){
   intakeInput('FeeType').value=p.default_fee_type||'percent';
   intakeInput('Fee').value=String(p.default_fee_value||0);
 }
 window.pawIntakeServiceChanged();
 window.pawIntakeRecalculate();
};
window.pawIntakeServiceChanged=function(){
 intakeInput('NewService').style.display=intakeVal('Service')==='__new__'?'':'none';
};
window.pawIntakeRecalculate=function(){
 try{
   const quote=F.quote(intakeVal('Price')||'0',intakeVal('FeeType')||'percent',intakeVal('Fee')||'0');
   intakeInput('Quote').textContent='حصة PawApp: '+F.format(quote.paw)+' د.ك | مستحق الشركة: '+F.format(quote.provider)+' د.ك';
   intakeInput('FeeLabel').textContent=intakeVal('FeeType')==='fixed'?'حصة PawApp (د.ك)':'نسبة PawApp %';
   if(intakeVal('Paid')==='yes' && !intakeInput('PaidAmount').dataset.edited)intakeInput('PaidAmount').value=F.format(quote.total);
   intakeInput('Error').textContent='';
 }catch(e){
   intakeInput('Quote').textContent='راجعي السعر والعمولة';
   intakeInput('Error').textContent=String(e?.message||e);
 }
};
window.pawIntakePaidChanged=function(){
 const paid=intakeVal('Paid')==='yes';
 for(const id of ['AmountWrap','RecipientWrap','MethodWrap'])intakeInput(id).style.display=paid?'':'none';
 intakeInput('DueWrap').style.display=paid?'none':'';
 if(paid)window.pawIntakeRecalculate();
};
window.pawIntakeShowFullCase=function(){
 const id=intakeId;closeModal('pawQuickIntakeModal');if(id!=null)window.openCaseDetails(id);
};
window.pawBookingReview=function(id){
 const web=snapshot?.cases.find(x=>String(x.id)===String(id));if(compactWebsite&&web&&mayWrite()&&websiteCase(web)){compactWebsite.open(id);return;}
 if(!mayWrite())return alert('هذه العملية تتطلب صلاحية التعديل');
 const c=snapshot?.cases.find(x=>String(x.id)===String(id));
 if(!c)return alert('لم يتم العثور على الحالة. حدّثي الصفحة.');
 if(!intakeCases.has(c.source)){window.openCaseDetails(id);return;}
 intakeId=String(id);intakeRequestId=crypto.randomUUID();ensureIntakeModal();
 const details=c.intake_details||{},requested=(details.requested_services||[]);
 intakeInput('Summary').innerHTML='<b>'+html(c.client_name||'العميل')+' — '+caseCode(c.id)+'</b>'+
 '<div class="hint">'+html(c.client_phone||'')+' • '+html(typeof sourceLabel==='function'?sourceLabel(c.source):c.source)+'</div>'+
 '<div class="hint">الطلب من العميل: '+html(c.requested_service||'غير محدد')+'</div>'+
 (requested.length?'<div class="hint">الخدمات المختارة: '+html(requested.join('، '))+'</div>':'');
 intakeInput('Missing').textContent='المطلوب استكماله: '+(intakeMissing(c).join('، ')||'تأكيد البيانات المالية فقط');
 intakeInput('Employee').innerHTML=intakeOptions([['','اختاري الموظف'],...(snapshot.employees||[]).map(e=>[e.id,e.name])],c.employee_id||window.PAWAPP_AUTH?.access?.employee_id||'');
 intakeInput('Provider').innerHTML=intakeOptions([['','اختاري الشركة / الفريلانسر'],...(snapshot.providers||[]).map(p=>[p.id,p.name])],c.provider_id||'');
 intakeInput('Price').value=Number(c.total_amount||0)>0?F.format(F.minor(c.total_amount)):'';
 intakeInput('FeeType').value=c.fee_type||'percent';
 intakeInput('Fee').value=String(c.fee_value||0);
 intakeInput('Paid').value=c.client_paid?'yes':'no';
 intakeInput('PaidAmount').value=c.client_paid?F.format(F.minor(c.total_amount||0)):'';
 delete intakeInput('PaidAmount').dataset.edited;
 intakeInput('PaidAmount').oninput=()=>{intakeInput('PaidAmount').dataset.edited='1'};
 intakeInput('Recipient').value=c.client_paid_to||'';
 intakeInput('Method').value=c.payment_method||'KNET';
 intakeInput('DueDate').value=c.client_due_date||'';
 intakeInput('Error').textContent='';
 window.pawIntakeProviderChanged();
 window.pawIntakePaidChanged();
 el('pawQuickIntakeModal').classList.add('show');
};
window.pawIntakeSave=async function(){
 if(intakeBusy||!mayWrite())return;
 const c=intakeCase();if(!c)return;
 const error=intakeInput('Error'),btn=intakeInput('SaveBtn');
 try{
  const provider=intakeVal('Provider'),serviceChoice=intakeVal('Service'),employee=intakeVal('Employee');
  if(!employee||!provider||!serviceChoice)throw Error('اختاري الموظف والشركة والخدمة أولاً.');
  const q=F.quote(intakeVal('Price'),intakeVal('FeeType'),intakeVal('Fee')||'0');
  if(q.total<=0n)throw Error('أدخلي سعر الخدمة أكبر من صفر.');
  const paid=intakeVal('Paid')==='yes',recipient=intakeVal('Recipient');
  if(paid&&!recipient)throw Error('اختاري العميل دفع لمن: PawApp أو الشركة.');
  if(paid && F.minor(intakeVal('PaidAmount'))!==q.total)throw Error('المبلغ المدفوع لازم يساوي إجمالي الخدمة عند اختيار سداد كامل. لا تسجلي دفعة جزئية كأنها مدفوعة بالكامل.');
  if(c.client_paid&&!paid)throw Error('لا يمكن تغيير دفعة عميل مسجلة إلى غير مدفوع.');
  if(serviceChoice==='__new__'&&!intakeVal('NewService'))throw Error('اكتبي اسم الخدمة الجديدة.');
  intakeBusy=true;btn.disabled=true;btn.textContent='جاري حفظ البيانات...';error.textContent='';
  let service=(snapshot.services||[]).find(s=>String(s.id)===serviceChoice);
  if(serviceChoice==='__new__'){
    const name=intakeVal('NewService');
    // Query the current catalog, not only the cached snapshot: a previous
    // interrupted save may already have added this service.
    const catalog=await window.PAWAPP_AUTH.client.from('test_services').select('id,name,provider_id').eq('provider_id',provider);
    if(catalog.error)throw Error('تعذر تحميل خدمات الشركة: '+catalog.error.message);
    service=(catalog.data||[]).find(s=>String(s.name).trim().toLowerCase()===name.toLowerCase());
    if(!service){
      const saved=await window.PAWAPP_AUTH.client.from('test_services').insert({provider_id:provider,name}).select('id,name,provider_id').single();
      if(saved.error)throw Error('تعذر إضافة الخدمة إلى كتالوج الشركة: '+saved.error.message);
      service=saved.data;
    }
  }
  if(!service||String(service.provider_id)!==provider)throw Error('الخدمة لا تتبع الشركة المختارة. أعيدي الاختيار.');
  const patch={provider_id:provider,service_id:service.id,service_name:service.name,employee_id:employee,
    total_amount:F.format(q.total),fee_type:intakeVal('FeeType'),fee_value:intakeVal('Fee')||'0',
    client_due_date:paid?null:(intakeVal('DueDate')||null)};
  if(paid)patch.payment_method=intakeVal('Method')||'KNET';
  const payments={main:{paid,recipient:paid?recipient:null}};
  const {error:rpcError}=await window.PAWAPP_AUTH.client.rpc('test_finance_save',{
    p_request_id:intakeRequestId,p_case_id:Number(intakeId),p_patch:patch,p_payments:payments,p_revision:c.finance_revision||0});
  if(rpcError)throw rpcError;
  closeModal('pawQuickIntakeModal');
  await refresh();
  intakeId=null;intakeRequestId=null;
  toast('تم تحديث الخدمة والسعر والحسابات ✓');
 }catch(e){error.textContent=message(e);}
 finally{intakeBusy=false;btn.disabled=false;btn.textContent='حفظ البيانات الناقصة وتحديث الحسابات';}
};
window.pawFinanceOpen=function(caseId,component='main'){if(saving)return;if(component==='main'&&compactWebsite&&mayWrite()&&websiteIds?.has(String(caseId))){compactWebsite.open(caseId);return;}const l=findLine(caseId,component);if(!l)return;if(!mayActOnLine(l)){alert('مشاهدة فقط');return}dialog();activeAction={caseId:String(caseId),component,revision:l.revision,requestId:crypto.randomUUID(),line:l};set('financeActionTitle',actionLabel(l));set('financeActionError','');let body='<div class="card" style="box-shadow:none"><b>'+html(detail(l))+'</b><div class="hint">'+caseCode(caseId)+' • '+html(providerName(l.providerId))+' • ' +t(component==='transport'?'النقل':'الخدمة')+'</div></div>';const reviewOnly=!l.action;el('financeActionSave').style.display=reviewOnly?'none':'';if(l.unknown)body+='<div class="field"><label><!--paw-i18n-->هل العميل دفع قيمة النقل؟</label><select id="finConfirmPaid"><option value=""><!--paw-i18n-->اختاري</option><option value="yes"><!--paw-i18n-->نعم، تم استلامه</option><option value="no"><!--paw-i18n-->لا، لم يدفع النقل</option></select></div>';
if(l.action==='client_paid'||l.unknown)body+='<div class="field"><label><!--paw-i18n-->جهة استلام دفعة العميل</label><select id="finRecipient" onchange="pawFinanceTransportRouteChanged()"><option value=""><!--paw-i18n-->اختاري جهة الاستلام</option><option value="pawapp">PawApp</option><option value="provider">'+html(providerName(l.providerId))+' مباشرة</option></select></div>';
if(l.component==='main'&&l.action==='client_paid'&&!l.isPaid&&l.unpaid>0n){
 body+='<div class="card" style="box-shadow:none"><div>'+html(t('إجمالي الخدمة','Service total'))+': <b>'+cash(l.total)+'</b></div><div>'+html(t('المدفوع سابقاً','Previously paid'))+': <b>'+cash(l.paid)+'</b></div><div>'+html(t('المتبقي','Outstanding'))+': <b>'+cash(l.unpaid)+'</b></div></div>'+
 '<div class="field"><label>'+html(t('طريقة السداد','Payment option'))+'</label><select id="finClientMode" onchange="pawClientPaymentPreview()"><option value="full">'+html(t('دفع كامل المتبقي','Pay full balance'))+'</option><option value="partial">'+html(t('دفعة جزئية','Partial payment'))+'</option></select></div>'+
 '<div id="finPartialFields" style="display:none"><div class="field"><label>'+html(t('المبلغ المستلم الآن','Amount received now'))+'</label><input id="finClientAmount" type="number" min="0.001" step="0.001" max="'+F.format(l.unpaid)+'" oninput="pawClientPaymentPreview()"></div><div class="field"><label>'+html(t('تاريخ الدفعة القادمة / التذكير','Next payment / reminder date'))+'</label><input id="finNextDue" type="date" min="'+localDate()+'" value="'+html(l.raw?.client_due_date>=localDate()?l.raw.client_due_date:'')+'"></div><p class="hint" id="finRemainingPreview"></p></div>';
}
if(l.component==='transport'&&(l.action==='client_paid'||l.unknown))body+='<div id="finTransportCloseout" class="field" style="display:none"><label id="finTransportCloseoutLabel"><!--paw-i18n-->إغلاق تسوية النقل بنفس الحفظ؟</label><select id="finTransportCloseoutValue"><option value="no"><!--paw-i18n-->لا، خلّها بالمتابعة</option><option value="yes"><!--paw-i18n-->نعم، تمت التسوية</option></select><div class="hint" id="finTransportCloseoutHint"><!--paw-i18n-->إذا اخترتي نعم، يسجل النظام الطرف الثاني تلقائيًا بنفس عملية الحفظ.</div></div>';
if(l.action==='provider_paid'||l.action==='commission_received')body+='<div class="field"><label><!--paw-i18n-->المبلغ المستلم / المحوّل (د.ك)</label><input id="finAmount" type="number" min="0.001" step="0.001" value="'+F.format(l.action==='provider_paid'?l.theirs:l.ours)+'"></div>';
if(!reviewOnly)body+='<div class="grid2"><div class="field"><label><!--paw-i18n-->تاريخ السداد الفعلي (أو تاريخ توثيق تسوية سابقة)</label><input id="finDate" type="date" value="'+localDate()+'"></div><div class="field"><label><!--paw-i18n-->طريقة الدفع</label><select id="finMethod"><option value=""><!--paw-i18n-->اختاري طريقة التسوية</option><option>KNET</option><option value="تحويل بنكي"><!--paw-i18n-->تحويل بنكي</option><option value="كاش"><!--paw-i18n-->كاش</option><option value="رابط دفع"><!--paw-i18n-->رابط دفع</option><option value="تسوية سابقة - تأكيد المحاسب"><!--paw-i18n-->تسوية سابقة - تأكيد المحاسب</option></select></div></div><div class="field"><label><!--paw-i18n-->رقم المرجع / التحويل (اختياري)</label><input id="finReference" placeholder="اتركيه فارغاً إذا ما عندج رقم" data-paw-i18n-attrs="placeholder"></div><p class="hint"><!--paw-i18n-->بدون رقم مرجع خارجي، نسجّل اعتماداً داخلياً مع حساب الموظف. للتسويات السابقة اختاري «تسوية سابقة - تأكيد المحاسب».</p>';
if(l.issues.length&&!l.unknown)body+='<div class="hint">'+html(review(l))+'</div>';if(reviewOnly)body+='<p><!--paw-i18n-->لا تسجلي دفعة إضافية لإخفاء الملاحظة. نراجع التسجيلات المتعارضة أولًا بدون حذفها.</p>';el('financeActionBody').innerHTML=body;
if(l.route&&['pawapp','provider'].includes(l.route)&&el('finRecipient')){el('finRecipient').value=l.route;if(l.paid>0n)el('finRecipient').disabled=true;}
el('financeActionModal').classList.add('show');};
window.pawClientPaymentPreview=function(){
 const l=activeAction?.line,wrap=el('finPartialFields');if(!l||!wrap)return;
 const partial=v('finClientMode')==='partial';wrap.style.display=partial?'block':'none';
 if(!partial)return;
 try{const a=F.minor(v('finClientAmount'));set('finRemainingPreview',a>0n&&a<l.unpaid?t('المتبقي بعد الدفعة: ','Balance after payment: ')+cash(l.unpaid-a):t('أدخلي مبلغاً أقل من كامل المتبقي.','Enter an amount below the full balance.'));}catch(e){set('finRemainingPreview',t('أدخلي مبلغاً صحيحاً.','Enter a valid amount.'));}
};
function localInput(value){const stamp=calStamp(value);return stamp&&stamp.time?stamp.day+'T'+stamp.time:'';}
function localDate(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-')}
window.pawFinanceTransportRouteChanged=function(){if(!activeAction||activeAction.component!=='transport')return;const wrap=el('finTransportCloseout'),label=el('finTransportCloseoutLabel'),hint=el('finTransportCloseoutHint'),recipient=v('finRecipient');if(!wrap)return;wrap.style.display=recipient?'block':'none';if(recipient==='pawapp'){if(label)label.textContent='هل تم دفع مستحق شركة النقل أيضًا؟';if(hint)hint.textContent='نعم = يسجل دفع حصة شركة النقل تلقائيًا بنفس الحفظ. لا = تبقى كمستحق بالمتابعة.';}else if(recipient==='provider'){if(label)label.textContent='هل تم تحصيل حصة PawApp من شركة النقل أيضًا؟';if(hint)hint.textContent='نعم = يسجل تحصيل حصة PawApp تلقائيًا بنفس الحفظ. لا = تبقى كتحصيل مطلوب بالمتابعة.';}};
window.pawFinanceSaveAction=async function(){if(saving||!activeAction||!mayActOnLine(activeAction.line))return;const a=activeAction,l=a.line;let action=l.action;try{if(l.unknown){if(!v('finConfirmPaid'))throw Error('اختاري هل النقل مدفوع.');action=v('finConfirmPaid')==='no'?'confirm_transport_unpaid':'client_paid';}const data={date:v('finDate')||localDate(),method:v('finMethod'),reference:v('finReference')};if(action==='client_paid'){if(!v('finRecipient'))throw Error('اختاري جهة استلام دفعة العميل.');data.recipient=v('finRecipient');
if(l.component==='main'&&!l.isPaid&&l.unpaid>0n){
 if(!data.method)throw Error(t('اختاري طريقة الدفع.','Choose payment method.'));
 if(v('finClientMode')==='partial'){
  const amount=F.minor(v('finClientAmount'));if(amount<=0n||amount>=l.unpaid)throw Error(t('أدخلي مبلغاً أكبر من صفر وأقل من المتبقي.','Enter an amount greater than zero and below the outstanding balance.'));
  if(!v('finNextDue')||v('finNextDue')<localDate())throw Error(t('حددي تاريخ الدفعة القادمة.','Choose the next payment date.'));
  data.amount=F.format(amount);data.next_due_date=v('finNextDue');
 }else data.amount=F.format(l.unpaid);
}
}if(['provider_paid','commission_received'].includes(action)){data.amount=F.format(F.minor(v('finAmount')));if(F.minor(data.amount)<=0n)throw Error('أدخلي مبلغًا أكبر من صفر.');}const closeTransport=l.component==='transport'&&action==='client_paid'&&v('finTransportCloseoutValue')==='yes';if(['provider_paid','commission_received'].includes(action)||closeTransport){if(!String(data.method||'').trim())throw Error('اختاري طريقة التسوية.');if(!String(data.reference||'').trim())data.reference=NO_EXTERNAL_REFERENCE;if(!confirm('هل تؤكدين أن التسوية تمت فعلاً، وليس مجرد سداد العميل؟\nالمبلغ: '+(data.amount||'تسوية النقل')+' د.ك\nالتوثيق: '+data.reference))return;}const recipient=data.recipient;saving=true;el('financeActionSave').disabled=true;await rpc('test_finance_action',{p_case_id:Number(a.caseId),p_component:a.component,p_action:action,p_request_id:a.requestId,p_data:data,p_revision:a.revision});await refresh();if(closeTransport){const next=findLine(a.caseId,'transport');const nextAction=recipient==='pawapp'?'provider_paid':'commission_received';if(next&&next.action===nextAction){const amount=nextAction==='provider_paid'?next.theirs:next.ours;if(amount>0n){await rpc('test_finance_action',{p_case_id:Number(a.caseId),p_component:'transport',p_action:nextAction,p_request_id:crypto.randomUUID(),p_data:{date:data.date,method:data.method,reference:data.reference,amount:F.format(amount)},p_revision:next.revision});await refresh();}}}const nextStep=findLine(a.caseId,a.component);const shouldContinue=!closeTransport&&nextStep&&nextStep.action&&nextStep.action!==action;if(shouldContinue){closeModal('financeActionModal');activeAction=null;toast('تم حفظ الخطوة الأولى • باقي '+actionLabel(nextStep));setTimeout(()=>window.pawFinanceOpen(a.caseId,a.component),80);return;}closeModal('financeActionModal');activeAction=null;toast(data.next_due_date?t('تم حفظ الدفعة الجزئية وتذكير الدفعة القادمة','Partial payment saved and next payment reminder set'):closeTransport?t('تم تسجيل سداد النقل وتسوية الطرفين بنفس العملية ✓','Transport payment and settlement recorded ✓'):t('تم الحفظ وتحديث حسابات الخدمة والنقل','Payment saved and accounts updated'));}catch(e){set('financeActionError',t(message(e)));}finally{saving=false;el('financeActionSave').disabled=false}};
function optionSelect(id,label,values,extra=''){return '<div class="field"><label><!--paw-i18n-->'+html(label)+'</label><select id="'+id+'" '+extra+'>'+values.map(([value,name])=>'<option value="'+html(value)+'"><!--paw-i18n-->'+html(name)+'</option>').join('')+'</select></div>'}
function setup(){const financeGrid=el('cTransportAddon')?.querySelector('.grid2');if(financeGrid&&!el('cFinTransportFeeType')){const d=document.createElement('div');d.className='field';d.innerHTML='<label><!--paw-i18n-->طريقة حصة PawApp من النقل</label><select id="cFinTransportFeeType" onchange="calcTransportAddon()"><option value="fixed"><!--paw-i18n-->مبلغ ثابت من إجمالي النقل</option><option value="percent"><!--paw-i18n-->نسبة من إجمالي النقل %</option></select>';financeGrid.prepend(d);financeGrid.insertAdjacentHTML('beforeend',optionSelect('cFinTransportPaid','العميل دفع النقل؟',[['no','لا'],['yes','نعم']])+optionSelect('cFinTransportRecipient','دفع النقل لمن؟',[['','اختاري عند الدفع'],['pawapp','PawApp'],['provider','شركة النقل مباشرة']]));}
if(!el('financeGrandTotal'))el('calcTotal')?.closest('.calc')?.insertAdjacentHTML('afterend','<div class="card" style="box-shadow:none;margin-top:10px"><span><!--paw-i18n-->الإجمالي شامل النقل: </span><b id="financeGrandTotal"></b></div>');
if(!el('financeEditTransport'))el('editServiceSection')?.insertAdjacentHTML('beforeend','<div id="financeEditTransport" class="field full"><div class="section"><h2><!--paw-i18n-->النقل الإضافي وحسابه المستقل</h2></div><div class="grid2">'+optionSelect('eFinTransportProvider','شركة النقل',[['','بدون نقل']])+ '<div class="field"><label><!--paw-i18n-->إجمالي سعر النقل (د.ك)</label><input id="eFinTransportTotal" type="number" min="0" step="0.001"></div>'+optionSelect('eFinTransportFeeType','طريقة حصة PawApp',[['fixed','مبلغ ثابت من إجمالي النقل'],['percent','نسبة %']])+'<div class="field"><label><!--paw-i18n-->حصة PawApp / النسبة</label><input id="eFinTransportFeeValue" type="number" min="0" step="0.001"></div><div class="field"><label><!--paw-i18n-->الاتجاه</label><select id="eFinTransportDirection"><option value=""><!--paw-i18n-->اختاري</option><option value="pickup">Pickup</option><option value="dropoff">Drop-off</option><option value="both">Pickup + Drop-off</option></select></div><div class="field"><label>الوقت</label><input id="eFinTransportAt" type="datetime-local"></div><div class="field"><label><!--paw-i18n-->مكان الاستلام</label><input id="eFinPickup"></div><div class="field"><label><!--paw-i18n-->مكان التوصيل</label><input id="eFinDropoff"></div></div><div id="financeEditTransportStatus" class="hint"></div></div>');
}
function pricing(){const q=F.quote(v('cAmount')||0,v('cFeeType'),v('cCommission')||0,v('cFeeType')==='fixed'?'provider_base':'customer_total');set('calcTotal',cash(q.total));set('calcPaw',cash(q.paw));set('calcDue',cash(q.provider));set('calcRemain',cash(q.provider));let total=q.total;if(v('cTransportNeeded')==='yes')total+=F.minor(v('cTransportTotal')||0);set('financeGrandTotal',cash(total));return q;}
window.calcCase=function(){try{pricing()}catch(e){set('calcTotal','راجعي السعر / النسبة');set('calcPaw','—');set('calcDue','—');set('financeGrandTotal','—')}};
window.calcTransportAddon=function(){try{const q=F.quote(v('cTransportTotal')||0,v('cFinTransportFeeType')||'fixed',v('cTransportPaw')||0);if(el('cTransportProviderAmount'))el('cTransportProviderAmount').value=F.format(q.provider);set('calcTransportTotal',cash(q.total));set('calcTransportPaw',cash(q.paw));set('calcTransportProvider',cash(q.provider));window.calcCase()}catch(e){set('calcTransportProvider','راجعي السعر / النسبة')}};
window.calcEditCase=function(){try{const q=F.quote(v('eTotalAmount')||0,v('eFeeType'),v('eFeeValue')||0);el('eProviderAmount').value=F.format(q.provider);set('eFeeValueLabel',v('eFeeType')==='fixed'?'حصة PawApp من الإجمالي (د.ك)':'نسبة PawApp %')}catch(e){el('eProviderAmount').value='سعر غير صحيح'}};
const tri=x=>x==='yes'?true:x==='no'?false:null,iso=x=>x?new Date(x+'+03:00').toISOString():null;
function bookingServiceId(services,provider,name,previous,required){
 const candidates=(services||[]).filter(x=>String(x.provider_id)===String(provider)&&String(x.name)===String(name));
 if(previous&&String(previous.provider_id)===String(provider)&&String(previous.service_name)===String(name)){
  const old=candidates.find(x=>String(x.id)===String(previous.service_id));
  if(old)return old.id;
  if(candidates.length===1)return candidates[0].id;
  if(!candidates.length)return previous.service_id||null;
 }
 if(candidates.length===1)return candidates[0].id;
 if(!required&&!name)return null;
 throw Error(t('اختاري خدمة صحيحة من خدمات مقدم الخدمة.','Choose a valid service belonging to the provider.'));
}
async function linkSavedPet(fn,id){
 if(typeof fn!=='function')return;
 try{await fn(id);}catch(e){alert(t('تم حفظ الحجز، لكن ربط الحيوان يحتاج مراجعة: ','Booking saved, but pet linking needs review: ')+message(e));}
}
function basics(prefix){const source={client_phone:prefix==='c'?'Phone':'Phone',employee_id:prefix==='c'?'Staff':'Employee',provider_id:'Provider',location:'Location',pet_type:'PetType',breed:'Breed',pet_age:'PetAge',reason:'Reason'};const patch={};for(const[key,suffix]of Object.entries(source))patch[key]=v(prefix+suffix).trim()||null;for(const[key,suffix]of Object.entries({pet_friendly:'PetFriendly',vaccinated:'Vaccinated',microchipped:'Microchipped',has_pet_id:'HasPetId'}))patch[key]=tri(v(prefix+suffix));patch.service_name=v(prefix+'Service')||null;patch.appointment_at=iso(v(prefix+'AppointmentAt'));return patch;}
async function saveAtomic(key,caseId,patch,payments,revision){if(!mayWrite())throw Error('No permission');const payload={p_case_id:caseId,p_patch:patch,p_payments:payments,p_revision:revision};payload.p_request_id=requestFor(key,payload);const result=await rpc('test_finance_save',payload);requests.delete(key);return result;}
function newBookingMissing(p,phone){
 return [[!phone,'cPhone','رقم هاتف العميل الصحيح','Valid customer phone'],[!p.pet_type,'cPetType','نوع الحيوان','Pet type'],[!p.provider_id,'cProvider','مقدم الخدمة','Provider'],[!p.service_name,'cService','الخدمة','Service'],[!p.employee_id,'cStaff','الموظف المسؤول','Assigned employee']].filter(x=>x[0]).map(x=>x.slice(1));
}
function newBookingPrompt(items){
 const first=el(items[0][0]);if(first){first.closest('details')?.setAttribute('open','');first.setAttribute('aria-invalid','true');first.style.outline='2px solid #b42318';first.scrollIntoView({block:'center',behavior:'auto'});const clear=()=>{first.removeAttribute('aria-invalid');first.style.outline='';first.removeEventListener('input',clear);first.removeEventListener('change',clear);};first.addEventListener('input',clear);first.addEventListener('change',clear);}
 alert(t('باقي تعبئة: ','Required: ')+items.map(x=>t(x[1],x[2])).join(t('، ', ', ')));
}
window.saveCase=async function(){if(saving)return;try{const patch=basics('c');const phone=F.validPhone(patch.client_phone);const missing=newBookingMissing(patch,phone);if(missing.length){newBookingPrompt(missing);return;}patch.client_name=v('cClient').trim()||'+'+phone;patch.service_id=bookingServiceId(snapshot?.services,patch.provider_id,patch.service_name,null,true);const q=pricing();if(q.total===0n){newBookingPrompt([['cAmount','سعر الخدمة','Service price']]);return;}Object.assign(patch,{total_amount:F.format(q.total),fee_type:v('cFeeType'),fee_value:v('cCommission')||'0',service_date:v('cDate')||localDate(),payment_method:v('cPayMethod'),notes:v('cNotes')||null,client_payment_note:v('cPaymentNote')||null,client_due_date:v('cClientDueDate')||null,source:v('cSource')||'manual_test',requested_service:patch.service_name});const payments={main:{paid:v('cClientPaid')==='paid',recipient:v('cPaidTo')}};if(payments.main.paid&&!payments.main.recipient)throw Error('اختاري جهة استلام دفعة العميل.');if(v('cTransportNeeded')==='yes'){const tq=F.quote(v('cTransportTotal'),v('cFinTransportFeeType')||'fixed',v('cTransportPaw')||'0');const transportMissing=[[!v('cTransportProvider'),'cTransportProvider','شركة النقل','Transport provider'],[!v('cTransportDirection'),'cTransportDirection','اتجاه النقل','Transport direction'],[tq.total===0n,'cTransportTotal','سعر النقل','Transport price']].filter(x=>x[0]).map(x=>x.slice(1));if(transportMissing.length){newBookingPrompt(transportMissing);return;}Object.assign(patch,{transport_provider_id:v('cTransportProvider'),transport_total_amount:F.format(tq.total),transport_fee_type:v('cFinTransportFeeType')||'fixed',transport_fee_value:v('cTransportPaw')||'0',transport_direction:v('cTransportDirection'),transport_at:iso(v('cTransportAt')),pickup_location:v('cPickupLocation')||null,dropoff_location:v('cDropoffLocation')||null});payments.transport={paid:v('cFinTransportPaid')==='yes',recipient:v('cFinTransportRecipient')};if(payments.transport.paid&&!payments.transport.recipient)throw Error('اختاري جهة استلام مبلغ النقل.');}saving=true;const result=await saveAtomic('newcase',null,patch,payments,null);if(result?.case_id)await linkSavedPet(window.pawPetLinkNewCase,result.case_id);await refresh();showPage('cases');toast('تم حفظ الخدمة والنقل والحسابات معًا');}catch(e){alert(message(e))}finally{saving=false}};
window.saveCaseDetails=async function(){if(saving)return;const id=v('editCaseId'),c=snapshot?.cases.find(x=>String(x.id)===id);if(!c)return;try{const patch=basics('e');patch.service_id=bookingServiceId(snapshot?.services,patch.provider_id,patch.service_name,c,false);const editedName=v('eClientName').trim();if(editedName)patch.client_name=editedName;Object.assign(patch,{total_amount:v('eTotalAmount')||'0',fee_type:v('eFeeType'),fee_value:v('eFeeValue')||'0',payment_method:v('ePaymentMethod'),client_due_date:v('eClientDueDate')||null});F.quote(patch.total_amount,patch.fee_type,patch.fee_value);const payments={main:{paid:v('eClientPaid')==='paid',recipient:v('ePaidTo'),...(v('ePawappCollected')==='yes'?{commission_received:true}:{})}};if(payments.main.paid&&!payments.main.recipient)throw Error('اختاري جهة استلام دفعة العميل.');const tp=v('eFinTransportProvider');if(tp){F.quote(v('eFinTransportTotal')||'0',v('eFinTransportFeeType'),v('eFinTransportFeeValue')||'0');Object.assign(patch,{transport_provider_id:tp,transport_total_amount:v('eFinTransportTotal')||'0',transport_fee_type:v('eFinTransportFeeType'),transport_fee_value:v('eFinTransportFeeValue')||'0',transport_direction:v('eFinTransportDirection')||null,transport_at:iso(v('eFinTransportAt')),pickup_location:v('eFinPickup')||null,dropoff_location:v('eFinDropoff')||null});}else if(c.transport_provider_id){Object.assign(patch,{transport_provider_id:null,transport_total_amount:'0',transport_fee_type:'fixed',transport_fee_value:'0'});}saving=true;await saveAtomic('edit-'+id,Number(id),patch,payments,editorRevision);window.pawPetCases=db.cases;await linkSavedPet(window.pawPetConfirmCase,Number(id));closeModal('completeCaseModal');await refresh();toast('تم الحفظ وتحديث الحسابات');}catch(e){alert(message(e))}finally{saving=false}};
window.openCaseDetails=function(id){const web=snapshot?.cases.find(x=>String(x.id)===String(id));if(!forceFullWebsite&&compactWebsite&&web&&mayWrite()&&websiteCase(web)){compactWebsite.open(id);return;}hydrate();legacyOpen(id);const c=snapshot?.cases.find(x=>String(x.id)===String(id));if(!c)return;editorRevision=c.finance_revision||0;const tp=el('eFinTransportProvider');if(tp){tp.innerHTML='<option value=""><!--paw-i18n-->بدون نقل</option>'+snapshot.providers.map(p=>'<option value="'+p.id+'">'+html(p.name)+'</option>').join('');tp.value=c.transport_provider_id||'';}for(const[k,value]of Object.entries({eFinTransportTotal:c.transport_total_amount||0,eFinTransportFeeType:c.transport_fee_type||'fixed',eFinTransportFeeValue:c.transport_fee_value??c.transport_pawapp_amount??0,eFinTransportDirection:c.transport_direction||'',eFinTransportAt:localInput(c.transport_at),eFinPickup:c.pickup_location||'',eFinDropoff:c.dropoff_location||''}))if(el(k))el(k).value=value;const tl=findLine(id,'transport');if(el('financeEditTransportStatus'))el('financeEditTransportStatus').innerHTML=tl?html(detail(tl))+'<div class="actions">'+(actionable(tl)?actionButton(tl):'')+'</div>':'';
window.pawPetCases=db.cases;window.pawPetPrefillCase?.(id);const ls=linesFor(id),pending=ls.filter(actionable);if(websiteCase(c)&&Number(c.total_amount||0)<=0)set('workflowTaskLabel',t('السعر غير محدد — استكملي سعر الخدمة','Price not set — complete service pricing'));else if(!pending.length)set('workflowTaskLabel','لا توجد مستحقات مالية ناقصة');else set('workflowTaskLabel',pending.map(l=>(l.component==='transport'?'النقل: ':'الخدمة: ')+detail(l)).join(' • '));if(el('eAppointmentAt'))el('eAppointmentAt').value=localInput(c.appointment_at);
 const old=el('pawWebAppointmentButton');old?.remove();if(canScheduleWebsite(c)&&el('eAppointmentAt')){const button=document.createElement('button');button.id='pawWebAppointmentButton';button.type='button';button.className='btn primary';button.style.cssText='width:100%;margin-top:8px';button.textContent=t('تأكيد الموعد والانتقال للتقويم','Confirm and open calendar');button.onclick=()=>openWebsiteAppointment(c.id,true);el('eAppointmentAt').closest('.field')?.appendChild(button);}
};
const canScheduleWebsite=c=>!!c&&mayWrite()&&websiteCase(c)&&['new_request','client_contacted','provider_confirmed','doctor_confirmed'].includes(c.workflow_status);
function openWebsiteAppointment(id,fromEditor=false){
 const c=snapshot?.cases.find(x=>String(x.id)===String(id));
 if(!canScheduleWebsite(c)||!compactWebsite)return;
 let prefill=null;
 if(fromEditor){
  if(!confirm(t('سيتم حفظ الحجز والسعر من الشاشة المختصرة. احفظي أي تعديلات أخرى على العميل أو النقل أولاً. المتابعة؟','The compact screen saves booking and price. Save other customer or transport changes first. Continue?')))return;
  prefill={provider:v('eProvider'),employee:v('eEmployee'),serviceName:v('eService'),at:v('eAppointmentAt'),price:v('eTotalAmount')==='0'?'':v('eTotalAmount'),type:v('eFeeType'),fee:v('eFeeValue')};
  closeModal('completeCaseModal');
 }
 compactWebsite.open(id,prefill);
}
const mayDiscardWebsite=()=>(liveWebsiteSession())&&window.PAWAPP_AUTH?.access?.role==='admin';
const canDiscardWebsite=c=>mayDiscardWebsite()&&websiteCase(c)&&!!model&&window.PawWebsiteBookingUI?.canDiscardUnpriced(c,linesFor(c.id),true);
async function discardWebsite(id,revision){
 const c=snapshot?.cases.find(x=>String(x.id)===String(id));
 if(!canDiscardWebsite(c)||c.finance_revision!==revision)throw Error(t('الطلب مرتبط بحسابات أو تغيّر. حدّثي الصفحة وراجعيه.','Request is protected or has changed. Refresh and review.'));
 const {data,error}=await websiteLiveRpc('paw_live_discard_unpriced_website_request',{p_case_id:Number(id),p_revision:revision});if(error)throw Error(error.message);
 if(String(data?.id)!==String(id)||data?.workflow_status!=='cancelled')throw Error(t('تعذر تأكيد الحذف، حدّثي الصفحة.','Removal not confirmed. Refresh the page.'));
 return data;
}
async function refreshDiscardedWebsite(id){
 await refresh();const c=snapshot?.cases.find(x=>String(x.id)===String(id));
 if(!c||c.workflow_status!=='cancelled')throw Error(t('تعذر تحديث العرض، حدّثي الصفحة.','Refresh to confirm removal.'));
 renderWebsiteQueue();renderCalendar();toast(t('تم حذف الطلب من المتابعات والتقويم','Request removed from follow-ups and calendar'));
}
if(window.PawWebsiteBookingUI){
 compactWebsite=window.PawWebsiteBookingUI.create({
  F,t,html,cash,snapshot:()=>snapshot,line:findLine,canOpen:c=>mayWrite()&&websiteCase(c),
  canDiscard:canDiscardWebsite,discard:discardWebsite,afterDiscard:refreshDiscardedWebsite,
  employee:()=>window.PAWAPP_AUTH?.access?.employee_id||'',localInput,localDate,canAct:mayActOnLine,message,
  listAttachments:async id=>{if(!liveWebsiteSession()||!mayWrite()||!websiteIds?.has(String(id)))throw Error('Website permission required');return window.pawListWebsiteAttachments(id);},
  full:id=>{forceFullWebsite=true;try{window.openCaseDetails(id);}finally{forceFullWebsite=false;}},
  finance:(id,component)=>window.pawFinanceOpen(id,component),
  complete:async id=>{await window.completeAppointmentFollowup(id);await refresh();},
  save:async payload=>{
   if(!mayWrite())throw Error('No permission');
   const key='web-compact-'+payload.p_case_id;
   const req={...payload,p_request_id:requestFor(key,payload)};
   const {data,error}=await websiteLiveRpc('paw_live_save_website_bundle',req);
   if(error)throw Error(error.message);
   requests.delete(key);return data;
  },
  afterSave:async(id,result,payload,confirmAppointment)=>{
   if(String(result?.id)!==String(id))throw Error('Booking response invalid');
   await refresh();
   const saved=snapshot?.cases.find(x=>String(x.id)===String(id));
   if(!saved||String(saved.provider_id)!==String(payload.p_provider)||String(saved.service_id)!==String(payload.p_service)||String(saved.employee_id)!==String(payload.p_employee))throw Error('Saved booking could not be refreshed');
   if(payload.p_quote){const quote=F.quote(payload.p_quote.total,payload.p_quote.type,payload.p_quote.fee);if(F.minor(saved.total_amount)!==quote.total||F.minor(saved.pawapp_amount)!==quote.paw||F.minor(saved.provider_amount)!==quote.provider)throw Error('Saved quote does not match');}
   if(confirmAppointment){
    const actual=W.calendarTarget(saved);
    if(!actual||(payload.p_appointment&&Date.parse(saved.appointment_at)!==Date.parse(payload.p_appointment)))throw Error('Saved appointment could not be refreshed');
    calSelected=actual.day;calView='day';calWholeMonth=false;calEmployee=actual.employeeId;calProvider='all';calType='booking';calFocusCase=actual.caseId;
    await legacyShowPage('smartcalendar');renderCalendar();
    el('smartcalendar')?.querySelector('[data-booking-id="'+actual.caseId+'"]')?.scrollIntoView({block:'nearest'});
   }
   toast(confirmAppointment?t('تم حفظ الحجز والحسابات والموعد','Booking and accounts saved'):t('تم حفظ البيانات والحسابات','Details and accounts saved'));
  },
  savedRefreshFailed:()=>alert(t('تم الحفظ، لكن تعذر تحديث العرض. حدّثي الصفحة ولا تكرري التسجيل.','Saved, but the view could not refresh. Refresh the page; do not record again.'))
 });
}
const priorCaseDelete=window.deleteCaseFromOperations;
window.deleteCaseFromOperations=async function(id){
 const c=snapshot?.cases.find(x=>String(x.id)===String(id));
 if(!c){alert(t('تعذر تحديد الطلب، حدّثي الصفحة.','Request unavailable. Refresh the page.'));return;}
 if(!websiteCase(c)){
  if(c.source==='website'||(websiteIds===null&&c.source==='booking_form_test')){alert(t('تعذر التحقق من مصدر الطلب؛ لم يتم الحذف.','Website source could not be verified; nothing removed.'));return;}
  return priorCaseDelete?.(id);
 }
 if(!canDiscardWebsite(c)){alert(t('حذف طلبات الموقع للأدمن فقط، قبل التسعير أو تسجيل الحسابات.','Only an admin can remove an unpriced website request without financial records.'));return;}
 if(!confirm(t('حذف الطلب من المتابعات والتقويم؟ سيبقى سجل الإلغاء للمراجعة.','Remove from follow-ups and calendar? Cancellation history is retained.')))return;
 if(saving)return;saving=true;let saved=false;
 try{await discardWebsite(c.id,c.finance_revision);saved=true;closeModal('completeCaseModal');await refreshDiscardedWebsite(c.id);}
 catch(ex){alert(saved?t('تم الحذف، لكن تعذر تحديث العرض. حدّثي الصفحة.','Removed, but refresh failed. Refresh the page.'):message(ex));}
 finally{saving=false;}
};
const priorWorkflowStatus=window.saveWorkflowStatus;
window.saveWorkflowStatus=async function(){
 const c=snapshot?.cases.find(x=>String(x.id)===v('editCaseId'));
 if(canScheduleWebsite(c)&&v('eWorkflowStatus')==='provider_confirmed'){
  el('eWorkflowStatus').value=c.workflow_status;
  openWebsiteAppointment(c.id,true);return;
 }
 return priorWorkflowStatus();
};
const oldFocusedEditor=window.openCaseWorkflow;
window.openCaseWorkflow=function(id,mode){if(mode==='finance'){const pending=linesFor(id).find(actionable);if(pending){window.pawFinanceOpen(id,pending.component);return;}}oldFocusedEditor(id,mode);};
window.openNewCase=function(){legacyNewCase();for(const[k,value]of Object.entries({cFinTransportFeeType:'fixed',cFinTransportPaid:'no',cFinTransportRecipient:''})){if(el(k))el(k).value=value;}window.calcCase();};
window.openSettlement=id=>window.pawFinanceOpen(id,'main');window.openClientPayment=id=>window.pawFinanceOpen(id,'main');window.saveSettlement=()=>{alert('افتحي المستحق من زر الدفع المخصص.');};window.saveClientPayment=window.saveSettlement;
window.exportProviderFullReport=function(id){
 const p=model.providers.find(x=>String(x.id)===String(id));if(!p)return;
 const from=v('pawSettlementFrom'),to=v('pawSettlementTo');
 const lines=p.lines.filter(l=>(!from||l.date>=from)&&(!to||l.date<=to)&&pawSourceMatchesLine(l));
  const report=F.csv(lines,p.name);
 const bom=report.startsWith('\ufeff')?'\ufeff':'';
 const plain=bom?report.slice(1):report;
 const rows=plain.trimEnd().split(/\r?\n/);
 const columns=['حالة الفترة','مرجع العملية','اعتماد التسوية','ملاحظة التسوية'];
 const historical=from>='2026-07-01'&&to<'2026-10-01';
 const header=rows.shift()+','+columns.map(csvCell).join(',');
 const body=rows.map((row,i)=>{
  if(i>=lines.length)return row+','+['','','',''].map(csvCell).join(',');
  const l=lines[i];
  const status=historical?'مقفل تاريخياً':l.issues.length?'تحتاج مراجعة':l.ours>0n?'مستحق لـ PawApp على الشركة':l.theirs>0n?'مستحق للشركة على PawApp':l.isPaid?'لا توجد مستحقات':'العميل لم يسدد';
  const approvedLine=periodSettlements.some(x=>String(x.provider_id)===String(p.id)&&x.period_from<=l.date&&x.period_to>=l.date);
  return row+','+[status,caseCode(l.caseId),historical?'إقفال تاريخي':approvedLine?'تسوية معتمدة للفترة — غير منسوبة للعملية':'غير معتمدة',historical?'إقفال تاريخي، ليس إثبات تحويل':approvedLine?'اعتماد على مستوى الفترة، وليس إثبات اعتماد كل عملية':'السداد المسجل لا يعني اعتماد تسوية'].map(csvCell).join(',');
 });
 download(bom+[header,...body].join('\r\n')+'\r\n','PawApp-'+p.name+'-operations.csv','text/csv;charset=utf-8');
};
window.pawPrintProviderReport=function(){
 const p=model?.providers.find(x=>String(x.id)===String(selectedProvider));
 const section=el('pawProviderSettlementPeriod');
 if(!p||!section)return alert('اختاري الشركة والفترة أولاً');
 const logo=document.querySelector('img.logo')?.src||'';
 const from=v('pawSettlementFrom'),to=v('pawSettlementTo');
 const w=window.open('','_blank');
 if(!w)return alert('اسمحي بفتح نافذة التقرير للطباعة');
 const safe=x=>html(x);
 const reportLines=p.lines.filter(l=>(!from||l.date>=from)&&(!to||l.date<=to)&&pawSourceMatchesLine(l));
 const historical=from>='2026-07-01'&&to<'2026-10-01';
 const reportRows=reportLines.map(l=>{
  const status=historical?'إقفال تاريخي':l.issues.length?'تحتاج مراجعة':l.ours>0n?'الشركة مطالبة لـ PawApp':l.theirs>0n?'PawApp مطالبة للشركة':l.isPaid?'سداد مسجل — الاعتماد منفصل':'العميل لم يسدد';
  const route=l.route==='pawapp'?'PawApp':l.route==='provider'?'الشركة':'غير محدد';
  const approval=historical?'إقفال تاريخي':periodSettlements.some(x=>String(x.provider_id)===String(p.id)&&x.period_from<=l.date&&x.period_to>=l.date)?'تسوية معتمدة للفترة — غير منسوبة للعملية':'غير معتمدة';
  return '<tr>'+[caseCode(l.caseId),l.date,l.client,l.phone,l.service,providerName(l.providerId),cash(l.total),cash(l.paw),cash(l.provider),cash(l.paid),route,historical?'إقفال تاريخي':cash(l.providerPaid),historical?'إقفال تاريخي':cash(l.commissionReceived),cash(l.ours),cash(l.theirs),status,approval].map(x=>'<td>'+safe(x)+'</td>').join('')+'</tr>';
 }).join('');
 const detailTable='<h2>تفاصيل العمليات والمطالبات</h2><table class="reportDetails"><thead><tr>'+['العملية','التاريخ','العميل','الهاتف','الخدمة','الشركة','الإجمالي','حصة PawApp','حصة الشركة','دفع العميل','استلم العميل لدى','دُفع للشركة','حُصّلت العمولة','للـ PawApp على الشركة','للشركة على PawApp','الحالة','اعتماد التسوية'].map(x=>'<th>'+safe(x)+'</th>').join('')+'</tr></thead><tbody>'+reportRows+'</tbody></table>';
 w.document.write('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>PawApp - '+safe(p.name)+'</title><style>body{font:15px Arial,sans-serif;color:#142b49;margin:32px}header{display:flex;align-items:center;gap:18px;border-bottom:3px solid #163e76;padding-bottom:18px;margin-bottom:20px}header img{width:76px;height:76px;object-fit:contain}h1{font-size:24px;margin:0}.miniGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:14px 0}.mini{border:1px solid #dce4ed;border-radius:9px;padding:12px}.mini span{display:block;color:#687c91}.mini b{display:block;margin-top:7px}button{display:none}.reportDetails{width:100%;border-collapse:collapse;font-size:10px;direction:rtl}.reportDetails th,.reportDetails td{border:1px solid #dce4ed;padding:5px;text-align:right}.reportDetails th{background:#eaf0f7}.hint{color:#687c91;margin:12px 0}@media print{body{margin:15mm}}</style></head><body><header>'+(logo?'<img src="'+logo+'" alt="PawApp">':'')+'<div><h1>PawApp Concierge</h1><strong>تقرير تسويات الشركة — '+safe(p.name)+'</strong><p>'+safe(from)+' — '+safe(to)+'</p></div></header>'+section.innerHTML+detailTable+'<p class="hint">تقرير من نظام LIVE — ليس إيصال تحويل بنكي</p></body></html>');
 w.document.close();w.focus();setTimeout(()=>w.print(),500);
};
window.exportProviderReport=window.exportProviderFullReport;
function csvCell(value){let s=String(value??'');if(/^[\\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
function download(text,name,type){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name.replace(/[\\/]/g,'-');document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
window.downloadTestBackup=async function(){try{const data=await rpc('test_finance_backup');download(JSON.stringify(data,null,2),'pawapp-live-finance-backup-'+localDate()+'.json','application/json');toast('تم تجهيز نسخة LIVE الاحتياطية');}catch(e){alert(message(e))}};
document.addEventListener('paw-language-change',()=>{try{if(model&&!document.querySelector('.modalBg.show')&&!el('newcase')?.classList.contains('active'))render();else {renderHomeAnalytics();renderMonthlyTarget();}for(const id of ['calcTotal','calcPaw','calcDue','calcRemain','calcTransportTotal','calcTransportPaw','calcTransportProvider','financeGrandTotal']){const node=el(id);if(node&&/^\s*[\d,.]+\s*(?:د\.ك|DK|KWD)\s*$/.test(node.textContent))node.textContent=node.textContent.replace(/(?:د\.ك|DK|KWD)\s*$/,t('د.ك','DK'));}}catch(e){console.warn('Language refresh',e);}});
window.renderDashboard=renderDashboard;window.renderProviders=renderProviders;window.renderCases=renderCases;window.renderAutomaticFollowups=renderFollowups;window.loadData=refresh;window.renderAll=function(){render();};
window.pawFinanceRefresh=refresh;
window.openProviderCRM=async function(id){
 selectedProvider=id;
 if(el('pawSettlementFrom'))el('pawSettlementFrom').value='';
 if(el('pawSettlementTo'))el('pawSettlementTo').value='';
 legacyShowPage('providerdetail');
 // Avoid stale partner balances after staff payments recorded in appointment dashboard.
 try{await refresh();}catch(e){alert('تعذر تحديث حسابات الشركة: '+String(e?.message||e));return;}
 renderProvider();
};window.providerCases=window.openProviderCRM;
window.showPage=async function(id){if(id==='admin'&&!window.pawIsAdmin()){toast('Admin only');return;}await legacyShowPage(id);
 // Render the existing marketing model immediately, even on a cached navigation.
 if(id==='marketing')window.PawMarketingOpen?.();
 if(id==='smartcalendar')renderCalendar();
 if(['dashboard','providers','followups','cases','providerdetail','marketing','smartcalendar','admin','reports'].includes(id)){
   try{await refreshForNavigation();}catch(e){console.warn('Finance snapshot refresh failed',e);toast('تعذر تحديث الحسابات — جربي تحديث الصفحة');}
 }
 if(id==='reports')renderSmartReports();if(id==='admin')renderEmployeePerformance();if(id==='dashboard')renderDashboard();if(id==='providers')renderProviders();if(id==='cases')renderCases();if(id==='followups')renderFollowups();
};
setup();calInstall();epInstall();srInstall();await refresh();
const callbackPage=new URL(window.location.href);
const callbackOutcome=callbackPage.searchParams.get('tiktok');
if(epAdmin()&&['authorized','failed'].includes(callbackOutcome)){
 tikTokOutcome=callbackOutcome;epTab='settings';
 callbackPage.searchParams.delete('tiktok');if(callbackPage.hash==='#admin')callbackPage.hash='';
 window.history.replaceState(window.history.state,'',callbackPage);
 await legacyShowPage('admin');renderEmployeePerformance();
}
if(typeof fillProviders==='function')fillProviders();if(typeof fillStaff==='function')fillStaff();window.PAW_FINANCE_READY=true;window.PAW_FINANCE_VERSION='finance-v3';
try {
 window.PawDashboardAssistant?.({
  allowed:()=>srAllowed()&&!!window.PAWAPP_AUTH?.session,
  interpret:async(question,context)=>{
   const a=window.PAWAPP_AUTH;if(!srAllowed()||!a?.session||a.client?.supabaseUrl!=='https://faireklbtnbcvvgiyyxd.supabase.co'||!location.pathname.split('/').includes('live'))throw Error('Model unavailable');
   const {data,error}=await a.client.functions.invoke('concierge-dr-paw-chat-live',{body:{question,context}});if(error||!data)throw Error('Model unavailable');return data;
  },
  today:localDate,cash,refresh,
  goalPercent:(earned,goal)=>epGoalStats(earned,goal).percent,
  report:async(month,range=null,kind='')=>{
   const today=localDate();
   if(!srAllowed()||!window.PAWAPP_AUTH?.session||!snapshot||!model||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month<'2000-01'||month>today.slice(0,7))throw Error('Report unavailable');
   if(range&&(!['day'].includes(range.mode)||range.from!==range.to||range.from!==epDate(range.from)||range.from>today||range.from.slice(0,7)!==month))throw Error('Invalid report period');
   const result=srBuild(snapshot,model,month,today,targetError?null:targetRows,epAdmin()?epTargetRows:null,range);
   const admin=epAdmin(),auth=window.PAWAPP_AUTH,user=auth?.session?.user?.id||auth?.user?.id;
   let topCustomers=null,campaignPlatforms=null;
   if(admin&&kind==='top_customer'){
    const groups=new Map(),seen=new Set();let unknown=0;
    for(const c of snapshot.cases||[]){
     const day=epDate(c.service_date),id=String(c.id??'');
     if(!id||seen.has(id)||c.workflow_status==='cancelled'||!epBetween(day,result.from,result.to))continue;
     seen.add(id);const phone=F.validPhone(c.client_phone);if(!phone){unknown++;continue;}
     const name=String(c.client_name||'').trim(),g=groups.get(phone)||{name:'',count:0};
     if(name&&name.length<=200&&name!=='—')g.name=name;g.count++;groups.set(phone,g);
    }
    const max=Math.max(0,...[...groups.values()].map(g=>g.count));
    topCustomers={leaders:[...groups.values()].filter(g=>g.count===max).map(g=>({name:g.name||t('عميل بدون اسم','Unnamed customer'),count:g.count})),unknown};
   }
   if(!srAllowed()||!window.PAWAPP_AUTH?.session||(window.PAWAPP_AUTH.session?.user?.id||window.PAWAPP_AUTH.user?.id)!==user||((kind==='top_customer'||kind==='campaign_platforms')&&!epAdmin())){topCustomers=null;campaignPlatforms=null;}

   const marketing=epAdmin()&&typeof summarizeMarketing==='function'?summarizeMarketing(snapshot.cases||[],model.lines||[],F.validPhone,{from:result.from,to:result.to}):null;
   return {...result,topCustomers,campaignPlatforms,bookingEstimate:result.target?targetBookingEstimate(model.lines,month,today,result.target,null):null,followupNow:homeFollowupCounts(id=>el(id)?.textContent),marketing:marketing?{cases:marketing.cases,completed:marketing.completed,groups:marketing.groups.map(g=>({key:g.key,cases:g.cases,completed:g.completed}))}:null};
  }
 });
}catch(e){console.warn('LIVE dashboard assistant unavailable',e);}

};
