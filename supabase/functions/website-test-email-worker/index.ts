import {handleTestRequest} from './endpoint.mjs';
import {makeNotice,sendNotice} from './smtp.mjs';
const PROJECT=Deno.env.get('SUPABASE_URL')||'';
const TEST='https://fccvnotgsmxirhztveai.supabase.co';
function json(status:number,body:Record<string,unknown>){return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});}
const key=()=>Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
async function rpc(name:string,args:Record<string,unknown>){
 if(PROJECT!==TEST||!key())throw Error('worker_unavailable');
 const r=await fetch(TEST+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key(),Authorization:'Bearer '+key(),'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(8000)});
 if(r.status===401||r.status===403)throw Error('forbidden');
 if(!r.ok)throw Error('worker_unavailable');
 return await r.json();
}
type Job={case_id:string;recipient_id:string;lease:string;requested_at:string};
async function deliver(job:Job,to:string){
 if(to!=='bibi@pawapp.net'||!job||!/^\d{1,19}$/.test(job.case_id))throw Error('invalid_reference');
 const password=(Deno.env.get('PAWAPP_NOTIFY_SMTP_PASSWORD')||'').replace(/\s/g,'');
 if(!password)throw Error('invalid_password');
 const notice=makeNotice({test:true,reference:'WEB-TEST-'+job.case_id,requestedAt:job.requested_at});
 let conn:Deno.TlsConn|undefined;let expired=false;let timer:number|undefined;
 try{
  return await Promise.race([
   (async()=>{let c:Deno.TlsConn;try{c=await Deno.connectTls({hostname:'smtp.gmail.com',port:465});}catch{throw Error('smtp_connect_failed')}
   if(expired){c.close();throw Error('smtp_timeout')}conn=c;return await sendNotice(c,password,to,notice);})(),
   new Promise<never>((_,reject)=>{timer=setTimeout(()=>{expired=true;try{conn?.close()}catch{}reject(Error('smtp_timeout'))},15000)})
  ]);
 }finally{if(timer!==undefined)clearTimeout(timer);try{conn?.close()}catch{}}
}
Deno.serve(async(req)=>{
 if(PROJECT!==TEST)return json(403,{ok:false,error:'test_environment_required'});
 return await handleTestRequest(req,{
  project:PROJECT,
  claim:async(t:string)=>{if(!(Deno.env.get('PAWAPP_NOTIFY_SMTP_PASSWORD')||'').trim())throw Error('worker_unavailable');return await rpc('paw_test_request_email_claim',{t});},
  deliver,
  ack:async(t:string,j:Job,outcome:string)=>await rpc('paw_test_request_email_ack',{t,cid:j.case_id,uid:j.recipient_id,lid:j.lease,outcome})
 });
});
