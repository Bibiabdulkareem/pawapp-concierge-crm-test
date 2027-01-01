import {handleLiveRequest} from './endpoint.mjs';
import {makeNotice,sendNotice,authenticateOnly} from './smtp.mjs';
const PROJECT=Deno.env.get('SUPABASE_URL')||'';
const LIVE='https://faireklbtnbcvvgiyyxd.supabase.co';
function json(status:number,body:Record<string,unknown>){return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});}
const key=()=>Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
async function rpc(name:string,args:Record<string,unknown>){
 if(PROJECT!==LIVE||!key())throw Error('worker_unavailable');
 const r=await fetch(LIVE+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key(),Authorization:'Bearer '+key(),'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(8000)});
 if(r.status===401||r.status===403)throw Error('forbidden');
 if(!r.ok)throw Error('worker_unavailable');
 return await r.json();
}
type Job={case_id:string;recipient_id:string;lease:string;requested_at:string;recipient_email:string};
async function transport(job:Job|null,to:string|null,health=false){
 if(!health&&(!job||to!==job.recipient_email||!/^\d{1,19}$/.test(job.case_id)))throw Error('invalid_reference');
 const password=(Deno.env.get('PAWAPP_NOTIFY_LIVE_SMTP_PASSWORD')||'').replace(/\s/g,'');
 if(!password)throw Error('invalid_password');
 const notice=health?null:makeNotice({test:false,reference:'WEB-'+job!.case_id,requestedAt:job!.requested_at});
 let conn:Deno.TlsConn|undefined;let expired=false;let timer:number|undefined;
 try{
  return await Promise.race([
   (async()=>{let c:Deno.TlsConn;try{c=await Deno.connectTls({hostname:'smtp.gmail.com',port:465});}catch{throw Error('smtp_connect_failed')}
   if(expired){c.close();throw Error('smtp_timeout')}conn=c;return health?await authenticateOnly(c,password):await sendNotice(c,password,to,notice);})(),
   new Promise<never>((_,reject)=>{timer=setTimeout(()=>{expired=true;try{conn?.close()}catch{}reject(Error('smtp_timeout'))},15000)})
  ]);
 }finally{if(timer!==undefined)clearTimeout(timer);try{conn?.close()}catch{}}
}
Deno.serve(async(req)=>{
 if(PROJECT!==LIVE)return json(403,{ok:false,error:'live_environment_required'});
 return await handleLiveRequest(req,{
  project:PROJECT,
  claim:async(t:string)=>{if(!(Deno.env.get('PAWAPP_NOTIFY_LIVE_SMTP_PASSWORD')||'').trim())throw Error('worker_unavailable');return await rpc('paw_live_request_email_claim',{t});},
  ready:async(t:string)=>await rpc('paw_live_request_email_ready',{t}),
  probe:async()=>await transport(null,null,true)==='authenticated',
  deliver:async(j:Job,to:string)=>await transport(j,to),
  ack:async(t:string,j:Job,outcome:string)=>await rpc('paw_live_request_email_ack',{t,cid:j.case_id,uid:j.recipient_id,lid:j.lease,outcome})
 });
});
