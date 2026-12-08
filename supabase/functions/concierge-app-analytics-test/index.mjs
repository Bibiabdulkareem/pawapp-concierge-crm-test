// Never returns signed URL, credentials, path, or query; never downloads a segment.
export function segmentHosts(response){
 if(response?.status!==200||response.body?.links?.next||!Array.isArray(response.body?.data)||response.body.data.length===0||response.body.data.length>30)return {segmentHostStatus:'unavailable'};
 const hosts=new Set();
 try{for(const segment of response.body.data){const u=new URL(segment.attributes.url);if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(u.hostname))throw Error('host');hosts.add(u.hostname);}
 return {segmentHostStatus:'observed_not_approved',segmentHosts:[...hosts].sort()};
 }catch{return {segmentHostStatus:'invalid'};}
}

const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(id);
const empty=(status,extra={})=>({status,firstTimeDownloads:null,redownloads:null,...extra});
export async function appleReadiness(read,appId){
 const list=async path=>{const r=await read(path);if(r.status!==200||!Array.isArray(r.body?.data))return {error:empty('provider_error',{httpStatus:r.status})};if(r.body.links?.next)return {error:empty('incomplete_response')};return {rows:r.body.data};};
 let q=await list('/v1/apps/'+appId+'/analyticsReportRequests');if(q.error)return q.error;
 const active=q.rows.filter(x=>x.attributes?.accessType==='ONGOING'&&x.attributes?.stoppedDueToInactivity===false&&validId(x.id));
 if(!active.length)return empty('no_active_request');if(active.length!==1)return empty('ambiguous_report');
 q=await list('/v1/analyticsReportRequests/'+active[0].id+'/reports?limit=200');if(q.error)return q.error;
 const reports=q.rows.filter(x=>x.attributes?.name?.toLowerCase()==='app store downloads standard'&&validId(x.id));
 if(!reports.length)return empty('awaiting_report');if(reports.length!==1)return empty('ambiguous_report');
 q=await list('/v1/analyticsReports/'+reports[0].id+'/instances?filter[granularity]=DAILY&limit=200');if(q.error)return q.error;
 const daily=q.rows.filter(x=>validId(x.id)&&x.attributes?.granularity==='DAILY'&&/^\d{4}-\d{2}-\d{2}$/.test(x.attributes?.processingDate??'')).sort((a,b)=>b.attributes.processingDate.localeCompare(a.attributes.processingDate));
 if(!daily.length)return empty('awaiting_daily_instance');
 const latest=daily[0],base={latestProcessingDate:latest.attributes.processingDate,instanceCount:daily.length};
 if(daily.filter(x=>x.attributes.processingDate===base.latestProcessingDate).length!==1)return empty('report_available',{...base,segmentHostStatus:'ambiguous_instance'});
 try{const seg=await read('/v1/analyticsReportInstances/'+latest.id+'/segments?limit=200');return empty('report_available',{...base,...segmentHosts(seg)});}catch{return empty('report_available',{...base,segmentHostStatus:'unavailable'});}
}
export const metrics=['activeUsers','newUsers','sessions','engagedSessions','eventCount'];
export const streams={ios:'12354474373',android:'12354398966'};
export function gaRows(report){
 if(!report||report.metadata?.subjectToThresholding||report.metadata?.dataLossFromOtherRow||report.metadata?.samplingMetadatas?.length)throw Error('incomplete report');
 if(report.dimensionHeaders?.length!==1||report.dimensionHeaders[0].name!=='streamId'||report.metricHeaders?.map(x=>x.name).join(',')!==metrics.join(','))throw Error('schema');
 const rows=report.rows??[];if(!Array.isArray(rows)||(report.rowCount??0)!==rows.length||rows.length>2)throw Error('rows');
 const out={ios:null,android:null};
 for(const row of rows){const id=row.dimensionValues?.[0]?.value,platform=Object.keys(streams).find(k=>streams[k]===id);if(!platform||out[platform]||row.dimensionValues?.length!==1||row.metricValues?.length!==metrics.length)throw Error('stream');const vals=row.metricValues.map(x=>{if(!/^\d+$/.test(x.value)||!Number.isSafeInteger(Number(x.value)))throw Error('value');return Number(x.value)});out[platform]=Object.fromEntries(metrics.map((k,i)=>[k,vals[i]]));}
 return out;
}

