import {processOne} from './worker.mjs';
const TEST='https://fccvnotgsmxirhztveai.supabase.co';
const OWNER='bibi@pawapp.net';
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
export async function handleTestRequest(req,deps){
 if(req.method!=='POST')return json(405,{ok:false,error:'method'});
 if(deps.project!==TEST)return json(403,{ok:false,error:'test_environment_required'});
 const t=req.headers.get('x-pawapp-worker');
 if(typeof t!=='string'||t.length<32||t.length>128||!/^[!-~]+$/.test(t))return json(403,{ok:false,error:'forbidden'});
 try{
  const result=await processOne({
   claim:async()=>await deps.claim(t),
   deliver:async job=>await deps.deliver(job,OWNER),
   ack:async(job,outcome)=>await deps.ack(t,job,outcome)
  });
  return json(result==='ack_unconfirmed'?502:200,{ok:result!=='ack_unconfirmed',status:result,environment:'TEST'});
 }catch(e){return json(e instanceof Error&&e.message==='forbidden'?403:503,{ok:false,error:e instanceof Error&&e.message==='forbidden'?'forbidden':'worker_unavailable'});}
}
