// Server-only provider and authorization. No service-role key or CRM records.
import {modelRequest,validateRoute} from './route.mjs';
export const TEST_URL='https://fccvnotgsmxirhztveai.supabase.co';
export function loadSettings(get){
 const url=get('SUPABASE_URL'),anonKey=get('SUPABASE_ANON_KEY');
 const groq=get('DR_PAW_GROQ_API_KEY');
 if(groq)return {enabled:url===TEST_URL&&!!anonKey&&get('DR_PAW_GROQ_ENABLED')!=='false',url,anonKey,key:groq,model:'openai/gpt-oss-20b',provider:'groq'};
 const key=get('DR_PAW_OPENAI_API_KEY'),model=get('DR_PAW_MODEL_ID');
 const enabled=url===TEST_URL&&!!anonKey&&!!key&&!!model&&get('DR_PAW_MODEL_ENABLED')==='true'&&get('DR_PAW_QUESTION_PROCESSING_APPROVED')==='true';
 return {enabled,url,anonKey,key,model,provider:'openai'};
}
const timeout=ms=>AbortSignal.timeout(ms);
export async function authorizeSession({url,anonKey,token,http=fetch}){
 if(url!==TEST_URL||!anonKey||typeof token!=='string'||!token||token.length>16000)return null;
 try{
  const headers={apikey:anonKey,Authorization:'Bearer '+token,'Content-Type':'application/json'};
  const user=await http(url+'/auth/v1/user',{method:'GET',headers,signal:timeout(8000),redirect:'error'});
  if(!user.ok)return null;
  const identity=await user.json();
  if(typeof identity?.id!=='string'||!identity.id)return null;
  const result=await http(url+'/rest/v1/rpc/test_finance_role',{method:'POST',headers,body:JSON.stringify({p_write:false}),signal:timeout(8000),redirect:'error'});
  if(!result.ok)return null;
  const role=await result.json();
  return ['admin','accountant'].includes(role)?{role,userId:identity.id}:null;
 }catch{return null;}
}
// Additional best-effort per-isolate guard, NOT a durable or global billing cap.
export function createQuota({perMinute=6,perDay=80,clock=Date.now}={}){
 let day=-1,total=0,minutes=new Map();
 return userId=>{
  if(typeof userId!=='string'||!userId)return false;
  const now=clock(),d=Math.floor(now/86400000),m=Math.floor(now/60000);
  if(d!==day){day=d;total=0;minutes.clear();}
  if(total>=perDay)return false;
  for(const [k,v] of minutes)if(v.minute!==m)minutes.delete(k);
  const prev=minutes.get(userId)||{minute:m,count:0};
  if(prev.count>=perMinute)return false;
  minutes.set(userId,{minute:m,count:prev.count+1});total++;
  return true;
 };
}
export async function inferRoute({settings,question,context,today,role,http=fetch}){
 if(!settings.enabled||!settings.key||!settings.model)throw Error('MODEL_DISABLED');
 if(settings.provider==='groq'){
  const base=modelRequest({model:settings.model,question,context,today,role});
  const body={model:'openai/gpt-oss-20b',messages:[{role:'system',content:base.instructions},{role:'user',content:base.input}],reasoning_effort:'low',max_completion_tokens:600,response_format:{type:'json_schema',json_schema:{name:base.text.format.name,strict:true,schema:base.text.format.schema}}};
  const r=await http('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+settings.key,'Content-Type':'application/json'},body:JSON.stringify(body),signal:timeout(20000),redirect:'error'});
  if(!r.ok)throw Error('GROQ_UNAVAILABLE');
  const data=await r.json(),choice=data.choices?.length===1?data.choices[0]:null;
  if(!choice||choice.finish_reason!=='stop'||choice.message?.refusal||typeof choice.message?.content!=='string'||choice.message.content.length>1000)throw Error('MODEL_INVALID');
  return validateRoute(JSON.parse(choice.message.content),today);
 }
 const response=await http('https://api.openai.com/v1/responses',{
  method:'POST',headers:{Authorization:'Bearer '+settings.key,'Content-Type':'application/json'},body:JSON.stringify(modelRequest({model:settings.model,question,context,today,role})),signal:timeout(20000),redirect:'error'
 });
 if(!response.ok)throw Error('PROVIDER_UNAVAILABLE');
 const data=await response.json();
 if(data.status!=='completed'||!Array.isArray(data.output))throw Error('MODEL_INCOMPLETE');
 const parts=data.output.filter(x=>x.type==='message').flatMap(x=>Array.isArray(x.content)?x.content:[]);
 if(parts.some(x=>x.type==='refusal'))throw Error('MODEL_REFUSAL');
 const texts=parts.filter(x=>x.type==='output_text'&&typeof x.text==='string');
 if(texts.length!==1||texts[0].text.length>1000)throw Error('MODEL_INVALID');
 return validateRoute(JSON.parse(texts[0].text),today);
}
