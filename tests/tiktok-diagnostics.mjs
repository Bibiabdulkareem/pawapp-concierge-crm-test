import assert from 'node:assert/strict';
import {createHandler} from '../supabase/functions/concierge-tiktok-callback-test/index.mjs';
const nonce='12345678-1234-4123-8123-123456789abc';
const values={SUPABASE_URL:'https://fccvnotgsmxirhztveai.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service-secret',PAWAPP_TEST_TIKTOK_APP_SECRET:'synthetic-app-secret',SB_REGION:'ap-southeast-2'};
const seen=[];let exchangeCount=0,consumed=false;
const logs=[];const original=console.warn;console.warn=(s)=>logs.push(JSON.parse(s));
try {
 const handler=createHandler(k=>values[k],async(url,options)=>{
  url=String(url);seen.push([url,options.method]);
  if(url.includes('test_tiktok_invites?')){if(consumed)return Response.json([]);consumed=true;return Response.json([{advertiser_id:'123456789'}]);}
  if(url.includes('business-api.tiktok.com')){exchangeCount++;return new Response(JSON.stringify({code:40001,subcode:'DENIED',request_id:'20261206123456ABCDE',message:'synthetic-app-secret synthetic-auth-code',data:{access_token:'synthetic-access-token'}}),{status:403,headers:{'content-type':'application/json','x-tt-logid':'20261206123456ABCDE','set-cookie':'synthetic-cookie','server':'nginx'}});}
  throw Error('unexpected fetch');
 });
 const url=values.SUPABASE_URL+'/functions/v1/concierge-tiktok-callback-test?state=invite.'+nonce+'&auth_code=synthetic-auth-code';
 assert.equal((await handler(new Request(url))).status,400);
 const entry=logs.find(x=>x.stage==='provider_response');
 assert.equal(entry.httpStatus,403);
 assert.equal(entry.code,40001);
 assert.equal(entry.diagnostic.requestId,'20261206123456ABCDE');
 assert.equal(entry.diagnostic.headers['x-tt-logid'],'20261206123456ABCDE');
 assert.equal(entry.diagnostic.region,'ap-southeast-2');
 assert.equal(entry.diagnostic.bodyType,'json');
 assert.equal(entry.diagnostic.endpoint,'v1.3');
 assert.equal(entry.diagnostic.headers['set-cookie'],undefined);
 assert.ok(!JSON.stringify(logs).includes('synthetic-app-secret'));
 assert.ok(!JSON.stringify(logs).includes('synthetic-auth-code'));
 assert.ok(!JSON.stringify(logs).includes('synthetic-access-token'));
 assert.ok(!JSON.stringify(logs).includes('synthetic-cookie'));
 assert.equal((await handler(new Request(url))).status,400);
 assert.equal(exchangeCount,1);
 assert.equal(logs.at(-1).stage,'state_expired_or_used');
 console.log('PASS: diagnostic fields, sensitive-field omission, and single-use state');
} finally {console.warn=original;}
