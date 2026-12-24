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
  return {period,gross:fmt(gross),refunded:fmt(refunded),netCollections:fmt(net),newSubscriptions:pick(o,'newSubscriptions',count),renewals:pick(o,'renewals',count),payments:pick(o,'payments',count)};
 }).sort((a,b)=>a.period.localeCompare(b.period));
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
  const paths={monthly:'/reports/pet-id/summary'+range+'month',yearly:'/reports/pet-id/summary'+range+'year',transactions:'/reports/pet-id/transactions',subscriptions:'/reports/pet-id/subscriptions'};
  const reports=Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([name,path])=>{
   try{const r=await upstream(path,key);if(!r.ok)return [name,{ok:false,http:r.http,code:r.code||'upstream_unavailable'}];
    const info={ok:true,http:r.http,schema:shape(r.data)};
    if(name==='monthly'||name==='yearly'){try{info.rows=summary(r.data,year,name==='monthly'?'month':'year');info.validated=true;}catch{info.validated=false;}}
    return [name,info];
   }catch{return [name,{ok:false,code:'response_unavailable'}]}
  })));
  console.log('PET_ID_LIVE_REPORT_SCHEMA_V1 '+JSON.stringify(Object.fromEntries(Object.entries(reports).map(([k,r])=>[k,{ok:r.ok,http:r.http,code:r.code,validated:r.validated,schema:r.schema}]))));
  return reply(200,{ok:true,environment:'live',year,summary:{monthly:reports.monthly.validated?reports.monthly.rows:null,yearly:reports.yearly.validated?reports.yearly.rows:null},connected:Object.fromEntries(Object.entries(reports).map(([k,r])=>[k,r.ok]))});
 }catch{return denied(502,'connection_unavailable')}
});
