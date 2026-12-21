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
const api={isWebsite,confirmed,needsAction,queue,sourceMatches,pendingIds};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.PawWebsiteRequests=api;
})(typeof window==='object'?window:globalThis);
