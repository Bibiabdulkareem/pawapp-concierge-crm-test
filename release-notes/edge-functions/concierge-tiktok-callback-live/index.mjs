// UNDEPLOYED candidate. Default locked. Never send provider requests unless explicitly enabled and verified.
export const PROJECT="https://faireklbtnbcvvgiyyxd.supabase.co";
export const CALLBACK=PROJECT+"/functions/v1/concierge-tiktok-callback-live";
const DASHBOARD="https://bibiabdulkareem.github.io/pawapp-concierge-crm-test/live/";
const APP="7712760245782839303",REGION="ap-northeast-2",API="https://business-api.tiktok.com/open_api/v1.3/";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ipValid=s=>typeof s==="string"&&/^(?:\d{1,3}\.){3}\d{1,3}$/.test(s)&&s.split(".").every(n=>Number(n)<=255);
const dateValid=s=>typeof s==="string"&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const headers={"Cache-Control":"no-store","Referrer-Policy":"no-referrer","Access-Control-Allow-Origin":"https://bibiabdulkareem.github.io","Access-Control-Allow-Headers":"authorization, apikey, x-client-info, content-type","Access-Control-Allow-Methods":"GET, HEAD, POST, OPTIONS"};
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{...headers,"Content-Type":"application/json"}});
const back=status=>new Response(null,{status:303,headers:{...headers,Location:DASHBOARD+"?tiktok="+status+"#admin"}});
const states=PROJECT+"/rest/v1/test_tiktok_oauth_states",connections=PROJECT+"/rest/v1/test_tiktok_connection";
function equalSecret(a,b){if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length||b.length<32)return false;let d=0;for(let i=0;i<b.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
function session(auth){try{const v=JSON.parse(atob(auth.split(".")[1].replace(/-/g,"+").replace(/_/g,"/"))).session_id;return UUID.test(v)?v:null;}catch{return null;}}
function ipNumber(ip){return ipValid(ip)?ip.split(".").reduce((n,x)=>n*256+Number(x),0):null;}
export function inSeoulRanges(ip,body){
 const value=ipNumber(ip);if(value===null||!Array.isArray(body?.prefixes))return false;
 return body.prefixes.some(p=>{
  if(p?.region!==REGION||p?.network_border_group!==REGION||p?.service!=="AMAZON"||typeof p.ip_prefix!=="string")return false;
  const m=/^((?:\d{1,3}\.){3}\d{1,3})\/(\d{1,2})$/.exec(p.ip_prefix);if(!m)return false;
  const start=ipNumber(m[1]),bits=Number(m[2]);if(start===null||bits<8||bits>32)return false;
  const size=2**(32-bits);return start%size===0&&value>=start&&value<start+size;
 });
}
export function gate(c,region,p){return c.enabled===true&&c.confirmed===true&&region===REGION&&p?.status==="probe_ok"&&p.region===REGION&&p.rangeVerified===true&&ipValid(p.publicIp);}
export function parseReport(body,account){const list=body?.data?.list,pages=body?.data?.page_info?.total_page;if(body?.code!==0||!Array.isArray(list)||list.length>1||!Number.isInteger(pages)||pages<0||pages>1)return null;if(!list.length)return {kind:"empty",metrics:null};if(String(list[0]?.dimensions?.advertiser_id)!==account)return null;const metrics={};for(const k of ["spend","impressions","clicks"]){const v=list[0]?.metrics?.[k];if(v==null||!/^\d+(?:\.\d+)?$/.test(String(v))||!Number.isFinite(Number(v)))return null;metrics[k]=String(v);}return {kind:"reported",metrics};}
export function createHandler(env,fetcher=fetch,clock=()=>new Date(),logger=o=>console.log(JSON.stringify(o))){
 const log=(event,details={})=>logger({event,utc:clock().toISOString(),region:env("SB_REGION")||null,...details});
 const cfg=()=>({key:env("SUPABASE_SERVICE_ROLE_KEY"),anon:env("SUPABASE_ANON_KEY"),worker:env("PAWAPP_LIVE_TIKTOK_WORKER_SECRET"),secret:env("PAWAPP_LIVE_TIKTOK_APP_SECRET"),admin:env("PAWAPP_LIVE_TIKTOK_ACTIVATION_ADMIN_ID"),account:env("PAWAPP_LIVE_TIKTOK_ADVERTISER_ID"),day:env("PAWAPP_LIVE_TIKTOK_REPORT_DATE"),currency:env("PAWAPP_LIVE_TIKTOK_REPORT_CURRENCY"),enabled:env("PAWAPP_LIVE_TIKTOK_ENABLED")==="true",confirmed:env("PAWAPP_LIVE_TIKTOK_REGION_APPROVED")==="true"});
 const missing=c=>{
 const out=[];
 if(!c.enabled)out.push("activation_disabled");
 if(!c.confirmed)out.push("region_unconfirmed");
 if(!UUID.test(c.admin||""))out.push("activation_admin");
 if(!/^\d{5,32}$/.test(c.account||""))out.push("advertiser_id");
 if(!dateValid(c.day)||c.day>=clock().toISOString().slice(0,10))out.push("report_date");
 if(!/^[A-Z]{3}$/.test(c.currency||""))out.push("report_currency");
 if(!c.secret)out.push("app_secret");
 if(!c.key||!c.anon)out.push("server_auth");
 if(typeof c.worker!=="string"||c.worker.length<32)out.push("worker_secret");
 return out;
 };
 const ready=c=>missing(c).length===0;
 const req=(url,opts={})=>fetcher(url,{...opts,redirect:"error",signal:AbortSignal.timeout(15000)});
 const service=c=>({apikey:c.key,Authorization:"Bearer "+c.key,"Content-Type":"application/json"});
 async function db(c,url,opts={}){const r=await req(url,{...opts,headers:{...service(c),...opts.headers}});if(!r.ok)throw Error("db");return r.status===204?null:await r.json();}
 async function identify(c,auth){try{if(!auth?.startsWith("Bearer ")||!c.anon)return null;const h={Authorization:auth,apikey:c.anon,"Content-Type":"application/json"},a=await req(PROJECT+"/auth/v1/user",{headers:h});if(!a.ok)return null;const u=await a.json(),s=session(auth);if(!UUID.test(u.id)||!s)return null;const r=await req(PROJECT+"/rest/v1/rpc/is_test_admin",{method:"POST",headers:h,body:"{}"});return r.ok&&await r.json()===true?{id:u.id,s}:null;}catch{return null;}}
 async function probe(){
 if(env("SB_REGION")!==REGION)return {status:"region_mismatch"};
 try{
 const r=await req("https://checkip.amazonaws.com/"),ip=(await r.text()).trim();
 if(!r.ok||!ipValid(ip))return {status:"egress_unknown"};
 const ranges=await req("https://ip-ranges.amazonaws.com/ip-ranges.json");
 if(!ranges.ok)return {status:"egress_unknown"};
 const allowed=inSeoulRanges(ip,await ranges.json());
 log("tiktok_egress_probe",{publicIp:ip,rangeVerified:allowed});
 return allowed?{status:"probe_ok",region:REGION,publicIp:ip,rangeVerified:true}:{status:"egress_region_unverified"};
 }catch{return {status:"egress_unknown"};}
 }
 async function regional(c,input){const r=await req(CALLBACK,{method:"POST",headers:{...service(c),"x-region":REGION,"x-paw-worker":c.worker},body:JSON.stringify(input)});if(r.headers.get("x-sb-edge-region")!==REGION)throw Error("unverified_gateway_region");return r.json();}
 function diagnostic(r,b,redact){const safe=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{5,120}$/.test(x)&&!redact.some(v=>v&&x.includes(v))?x:null;return {httpStatus:r.status,code:Number.isInteger(b?.code)?b.code:null,requestId:safe(b?.request_id)||safe(r.headers.get("x-tt-logid")),bodyType:b===null?"non_json_or_empty":"json"};}
 const periods=new Set(["maximum","last_30d","last_90d"]);
 const reading=new Map();
 async function reportMetrics(c,period,includeCampaigns=false){
  if(!periods.has(period))return {status:"invalid_period"};
  if(!c.enabled||!c.confirmed||!c.key||!c.worker||!/^\d{5,32}$/.test(c.account||"")||! /^[A-Z]{3}$/.test(c.currency||""))return {status:"configuration_required"};
  const token=await db(c,PROJECT+"/rest/v1/rpc/pawapp_tiktok_reporting_token",{method:"POST",body:JSON.stringify({p_account:c.account})});
  if(token===null)return {status:"authorization_required"};
  if(typeof token!=="string"||!token||token.length>4096)return {status:"authorized",reportStatus:"credentials_unavailable"};
  const cacheKey=period+':'+String(includeCampaigns);const pending=reading.get(cacheKey);if(pending)return pending;
  const run=(async()=>{
   try{
    const p=await probe();if(!gate(c,env("SB_REGION"),p))return {status:"authorized",reportStatus:"egress_unverified"};
    const q=new URLSearchParams({advertiser_id:c.account,service_type:"AUCTION",report_type:"BASIC",data_level:"AUCTION_ADVERTISER",dimensions:JSON.stringify(["advertiser_id"]),metrics:JSON.stringify(["spend","impressions","clicks","video_play_actions"]),page:"1",page_size:"10"});
    // Verify currency and reporting timezone from the approved ad account, not CRM assumptions.
    // A read-only report does not require account-management permission. Treat
    // metadata as independent verification; never label an unverified currency.
    async function metadata(){
     try{
      const aq=new URLSearchParams({advertiser_ids:JSON.stringify([c.account]),fields:JSON.stringify(["advertiser_id","currency","timezone"])});
      const ar=await req(API+"advertiser/info/?"+aq,{headers:{"Access-Token":token,Accept:"application/json"}});
      const ab=await ar.json().catch(()=>null),rows=ab?.data?.list;
      const matched=ar.ok&&ab?.code===0&&Array.isArray(rows)&&rows.length===1&&String(rows[0]?.advertiser_id)===c.account;
      log("tiktok_account_metadata",{...diagnostic(ar,ab,[token,c.key,c.worker,c.secret]),matched,period});
      return matched?{currency:typeof rows[0].currency==="string"&&/^[A-Z]{3}$/.test(rows[0].currency)?rows[0].currency:null,timezone:typeof rows[0].timezone==="string"?rows[0].timezone:null}:null;
     }catch{log("tiktok_account_metadata",{period,matched:false,bodyType:"unavailable"});return null;}
    }
    // Date-bounded reports require a verified account timezone. Lifetime totals
    // do not, so retrieve them first, with no dependency on account metadata.
    let accountMeta=null;
    // Explicit Kuwait calendar dates. TikTok interprets them in its advertiser timezone.
    // No unavailable advertiser-info permission is required for date-bounded reports.
    const timezone="Asia/Kuwait";
    let from=null,to=null;
    if(period==="maximum")q.set("query_lifetime","true");
    else{
     const parts=new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(clock());
     const get=k=>Number(parts.find(x=>x.type===k)?.value);
     const midnight=Date.UTC(get("year"),get("month")-1,get("day"));
     from=new Date(midnight-(period==="last_30d"?30:90)*86400000).toISOString().slice(0,10);
     to=new Date(midnight-86400000).toISOString().slice(0,10);
     q.set("start_date",from);q.set("end_date",to);
    }
    const originalMetrics=q.get("metrics");
    q.set("metrics",JSON.stringify([...JSON.parse(originalMetrics),"currency"]));
    async function readReport(){
     const reply=await req(API+"report/integrated/get/?"+q,{headers:{"Access-Token":token,Accept:"application/json"}});
     return {reply,data:await reply.json().catch(()=>null)};
    }
    let response=await readReport();
    // Optional metric compatibility only: no retry on permission denial or 403.
    if([200,400].includes(response.reply.status)&&response.data?.code===40002){
     log("tiktok_currency_metric_unavailable",{...diagnostic(response.reply,response.data,[token,c.key,c.worker,c.secret]),period});
     q.set("metrics",originalMetrics);
     const again=await probe();if(!gate(c,env("SB_REGION"),again))return {status:"authorized",reportStatus:"egress_unverified"};
     response=await readReport();
    }
    const rr=response.reply,body=response.data;
    const report=rr.ok?parseReport(body,c.account):null;
    log("tiktok_period_report",{...diagnostic(rr,body,[token,c.key,c.worker,c.secret]),period,reportKind:report?.kind||null,publicIp:p.publicIp});
    if(!report)return {status:"authorized",reportStatus:"provider_unavailable"};
    const integer=v=>v!=null&&/^\d+$/.test(String(v))&&Number.isSafeInteger(Number(v))?Number(v):null;
    const m=report.metrics,rawSpend=m?Number(m.spend):null,impressions=integer(m?.impressions),clicks=integer(m?.clicks);
    if(m&&(!Number.isFinite(rawSpend)||impressions===null||clicks===null))return {status:"authorized",reportStatus:"invalid_metrics"};
    const suppliedCurrency=body?.data?.list?.[0]?.metrics?.currency;
    const reportCurrency=typeof suppliedCurrency==="string"&&/^[A-Z]{3}$/.test(suppliedCurrency)?suppliedCurrency:null;
    if(m&&!reportCurrency)accountMeta=await metadata();
    const currency=reportCurrency&&accountMeta?.currency&&reportCurrency!==accountMeta.currency?null:reportCurrency??accountMeta?.currency??null;
    log("tiktok_currency_verification",{period,verified:currency!==null,source:currency===null?"unavailable":reportCurrency?"report":"account_metadata",currency:currency??null});
    const result={status:"connected",period,currency,currencyVerified:currency!==null,reportKind:report.kind,from,to,dateBasis:period==="maximum"?"lifetime":"kuwait_calendar",spend:currency?rawSpend:null,impressions,clicks,videoViews:integer(body?.data?.list?.[0]?.metrics?.video_play_actions),hasMore:false,updatedAt:clock().toISOString()};
    if(includeCampaigns){
     // Keep account totals independent of campaign retrieval, including empty and partial lists.
     result.campaignStatus="unavailable";
     try{
      const proof=await probe();if(!gate(c,env("SB_REGION"),proof))return result;
      const cq=new URLSearchParams(q);
      cq.set("data_level","AUCTION_CAMPAIGN");cq.set("dimensions",JSON.stringify(["campaign_id"]));
      cq.set("metrics",JSON.stringify(["campaign_name","currency","spend","impressions","clicks","video_play_actions"]));
      cq.set("page","1");cq.set("page_size","200");
      const cr=await req(API+"report/integrated/get/?"+cq,{headers:{"Access-Token":token,Accept:"application/json"}}),cb=await cr.json().catch(()=>null);
      const rows=cb?.data?.list,pages=cb?.data?.page_info?.total_page;
      if(!cr.ok||cb?.code!==0||!Array.isArray(rows)||rows.length>200||!Number.isInteger(pages)||pages<0||(!rows.length&&pages>0)||(rows.length&&pages<1)){
       log("tiktok_campaign_report",{...diagnostic(cr,cb,[token,c.key,c.worker,c.secret]),period,verified:false});return result;
      }
      const seen=new Set(),campaigns=[];
      for(const row of rows){
       const id=String(row?.dimensions?.campaign_id??""),v=row?.metrics;
       if(!/^\d{5,32}$/.test(id)||seen.has(id)||!v||row?.dimensions?.advertiser_id!=null&&String(row.dimensions.advertiser_id)!==c.account)return result;
       seen.add(id);
       const cc=typeof v.currency==="string"&&/^[A-Z]{3}$/.test(v.currency)?v.currency:currency;
       if(currency&&cc&&cc!==currency)return result;
       const money=v.spend!=null&&/^\d+(?:\.\d+)?$/.test(String(v.spend))?Number(v.spend):NaN;
       const im=integer(v.impressions),cl=integer(v.clicks);
       if(!Number.isFinite(money)||im===null||cl===null)return result;
       campaigns.push({id,name:typeof v.campaign_name==="string"&&v.campaign_name.trim()&&v.campaign_name!=="-"?v.campaign_name.slice(0,200):id,currency:cc,spend:cc?money:null,impressions:im,clicks:cl,videoViews:integer(v.video_play_actions),from,to});
      }
      result.campaigns=campaigns;result.campaignsHasMore=pages>1;result.campaignStatus=pages>1?"partial":"verified";
      log("tiktok_campaign_report",{period,verified:true,count:campaigns.length,partial:result.campaignsHasMore});
     }catch{log("tiktok_campaign_report",{period,verified:false});}
    }
    return result;
   }catch{return {status:"authorized",reportStatus:"unavailable"};}
  })();
  reading.set(cacheKey,run);try{return await run;}finally{reading.delete(cacheKey);}
 }
 async function exchange(c,input){
  if(!ready(c)||!UUID.test(input.state||"")||typeof input.code!=="string"||!input.code||input.code.length>2048)return {status:"blocked"};
  const p=await probe();if(!gate(c,env("SB_REGION"),p))return {status:"egress_not_confirmed"};
  const q=new URLSearchParams({nonce:"eq."+input.state,admin_id:"eq."+c.admin,expires_at:"gt."+clock().toISOString(),select:"admin_id,session_id"});
  const rows=await db(c,states+"?"+q,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({expires_at:clock().toISOString()})});
  if(!Array.isArray(rows)||rows.length!==1||!UUID.test(rows[0].session_id||""))return {status:"state_used_or_invalid"};
  const active=await db(c,PROJECT+"/rest/v1/rpc/test_marketing_oauth_session_active",{method:"POST",body:JSON.stringify({p_user_id:rows[0].admin_id,p_session_id:rows[0].session_id})});
  if(active!==true||(await db(c,connections+"?select=connected_at&limit=1")).length)return {status:"blocked"};
  log("tiktok_exchange_attempt",{publicIp:p.publicIp,endpoint:"v1.3/oauth2/access_token"});
  const r=await req(API+"oauth2/access_token/",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({app_id:APP,secret:c.secret,auth_code:input.code,return_advertiser_ids:true})});
  const b=await r.json().catch(()=>null),token=b?.data?.access_token,ids=b?.data?.advertiser_ids,redact=[c.secret,c.key,c.worker,input.code,input.state,token];
  log("tiktok_exchange_result",diagnostic(r,b,redact));
  if(!r.ok||b?.code!==0)return {status:"exchange_or_account_failed"};
  // A token may authorize multiple advertisers. Never select an arbitrary account.
  const tokenValid=typeof token==="string"&&token.length>0&&token.length<=4096;
  const listValid=Array.isArray(ids)&&ids.every(id=>typeof id==="string"&&/^\d{5,32}$/.test(id));
  const approvedAccountPresent=listValid&&ids.includes(c.account);
  log("tiktok_account_validation",{tokenValid,listValid,advertiserCount:Array.isArray(ids)?ids.length:null,approvedAccountPresent});
  if(!tokenValid||!approvedAccountPresent)return {status:"exchange_or_account_failed"};
  await db(c,PROJECT+"/rest/v1/rpc/test_store_tiktok_connection",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({token,advertisers:[c.account]})});
  const qReport=new URLSearchParams({advertiser_id:c.account,service_type:"AUCTION",report_type:"BASIC",data_level:"AUCTION_ADVERTISER",dimensions:JSON.stringify(["advertiser_id"]),metrics:JSON.stringify(["spend","impressions","clicks"]),start_date:c.day,end_date:c.day,page:"1",page_size:"10"});
  try{
   // Recheck outbound IP before the one report request; no retry.
   const check=await probe();if(!gate(c,env("SB_REGION"),check))return {status:"authorized_report_unverified"};
   log("tiktok_report_attempt",{publicIp:check.publicIp,endpoint:"v1.3/report/integrated/get"});
   const rr=await req(API+"report/integrated/get/?"+qReport,{headers:{"Access-Token":token,Accept:"application/json"}}),data=await rr.json().catch(()=>null),report=rr.ok?parseReport(data,c.account):null;
   log("tiktok_first_report",{...diagnostic(rr,data,redact),day:c.day,currency:c.currency,report});
   return {status:report?"authorized_report_"+report.kind:"authorized_report_unverified"};
  }catch{log("tiktok_report_unverified");return {status:"authorized_report_unverified"};}
 }
 return async request=>{
  if(env("SUPABASE_URL")!==PROJECT)return json({status:"wrong_environment"},503);
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers});
  const c=cfg(),u=new URL(request.url);
  if((request.method==="GET"||request.method==="HEAD")&&!u.search)return new Response(request.method==="HEAD"?null:"PawApp Concierge LIVE - gated callback",{headers});
  try{
   if(request.method==="POST"){
    const input=await request.json().catch(()=>null),action=input?.action;
    if(action==="internal_probe"||action==="internal_exchange"||action==="internal_metrics"){
     if(!equalSecret(request.headers.get("x-paw-worker"),c.worker)||env("SB_REGION")!==REGION)return json({status:"forbidden"},403);
     return json(action==="internal_probe"?await probe():action==="internal_metrics"?await reportMetrics(c,input.period,input.includeCampaigns===true):await exchange(c,input));
    }
    const who=await identify(c,request.headers.get("Authorization"));if(!who)return json({status:"forbidden"},403);
    if(action==="metrics"){
     if(!periods.has(input.period))return json({status:"invalid_period"},400);
     const active=await db(c,PROJECT+"/rest/v1/rpc/test_marketing_oauth_session_active",{method:"POST",body:JSON.stringify({p_user_id:who.id,p_session_id:who.s})});
     if(active!==true)return json({status:"forbidden"},403);
     if((await db(c,connections+"?select=connected_at&limit=1")).length===0)return json({status:"authorization_required"});
     try{return json(await regional(c,{action:"internal_metrics",period:input.period,includeCampaigns:input.includeCampaigns===true}));}catch{return json({status:"authorized",reportStatus:"unavailable"});}
    }
    if(action==="status"){
     const r=await db(c,connections+"?select=connected_at&limit=1");
     if(r.length)return json({status:"authorized"});
     const absent=missing(c);if(absent.length)return json({status:"configuration_required",missing:absent});
     if(who.id!==c.admin)return json({status:"owner_required"});
     const used=await db(c,states+"?admin_id=eq."+who.id+"&select=expires_at&limit=1");
     return json({status:used.length?"attempt_locked":"ready"});
    }
    if(action==="preflight"){if(!c.worker||c.worker.length<32)return json({status:"configuration_required"},409);return json(await regional(c,{action:"internal_probe"}));}
    if(action!=="start")return json({status:"invalid_action"},400);
    if(!ready(c))return json({status:"configuration_required",missing:missing(c)},409);
    if(who.id!==c.admin)return json({status:"owner_required"},403);
    if((await db(c,connections+"?select=connected_at&limit=1")).length||(await db(c,states+"?admin_id=eq."+who.id+"&select=expires_at&limit=1")).length)return json({status:"attempt_locked"},409);
    const p=await regional(c,{action:"internal_probe"});if(!gate(c,p.region,p))return json({status:"egress_not_confirmed"},409);
    const nonce=crypto.randomUUID();
    await db(c,states,{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({admin_id:who.id,session_id:who.s,nonce,expires_at:new Date(clock().getTime()+15*60000).toISOString()})});
    const url=new URL("https://business-api.tiktok.com/portal/auth");url.search=new URLSearchParams({app_id:APP,state:nonce,redirect_uri:CALLBACK});return json({status:"ready",url:url.href});
   }
   if(request.method!=="GET")return json({status:"method_not_allowed"},405);
   const state=u.searchParams.get("state"),code=u.searchParams.get("auth_code");
   if(!ready(c)||!UUID.test(state||"")||!code||code.length>2048)return back("failed");
   const result=await regional(c,{action:"internal_exchange",state,code});return back(result.status?.startsWith("authorized_report_")?"authorized":"failed");
  }catch{log("tiktok_handler_failure");return request.method==="GET"?back("failed"):json({status:"unavailable"},503);}
 };
}
if(globalThis.Deno)Deno.serve(createHandler(n=>Deno.env.get(n)));
