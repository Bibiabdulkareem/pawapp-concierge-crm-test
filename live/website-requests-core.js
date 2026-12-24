(function(root){
'use strict';
const id=c=>String(c?.id??'');
const finished=new Set(['appointment_completed','payment_completed','closed','cancelled']);
const isWebsite=(c,ids)=>ids instanceof Set&&ids.has(id(c));
const confirmed=c=>['provider_confirmed','doctor_confirmed'].includes(c?.workflow_status)&&!!c.provider_id&&!!c.employee_id&&!!c.appointment_at&&Number.isFinite(Date.parse(c.appointment_at));
const needsAction=(c,ids)=>isWebsite(c,ids)&&!finished.has(c.workflow_status)&&!confirmed(c);
const queue=(cases,ids)=>[...new Map((cases||[]).filter(c=>needsAction(c,ids)).map(c=>[id(c),c])).values()].sort((a,b)=>Number(b.id)-Number(a.id));
const sourceMatches=(c,filter,ids)=>filter==='all'||(filter==='website'?isWebsite(c,ids):filter==='booking'?(!isWebsite(c,ids)&&['booking_form','booking_form_test'].includes(c.source)):filter==='pet_information_form'?c.source===filter&&!isWebsite(c,ids):filter==='other'?!isWebsite(c,ids)&&!['booking_form','booking_form_test','pet_information_form'].includes(c.source):false);
const pendingIds=(other,website)=>new Set([...other.map(String),...website.map(id)]);
const kuwaitDay=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at));
function calendarTarget(c){return confirmed(c)?{caseId:id(c),day:kuwaitDay(c.appointment_at),employeeId:String(c.employee_id),providerId:String(c.provider_id)}:null;}
function appointmentAttention(cases,today,employee='all',provider='all'){
 const rows=new Map();
 for(const c of cases||[]){
  if(!confirmed(c)||(employee!=='all'&&String(c.employee_id)!==String(employee))||(provider!=='all'&&String(c.provider_id)!==String(provider)))continue;
  const followed=Date.parse(c.appointment_followed_up_at),snoozed=Date.parse(c.appointment_reminder_at);
  const due=Number.isFinite(snoozed)&&(!Number.isFinite(followed)||snoozed>followed)?snoozed:Number.isFinite(followed)?null:Date.parse(c.appointment_at);
  if(due===null||!Number.isFinite(due))continue;
  const day=kuwaitDay(due);if(day>today)continue;
  rows.set(id(c),{caseId:id(c),dueAt:new Date(due).toISOString(),day,state:day<today?'overdue':'today',employeeId:String(c.employee_id),providerId:String(c.provider_id)});
 }
 return [...rows.values()].sort((a,b)=>a.dueAt.localeCompare(b.dueAt)||a.caseId.localeCompare(b.caseId));
}

// Website intake stores localized answers in the existing notes column.
// Keep recorded customer preferences separate from staff appointment_at.
function requestDetails(c,t,html,full=false){
 const notes=typeof c?.notes==='string'&&/^(?:\[Partner\]\s+)?\[PawApp Website\](?:\r?\n|$)/.test(c.notes)?c.notes.replace(/^(?:\[Partner\]\s+)?\[PawApp Website\][^\S\r\n]*(?:\r?\n|$)/,'').trim():'';
 const labels=/^(?:Preferred day and time|اليوم والوقت المناسب|Check-in date|تاريخ الدخول|Check-out date|تاريخ الخروج|Dates and frequency|الأيام وعدد المرات)\s*•\s*(.+)$/u;
 const requested=notes.split(/\r?\n/).map(l=>l.trim()).filter(l=>labels.test(l));
 if(!requested.length&&/^\d{4}-\d{2}-\d{2}$/.test(String(c?.preferred_date??'')))requested.push(String(c.preferred_date));
 let booked='';
 if(c?.appointment_at&&Number.isFinite(Date.parse(c.appointment_at))){
  const date=new Date(c.appointment_at);
  const time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuwait',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date);
  booked=kuwaitDay(c.appointment_at)+' · '+time;
 }
 const isConfirmed=['provider_confirmed','doctor_confirmed','appointment_completed','payment_completed','closed'].includes(c?.workflow_status);
 const row=(key,label,value)=>'<div data-web-'+key+' style="margin:5px 0;overflow-wrap:anywhere"><span class="hint">'+html(label)+': </span><b style="white-space:pre-wrap">'+html(value)+'</b></div>';
 const dates=(requested.length?row('requested-time',t('الموعد المطلوب من العميل','Requested by customer'),requested.join('\n')):'')+(booked?row('confirmed-time',isConfirmed?t('الموعد المؤكد بتوقيت الكويت','Confirmed appointment (Kuwait time)'):t('موعد مسجل غير مؤكد','Recorded appointment (not confirmed)'),booked):'');
 if(!full)return dates;
 return '<section data-web-original-details style="margin:12px 0;overflow-wrap:anywhere"><h3>'+html(t('تفاصيل طلب الموقع المسجلة','Recorded website request details'))+'</h3>'+dates+(notes?'<div class="hint" style="white-space:pre-wrap;overflow-wrap:anywhere">'+html(notes)+'</div>':'<p class="hint">'+html(t('لا توجد تفاصيل إضافية مسجلة في الطلب.','No additional recorded request details.'))+'</p>')+'</section>';
}
function attachmentMarkup(rows,caseId,t,html){
 const items=(Array.isArray(rows)?rows:[]).filter(x=>String(x?.case_id)===String(caseId));
 if(!items.length)return '<p class="hint">'+html(t('لا توجد مرفقات مسجلة.','No attachments recorded.'))+'</p>';
 return items.map(x=>{
  let url='';
  try{const u=new URL(x.signed_url);if(u.protocol==='https:'&&u.hostname==='faireklbtnbcvvgiyyxd.supabase.co'&&!u.username&&!u.password&&!u.port&&u.pathname.startsWith('/storage/v1/object/sign/test-case-attachments/')&&u.searchParams.has('token'))url=u.href;}catch{}
  const filename=String(x.file_name||t('مرفق','Attachment'));
  const image=url&&['image/jpeg','image/png','image/webp'].includes(String(x.mime_type||'').toLowerCase());
  return '<div class="card" style="box-shadow:none;margin:6px 0;min-width:0;overflow-wrap:anywhere"><b>'+html(filename)+'</b>'+(url?'<div><a class="btn soft" href="'+html(url)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" style="display:inline-block;margin:6px 0">'+html(t('فتح المرفق','Open attachment'))+'</a></div>':'<p class="hint">'+html(t('الملف غير متاح حالياً.','File unavailable.'))+'</p>')+(image?'<a href="'+html(url)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"><img src="'+html(url)+'" alt="'+html(filename)+'" loading="lazy" decoding="async" referrerpolicy="no-referrer" style="display:block;max-width:100%;max-height:260px;object-fit:contain;border-radius:8px"></a>':'')+'</div>';
 }).join('');
}

const api={isWebsite,confirmed,needsAction,queue,sourceMatches,pendingIds,calendarTarget,appointmentAttention,requestDetails,attachmentMarkup};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.PawWebsiteRequests=api;
})(typeof window==='object'?window:globalThis);
