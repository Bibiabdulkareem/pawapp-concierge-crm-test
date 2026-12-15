const ORIGIN="https://bibiabdulkareem.github.io";
function liveBase(){try{const u=new URL(Deno.env.get("PAWAPP_PET_ID_LIVE_BASE_URL")||"");if(u.protocol!=="https:"||u.hostname!=="clinics.pawapp.net"||u.username||u.password||u.port||u.search||u.hash||u.pathname==="/"||u.pathname.startsWith("/super_admin/")||/(^|\/)(dev|test|staging)(\/|$)/i.test(u.pathname))return null;return u.href.replace(/\/$/,"");}catch{return null;}}
const headers={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Cache-Control":"no-store","Vary":"Origin","Content-Type":"application/json"};
const out=(status,body)=>new Response(JSON.stringify(body),{status,headers});
const fail=(code)=>out(200,{status:false,error_code:code});
function normalize(value){
 let p=String(value??"").normalize("NFKC").replace(/[\u0660-\u0669]/g,d=>String(d.charCodeAt(0)-0x660)).replace(/[\u06f0-\u06f9]/g,d=>String(d.charCodeAt(0)-0x6f0)).trim();
 if(!/^[+0-9()\s-]+$/.test(p))return "";
 p=p.replace(/[()\s-]/g,"").replace(/^\+/,"").replace(/^00/,"");
 if(p.length===8)p="965"+p;
 return /^[1-9]\d{8,14}$/.test(p)?"+"+p:"";
}
const clean=(v,max=160)=>typeof v==="string"?v.slice(0,max):typeof v==="number"&&Number.isFinite(v)?String(v):null;
const pick=(v,allowed)=>allowed.includes(v)?v:null;
function safeData(d){
 const c=d?.customer;if(!c||!Array.isArray(d.pet_ids))throw Error("bad response");
 return {customer:{name:clean(c.name),has_pet_id:c.has_pet_id===true,other_accounts_with_this_number:Number.isSafeInteger(c.other_accounts_with_this_number)?c.other_accounts_with_this_number:null},pet_ids:d.pet_ids.map(p=>({pet_id_number:clean(p.pet_id_number??p.pet_id,50),name:clean(p.name),pet_type:clean(p.pet_type??p.species),breed:clean(p.breed),verification:pick(p.verification?.status,["verified","pending","rejected"]),subscription:{type:pick(p.subscription?.type,["monthly","yearly","one_time","none"]),status:pick(p.subscription?.status,["active","expired","cancelled","unpaid","none"]),payment_status:pick(p.subscription?.payment_status,["paid","pending","unpaid","failed","none"]),start_date:clean(p.subscription?.start_date,10),end_date:clean(p.subscription?.end_date,10),amount:typeof p.subscription?.amount==="string"&&/^\d{1,9}(?:\.\d{1,3})?$/.test(p.subscription.amount)&&p.subscription.currency==="KWD"?p.subscription.amount:null,amount_source:clean(p.subscription?.amount_source,40),auto_renew:typeof p.subscription?.auto_renew==="boolean"?p.subscription.auto_renew:null,plan_ar:clean(p.subscription?.plan?.name_ar),plan_en:clean(p.subscription?.plan?.name_en)}}))};
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return out(405,{status:false,error_code:"method_not_allowed"});
 if(req.headers.get("origin")&&req.headers.get("origin")!==ORIGIN)return out(403,{status:false,error_code:"forbidden"});
 const auth=req.headers.get("authorization")||"";
 if(!/^Bearer [^\s]+$/i.test(auth))return out(401,{status:false,error_code:"unauthorized"});
 try{
  const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY")||JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default;
  if(url!=="https://faireklbtnbcvvgiyyxd.supabase.co"||Deno.env.get("PAWAPP_LIVE_PET_ID_ENABLED")!=="true"||!anon)return fail("configuration_error");
  const h={apikey:anon,authorization:auth,"Content-Type":"application/json"};
  const user=await fetch(url+"/auth/v1/user",{headers:h,signal:AbortSignal.timeout(7000)});
  if(!user.ok)return out(401,{status:false,error_code:"unauthorized"});
  const role=await fetch(url+"/rest/v1/rpc/test_finance_role",{method:"POST",headers:h,body:JSON.stringify({p_write:false}),signal:AbortSignal.timeout(7000)});
  if(!role.ok)return out(403,{status:false,error_code:"forbidden"});
  const access=await role.json();
  if(!["admin","operations"].includes(access))return out(403,{status:false,error_code:"forbidden"});
  const body=await req.json().catch(()=>null);
  if(!body||!["health","lookup","link"].includes(body.action))return fail("invalid_request");
  if(["health","link"].includes(body.action)&&access!=="admin")return out(403,{status:false,error_code:"forbidden"});
  if(body.action==="link"&&Deno.env.get("PAWAPP_LIVE_PET_ID_LINK_ENABLED")!=="true")return out(403,{status:false,error_code:"read_only"});
  const phone=body.action!=="health"?normalize(body.phone):"";
  if(body.action!=="health"&&!phone)return fail("phone_invalid");
  const key=Deno.env.get("PAWAPP_PET_ID_LIVE_API_KEY")?.trim();
  if(!key||key.startsWith("pawc_test_"))return fail("live_key_missing_or_invalid");
  const BASE=liveBase();if(!BASE)return fail("configuration_error");
  const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!service)return fail("link_configuration_error");
  const adminHeaders={apikey:service,authorization:"Bearer "+service,"Content-Type":"application/json"};
  const rest=url+"/rest/v1/";
  // Reserve a shared DB admission slot, before every upstream request.
  // Never bypass an unavailable or malformed gate; no automatic retries.
  let admitted;
  try {
    const gate=await fetch(rest+"rpc/paw_pet_id_claim_slot",{method:"POST",headers:adminHeaders,body:"{}",signal:AbortSignal.timeout(3000),redirect:"error"});
    if(!gate.ok)return fail("rate_limit_unavailable");
    admitted=await gate.json();
  } catch { return fail("rate_limit_unavailable"); }
  if(admitted===false)return fail("request_busy");
  if(admitted!==true)return fail("rate_limit_unavailable");
  const endpoint=BASE+(body.action==="health"?"/health":"/customers/lookup?phone="+encodeURIComponent(phone));
  const response=await fetch(endpoint,{headers:{Authorization:"Bearer "+key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(10000)});
  const payload=await response.json().catch(()=>null);
  if(!response.ok||payload?.status!==true){
    if(response.status===401)return fail("upstream_key_rejected");
    if(response.status===429)return fail("rate_limited");
    if(response.status===404&&payload?.error_code==="customer_not_found")return fail("customer_not_found");
    if(response.status===422)return fail("phone_invalid");
    return fail("upstream_unavailable");
  }
  if(body.action==="health")return payload.environment==="live"?out(200,{status:true,environment:"live"}):fail("environment_mismatch");
  if(payload.environment!=null&&payload.environment!=="live")return fail("environment_mismatch");
  if(normalize(payload.query?.phone)!==phone||normalize(payload.data?.customer?.phone)!==phone)return fail("phone_mismatch");
  const data=safeData(payload.data);
  // Count each distinct card once; do not present an ambiguous count as verified.
  const uniqueCards=new Map();
  for(const card of data.pet_ids){
    const id=card.pet_id_number;
    if(typeof id!=="string"||!id.trim())return fail("invalid_card_data");
    const previous=uniqueCards.get(id);
    if(previous&&JSON.stringify(previous)!==JSON.stringify(card))return fail("conflicting_card_data");
    uniqueCards.set(id,card);
  }
  data.pet_ids=[...uniqueCards.values()];

  async function readRows(table,params){
    const res=await fetch(rest+table+"?"+new URLSearchParams(params),{headers:adminHeaders,signal:AbortSignal.timeout(7000)});
    if(!res.ok)throw Error("mapping read failed");return await res.json();
  }
  if(body.action==="link"){
    const id=String(body.pet_id||""),external=String(body.external_pet_id||"");
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||!external||external.length>50)return fail("invalid_link");
    if(data.pet_ids.filter(x=>x.pet_id_number===external).length!==1)return fail("card_not_found");
    const rows=await readRows("test_pet_registry",{select:"id,customer_phone",id:"eq."+id});
    if(rows.length!==1||normalize(rows[0].customer_phone)!==phone)return fail("pet_owner_mismatch");
    const actor=await user.json();if(!actor?.id)return fail("unauthorized");
    const saved=await fetch(rest+"test_pawapp_pet_id_links",{method:"POST",headers:{...adminHeaders,Prefer:"return=minimal"},body:JSON.stringify({pet_id:id,external_pet_id:external,owner_phone:phone,linked_by:actor.id}),signal:AbortSignal.timeout(7000)});
    if(saved.status===409)return fail("link_conflict");
    if(!saved.ok)return fail("link_save_failed");
    return out(200,{status:true,linked:true});
  }
  const loadMapping=()=>readRows("test_pawapp_pet_id_links",{select:"pet_id,external_pet_id,test_pet_registry(customer_phone,pet_name)",owner_phone:"eq."+phone});
  // Lookup is read-only. No implicit writes or linking.
  const mapping=await loadMapping();
  const valid=mapping.filter(m=>normalize(m.test_pet_registry?.customer_phone)===phone);
  data.pet_ids=data.pet_ids.map(card=>{const m=valid.find(x=>x.external_pet_id===card.pet_id_number);return {...card,linked_pet_id:m?.pet_id||null,linked_pet_name:m?.test_pet_registry?.pet_name||null};});
  return out(200,{status:true,data});
 }catch{return fail("connection_error");}
});