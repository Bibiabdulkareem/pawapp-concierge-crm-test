import { authorizedTestToken, makeNotice, sendNotice } from './smtp.mjs';
const TEST_PROJECT='https://fccvnotgsmxirhztveai.supabase.co';
const TEST_RECIPIENT='bibi@pawapp.net';
function json(status:number,body:Record<string,unknown>){return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})}
Deno.serve(async(req)=>{
 if(req.method!=='POST')return json(405,{ok:false,error:'method'});
 if(Deno.env.get('SUPABASE_URL')!==TEST_PROJECT)return json(403,{ok:false,error:'test_environment_required'});
 if(!authorizedTestToken(req.headers.get('x-pawapp-probe'),Deno.env.get('PAWAPP_NOTIFY_TEST_TOKEN')))return json(403,{ok:false,error:'forbidden'});
 const password=(Deno.env.get('PAWAPP_NOTIFY_SMTP_PASSWORD')||'').replace(/\s/g,'');
 if(!password)return json(503,{ok:false,error:'missing_notification_secret'});
 let conn:Deno.TlsConn|undefined;let expired=false;
 let timer:number|undefined;
 try{
  const result=await Promise.race([
   (async()=>{const c=await Deno.connectTls({hostname:'smtp.gmail.com',port:465});if(expired){c.close();throw Error('smtp_timeout')}conn=c;return await sendNotice(c,password,TEST_RECIPIENT,makeNotice({test:true,reference:'WEB-TEST-PROBE',requestedAt:new Date().toISOString()}));})(),
   new Promise<never>((_,reject)=>{timer=setTimeout(()=>{expired=true;try{conn?.close()}catch{}reject(Error('smtp_timeout'))},15000)})
  ]);
  return json(200,{ok:true,status:result,environment:'TEST'});
 }catch(e){const code=e instanceof Error?e.message:'';return json(502,{ok:false,error:/^smtp_(?:[a-z]+_\d{3}|timeout|closed|invalid_reply|reply_limit|write_failed)$/.test(code)?code:'smtp_transport_failed'});}
 finally{if(timer!==undefined)clearTimeout(timer);try{conn?.close()}catch{}}
});
