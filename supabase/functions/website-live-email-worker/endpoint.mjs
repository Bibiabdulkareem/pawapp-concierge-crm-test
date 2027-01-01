import {processOne} from './worker.mjs';
const LIVE='https://faireklbtnbcvvgiyyxd.supabase.co';
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
export async function handleLiveRequest(req,deps){
 if(req.method!=='POST')return json(405,{ok:false,error:'method'});
 if(deps.project!==LIVE)return json(403,{ok:false,error:'live_environment_required'});
 const t=req.headers.get('x-pawapp-worker');
 if(typeof t!=='string'||t.length<32||t.length>128||!/^[!-~]+$/.test(t))return json(403,{ok:false,error:'forbidden'});
 try{
  const mode=req.headers.get('x-pawapp-mode')||'deliver';
  if(mode==='health'){
   if(await deps.ready(t)!==true)return json(403,{ok:false,error:'forbidden'});
   if(await deps.probe()!==true)return json(503,{ok:false,error:'mail_not_ready'});
   return json(200,{ok:true,status:'ready',environment:'LIVE'});
  }
  if(mode!=='deliver')return json(400,{ok:false,error:'invalid_mode'});
  const result=await processOne({
   claim:async()=>await deps.claim(t),
   deliver:async job=>await deps.deliver(job,job.recipient_email),
   ack:async(job,outcome)=>await deps.ack(t,job,outcome)
  });
  return json(result==='ack_unconfirmed'?502:200,{ok:result!=='ack_unconfirmed',status:result,environment:'LIVE'});
 }catch(e){return json(e instanceof Error&&e.message==='forbidden'?403:503,{ok:false,error:e instanceof Error&&e.message==='forbidden'?'forbidden':'worker_unavailable'});}
}
