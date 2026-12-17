import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { Buffer } from 'node:buffer';
const MAX = 8*1024*1024;
const validId = x => typeof x==='string' && /^[A-Za-z0-9_-]{1,160}$/.test(x);
const validDay = x => typeof x==='string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0,10)===x;
const add = (a,b) => { const n=a+b; if(!Number.isSafeInteger(n)||n<0)throw Error('overflow'); return n; };
// Accept URLs only from the authenticated Apple segment listing. Require the documented S3
// presigned endpoint structure, or an exact preapproved host; never forward Apple credentials.
export function validateSegmentUrl(value,approved=[]){
 const u=new URL(value);
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.href.length>16384||!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(u.hostname))throw Error('host');
 if(!approved.includes(u.hostname)){
  const m=u.hostname.match(/^(asp-[a-z0-9-]+)\.s3\.([a-z]{2}(?:-gov)?-[a-z]+-\d+)\.amazonaws\.com$/);
  if(!m||!m[1].endsWith('-'+m[2])||!/^\/reports\/[A-Za-z0-9_/-]+\.(?:csv|txt|tsv)\.gz$/.test(u.pathname))throw Error('host');
  const q=u.searchParams,required=['X-Amz-Algorithm','X-Amz-Credential','X-Amz-Date','X-Amz-Expires','X-Amz-SignedHeaders','X-Amz-Signature'];
  if(required.some(k=>q.getAll(k).length!==1)||q.get('X-Amz-Algorithm')!=='AWS4-HMAC-SHA256'||q.get('X-Amz-SignedHeaders')!=='host'||!/^\d{8}T\d{6}Z$/.test(q.get('X-Amz-Date'))||!/^\d{1,3}$/.test(q.get('X-Amz-Expires'))||+q.get('X-Amz-Expires')<1||+q.get('X-Amz-Expires')>300||!/^\w{16,128}\/\d{8}\/[a-z0-9-]+\/s3\/aws4_request$/.test(q.get('X-Amz-Credential'))||q.get('X-Amz-Credential').split('/')[2]!==m[2]||!/^\w{64}$/.test(q.get('X-Amz-Signature'))||!/^[a-f0-9]{64}$/i.test(q.get('X-Amz-Signature')))throw Error('signature');
 }
 return u;
}
async function readBounded(res,max){if(!res.body)throw Error('body');const r=res.body.getReader(),parts=[];let n=0;try{while(true){const x=await r.read();if(x.done)break;n+=x.value.byteLength;if(n>max){await r.cancel();throw Error('size');}parts.push(Buffer.from(x.value));}}finally{r.releaseLock();}return Buffer.concat(parts,n);}
export async function readAppleCounts({instances,appId,segments,fetcher=fetch,approvedHosts=[],partitionRange=null}){
 const empty=(status,extra={})=>({status,firstTimeDownloads:null,redownloads:null,totalDownloads:null,reportDate:null,...extra});
 try{
  if(!Array.isArray(instances)||!validId(appId))throw Error('instances');
  if(partitionRange&&(!validDay(partitionRange.from)||!validDay(partitionRange.to)||partitionRange.from>partitionRange.to))throw Error('range');
  const daily=instances.filter(x=>x.attributes?.granularity==='DAILY');if(daily.some(x=>!validId(x.id)||!validDay(x.attributes.processingDate)))throw Error('instance');
  daily.sort((a,b)=>b.attributes.processingDate.localeCompare(a.attributes.processingDate));if(!daily.length)return empty('awaiting_daily_instance');
  const latest=daily[0],processingDate=latest.attributes.processingDate;if(daily.filter(x=>x.attributes.processingDate===processingDate).length!==1)return empty('ambiguous_report');
  const date=new Date(Date.parse(processingDate)-172800000).toISOString().slice(0,10);
  const list=segments;if(list?.status!==200||list.body?.links?.next||!Array.isArray(list.body?.data)||!list.body.data.length||list.body.data.length>30)return empty('incomplete_response');
  if(list.body.meta?.paging?.total!=null&&list.body.meta.paging.total!==list.body.data.length)return empty('incomplete_response');
  const seen=new Set(),rowKeys=new Set(),parts=[];let totalBytes=0;
  for(const s of list.body.data){const m=s.attributes;if(!validId(s.id)||seen.has(s.id)||!m||!Number.isSafeInteger(m.sizeInBytes)||m.sizeInBytes<1||m.sizeInBytes>MAX||!/^([a-f0-9]{32})$/i.test(m.checksum??''))throw Error('metadata');seen.add(s.id);totalBytes=add(totalBytes,m.sizeInBytes);if(totalBytes>MAX*2)throw Error('size');let u;try{u=validateSegmentUrl(m.url,approvedHosts);}catch{return empty('segment_host_unverified',{segmentHostStatus:'not_approved'});}parts.push({m,u});}
  let first=0,redownload=0,rows=0;const partitions=new Map(),clock=Date.now();
  for(const {m,u} of parts){if(Date.now()-clock>18000)throw Error('deadline');const res=await fetcher(u.href,{method:'GET',credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});if(res.status!==200||res.redirected) return empty('segment_download_failed',{httpStatus:res.status});
   const bytes=await readBounded(res,m.sizeInBytes);if(bytes.length!==m.sizeInBytes||createHash('md5').update(bytes).digest('hex')!==m.checksum.toLowerCase())throw Error('checksum');
   const data=new TextDecoder('utf-8',{fatal:true}).decode(gunzipSync(bytes,{maxOutputLength:MAX*4})).replace(/^\uFEFF/,'');const lines=data.split(/\r?\n/),h=lines.shift().split('\t').map(x=>x.trim().toLowerCase()),ix=['date','app apple identifier','download type','counts'].map(k=>h.indexOf(k));if(new Set(h).size!==h.length||ix.some(i=>i<0))throw Error('schema');const dims=h.map((k,i)=>[k,i]).filter(([k])=>k!=='counts').sort((a,b)=>a[0].localeCompare(b[0]));
   for(const line of lines){if(!line)continue;const r=line.split('\t');if(r.length!==h.length||!validDay(r[ix[0]])||r[ix[1]]!==appId||!/^\d+$/.test(r[ix[3]])||!Number.isSafeInteger(+r[ix[3]]))throw Error('row');const day=r[ix[0]];
    if(partitionRange?(day<partitionRange.from||day>partitionRange.to||day>date):day!==date)continue;
    const key=JSON.stringify(dims.map(([k,i])=>[k,r[i].trim().toLowerCase()]));if(rowKeys.has(key))throw Error('duplicate row');rowKeys.add(key);
    let p=partitions.get(day);if(!p){p={from:day,to:day,processingDate,firstTimeDownloads:0,redownloads:0,totalDownloads:0};partitions.set(day,p);}
    const v=+r[ix[3]],kind=r[ix[2]].trim().toLowerCase().replace(/[\u2010-\u2015]/g,'-');
    if(kind==='first-time download'){first=add(first,v);p.firstTimeDownloads=add(p.firstTimeDownloads,v);}else if(kind==='redownload'){redownload=add(redownload,v);p.redownloads=add(p.redownloads,v);}else if(!['manual update','auto-update','restore'].includes(kind))throw Error('download type');
    p.totalDownloads=add(p.firstTimeDownloads,p.redownloads);rows++;}
  }
  if(!rows)return empty('no_complete_partition',{reportDate:date,latestProcessingDate:processingDate});
  return {status:'counts_available',firstTimeDownloads:first,redownloads:redownload,totalDownloads:add(first,redownload),reportDate:date,latestProcessingDate:processingDate,segmentHostStatus:'validated',segmentCount:parts.length,...(partitionRange?{partitions:[...partitions.values()].sort((a,b)=>a.from.localeCompare(b.from))}:{})};
 }catch{return empty('report_validation_failed');}
}
// Read only a limited error body, return fixed diagnostic codes, never messages or credentials.
export async function storageError(res){
 const known=new Set(['forbidden','insufficientPermissions','accountDisabled','countryBlocked','UserProjectAccessDenied','UserProjectAccountProblem','userProjectMissing','notFound','required','authError','accessNotConfigured','rateLimitExceeded','backendError','internalError','billingNotEnabled']);
 try{const bytes=await readBounded(res,16384),v=JSON.parse(bytes.toString('utf8'));const a=v.error?.errors?.map(e=>e?.reason).find(x=>known.has(x));const b=v.error?.details?.map(e=>e?.reason).find(x=>['SERVICE_DISABLED','ACCESS_TOKEN_SCOPE_INSUFFICIENT','IAM_PERMISSION_DENIED','BILLING_DISABLED','CONSUMER_INVALID'].includes(x));return {status:'provider_error',httpStatus:res.status,reason:b??a??'unclassified'};}catch{return {status:'provider_error',httpStatus:res.status,reason:'unclassified'};}
}
