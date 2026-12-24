/* Separate TEST-only report contract probe. No customer lookup, writes, raw records or credential logging. */
const PROJECT='https://fccvnotgsmxirhztveai.supabase.co';
const ORIGIN='https://pawapp-concierge-pet-id-test.onrender.com';
const BASE='https://dev.pawapp.net/api/concierge/v1';
const cors={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info, x-supabase-api-version','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Vary':'Origin'};
const reply=(status,data)=>Response.json(data,{status,headers:cors});
const denied=(status,code)=>reply(status,{ok:false,code});
const enumValues=new Set(['monthly','yearly','one_time','none','active','expired','cancelled','canceled','pending','paid','unpaid','failed','succeeded','completed','refunded','refund','charge','payment','initial','new','renewal','free','granted','promo','promocode','KWD','day','month','year','test']);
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
   if(/^[a-zA-Z_][a-zA-Z_0-9]{0,47}$/.test(k)&&!['__proto__','constructor','prototype'].includes(k))result[k]=shape(x,depth+1);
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
  if(body?.action!=='schema')return denied(400,'invalid_request');
  const key=Deno.env.get('PAWAPP_PET_ID_TEST_API_KEY')?.trim();
  if(!key||!key.startsWith('pawc_test_'))return denied(503,'test_key_missing_or_invalid');
  const health=await upstream('/health',key);
  if(!health.ok||health.data?.status!==true||health.data?.environment!=='test')return denied(502,'test_health_failed');
  const year=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait',year:'numeric'}).format(new Date());
  const reportPaths={summary:'/reports/pet-id/summary?from='+year+'-01-01&to='+year+'-12-31&group_by=month',transactions:'/reports/pet-id/transactions',subscriptions:'/reports/pet-id/subscriptions'};
  const reports=Object.fromEntries(await Promise.all(Object.entries(reportPaths).map(async ([name,path])=>{
   try{const r=await upstream(path,key);return [name,r.ok?{ok:true,http:r.http,schema:shape(r.data)}:{ok:false,http:r.http,code:r.code||'upstream_unavailable'}]}
   catch{return [name,{ok:false,code:'response_unavailable'}]}
  })));
  // Structural diagnostics only. Never log response bodies, URLs with credentials, identity or raw financial rows.
  const result={ok:Object.values(reports).every(r=>r.ok),environment:'test',reports};
  console.log('PET_ID_REPORT_SCHEMA_V1 '+JSON.stringify(result));
  return reply(200,result);
 }catch{return denied(502,'connection_unavailable')}
});
