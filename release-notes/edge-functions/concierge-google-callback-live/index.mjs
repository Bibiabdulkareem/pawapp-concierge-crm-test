import {authorizationUrl,exchangeCode,refreshAccess,scopeFor,readGoogleAds,readYouTube} from './google-core.mjs';
const project='https://faireklbtnbcvvgiyyxd.supabase.co';
const endpoint=project+'/functions/v1/concierge-google-callback-live';
const origin='https://bibiabdulkareem.github.io';
const dashboard=origin+'/pawapp-concierge-crm-test/live/';
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Vary':'Origin'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...headers,'Content-Type':'application/json'}});
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
const validPlatform=p=>p==='googleAds'||p==='youtube';
const result=(status,platform)=>new Response(null,{status:303,headers:{...headers,Location:dashboard+'?google='+status+'&platform='+platform+'#admin'}});
export function createHandler(env,{store,fetcher=fetch}={}){
 return async request=>{
  if(env('SUPABASE_URL')!==project||env('PAWAPP_LIVE_GOOGLE_ENABLED')!=='true'||!store)return json({status:'unavailable'},503);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  const cfg={clientId:env('PAWAPP_LIVE_GOOGLE_CLIENT_ID'),clientSecret:env('PAWAPP_LIVE_GOOGLE_CLIENT_SECRET'),redirectUri:endpoint};
  const url=new URL(request.url);
  const asset=p=>p==='youtube'?env('PAWAPP_LIVE_YOUTUBE_CHANNEL_ID'):env('PAWAPP_LIVE_GOOGLE_ADS_CUSTOMER_ID');
  const loginCustomerId=env('PAWAPP_LIVE_GOOGLE_ADS_LOGIN_CUSTOMER_ID');
  const configured=p=>!!cfg.clientId&&!!cfg.clientSecret&&(p==='youtube'?/^UC[A-Za-z0-9_-]{22}$/.test(asset(p)||''):env('PAWAPP_LIVE_GOOGLE_ADS_ENABLED')==='true'&&/^\d{10}$/.test(asset(p)||'')&&(!loginCustomerId||/^\d{10}$/.test(loginCustomerId)));
  const report=(p,t,from,to,options={})=>p==='youtube'?readYouTube({channelId:asset(p),accessToken:t,from,to,fetcher}):readGoogleAds({customerId:asset(p),accessToken:t,loginCustomerId,from,to,period:options.period??null,includeCampaigns:options.includeCampaigns===true,fetcher});
  if(request.method==='GET'){
   if(!url.search)return json({status:'callback_ready',environment:'LIVE'});
   const state=url.searchParams.get('state')||'';
   if(!/^[a-f0-9]{64}$/.test(state))return json({status:'invalid_state'},400);
   try{
    const row=await store.consumeState(state);
    if(!row||!validPlatform(row.platform)||Date.parse(row.expiresAt)<=Date.now()||!await store.activeAdmin(row.adminId))return json({status:'invalid_state'},400);
    if(url.searchParams.has('error')||!configured(row.platform))return result('failed',row.platform);
    const t=await exchangeCode(cfg,row.platform,url.searchParams.get('code'),row.verifier,fetcher);
    // Verify exact configured account before persisting any credential.
    const yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);
    await report(row.platform,t.accessToken,yesterday,yesterday);
    if(!await store.activeAdmin(row.adminId))return json({status:'invalid_state'},400);
    await store.saveConnection(row.platform,{refreshToken:t.refreshToken,scopes:t.scopes,connectedAt:new Date().toISOString()});
    return result('authorized',row.platform);
   }catch{return json({status:'authorization_failed'},400);}
  }
  if(request.method!=='POST')return json({status:'method_not_allowed'},405);
  try{
   const auth=request.headers.get('Authorization')||'';
   if(!auth.startsWith('Bearer '))return json({status:'unauthorized'},401);
   const adminId=await store.admin(auth);
   if(!adminId)return json({status:'forbidden'},403);
   const input=await request.json().catch(()=>null),p=input?.platform;
   if(!validPlatform(p))return json({status:'invalid_platform'},400);
   if(!configured(p))return json({status:'configuration_required'});
   if(input.action==='start'){
    const state=random(),verifier=random();
    await store.putState({state,verifier,adminId,platform:p,expiresAt:new Date(Date.now()+10*60000).toISOString()});
    return json({status:'ready',url:await authorizationUrl(cfg,p,state,verifier)});
   }
   const conn=await store.getConnection(p);
   if(input.action==='status')return json({status:conn?'authorized':'pending_authorization'});
   if(input.action!=='report')return json({status:'invalid_action'},400);
   if(!conn)return json({status:'pending_authorization'});
   if(p==='googleAds'&&input.period!=null&&!['maximum','last_30d','last_90d'].includes(input.period))return json({status:'invalid_period'},400);
   if(p==='googleAds'&&input.period==='maximum'&&(input.from!=null||input.to!=null))return json({status:'invalid_period'},400);
   const t=await refreshAccess(cfg,p,conn.refreshToken,fetcher);
   if(t.refreshToken!==conn.refreshToken)throw Error('Refresh rotation requires atomic storage');
   return json({status:'connected',...await report(p,t.accessToken,input.from,input.to,p==='googleAds'?{period:input.period,includeCampaigns:input.includeCampaigns===true}:{})});
  }catch(e){return json({status:'unavailable',httpStatus:/^Google (?:token|report) HTTP (\d{3})$/.test(e?.message||'')?Number(e.message.slice(-3)):null},503);}
 };
}
// Deployment deliberately requires the separate server-side storage adapter.
