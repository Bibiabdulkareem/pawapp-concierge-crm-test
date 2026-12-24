/* Separate LIVE read-only Pet ID reports adapter; aggregate preview and structural diagnostics only. */
const PROJECT='https://faireklbtnbcvvgiyyxd.supabase.co';
const ORIGIN='https://bibiabdulkareem.github.io';
const BASE='https://clinics.pawapp.net/api/concierge/v1';
const cors={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info, x-supabase-api-version','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Vary':'Origin'};
const reply=(status,data)=>Response.json(data,{status,headers:cors});
const denied=(status,code)=>reply(status,{ok:false,code});
const enumValues=new Set(['monthly','yearly','one_time','none','active','expired','cancelled','canceled','pending','paid','unpaid','failed','succeeded','completed','refunded','refund','charge','payment','initial','new','renewal','free','granted','promo','promocode','KWD','day','month','year','test']);
const fields=new Set(["status","success","data","result","results","rows","records","items","summary","summaries","totals","total","groups","periods","breakdown","report","financial","metrics","meta","pagination","links","current_page","last_page","per_page","total_pages","total_count","next_page","next_page_url","prev_page_url","first_page_url","last_page_url","path","from","to","date","start_date","end_date","paid_at","payment_date","refund_date","period","month","year","day","group_by","group","group_key","key","label","currency","timezone","time_zone","environment","id","transaction_id","payment_id","refund_id","subscription_id","customer_id","payer_id","user_id","pet_id","pet_id_number","payment_type","transaction_type","type","kind","plan","plan_type","subscription_type","payment_kind","payment_status","subscription_status","amount","amount_paid","amount_refunded","total_amount","paid","refunded","refund","net","net_amount","net_collections","total_paid","total_refunded","total_refund","total_refunds","total_net","gross","gross_amount","gross_collections","refunds","paid_amount","refunded_amount","refund_amount","net_paid","total_payments","total_payment_amount","total_refund_amount","payments","payment_count","payments_count","refund_count","refunds_count","count","new","new_count","initial","initial_count","new_subscriptions","new_subscriptions_count","new_subscription_count","renewals","renewal_count","renewals_count","renewed_subscriptions","renewed_subscriptions_count","renewal_subscriptions","initial_subscriptions","new_paid_subscriptions","paid_subscriptions","paid_count","subscription_count","subscriptions_count","subscription","amount_source","payment_method","original_transaction_id","original_payment_id","refund_of","created_at","updated_at","refunded_at","starts_at","ends_at","started_at","expires_at","canceled_at","cancelled_at","auto_renew","free","is_free","promocode","promo_code","source","is_renewal","is_initial","is_refund","is_paid","name","email","phone","customer","payer","plan_ar","plan_en"]);
function shape(v,depth=0){
 if(v===null)return 'null';
 if(typeof v==='string'){
  if(enumValues.has(v))return {enum:v};
  if(/^\d{4}-\d{2}-\d{2}$/.test(v))return 'date';
  if(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(v))return 'datetime';
  if(/^-?\d{1,12}\.\d{3}$/.test(v))return 'decimal_3_string';
  return 'string';
 }
 if(typeof v==='number')return Number.isInteger(v)?'integer':'number';
 if(typeof v==='boolean')return 'boolean';
 if(depth>=7)return Array.isArray(v)?'array':'object';
 if(Array.isArray(v))return {array:v.slice(0,2).map(x=>shape(x,depth+1))};
 if(typeof v==='object'){
  const result=Object.create(null);
  for(const [k,x] of Object.entries(v).slice(0,50)){
   if(fields.has(k))result[k]=shape(x,depth+1);
   else if(/^\d{4}(-\d{2}){0,2}$/.test(k))result['<period>']=shape(x,depth+1);
  }
  return result;
 }
 return 'unknown';
}
async function upstream(path,key){
 const r=await fetch(BASE+path,{method:'GET',headers:{Authorization:'Bearer '+key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!r.ok)return {ok:false,http:r.status};
 if(Number(r.headers.get('content-length')||0)>4000000)return {ok:false,http:r.status,code:'response_too_large'};
 const raw=await r.text();
 if(raw.length>4000000)return {ok:false,http:r.status,code:'response_too_large'};
 const data=JSON.parse(raw);
 if(!data||typeof data!=='object'||data.status===false||data.success===false)return {ok:false,http:r.status,code:'upstream_rejected'};
 return {ok:true,http:r.status,data};
}

const keys={
 gross:['paid','total_paid','paid_amount','amount_paid','total_payment_amount','gross','gross_amount','gross_collections'],
 refunded:['refunded','total_refunded','refunded_amount','amount_refunded','refund_amount','total_refund_amount','total_refund'],
 netCollections:['net','net_amount','total_net','net_collections','net_paid'],
 newSubscriptions:['new_subscriptions','new_subscriptions_count','new_subscription_count','new_paid_subscriptions','initial_subscriptions'],
 renewals:['renewals','renewal_count','renewals_count','renewed_subscriptions','renewed_subscriptions_count','renewal_subscriptions'],
 payments:['payments_count','payment_count','total_payments']
};
function money(v){
 if(typeof v==='number'){
  if(!Number.isFinite(v)||Math.abs(v)>1e9||Math.abs(v*1000-Math.round(v*1000))>0.000001)throw Error('money');
  v=v.toFixed(3);
 }
 if(typeof v!=='string'||!/^[-]?\d{1,12}(?:\.\d{1,3})?$/.test(v))throw Error('money');
 const [i,d='']=v.replace(/^-/,'').split('.');
 return (v.startsWith('-')?-1n:1n)*BigInt(i+d.padEnd(3,'0'));
}
function fmt(n){const a=(n<0n?-n:n).toString().padStart(4,'0');return(n<0n?'-':'')+a.slice(0,-3)+'.'+a.slice(-3);}
function count(v){if(typeof v==='string'&&/^\d{1,10}$/.test(v))v=Number(v);if(!Number.isSafeInteger(v)||v<0)throw Error('count');return v}
function pick(o,k,parse,required=false){
 const vals=keys[k].filter(x=>Object.hasOwn(o,x)&&o[x]!=null).map(x=>parse(o[x]));
 if(!vals.length){if(required)throw Error('missing');return null}
 if(vals.some(x=>x!==vals[0]))throw Error('conflict');return vals[0];
}
function context(o,year,group){
 if(!o||typeof o!=='object'||Array.isArray(o))return;
 if(o.currency!=null&&o.currency!=='KWD')throw Error('currency');
 for(const k of ['timezone','time_zone'])if(o[k]!=null&&o[k]!=='Asia/Kuwait')throw Error('timezone');
 if(o.environment!=null&&o.environment!=='live')throw Error('environment');
 if(o.group_by!=null&&o.group_by!==group)throw Error('group');
 for(const [key,expected] of [['from',year+'-01-01'],['to',year+'-12-31']])if(o[key]!=null&&o[key]!==expected)throw Error('range');
}
function summary(payload,year,group){
 if(!payload||payload.status===false||payload.success===false)throw Error('response');
 const data=payload.data??payload.result??payload;
 context(payload,year,group);context(data,year,group);
 const pat=group==='month'?/^\d{4}-(0[1-9]|1[0-2])$/:/^\d{4}$/;
 let rows;
 if(Array.isArray(data))rows=data;
 else{
  const arrays=['rows','summary','summaries','groups','periods','breakdown','items','data','results'].filter(k=>Array.isArray(data?.[k]));
  if(arrays.length===1)rows=data[arrays[0]];
  else if(arrays.length)throw Error('ambiguous');
  else{
   const maps=[data,...['summary','groups','periods','breakdown'].map(k=>data?.[k])].filter(v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).some(k=>pat.test(k)));
   if(maps.length===1)rows=Object.entries(maps[0]).filter(([k])=>pat.test(k)).map(([period,row])=>({...row,period}));
   else if(data&&typeof data==='object'&&['period','year','month','date','group_key','key'].some(k=>Object.hasOwn(data,k)))rows=[data];
   else throw Error('rows');
  }
 }
 if(rows.length>(group==='month'?12:1))throw Error('row_count');
 const seen=new Set();
 return rows.map(row=>{
  if(!row||typeof row!=='object'||Array.isArray(row))throw Error('row');
  if(row.currency!=null&&row.currency!=='KWD')throw Error('currency');
  let period=String(row.period??row.group_key??row.key??row.group??row.month??row.year??row.date??'');
  if(group==='month'&&/^\d{4}-\d{2}-01$/.test(period))period=period.slice(0,7);
  if(group==='year'&&/^\d{4}-01-01$/.test(period))period=period.slice(0,4);
  if(!pat.test(period)||(group==='month'?period.slice(0,4)!==year:period!==year)||seen.has(period))throw Error('period');
  seen.add(period);
  const o=row.totals&&typeof row.totals==='object'&&!Array.isArray(row.totals)?{...row,...row.totals}:row;
  const gross=pick(o,'gross',money,true),refunded=pick(o,'refunded',money,true),net=pick(o,'netCollections',money,true);
  if(gross<0n||refunded<0n||gross-refunded!==net)throw Error('net');
  return {period,gross:fmt(gross),refunded:fmt(refunded),netCollections:fmt(net),newSubscriptions:pick(o,'newSubscriptions',count),renewals:pick(o,'renewals',count),payments:pick(o,'payments',count),refunds:o.refunds_count==null?null:count(o.refunds_count)};
 }).sort((a,b)=>a.period.localeCompare(b.period));
}


const planTypes=['monthly','yearly','one_time'];
const planType=v=>planTypes.includes(v)?v:'other';
const ident=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0?String(v):typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,95}$/.test(v)?v:null;
function dateOnly(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null;const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v?v:null}
function transaction(row){
 if(!row||row.currency!=='KWD'||!['payment','refund'].includes(row.type))throw Error('transaction_contract');
 const id=ident(row.transaction_id),paidAt=dateOnly(row.date),amount=money(row.amount),kind=row.type==='payment'?'charge':'refund';
 if(!id||!paidAt||(kind==='charge'&&amount<0n))throw Error('transaction_contract');
 return {id,kind,paidAt,amount:fmt(amount<0n?-amount:amount),payerId:ident(row.customer_id),subscriptionId:ident(row.subscription_id),plan:planType(row.subscription_type)};
}
function subscription(row){
 if(!row||typeof row!=='object')throw Error('subscription_contract');
 const id=ident(row.subscription_id);
 if(!id)throw Error('subscription_id');
 // Subscription values are descriptive, never used in the reconciled cash totals.
 // Optional/malformed amounts or non-KWD currencies remain unavailable, not zero.
 let amount=null;
 if(row.currency==='KWD'&&row.amount!=null)try{const v=money(row.amount);if(v>=0n)amount=fmt(v)}catch{}
 const status=v=>typeof v==='string'&&/^[a-z][a-z_]{0,30}$/.test(v)?v:null;
 return {id,payerId:ident(row.customer_id),plan:planType(row.type),status:status(row.status),paymentStatus:status(row.payment_status),startDate:dateOnly(row.start_date),endDate:dateOnly(row.end_date),paidAt:dateOnly(row.paid_at),amount,renewal:typeof row.is_renewal==='boolean'?row.is_renewal:null};
}
async function allPages(path,key,normalize,pageSize=500){
 const get=async page=>{
  const r=await upstream(path+'?page='+page+'&per_page='+pageSize,key);
  if(!r.ok)throw Error(r.code==='response_too_large'?'page_too_large':[400,413,422].includes(r.http)?'page_size_rejected':'page_unavailable');
  if(r.data?.status!==true||!Array.isArray(r.data.data))throw Error('page_contract');
  const p=r.data.pagination;if(!p)throw Error('page_metadata');
  const total=count(p.total),per=count(p.per_page),last=count(p.last_page);
  if(per<1||per>500||total>10000||last>40||last!==Math.ceil(total/per)&&!(total===0&&last===1))throw Error('page_bounds');
  const index=p.current_page??p.page;
  if(index!=null&&count(index)!==page)throw Error('page_order');
  if(r.data.data.length!==Math.max(0,Math.min(per,total-(page-1)*per)))throw Error('page_length');
  return {total,per,last,raw:r.data.data,totals:r.data.totals??null};
 };
 const first=await get(1),rows=[...first.raw],ids=new Set();
 for(let offset=2;offset<=first.last;offset+=3){
  const batch=await Promise.all(Array.from({length:Math.min(3,first.last-offset+1)},(_,i)=>get(offset+i)));
  for(const p of batch){
   if(p.total!==first.total||p.per!==first.per||p.last!==first.last)throw Error('page_changed');
   if(first.totals&&JSON.stringify(p.totals)!==JSON.stringify(first.totals))throw Error('totals_changed');
   rows.push(...p.raw);
  }
 }
 if(rows.length!==first.total)throw Error('page_coverage');
 const values=rows.map(normalize);
 for(const row of values){if(ids.has(row.id))throw Error('duplicate_id');ids.add(row.id);}
 return {rows:values,totals:first.totals};
}
async function subscriptionHistory(key,diagnostic){
 const path='/reports/pet-id/subscriptions';
 const allowed=new Set(['page_too_large','page_size_rejected','page_unavailable','page_contract','page_metadata','page_bounds','page_order','page_length','page_changed','totals_changed','page_coverage','duplicate_id','subscription_contract','subscription_id','money','count']);
 const reason=e=>allowed.has(e?.message)?e.message:'upstream_or_parse';
 try{return await allPages(path,key,subscription,500)}
 catch(e){
  diagnostic.first=reason(e);
  if(!['page_too_large','page_size_rejected','page_unavailable','page_length','page_bounds','upstream_or_parse'].includes(diagnostic.first)){diagnostic.final=diagnostic.first;return null}
  try{return await allPages(path,key,subscription,100)}
  catch(e2){diagnostic.final=reason(e2);return null}
 }
}
function financial(rows){
 const charges=rows.filter(r=>r.kind==='charge'&&money(r.amount)>0n),refunds=rows.filter(r=>r.kind==='refund'&&money(r.amount)>0n);
 const sum=rs=>rs.reduce((n,r)=>n+money(r.amount),0n);
 return {payments:charges.length,refunds:refunds.length,gross:fmt(sum(charges)),refunded:fmt(sum(refunds)),netCollections:fmt(sum(charges)-sum(refunds)),charges};
}
function reconcile(rows,official){
 if(!official)return false;
 const f=financial(rows);
 return f.gross===official.gross&&f.refunded===official.refunded&&f.netCollections===official.netCollections&&f.payments===official.payments&&(official.refunds==null||f.refunds===official.refunds);
}
function historyCheck(history){
 const t=history.totals;if(!t||t.currency!=='KWD')return false;
 try{return reconcile(history.rows,{gross:fmt(money(t.paid_amount)),refunded:fmt(money(t.refunded_amount)),netCollections:fmt(money(t.net_amount)),payments:count(t.payments_count),refunds:count(t.refunds_count)})}catch{return false}
}
function joinTransactions(rows,subscriptions){
 const byId=new Map(subscriptions.map(s=>[s.id,s]));
 return rows.map(r=>{
  const sub=byId.get(r.subscriptionId);
  const matched=sub&&(!r.payerId||!sub.payerId||r.payerId===sub.payerId);
  return {...r,plan:r.plan==='other'&&matched?sub.plan:r.plan,startDate:matched?sub.startDate:null,endDate:matched?sub.endDate:null,paymentKind:matched&&sub.renewal!==null?(sub.renewal?'renewal':'initial'):'unknown'};
 });
}
function payerCount(rows){return rows.some(r=>!r.payerId)?null:new Set(rows.map(r=>r.payerId)).size}
function periodDetail(rows,firstPaid){
 const charges=financial(rows).charges;
 const initial=charges.filter(r=>r.paymentKind==='initial'),renewal=charges.filter(r=>r.paymentKind==='renewal'),unknown=charges.filter(r=>r.paymentKind==='unknown');
 const first=charges.filter(r=>r.payerId&&firstPaid.get(r.payerId)===r.paidAt);
 const plans=Object.fromEntries([...planTypes,'other'].map(plan=>{const r=rows.filter(x=>x.plan===plan),f=financial(r);return [plan,{people:payerCount(f.charges),payments:f.payments,gross:f.gross,refunded:f.refunded,netCollections:f.netCollections}]}));
 const uniqueSubs=rs=>rs.some(r=>!r.subscriptionId)?null:new Set(rs.map(r=>r.subscriptionId)).size;
 return {people:payerCount(charges),newPeople:payerCount(charges)===null?null:payerCount(first),renewedPeople:unknown.length===charges.length&&charges.length>0?null:payerCount(renewal),knownInitialSubscriptions:unknown.length===charges.length&&charges.length>0?null:uniqueSubs(initial),knownRenewals:unknown.length===charges.length&&charges.length>0?null:uniqueSubs(renewal),unknownClassification:unknown.length,byPlan:plans};
}
function buildDetails(history,subs,monthly,yearly,year){
 if(!historyCheck(history))throw Error('history_totals');
 const all=joinTransactions(history.rows,subs?.rows??[]);
 const firstPaid=new Map();
 for(const r of all)if(r.kind==='charge'&&money(r.amount)>0n&&r.payerId&&(!firstPaid.has(r.payerId)||r.paidAt<firstPaid.get(r.payerId)))firstPaid.set(r.payerId,r.paidAt);
 const selected=all.filter(r=>r.paidAt.startsWith(year+'-')&&money(r.amount)>0n);
 const periods=Object.create(null);
 for(const official of [...(monthly??[]),...(yearly??[])]){
  const rows=selected.filter(r=>official.period.length===4||r.paidAt.slice(0,7)===official.period);
  if(reconcile(rows,official))periods[official.period]=periodDetail(rows,firstPaid);
 }
 // The all-history transaction totals and each selected period must independently reconcile.
 // Only selected-year rows are returned; UI shows a period's records only when that period reconciles.
 return {periods,transactions:selected.filter(r=>periods[year]||periods[r.paidAt.slice(0,7)]).sort((a,b)=>b.paidAt.localeCompare(a.paidAt)||a.id.localeCompare(b.id)),subscriptions:subs?subs.rows.filter(r=>r.startDate?.startsWith(year+'-')).sort((a,b)=>b.startDate.localeCompare(a.startDate)||a.id.localeCompare(b.id)):null,subscriptionsComplete:!!subs};
}

Deno.serve(async req=>{
 const origin=req.headers.get('origin');
 if(origin&&origin!==ORIGIN)return denied(403,'origin_denied');
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return denied(405,'method_denied');
 const token=req.headers.get('authorization')||'';
 if(!/^Bearer [^\s]+$/i.test(token))return denied(401,'unauthorized');
 try{
  if(Deno.env.get('SUPABASE_URL')!==PROJECT)return denied(503,'environment_mismatch');
  const anon=Deno.env.get('SUPABASE_ANON_KEY')||JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}').default;
  if(!anon)return denied(503,'configuration_missing');
  const headers={apikey:anon,authorization:token,'Content-Type':'application/json'};
  const user=await fetch(PROJECT+'/auth/v1/user',{headers,signal:AbortSignal.timeout(7000)});
  if(!user.ok)return denied(401,'unauthorized');
  const permission=await fetch(PROJECT+'/rest/v1/rpc/test_finance_role',{method:'POST',headers,body:JSON.stringify({p_write:false}),signal:AbortSignal.timeout(7000)});
  if(!permission.ok||!['admin','accountant'].includes(await permission.json()))return denied(403,'forbidden');
  const body=await req.json().catch(()=>null);
  if(body?.action!=='summary'||typeof body.year!=='string'||!/^20\d\d$/.test(body.year))return denied(400,'invalid_request');
  const key=Deno.env.get('PAWAPP_PET_ID_LIVE_API_KEY')?.trim();
  if(!key||key.startsWith('pawc_test_'))return denied(503,'live_key_missing_or_invalid');
  const health=await upstream('/health',key);
  if(!health.ok||health.data?.status!==true||health.data?.environment!=='live')return denied(502,'live_health_failed');
  const year=body.year;
  const range='?from='+year+'-01-01&to='+year+'-12-31&group_by=';
  const getSummary=async group=>{try{const r=await upstream('/reports/pet-id/summary'+range+group,key);return r.ok?summary(r.data,year,group):null}catch{return null}};
  const subscriptionFailure={};
  const [monthly,yearly,history,subs]=await Promise.all([
   getSummary('month'),getSummary('year'),
   allPages('/reports/pet-id/transactions',key,transaction).catch(()=>null),
   subscriptionHistory(key,subscriptionFailure)
  ]);
  let detail=null;
  if(history)try{detail=buildDetails(history,subs,monthly,yearly,year)}catch{}
  console.log('PET_ID_REPORT_V2 '+JSON.stringify({monthly:monthly!==null,yearly:yearly!==null,transactionPages:history!==null,subscriptionPages:subs!==null,subscriptionFailure,historyReconciled:detail!==null,matchedPeriods:detail?Object.keys(detail.periods).length:0}));
  return reply(200,{ok:true,environment:'live',year,summary:{monthly,yearly},detail,connected:{monthly:monthly!==null,yearly:yearly!==null,transactions:history!==null,subscriptions:subs!==null}});

 }catch{return denied(502,'connection_unavailable')}
});
