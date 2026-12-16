import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHandler as snap} from '../release-notes/edge-functions/concierge-snap-callback-live/index.mjs';
import {createHandler as google} from '../release-notes/edge-functions/concierge-google-callback-live/index.mjs';
import {readGoogleAds} from '../release-notes/edge-functions/concierge-google-callback-live/google-core.mjs';
const project='https://faireklbtnbcvvgiyyxd.supabase.co';
const origin='https://bibiabdulkareem.github.io';
const uid='11111111-1111-4111-8111-111111111111', sid='22222222-2222-4222-8222-222222222222';
const env=n=>({SUPABASE_URL:project,SUPABASE_ANON_KEY:'fixture-anon',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',PAWAPP_LIVE_SNAP_CLIENT_ID:'fixture-client',PAWAPP_LIVE_SNAP_CLIENT_SECRET:'fixture-secret',PAWAPP_LIVE_SNAP_CALLBACK_ENABLED:'true',PAWAPP_LIVE_GOOGLE_CLIENT_ID:'fixture-client',PAWAPP_LIVE_GOOGLE_CLIENT_SECRET:'fixture-secret',PAWAPP_LIVE_GOOGLE_ENABLED:'true',PAWAPP_LIVE_GOOGLE_ADS_ENABLED:'true',PAWAPP_LIVE_GOOGLE_ADS_DEVELOPER_TOKEN:'fixture-developer',PAWAPP_LIVE_GOOGLE_ADS_CUSTOMER_ID:'1234567890',PAWAPP_LIVE_YOUTUBE_CHANNEL_ID:'UCabcdefghijklmnopqrstuv'})[n];
const json=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{'Content-Type':'application/json'}});
const jwt='Bearer fixture.'+Buffer.from(JSON.stringify({sub:uid,session_id:sid})).toString('base64url')+'.fixture';
const post=(platform,action,auth=jwt)=>new Request(project+'/functions/v1/concierge-'+(platform==='snapchat'?'snap':'google')+'-callback-live',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(auth?{Authorization:auth}:{})},body:JSON.stringify({platform,action})});
test('Snapchat start rejects missing authorization',async()=>{const h=snap(env,async()=>{throw Error('no network allowed')});assert.equal((await h(post('snapchat','start',''))).status,401)});
test('Google Ads LIVE status available when properly configured',async()=>{const h=google(env,{store:{admin:async()=>uid+':'+sid,getConnection:async()=>null},fetcher:async()=>{throw Error('no network allowed')}});const r=await h(post('googleAds','status'));assert.equal((await r.json()).status,'pending_authorization')});
test('Google Ads reader accepts only configured production customer',async()=>{let calls=0;const data=await readGoogleAds({customerId:'1234567890',accessToken:'fixture-token',developerToken:'fixture-developer',from:'2026-12-01',to:'2026-12-02',fetcher:async(u,o)=>{assert.equal(u,'https://googleads.googleapis.com/v26/customers/1234567890/googleAds:search');assert.equal(o.method,'POST');assert.equal(o.headers['developer-token'],'fixture-developer');assert.match(JSON.parse(o.body).query,/^SELECT /);return json(++calls===1?{results:[{customer:{id:'1234567890',currencyCode:'KWD',testAccount:false}}]}:{results:[{metrics:{costMicros:'2500000',impressions:'200',clicks:'12',conversions:1}}]})}});assert.equal(data.spend,2.5);assert.equal(data.clicks,12);assert.equal(calls,2)});
test('LIVE platform UI has a direct Snapchat authorization action',()=>{const src=readFileSync(new URL('../live/social-platforms.js',import.meta.url),'utf8');assert.ok(src.includes('concierge-snap-callback-live'));assert.ok(src.includes('startSnap'));});

test('Google Ads refuses test or wrong customer and missing developer token',async()=>{
 const args={customerId:'1234567890',accessToken:'fixture',developerToken:'fixture-developer',from:'2026-12-01',to:'2026-12-02'};
 await assert.rejects(()=>readGoogleAds({...args,fetcher:async()=>json({results:[{customer:{id:'1234567890',currencyCode:'KWD',testAccount:true}}]})}),/Production account required/);
 await assert.rejects(()=>readGoogleAds({...args,fetcher:async()=>json({results:[{customer:{id:'0000000000',currencyCode:'KWD',testAccount:false}}]})}),/Customer identity mismatch/);
 await assert.rejects(()=>readGoogleAds({...args,developerToken:null,fetcher:async()=>{throw Error('Unexpected network')}}),/Missing developer token/);
});
test('Google Ads stays disabled without server enable flag or developer token',async()=>{
 for(const blocked of ['PAWAPP_LIVE_GOOGLE_ADS_ENABLED','PAWAPP_LIVE_GOOGLE_ADS_DEVELOPER_TOKEN']){
  const h=google(n=>n===blocked?undefined:env(n),{store:{admin:async()=>uid+':'+sid,getConnection:async()=>{throw Error('Unexpected storage')}},fetcher:async()=>{throw Error('Unexpected network')}});
  assert.equal((await (await h(post('googleAds','status'))).json()).status,'configuration_required');
 }
});

test('Snapchat starts consent only after verified administrator and saves bounded one-use state',async()=>{
 let saved;
 const h=snap(env,async(u,o)=>{
  const url=new URL(u);assert.equal(url.origin,project);
  if(url.pathname.endsWith('/rpc/is_test_admin')){assert.equal(o.headers.Authorization,jwt);return json(true);}
  if(url.pathname.endsWith('/rpc/test_google_oauth_admin_active')){assert.deepEqual(JSON.parse(o.body),{p_user_id:uid,p_session_id:sid});return json(true);}
  if(url.pathname.endsWith('/test_snap_oauth_states')){assert.equal(o.method,'POST');saved=JSON.parse(o.body);return new Response(null,{status:201});}
  throw Error('Unexpected request');
 });
 const r=await h(post('snapchat','start'));assert.equal(r.status,200);
 const result=await r.json();assert.equal(result.status,'ready');const target=new URL(result.url);
 assert.equal(target.origin,'https://accounts.snapchat.com');assert.equal(target.pathname,'/login/oauth2/authorize');
 assert.equal(target.searchParams.get('scope'),'snapchat-marketing-api');assert.equal(target.searchParams.get('state'),saved.nonce);
 assert.equal(saved.admin_user_id,uid);assert.equal(saved.admin_session_id,sid);assert.ok(Date.parse(saved.expires_at)>Date.now()&&Date.parse(saved.expires_at)<Date.now()+11*60000);
});
test('Snapchat rejects an authenticated user without verified admin role',async()=>{
 let calls=0;const h=snap(env,async(u,o)=>{calls++;assert.ok(u.endsWith('/rpc/is_test_admin'));return json(false)});
 assert.equal((await h(post('snapchat','start'))).status,403);assert.equal(calls,1);
});
test('Snapchat rejects replay or unbound callback state before provider token exchange',async()=>{
 let calls=0;const h=snap(env,async(u,o)=>{calls++;assert.equal(new URL(u).pathname,'/rest/v1/test_snap_oauth_states');assert.equal(o.method,'DELETE');return json([])});
 const url=project+'/functions/v1/concierge-snap-callback-live?code=fixture&state=33333333-3333-4333-8333-333333333333';
 assert.equal((await h(new Request(url))).status,400);assert.equal(calls,1);
});
