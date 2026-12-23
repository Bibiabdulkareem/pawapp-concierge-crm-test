import assert from 'node:assert/strict';
import {authorizeSession, inferRoute, loadSettings, createQuota} from '../supabase/functions/concierge-dr-paw-chat-test/provider.mjs';
const url='https://fccvnotgsmxirhztveai.supabase.co',token='synthetic-user-token',key='synthetic-anon-key';
const env={SUPABASE_URL:url,SUPABASE_ANON_KEY:key,DR_PAW_MODEL_ENABLED:'true',DR_PAW_QUESTION_PROCESSING_APPROVED:'true',DR_PAW_MODEL_ID:'fixture-model',DR_PAW_OPENAI_API_KEY:'synthetic-model-key'};
assert.equal(loadSettings(k=>env[k]).enabled,true);
assert.equal(loadSettings(k=>k==='SUPABASE_URL'?'https://other.invalid':env[k]).enabled,false);
assert.equal(loadSettings(k=>k==='DR_PAW_QUESTION_PROCESSING_APPROVED'?'false':env[k]).enabled,false);
const calls=[];
const http=async(u,o)=>{calls.push({url:u,opts:o});return Response.json(u.endsWith('/auth/v1/user')?{id:'fixture-user'}:'admin')};
const a=await authorizeSession({url,anonKey:key,token,http});
assert.deepEqual(a,{role:'admin',userId:'fixture-user'});
assert.equal(calls.length,2);
assert.equal(calls[0].opts.headers.Authorization,'Bearer '+token);
assert.equal(calls[1].url,url+'/rest/v1/rpc/test_finance_role');
assert.deepEqual(JSON.parse(calls[1].opts.body),{p_write:false});
assert.equal(await authorizeSession({url,anonKey:key,token,http:async()=>new Response('',{status:401})}),null);
const bad=await authorizeSession({url,anonKey:key,token,http:async(u)=>Response.json(u.endsWith('/auth/v1/user')?{id:'fixture-user'}:'operations')});
assert.equal(bad,null);
const q=createQuota({perMinute:2,perDay:3,clock:()=>0});
assert(q('a'));assert(q('a'));assert(!q('a'));assert(q('b'));assert(!q('c'));
let sent;
const response=await inferRoute({settings:loadSettings(k=>env[k]),question:'تقرير شهر ديسمبر',context:null,today:'2026-12-23',role:'admin',http:async(u,o)=>{sent={u,o};return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"intent":"summary","month":"2026-12"}'}]}]})}});
assert.deepEqual(response,{intent:'summary',month:'2026-12'});assert.equal(sent.u,'https://api.openai.com/v1/responses');assert.equal(sent.o.headers.Authorization,'Bearer synthetic-model-key');assert(!sent.o.body.includes(token));assert(!sent.o.body.includes(key));
for(const data of [{status:'incomplete'},{status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'x'}]}]}])await assert.rejects(()=>inferRoute({settings:loadSettings(k=>env[k]),question:'summary',context:null,today:'2026-12-23',role:'admin',http:async()=>Response.json(data)}));
console.log('PASS provider config, verified user/RPC, bounded local quota, structured inference and refusals');


// Dedicated user-created Groq TEST secret; never fallback to paid OpenAI.
const groqEnv={SUPABASE_URL:url,SUPABASE_ANON_KEY:key,DR_PAW_GROQ_API_KEY:'fixture-groq-key'};
const groq=loadSettings(k=>groqEnv[k]);
assert.equal(groq.enabled,true,'Groq dedicated TEST key must activate the free-plan provider');
assert.equal(groq.provider,'groq');
assert.equal(groq.model,'openai/gpt-oss-20b');
assert.equal(loadSettings(k=>k==='DR_PAW_GROQ_ENABLED'?'false':groqEnv[k]).enabled,false);
assert.equal(loadSettings(k=>k==='SUPABASE_URL'?'https://other.invalid':groqEnv[k]).enabled,false);
assert.equal(loadSettings(k=>({...env,...groqEnv})[k]).provider,'groq');
let groqRequest;
const groqResult=await inferRoute({settings:groq,question:'عطني تقرير البتس id',context:{intent:'summary',month:'2026-12'},today:'2026-12-23',role:'admin',http:async(u,o)=>{
 groqRequest={u,o};
 return Response.json({choices:[{finish_reason:'stop',message:{content:'{"intent":"pet_id","month":"2026-12"}'}}]});
}});
assert.deepEqual(groqResult,{intent:'pet_id',month:'2026-12'});
assert.equal(groqRequest.u,'https://api.groq.com/openai/v1/chat/completions');
const body=JSON.parse(groqRequest.o.body);
assert.equal(body.response_format.type,'json_schema');
assert.equal(body.response_format.json_schema.strict,true);
assert.equal(body.response_format.json_schema.schema.additionalProperties,false);
assert.equal(body.model,'openai/gpt-oss-20b');
assert.equal(body.reasoning_effort,'low');
assert.equal(body.tools,undefined);
assert.equal(groqRequest.o.headers.Authorization,'Bearer fixture-groq-key');
assert(!groqRequest.o.body.includes('fixture-groq-key'));
let rejectedCalls=0;
await assert.rejects(()=>inferRoute({settings:groq,question:'report',context:null,today:'2026-12-23',role:'admin',http:async()=>{rejectedCalls++;return new Response('',{status:429})}}));
assert.equal(rejectedCalls,1,'no retries or paid fallback');
for(const data of [{choices:[{finish_reason:'length',message:{content:'{"intent":"summary","month":"2026-12"}'}}]},{choices:[{finish_reason:'stop',message:{content:'{"intent":"sql","month":"2026-12"}'}}]},{choices:[{finish_reason:'stop',message:{content:'{"intent":"summary","month":"2026-12","sql":"x"}'}}]}]){
 await assert.rejects(()=>inferRoute({settings:groq,question:'report',context:null,today:'2026-12-23',role:'admin',http:async()=>Response.json(data)}));
}
console.log('PASS Groq dedicated configuration, strict JSON and rate-limit/no-paid-fallback checks');
