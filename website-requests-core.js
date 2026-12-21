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
const api={isWebsite,confirmed,needsAction,queue,sourceMatches,pendingIds,calendarTarget,appointmentAttention};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.PawWebsiteRequests=api;
})(typeof window==='object'?window:globalThis);
