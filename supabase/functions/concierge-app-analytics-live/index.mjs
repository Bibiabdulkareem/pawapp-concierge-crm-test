import {readAppleCounts,storageError} from './store-readers.mjs';
// Never returns signed URL, credentials, path, or query; never downloads a segment.
export function segmentHosts(response){
 if(response?.status!==200||response.body?.links?.next||!Array.isArray(response.body?.data)||response.body.data.length===0||response.body.data.length>30)return {segmentHostStatus:'unavailable'};
 const hosts=new Set();
 try{for(const segment of response.body.data){const u=new URL(segment.attributes.url);if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(u.hostname))throw Error('host');hosts.add(u.hostname);}
 return {segmentHostStatus:'observed_not_approved',segmentHosts:[...hosts].sort()};
 }catch{return {segmentHostStatus:'invalid'};}
}

const DAY=86400000;
const dateString=n=>new Date(n).toISOString().slice(0,10);
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&dateString(Date.parse(v))===v;
const daysBetween=(from,to)=>Math.round((Date.parse(to)-Date.parse(from))/DAY)+1;
export function validateReportRange(value,now=new Date()){
 if(!value||typeof value!=='object'||Array.isArray(value)||!validDate(value.from)||!validDate(value.to))throw Error('range');
 const {from,to}=value,days=daysBetween(from,to),today=dateString(+now+3*3600000);
 if(days<1||days>366||to>=today||from<'2024-01-01')throw Error('range');
 return {from,to};
}
const safeSum=(a,b)=>{const n=a+b;if(!Number.isSafeInteger(n)||n<0)throw Error('count');return n;};
const coverage=(range,reportedDays,firstDate,lastDate)=>{const expectedDays=daysBetween(range.from,range.to);return {range,reportedDays,expectedDays,firstDate,lastDate,coverage:reportedDays===expectedDays&&firstDate===range.from&&lastDate===range.to?'complete':'partial'};};
async function boundedMap(items,limit,run,deadline=Date.now()+45000){
 const out=new Array(items.length);let next=0;
 await Promise.all(Array.from({length:Math.min(limit,items.length)},async()=>{while(next<items.length&&Date.now()<deadline){const i=next++;out[i]=await run(items[i]);}}));
 return out;
}
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(id);
const empty=(status,extra={})=>({status,firstTimeDownloads:null,redownloads:null,...extra});
export async function appleReadiness(read,appId,fetcher=fetch,range=null){
 const list=async path=>{const r=await read(path);if(r.status!==200||!Array.isArray(r.body?.data))return {error:empty('provider_error',{httpStatus:r.status})};if(r.body.links?.next)return {error:empty('incomplete_response')};return {rows:r.body.data};};
 let q=await list('/v1/apps/'+appId+'/analyticsReportRequests?limit=200');if(q.error)return q.error;
 if(range){
  const ongoing=q.rows.filter(x=>x.attributes?.accessType==='ONGOING'&&x.attributes?.stoppedDueToInactivity===false&&validId(x.id));
  const snapshots=q.rows.filter(x=>x.attributes?.accessType==='ONE_TIME_SNAPSHOT'&&validId(x.id));
  const requests=[...snapshots.slice(0,2),...ongoing];
  const deadline=Date.now()+45000;const collected=[];
  let historicalCatalog=false;
  for(const req of requests){
   if(Date.now()>=deadline)break;
   const catalog=await list('/v1/analyticsReportRequests/'+req.id+'/reports?limit=200');if(catalog.error)continue;
   const reports=catalog.rows.filter(x=>['app store downloads standard','app downloads standard'].includes(String(x.attributes?.name??'').trim().toLowerCase())&&validId(x.id));
   if(reports.length!==1)continue;
   const instances=await list('/v1/analyticsReports/'+reports[0].id+'/instances?filter[granularity]=DAILY&limit=200');if(instances.error)continue;
   const historic=req.attributes.accessType==='ONE_TIME_SNAPSHOT';
   if(historic&&instances.rows.length)historicalCatalog=true;
   const candidates=instances.rows.filter(x=>validId(x.id)&&x.attributes?.granularity==='DAILY'&&validDate(x.attributes.processingDate)&&dateString(Date.parse(x.attributes.processingDate)-2*DAY)>=range.from&&(historic||dateString(Date.parse(x.attributes.processingDate)-2*DAY)<=range.to)).sort((a,b)=>b.attributes.processingDate.localeCompare(a.attributes.processingDate)).slice(0,historic?12:35);
   collected.push(...candidates.map(x=>({instance:x,historic})));
  }
  const seenIds=new Set();
  const unique=collected.filter(x=>{if(seenIds.has(x.instance.id))return false;seenIds.add(x.instance.id);return true;});
  const results=await boundedMap(unique,3,async({instance,historic})=>{
   try{
    const seg=await read('/v1/analyticsReportInstances/'+instance.id+'/segments?limit=200');
    const day=dateString(Date.parse(instance.attributes.processingDate)-2*DAY);
    const result=await readAppleCounts({instances:[instance],appId,segments:seg,fetcher,partitionRange:historic?range:{from:day,to:day}});
    return result.status==='counts_available'?result.partitions:[];
   }catch{return [];}
  },deadline);
  const result=summarizeApplePartitions(results.filter(Boolean).flat(),range);
  return {...result,historyStatus:result.coverage==='complete'?'complete':snapshots.length?(historicalCatalog?'snapshot_available_partial':'snapshot_pending_or_unavailable'):'snapshot_required'};
 }
 const active=q.rows.filter(x=>x.attributes?.accessType==='ONGOING'&&x.attributes?.stoppedDueToInactivity===false&&validId(x.id));
 if(!active.length)return empty('no_active_request');if(active.length!==1)return empty('ambiguous_report');
 q=await list('/v1/analyticsReportRequests/'+active[0].id+'/reports?limit=200');if(q.error)return q.error;
 const reports=q.rows.filter(x=>['app store downloads standard','app downloads standard'].includes(String(x.attributes?.name??'').trim().toLowerCase())&&validId(x.id));
 if(!reports.length){console.info('PAWAPP_APPLE_CATALOG '+JSON.stringify({count:q.rows.length,downloadNames:q.rows.map(v=>v.attributes?.name).filter(v=>typeof v==='string'&&v.length<100&&/^[A-Za-z -]+$/.test(v)&&/download/i.test(v)).slice(0,20)}));return empty('awaiting_report');}if(reports.length!==1)return empty('ambiguous_report');
 q=await list('/v1/analyticsReports/'+reports[0].id+'/instances?filter[granularity]=DAILY&limit=200');if(q.error)return q.error;
 const daily=q.rows.filter(x=>validId(x.id)&&x.attributes?.granularity==='DAILY'&&/^\d{4}-\d{2}-\d{2}$/.test(x.attributes?.processingDate??'')).sort((a,b)=>b.attributes.processingDate.localeCompare(a.attributes.processingDate));
 if(!daily.length)return empty('awaiting_daily_instance');
 if(range)return await appleRangeCounts(read,daily,appId,fetcher,range);
 const latest=daily[0],base={latestProcessingDate:latest.attributes.processingDate,instanceCount:daily.length};
 if(daily.filter(x=>x.attributes.processingDate===base.latestProcessingDate).length!==1)return empty('report_available',{...base,segmentHostStatus:'ambiguous_instance'});
 try{const seg=await read('/v1/analyticsReportInstances/'+latest.id+'/segments?limit=200');const result=await readAppleCounts({instances:daily,appId,segments:seg,fetcher});if(result.status==='segment_host_unverified'){const observed=segmentHosts(seg);console.info('PAWAPP_APPLE_HOST_REVIEW '+JSON.stringify({hosts:(observed.segmentHosts??[]).slice(0,10)}));}return {...base,...result};}catch{return empty('report_available',{...base,segmentHostStatus:'unavailable'});}
}
// Standard Apple download reports expose finalized daily partitions at processingDate +0,
// with the actual event date two days earlier. Never add repeated processing instances.
export async function appleRangeCounts(read,instances,appId,fetcher,range){
 const groups=new Map();
 for(const item of instances){
  if(item.attributes?.granularity!=='DAILY'||!validId(item.id)||!validDate(item.attributes.processingDate))continue;
  const day=dateString(Date.parse(item.attributes.processingDate)-2*DAY);
  if(day<range.from||day>range.to)continue;
  const group=groups.get(day)||[];group.push(item);groups.set(day,group);
 }
 const candidates=[...groups.entries()].filter(([,items])=>items.length===1).sort((a,b)=>b[0].localeCompare(a[0])).slice(0,35);
 const results=await boundedMap(candidates,3,async([day,items])=>{
  try{
   const seg=await read('/v1/analyticsReportInstances/'+items[0].id+'/segments?limit=200');
   const result=await readAppleCounts({instances:items,appId,segments:seg,fetcher});
   return result.status==='counts_available'&&result.reportDate===day?result:null;
  }catch{return null;}
 });
 const good=results.filter(Boolean).sort((a,b)=>a.reportDate.localeCompare(b.reportDate));
 const meta=coverage(range,good.length,good[0]?.reportDate??null,good.at(-1)?.reportDate??null);
 if(!good.length)return empty('no_complete_partition',meta);
 let first=0,redownloads=0;
 for(const v of good){first=safeSum(first,v.firstTimeDownloads);redownloads=safeSum(redownloads,v.redownloads);}
 return {status:'counts_available',firstTimeDownloads:first,redownloads,totalDownloads:safeSum(first,redownloads),reportDate:meta.lastDate,...meta};
}
export function summarizeApplePartitions(partitions,range){
 const selected=new Map();
 for(const p of partitions){
  if(!validDate(p.from)||p.from!==p.to||!validDate(p.processingDate)||p.from<range.from||p.to>range.to||![p.firstTimeDownloads,p.redownloads,p.totalDownloads].every(x=>Number.isSafeInteger(x)&&x>=0)||safeSum(p.firstTimeDownloads,p.redownloads)!==p.totalDownloads)continue;
  const old=selected.get(p.from);
  if(!old||p.processingDate>old.processingDate)selected.set(p.from,p);
  else if(p.processingDate===old.processingDate&&(p.firstTimeDownloads!==old.firstTimeDownloads||p.redownloads!==old.redownloads))selected.set(p.from,{...old,conflict:true});
 }
 const good=[...selected.values()].filter(p=>!p.conflict).sort((a,b)=>a.from.localeCompare(b.from));
 const meta=coverage(range,good.length,good[0]?.from??null,good.at(-1)?.to??null);
 if(!good.length)return empty('no_complete_partition',meta);
 let first=0,redownloads=0;
 for(const p of good){first=safeSum(first,p.firstTimeDownloads);redownloads=safeSum(redownloads,p.redownloads);}
 return {status:'counts_available',firstTimeDownloads:first,redownloads,totalDownloads:safeSum(first,redownloads),reportDate:meta.lastDate,...meta};
}
export async function requestAppleHistory(read,write,appId){
 if(appId!=='6474899820')return {status:'app_identity_mismatch'};
 const r=await read('/v1/apps/'+appId+'/analyticsReportRequests?limit=200');
 if(r.status!==200||!Array.isArray(r.body?.data)||r.body.links?.next)return {status:'snapshot_check_failed',httpStatus:r.status};
 if(r.body.data.some(x=>x.attributes?.accessType==='ONE_TIME_SNAPSHOT'))return {status:'snapshot_exists'};
 const created=await write({data:{type:'analyticsReportRequests',attributes:{accessType:'ONE_TIME_SNAPSHOT'},relationships:{app:{data:{type:'apps',id:appId}}}}});
 if(created.status===201&&validId(created.body?.data?.id)&&created.body.data.attributes?.accessType==='ONE_TIME_SNAPSHOT')return {status:'snapshot_requested'};
 return {status:created.status===409?'snapshot_conflict':created.status===403?'snapshot_permission_required':'snapshot_request_failed',httpStatus:created.status};
}
export const metrics=['activeUsers','newUsers','sessions','engagedSessions','eventCount'];
export const streams={ios:'12354474373',android:'12354398966'};
export function gaRows(report,{allowQuality=false,ids=Object.values(streams)}={}){
 if(!report||report.metadata?.dataLossFromOtherRow||report.metadata?.dataTruncationReasons?.length||report.metadata?.schemaRestrictionResponse?.activeMetricRestrictions?.length||(!allowQuality&&(report.metadata?.subjectToThresholding||report.metadata?.samplingMetadatas?.length)))throw Error('incomplete report');
 if(report.dimensionHeaders?.length!==1||report.dimensionHeaders[0].name!=='streamId'||report.metricHeaders?.map(x=>x.name).join(',')!==metrics.join(','))throw Error('schema');
 const rows=report.rows??[];if(!Array.isArray(rows)||(report.rowCount??0)!==rows.length||rows.length>2)throw Error('rows');
 const out={ios:null,android:null};
 for(const row of rows){const id=row.dimensionValues?.[0]?.value,platform=Object.keys(streams).find(k=>streams[k]===id);if(!platform||!ids.includes(id)||out[platform]||row.dimensionValues?.length!==1||row.metricValues?.length!==metrics.length)throw Error('stream');const vals=row.metricValues.map(x=>{if(!/^\d+$/.test(x.value)||!Number.isSafeInteger(Number(x.value)))throw Error('value');return Number(x.value)});out[platform]=Object.fromEntries(metrics.map((k,i)=>[k,vals[i]]));}
 return out;
}