const project='https://fccvnotgsmxirhztveai.supabase.co',origin='https://bibiabdulkareem.github.io';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...headers,'Content-Type':'application/json'}});
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const enc=x=>b64(new TextEncoder().encode(JSON.stringify(x)));
const der=pem=>Uint8Array.from(atob(pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'')),c=>c.charCodeAt(0));
async function jwt(key,header,claims,algorithm){const m=enc(header)+'.'+enc(claims);return m+'.'+b64(new Uint8Array(await crypto.subtle.sign(algorithm,key,new TextEncoder().encode(m))));}
export function createHandler(env,fetcher=fetch){
 const request=async(url,init={})=>{const r=await fetcher(url,{...init,redirect:'error',signal:AbortSignal.timeout(10000)});return {status:r.status,body:await r.json().catch(()=>null)};};
 const unavailable=status=>({status});
 async function apple(){let stage='configuration';try{
  const pem=env('PAWAPP_TEST_APPLE_PRIVATE_KEY'),kid=env('PAWAPP_TEST_APPLE_KEY_ID'),iss=env('PAWAPP_TEST_APPLE_ISSUER_ID');if(!pem||!kid||!iss)return {status:'configuration_required',stage};stage='private_key_import';
  const key=await crypto.subtle.importKey('pkcs8',der(pem),{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
  const read=async path=>{stage=path.startsWith('/v1/apps?')?'app_identity':path.startsWith('/v1/apps/')?'report_requests':path.startsWith('/v1/analyticsReportRequests/')?'report_catalog':path.startsWith('/v1/analyticsReports/')?'report_instances':path.startsWith('/v1/analyticsReportInstances/')?'report_segments':'report_unknown';const now=Math.floor(Date.now()/1000);const token=await jwt(key,{alg:'ES256',kid,typ:'JWT'},{iss,iat:now,exp:now+300,aud:'appstoreconnect-v1',scope:['GET '+decodeURI(path)]},{name:'ECDSA',hash:'SHA-256'});return request('https://api.appstoreconnect.apple.com'+path,{headers:{Authorization:'Bearer '+token,Accept:'application/json'}});};
  const app=await read('/v1/apps?filter[bundleId]=com.paw.customer');if(app.status!==200)return {status:'provider_error',httpStatus:app.status,stage};const matches=app.body?.data?.filter(x=>x.id==='6474899820'&&x.attributes?.bundleId==='com.paw.customer');if(matches?.length!==1||app.body?.links?.next)return {status:'app_identity_mismatch',stage};const result=await appleReadiness(read,'6474899820');return {...result,stage};
 }catch{return {status:'unavailable',stage}}}
 async function ga(){try{
  const value=env('PAWAPP_TEST_GOOGLE_ANALYTICS_SERVICE_ACCOUNT_JSON');if(!value)return unavailable('configuration_required');const cfg=JSON.parse(value);if(cfg.type!=='service_account'||cfg.project_id!=='pawapp-kw'||cfg.client_email!=='pawapp-crm-analytics@pawapp-kw.iam.gserviceaccount.com'||typeof cfg.private_key!=='string')return unavailable('configuration_mismatch');
  const alg={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},key=await crypto.subtle.importKey('pkcs8',der(cfg.private_key),alg,false,['sign']);const now=Math.floor(Date.now()/1000);
  const assertion=await jwt(key,{alg:'RS256',typ:'JWT'},{iss:cfg.client_email,scope:'https://www.googleapis.com/auth/analytics.readonly',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+300},alg);
  const tok=await request('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});if(tok.status!==200||typeof tok.body?.access_token!=='string')return {status:'token_error',httpStatus:tok.status};
  const range={startDate:'28daysAgo',endDate:'yesterday'};const r=await request('https://analyticsdata.googleapis.com/v1beta/properties/510440859:runReport',{method:'POST',headers:{Authorization:'Bearer '+tok.body.access_token,'Content-Type':'application/json'},body:JSON.stringify({dateRanges:[range],dimensions:[{name:'streamId'}],metrics:metrics.map(name=>({name})),dimensionFilter:{filter:{fieldName:'streamId',inListFilter:{values:Object.values(streams)}}},limit:10})});if(r.status!==200)return {status:'provider_error',httpStatus:r.status};
  return {status:'report_available',range:'last_28_complete_days',timeZone:r.body?.metadata?.timeZone??null,...gaRows(r.body)};
 }catch{return unavailable('unavailable')}}
 return async req=>{
  if(env('SUPABASE_URL')!==project||!env('SUPABASE_ANON_KEY'))return reply({ok:false,status:'environment_error'},503);
  if(req.headers.get('origin')&&req.headers.get('origin')!==origin)return reply({ok:false,status:'forbidden'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});if(req.method!=='POST')return reply({ok:false,status:'method'},405);
  const auth=req.headers.get('authorization')||'';if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth)||auth.length>8192)return reply({ok:false,status:'unauthorized'},401);
  try{const access=await request(project+'/rest/v1/rpc/can_test_manage_marketing',{method:'POST',headers:{Authorization:auth,apikey:env('SUPABASE_ANON_KEY'),'Content-Type':'application/json'},body:'{}'});if(access.status!==200||access.body!==true)return reply({ok:false,status:'forbidden'},403);}catch{return reply({ok:false,status:'authorization_unavailable'},503)}
  const [a,g]=await Promise.all([apple(),ga()]);console.info('PAWAPP_APP_ANALYTICS_STATUS '+JSON.stringify({appleStatus:a.status,appleStage:a.stage??null,appleHttp:Number.isInteger(a.httpStatus)?a.httpStatus:null,segmentHostStatus:a.segmentHostStatus??null,gaStatus:g.status,gaHttp:Number.isInteger(g.httpStatus)?g.httpStatus:null}));return reply({ok:true,checkedAt:new Date().toISOString(),apple:a,ga:g,android:{status:'not_verified'}});
 };
}

if(import.meta.main)Deno.serve(createHandler(name=>Deno.env.get(name)));
