/* Pet ID report calculation library; production historical source is not connected. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PawPetIdAccounting=api;})(globalThis,function(){
'use strict';
const plans=['monthly','yearly','one_time'];
const id=x=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=160;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
function fils(x){if(typeof x!=='string'||!/^\d{1,12}\.\d{3}$/.test(x))throw Error('invalid_amount');return BigInt(x.replace('.',''));}
function format(n){const a=(n<0n?-n:n).toString().padStart(4,'0');return(n<0n?'-':'')+a.slice(0,-3)+'.'+a.slice(-3);}
function period(value){if(typeof value!=='string'||!/^20\d\d(-(?:0[1-9]|1[0-2]))?$/.test(value))throw Error('invalid_period');const from=value.length===4?value+'-01-01':value+'-01',d=new Date(from+'T00:00:00Z');if(value.length===4)d.setUTCFullYear(d.getUTCFullYear()+1);else d.setUTCMonth(d.getUTCMonth()+1);return {from,toExclusive:d.toISOString().slice(0,10)};}
function report(input,value){
 const range=period(value);
 // Until an authenticated adapter proves source and coverage, only synthetic data may be calculated.
 if(!input||input.source!=='synthetic'||input.coverage?.complete!==true||!date(input.coverage.from)||!date(input.coverage.toExclusive)||input.coverage.from>range.from||input.coverage.toExclusive<range.toExclusive||!Array.isArray(input.records))return {status:'unavailable',range,summary:null,rows:[]};
 const unique=new Map();
 for(const x of input.records){
  if(!x||x.product!=='pet_id'||x.status!=='succeeded')continue;
  if(!id(x.event_id)||!['charge','refund'].includes(x.kind)||!plans.includes(x.plan)||!date(x.paid_at)||x.currency!=='KWD'||fils(x.amount)<=0n)throw Error('invalid_payment');
  const row={id:x.event_id.trim(),kind:x.kind,plan:x.plan,payerId:id(x.payer_id)?x.payer_id.trim():null,paidAt:x.paid_at,startDate:date(x.start_date)?x.start_date:null,endDate:date(x.end_date)?x.end_date:null,paymentKind:['initial','renewal'].includes(x.payment_kind)?x.payment_kind:'unknown',amount:x.amount,refundOf:id(x.refund_of)?x.refund_of.trim():null};
  if(row.startDate&&row.endDate&&row.endDate<row.startDate)throw Error('invalid_dates');
  if(row.kind==='refund'&&!row.refundOf)throw Error('unmatched_refund');
  if(unique.has(row.id)&&JSON.stringify(unique.get(row.id))!==JSON.stringify(row))throw Error('conflicting_event');
  unique.set(row.id,row);
 }
 const rows=[...unique.values()].filter(r=>r.paidAt>=range.from&&r.paidAt<range.toExclusive).sort((a,b)=>b.paidAt.localeCompare(a.paidAt)||a.id.localeCompare(b.id));
 const charges=rows.filter(r=>r.kind==='charge'),refunds=rows.filter(r=>r.kind==='refund');
 const count=rs=>rs.some(r=>!r.payerId)?null:new Set(rs.map(r=>r.payerId)).size;
 const sum=rs=>rs.reduce((n,r)=>n+fils(r.amount),0n);
 const summarize=(cs,rs)=>({people:count(cs),newPeople:cs.some(r=>r.paymentKind==='unknown')?null:count(cs.filter(r=>r.paymentKind==='initial')),renewedPeople:cs.some(r=>r.paymentKind==='unknown')?null:count(cs.filter(r=>r.paymentKind==='renewal')),payments:cs.length,refunds:rs.length,gross:format(sum(cs)),refunded:format(sum(rs)),netCollections:format(sum(cs)-sum(rs))});
 return {status:'sample',range,summary:summarize(charges,refunds),byPlan:Object.fromEntries(plans.map(p=>[p,summarize(charges.filter(r=>r.plan===p),refunds.filter(r=>r.plan===p))])),rows};
}
function monthlySummary(input,year){
 if(typeof year!=='string'||!/^20\d\d$/.test(year))throw Error('invalid_year');
 return Array.from({length:12},(_,i)=>{
  const month=year+'-'+String(i+1).padStart(2,'0');
  const r=report(input,month);
  return {month,status:r.status,summary:r.summary,byPlan:r.byPlan??null};
 });
}
return Object.freeze({report,period,format,monthlySummary});
});