export async function gaRangeReport(run,selected=null){
 const range=selected?{startDate:selected.from,endDate:selected.to}:{startDate:'28daysAgo',endDate:'yesterday'};
 const out={range:selected||'last_28_complete_days',ios:null,android:null,quality:{ios:'unavailable',android:'unavailable'},timeZone:null};
 const quality=m=>m?.samplingMetadatas?.length?(m?.subjectToThresholding?'sampled_thresholded':'sampled'):(m?.subjectToThresholding?'thresholded':'complete');
 const query=ids=>({dateRanges:[range],dimensions:[{name:'streamId'}],metrics:metrics.map(name=>({name})),dimensionFilter:{filter:{fieldName:'streamId',inListFilter:{values:ids}}},limit:10});
 async function attempt(ids){
  try{const r=await run(query(ids));if(r.status!==200)return {httpStatus:r.status,reason:'provider_error'};
   return {values:gaRows(r.body,{allowQuality:true,ids}),quality:quality(r.body.metadata),timeZone:r.body.metadata?.timeZone??null};
  }catch{return {reason:'invalid_or_incomplete_response'};}
 }
 const combined=await attempt(Object.values(streams));
 function assign(k,v){if(!v?.values?.[k]||(out[k]&&out.quality[k]==='complete')||(out[k]&&v.quality!=='complete')||(out.timeZone&&v.timeZone&&out.timeZone!==v.timeZone))return;out[k]=v.values[k];out.quality[k]=v.quality;out.timeZone=out.timeZone||v.timeZone||null;}
 for(const k of Object.keys(streams))assign(k,combined);
 // Retry a failed or sampled request at the original full range. Never retry a
 // thresholded report to infer suppressed results or sum period-unique users.
 if((!combined.values||combined.quality==='sampled')&&![401,403,429].includes(combined.httpStatus)){
  for(const [k,v] of await Promise.all(Object.entries(streams).map(async([k,id])=>[k,await attempt([id])])))assign(k,v);
 }
 const n=Object.keys(streams).filter(k=>out[k]).length;
 return {...out,status:n===2&&Object.values(out.quality).every(x=>x==='complete')?'report_available':n?'partial_report':combined.httpStatus?'provider_error':'unavailable',...(!n?{httpStatus:combined.httpStatus??null,reason:combined.reason??'no_verified_rows'}:{})};
}
// Read-only diagnostic: only verified PawApp Customer Android streams, aggregate events.
export async function diagnoseAndroidTracking(list,run,range){
 const eventNames=['first_open','session_start','user_engagement'];
 const base={range,configuredStream:'unknown',streams:[]};
 let catalog;
 try{catalog=await list();}catch{return {...base,status:'catalog_unavailable'};}
 if(catalog.status!==200)return {...base,status:'catalog_unavailable',httpStatus:catalog.status};
 const items=catalog.body?.dataStreams??[];
 if(!Array.isArray(items)||items.length>200||catalog.body?.nextPageToken)return {...base,status:'catalog_incomplete'};
 const ids=new Set(),matching=[];let configuredStream='not_found';
 for(const item of items){
  const id=typeof item?.name==='string'?item.name.match(/^properties\/510440859\/dataStreams\/(\d+)$/)?.[1]:null;
  if(!id||ids.has(id))return {...base,status:'catalog_unverified'};
  ids.add(id);
  const match=item.type==='ANDROID_APP_DATA_STREAM'&&item.androidAppStreamData?.packageName==='com.paw.customer'&&typeof item.androidAppStreamData.firebaseAppId==='string'&&item.androidAppStreamData.firebaseAppId.length>0;
  if(id===streams.android)configuredStream=match?'matches':'wrong_app_or_type';
  if(match)matching.push({id,events:Object.fromEntries(eventNames.map(k=>[k,null]))});
 }
 const out={range,configuredStream,streams:matching};
 if(!matching.length)return {...out,status:'no_matching_stream'};
 if(matching.length>20)return {...out,streams:[],status:'catalog_incomplete'};
 try{
  const r=await run({dateRanges:[{startDate:range.from,endDate:range.to}],dimensions:[{name:'streamId'},{name:'eventName'}],metrics:[{name:'eventCount'}],dimensionFilter:{andGroup:{expressions:[{filter:{fieldName:'streamId',inListFilter:{values:matching.map(x=>x.id)}}},{filter:{fieldName:'eventName',inListFilter:{values:eventNames}}}]}},limit:60});
  if(r.status!==200)return {...out,status:'events_unavailable',httpStatus:r.status};
  const b=r.body,m=b?.metadata;
  if(m?.subjectToThresholding||m?.samplingMetadatas?.length||m?.dataLossFromOtherRow||m?.dataTruncationReasons?.length||m?.schemaRestrictionResponse?.activeMetricRestrictions?.length)return {...out,status:'events_limited'};
  const rows=b?.rows??[];
  if(b?.dimensionHeaders?.map(x=>x.name).join(',')!=='streamId,eventName'||b?.metricHeaders?.map(x=>x.name).join(',')!=='eventCount'||!Array.isArray(rows)||(b.rowCount??0)!==rows.length||rows.length>60)throw Error('schema');
  const values=new Map();
  for(const row of rows){const id=row.dimensionValues?.[0]?.value,k=row.dimensionValues?.[1]?.value,v=row.metricValues?.[0]?.value,key=id+'|'+k;if(row.dimensionValues?.length!==2||row.metricValues?.length!==1||!matching.some(x=>x.id===id)||!eventNames.includes(k)||typeof v!=='string'||!/^\d+$/.test(v)||!Number.isSafeInteger(+v)||values.has(key))throw Error('row');values.set(key,+v);}
  return {...out,status:'report_available',streams:matching.map(x=>({id:x.id,events:Object.fromEntries(eventNames.map(k=>[k,values.get(x.id+'|'+k)??null]))}))};
 }catch{return {...out,status:'events_unverified'};}
}
const project='https://faireklbtnbcvvgiyyxd.supabase.co',origin='https://bibiabdulkareem.github.io';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...headers,'Content-Type':'application/json'}});
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const enc=x=>b64(new TextEncoder().encode(JSON.stringify(x)));
const der=pem=>Uint8Array.from(atob(pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'')),c=>c.charCodeAt(0));
async function jwt(key,header,claims,algorithm){const m=enc(header)+'.'+enc(claims);return m+'.'+b64(new Uint8Array(await crypto.subtle.sign(algorithm,key,new TextEncoder().encode(m))));}
export function createHandler(env,fetcher=fetch){
 const request=async(url,init={})=>{const r=await fetcher(url,{...init,redirect:'error',signal:AbortSignal.timeout(10000)});return {status:r.status,body:await r.json().catch(()=>null)};};
 const unavailable=status=>({status});
 async function apple(range,historyAction=false){let stage='configuration';try{
  const pem=env('PAWAPP_LIVE_APPLE_PRIVATE_KEY'),kid=env('PAWAPP_LIVE_APPLE_KEY_ID'),iss=env('PAWAPP_LIVE_APPLE_ISSUER_ID');if(!pem||!kid||!iss)return {status:'configuration_required',stage};stage='private_key_import';
  const key=await crypto.subtle.importKey('pkcs8',der(pem),{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
  const read=async path=>{stage=path.startsWith('/v1/apps?')?'app_identity':path.startsWith('/v1/apps/')?'report_requests':path.startsWith('/v1/analyticsReportRequests/')?'report_catalog':path.startsWith('/v1/analyticsReports/')?'report_instances':path.startsWith('/v1/analyticsReportInstances/')?'report_segments':'report_unknown';const now=Math.floor(Date.now()/1000);const token=await jwt(key,{alg:'ES256',kid,typ:'JWT'},{iss,iat:now,exp:now+300,aud:'appstoreconnect-v1',scope:['GET '+decodeURI(path)]},{name:'ECDSA',hash:'SHA-256'});return request('https://api.appstoreconnect.apple.com'+path,{headers:{Authorization:'Bearer '+token,Accept:'application/json'}});};
  const app=await read('/v1/apps?filter[bundleId]=com.paw.customer');if(app.status!==200)return {status:'provider_error',httpStatus:app.status,stage};const matches=app.body?.data?.filter(x=>x.id==='6474899820'&&x.attributes?.bundleId==='com.paw.customer');if(matches?.length!==1||app.body?.links?.next)return {status:'app_identity_mismatch',stage};if(historyAction){
   const write=async body=>{
    const path='/v1/analyticsReportRequests',now=Math.floor(Date.now()/1000);
    const token=await jwt(key,{alg:'ES256',kid,typ:'JWT'},{iss,iat:now,exp:now+300,aud:'appstoreconnect-v1'},{name:'ECDSA',hash:'SHA-256'});
    return request('https://api.appstoreconnect.apple.com'+path,{method:'POST',headers:{Authorization:'Bearer '+token,Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify(body)});
   };
   return await requestAppleHistory(read,write,'6474899820');
  }
  const result=await appleReadiness(read,'6474899820',fetcher,range);return {...result,stage};
 }catch{return {status:'unavailable',stage}}}
 async function ga(selected,diagnostic=false){try{
  const value=env('PAWAPP_LIVE_GOOGLE_ANALYTICS_SERVICE_ACCOUNT_JSON');if(!value)return unavailable('configuration_required');const cfg=JSON.parse(value);if(cfg.type!=='service_account'||cfg.project_id!=='pawapp-kw'||cfg.client_email!=='pawapp-crm-analytics@pawapp-kw.iam.gserviceaccount.com'||typeof cfg.private_key!=='string')return unavailable('configuration_mismatch');
  const alg={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},key=await crypto.subtle.importKey('pkcs8',der(cfg.private_key),alg,false,['sign']);const now=Math.floor(Date.now()/1000);
  const assertion=await jwt(key,{alg:'RS256',typ:'JWT'},{iss:cfg.client_email,scope:'https://www.googleapis.com/auth/analytics.readonly',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+300},alg);
  const tok=await request('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});if(tok.status!==200||typeof tok.body?.access_token!=='string')return {status:'token_error',httpStatus:tok.status};
  const run=query=>request('https://analyticsdata.googleapis.com/v1beta/properties/510440859:runReport',{method:'POST',headers:{Authorization:'Bearer '+tok.body.access_token,'Content-Type':'application/json'},body:JSON.stringify(query)});
  if(diagnostic)return await diagnoseAndroidTracking(()=>request('https://analyticsadmin.googleapis.com/v1beta/properties/510440859/dataStreams?pageSize=200',{headers:{Authorization:'Bearer '+tok.body.access_token}}),run,selected);
  return await gaRangeReport(run,selected);
 }catch{return unavailable('unavailable')}}
 async function play(range){try{
 const value=env('PAWAPP_LIVE_GOOGLE_ANALYTICS_SERVICE_ACCOUNT_JSON');if(!value)return unavailable('configuration_required');const cfg=JSON.parse(value);if(cfg.type!=='service_account'||cfg.project_id!=='pawapp-kw'||cfg.client_email!=='pawapp-crm-analytics@pawapp-kw.iam.gserviceaccount.com'||typeof cfg.private_key!=='string')return unavailable('configuration_mismatch');
 const alg={name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},key=await crypto.subtle.importKey('pkcs8',der(cfg.private_key),alg,false,['sign']);const now=Math.floor(Date.now()/1000);
 const assertion=await jwt(key,{alg:'RS256',typ:'JWT'},{iss:cfg.client_email,scope:'https://www.googleapis.com/auth/devstorage.read_only',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+300},alg);
 const tok=await request('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});if(tok.status!==200||typeof tok.body?.access_token!=='string')return {status:'token_error',httpStatus:tok.status};
 return await readPlayReports(fetcher,tok.body.access_token,new Date(),range);
 }catch{return unavailable('unavailable')}}
 return async req=>{
  if(env('SUPABASE_URL')!==project||!env('SUPABASE_ANON_KEY'))return reply({ok:false,status:'environment_error'},503);
  if(req.headers.get('origin')&&req.headers.get('origin')!==origin)return reply({ok:false,status:'forbidden'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});if(req.method!=='POST')return reply({ok:false,status:'method'},405);
  const auth=req.headers.get('authorization')||'';if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth)||auth.length>8192)return reply({ok:false,status:'unauthorized'},401);
  try{const access=await request(project+'/rest/v1/rpc/can_test_manage_marketing',{method:'POST',headers:{Authorization:auth,apikey:env('SUPABASE_ANON_KEY'),'Content-Type':'application/json'},body:'{}'});if(access.status!==200||access.body!==true)return reply({ok:false,status:'forbidden'},403);}catch{return reply({ok:false,status:'authorization_unavailable'},503)}
  let range=null,action=null;try{const raw=await req.text();if(raw.length>4096)throw Error('body');const body=raw?JSON.parse(raw):{};if(!body||typeof body!=='object'||Array.isArray(body))throw Error('body');if(Object.hasOwn(body,'range'))range=validateReportRange(body.range);if(Object.hasOwn(body,'action')){if(!((body.action==='request_apple_history'&&range===null)||(body.action==='diagnose_android_tracking'&&range!==null)))throw Error('action');action=body.action;}}catch{return reply({ok:false,status:'invalid_range'},400);}
  if(action!==null){
   try{const a=await request(project+'/rest/v1/rpc/is_test_admin',{method:'POST',headers:{Authorization:auth,apikey:env('SUPABASE_ANON_KEY'),'Content-Type':'application/json'},body:'{}'});if(a.status!==200||a.body!==true)return reply({ok:false,status:'forbidden'},403);}catch{return reply({ok:false,status:'authorization_unavailable'},503);}
   if(action==='diagnose_android_tracking')return reply({ok:true,diagnostic:await ga(range,true)});
   return reply({ok:true,history:await apple(null,true)});
  }
  const [a,g,playResult]=await Promise.all([apple(range),ga(range),play(range)]);console.info('PAWAPP_APP_ANALYTICS_STATUS '+JSON.stringify({appleStatus:a.status,appleStage:a.stage??null,appleHttp:Number.isInteger(a.httpStatus)?a.httpStatus:null,segmentHostStatus:a.segmentHostStatus??null,appleReportDate:a.reportDate??null,appleHistoryStatus:a.historyStatus??null,appleReportedDays:a.reportedDays??null,gaStatus:g.status,gaHttp:Number.isInteger(g.httpStatus)?g.httpStatus:null,gaReason:g.reason??null,gaQuality:g.quality??null,playStatus:playResult.status,playHttp:playResult.httpStatus??null,playReports:Object.fromEntries(Object.entries(playResult.reports??{}).map(([k,v])=>[k,{status:v.status,httpStatus:v.httpStatus??null,reportedDays:v.reportedDays??null,reason:v.reason??null}]))}));return reply({ok:true,checkedAt:new Date().toISOString(),...(range?{range}:{}),apple:a,ga:g,android:playResult});
 };
}

if(import.meta.main)Deno.serve(createHandler(name=>Deno.env.get(name)));

export function parsePlay(bytes, month, kind, range=null) {
 const pkg='com.paw.customer';
 let fields=kind==='installs'?['Daily Device Installs','Daily User Installs','Daily Device Uninstalls']:['Store listing visitors','Store listing acquisitions'];
 const sample=bytes.slice(0,32);
 const looks16=p=>sample.length>=8&&sample.length%2===0&&Array.from(sample).every((v,i)=>i%2===p?v===0:v>=32&&v<=126);
 const enc=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':looks16(1)?'utf-16le':looks16(0)?'utf-16be':'utf-8';
 const csv=new TextDecoder(enc,{fatal:true}).decode(bytes);
 const rows=[];let r=[],c='',q=false,closed=false;
 for(let i=0;i<csv.length;i++){const ch=csv[i];if(q){if(ch==='"'){if(csv[i+1]==='"'){c+='"';i++;}else{q=false;closed=true;}}else c+=ch;continue;}if(closed&&!/[\r\n,]/.test(ch))throw Error('csv');if(ch==='"'){if(c||closed)throw Error('csv');q=true;}else if(ch===','){r.push(c);c='';closed=false;}else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&csv[i+1]==='\n')i++;r.push(c);rows.push(r);r=[];c='';closed=false;}else c+=ch;}
 if(q)throw Error('csv');if(r.length||c||closed){r.push(c);rows.push(r);}
 const h=(rows.shift()||[]).map(x=>x.trim().toLowerCase().replace(/\s+/g,' ').replace(/\s*\/\s*/g,'/').replace(/^store-listing /,'store listing ')).map(x=>kind==='installs'&&x==='daily device uninstallations'?'daily device uninstalls':x);if(new Set(h).size!==h.length)throw Error('header');
 if(kind==='store_performance'){fields=fields.filter(x=>h.includes(x.toLowerCase()));if(!fields.length)throw Error('schema');}
 const ci=h.indexOf('country')>=0?h.indexOf('country'):h.indexOf('country/region');const ix=[h.indexOf('date'),h.indexOf('package name'),ci,...fields.map(x=>h.indexOf(x.toLowerCase()))];if(ix.some(i=>i<0))throw Error('schema');
 const dates=new Set(),seen=new Set(),sums=fields.map(()=>0);
 for(const row of rows){if(row.length===1&&!row[0])continue;const day=row[ix[0]],country=row[ix[2]];if(row.length!==h.length||row[ix[1]]!==pkg||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!day.startsWith(month+'-')||!/^([A-Z]{2}|Other|Unknown)$/.test(country))throw Error('identity');const dt=new Date(day+'T00:00:00Z');if(!Number.isFinite(+dt)||dt.toISOString().slice(0,10)!==day)throw Error('date');const k=day+'|'+country;if(seen.has(k))throw Error('duplicate');seen.add(k);if(range&&(day<range.from||day>range.to))continue;dates.add(day);for(let i=0;i<fields.length;i++){const v=row[ix[i+3]];if(!/^\d+$/.test(v)||!Number.isSafeInteger(+v)||!Number.isSafeInteger(sums[i]+ +v))throw Error('count');sums[i]+= +v;}}
 if(!dates.size)return {status:'empty_report'};
 const days=[...dates].sort();return {status:'report_available',reportedDays:days.length,firstDate:days[0],lastDate:days.at(-1),counts:Object.fromEntries(fields.map((x,i)=>[x,sums[i]]))};
}
async function readPlayMonth(fetcher,token,month,range=null){
 const stamp=month.replace('-','');
 const base='https://storage.googleapis.com/storage/v1/b/pubsite_prod_7232787506024953012/o/';
 const specs=range?[['installs','country'],['store_performance','country']]:[['installs','country'],['store_performance','country'],['crashes','app_version'],['ratings','country']];
 const pairs=await Promise.all(specs.map(async([kind,dim])=>{let stage='metadata_request_failed';try{
 const name='stats/'+kind+'/'+kind+'_com.paw.customer_'+stamp+'_'+dim+'.csv',url=base+encodeURIComponent(name),init={headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(10000)};
 const meta=await fetcher(url+'?fields=name,size,generation,contentEncoding',init);if(meta.status!==200)return [kind,await storageError(meta)];stage='metadata_decode_failed';const m=await meta.json();if(m.name!==name||!/^\d+$/.test(m.size)||!/^\d+$/.test(m.generation)||+m.size<1||+m.size>8388608)return [kind,{status:'invalid_metadata'}];
 if(kind==='crashes'||kind==='ratings')return [kind,{status:'file_available'}];
 stage='media_request_failed';const res=await fetcher(url.replace('https://storage.googleapis.com/storage/v1/','https://storage.googleapis.com/download/storage/v1/')+'?alt=media&generation='+m.generation,{...init,signal:AbortSignal.timeout(12000)});if(res.status!==200)return [kind,await storageError(res)];stage='media_read_failed';if(!res.body)throw Error('body');const reader=res.body.getReader(),parts=[];let size=0;try{while(true){const x=await reader.read();if(x.done)break;size+=x.value.length;if(size>8388608){stage='media_size_limit';await reader.cancel();throw Error('size');}parts.push(x.value);}}finally{reader.releaseLock();}const bytes=new Uint8Array(size);let off=0;for(const part of parts){bytes.set(part,off);off+=part.length;}
 const encoding=String(m.contentEncoding??'').trim().toLowerCase(),storedEncoding=res.headers.get('x-goog-stored-content-encoding'),storedSize=res.headers.get('x-goog-stored-content-length'),generation=res.headers.get('x-goog-generation');
 stage='media_size_mismatch';
 if(res.headers.has('content-range')||(generation!==null&&generation!==m.generation)||(storedSize!==null&&(!/^\d+$/.test(storedSize)||Number(storedSize)!==Number(m.size)))||(storedEncoding!==null&&encoding==='gzip'&&storedEncoding.toLowerCase()!=='gzip'))throw Error('storage evidence');
 let reportBytes=bytes;
 const gzip=bytes[0]===31&&bytes[1]===139;
 if(encoding==='gzip'){
   if(gzip){
     if(size!==Number(m.size))throw Error('compressed size');
     stage='media_decompression_failed';
     const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
     const decoder=stream.getReader(),decoded=[];let total=0;
     try{while(true){const item=await decoder.read();if(item.done)break;total+=item.value.length;if(total>8388608){stage='media_size_limit';await decoder.cancel();throw Error('size');}decoded.push(item.value);}}finally{decoder.releaseLock();}
     reportBytes=new Uint8Array(total);let offset=0;for(const part of decoded){reportBytes.set(part,offset);offset+=part.length;}
   }else if(size!==Number(m.size)){
     // Cloud Storage can serve a decoded representation. Require matching stored size
     // and encoding evidence rather than comparing compressed and uncompressed sizes.
     if(storedEncoding?.toLowerCase()!=='gzip'||storedSize===null||Number(storedSize)!==Number(m.size))throw Error('unverified transcoding');
   }
 }else if(size!==Number(m.size)||gzip||(encoding&&encoding!=='identity'))throw Error('size');
 stage='csv_parse_failed';return [kind,parsePlay(reportBytes,month,kind,range)];
 }catch(e){const allowed=new Set(['csv','header','schema','identity','date','duplicate','count']);const reason=stage==='csv_parse_failed'&&allowed.has(e?.message)?'csv_'+e.message:stage;return [kind,{status:'unavailable',reason}];}}));
 const reports=Object.fromEntries(pairs),n=['installs','store_performance'].filter(k=>reports[k].status==='report_available').length;return {status:n===2?'report_available':n?'partial_report':'provider_error',month,reports};
}

export async function readPlayReports(fetcher,token,now=new Date(),range=null){
 if(!range){
  const stable=new Date(+now-7*DAY),month=dateString(Date.UTC(stable.getUTCFullYear(),stable.getUTCMonth()-1,1)).slice(0,7);
  return readPlayMonth(fetcher,token,month);
 }
 const months=[];
 let cursor=new Date(range.from+'T00:00:00Z');cursor.setUTCDate(1);
 while(cursor.toISOString().slice(0,7)<=range.to.slice(0,7)&&months.length<13){
  months.push(cursor.toISOString().slice(0,7));cursor.setUTCMonth(cursor.getUTCMonth()+1);
 }
 const results=await boundedMap(months,3,month=>readPlayMonth(fetcher,token,month,range));
 const reports={};
 for(const kind of ['installs','store_performance']){
  const all=results.filter(Boolean).map(r=>r.reports[kind]).filter(Boolean);
  const good=all.filter(r=>r.status==='report_available');
  if(!good.length){reports[kind]={...(all.find(r=>r.status!=='empty_report')??{status:'empty_report'}),...coverage(range,0,null,null)};continue;}
  const totals={},metricDays={};let reportedDays=0;
  const sorted=good.sort((a,b)=>a.firstDate.localeCompare(b.firstDate));
  for(const r of sorted){reportedDays+=r.reportedDays;for(const [name,value] of Object.entries(r.counts)){totals[name]=safeSum(totals[name]??0,value);metricDays[name]=(metricDays[name]??0)+r.reportedDays;}}
  const expectedDays=daysBetween(range.from,range.to),wanted=kind==='installs'?['Daily Device Installs','Daily User Installs','Daily Device Uninstalls']:['Store listing visitors','Store listing acquisitions'];
  const metricCoverage=Object.fromEntries(wanted.map(name=>[name,{reportedDays:metricDays[name]??0,expectedDays,coverage:metricDays[name]===expectedDays?'complete':'partial'}]));
  reports[kind]={status:'report_available',counts:totals,...coverage(range,reportedDays,sorted[0].firstDate,sorted.at(-1).lastDate),metricCoverage};
  if(wanted.some(k=>metricDays[k]!==expectedDays))reports[kind].coverage='partial';
 }
 const n=Object.values(reports).filter(r=>r.status==='report_available').length;
 return {status:n===2?'report_available':n?'partial_report':'provider_error',range,reports};
}
