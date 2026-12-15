import assert from 'node:assert/strict';
import {test} from 'node:test';
const LIVE='https://faireklbtnbcvvgiyyxd.supabase.co', ORIGIN='https://bibiabdulkareem.github.io';
let env={}, handler, calls=[], scenario={};
globalThis.Deno={env:{get:k=>env[k]},serve:fn=>{handler=fn}};
const json=(body,status=200)=>Response.json(body,{status});
globalThis.fetch=async (input,opts={})=>{
 const u=new URL(String(input));calls.push({url:u.href,method:opts.method||'GET'});
 if(u.origin===LIVE){
  if(u.pathname==='/auth/v1/user')return json({id:'synthetic-user'});
  if(u.pathname==='/rest/v1/test_employee_access')return json(scenario.admin===false?[]:[{id:'fake'}]);
  if(u.pathname==='/rest/v1/rpc/is_test_admin')return json(scenario.admin!==false);
  if(u.pathname==='/rest/v1/rpc/test_meta_whatsapp_metrics')return json({received:2,awaitingDelivery:0,delivered:1,failed:0});
  if(u.pathname==='/rest/v1/rpc/test_read_snap_credentials')return json(scenario.snap??null);
  if(u.pathname==='/rest/v1/rpc/test_store_snap_connection')return json(null);
 }
 if(u.hostname==='graph.facebook.com'){
  if(scenario.metaDenied)return json({error:{code:190,error_subcode:463,message:'PRIVATE-DETAIL'}},401);
  if(u.searchParams.get('fields')==='followers_count')return json({followers_count:42});
  if(u.searchParams.get('metric'))return json({data:[{values:[{value:4,end_time:'2026-12-14T00:00:00Z'}]}]});
  if(u.searchParams.get('level')==='campaign')return json({data:[{campaign_id:'synthetic',campaign_name:'Test',account_currency:'KWD',spend:'2.500',impressions:'25',clicks:'5',date_start:'2026-12-01',date_stop:'2026-12-14'}]});
  if(u.searchParams.get('level')==='account')return json({data:[{account_currency:'KWD',spend:'2.500',impressions:'25',clicks:'5',date_start:'2026-12-01',date_stop:'2026-12-14'}]});
 }
 if(u.hostname==='accounts.snapchat.com')return json({access_token:'new-fixture',refresh_token:'new-refresh-fixture',expires_in:3600});
 if(u.hostname==='adsapi.snapchat.com'){
  if(scenario.snapDenied)return json({error:'unauthorized'},401);
  const id='d7442769-a523-474e-a910-d5bf26008fdb';
  if(u.pathname.endsWith('/campaigns'))return json({request_status:'SUCCESS',campaigns:[{sub_request_status:'SUCCESS',campaign:{id:'synthetic',name:'Fixture'}}]});
  if(u.pathname.endsWith('/stats'))return json({request_status:'SUCCESS',total_stats:[{sub_request_status:'SUCCESS',total_stat:{id,breakdown_stats:{campaign:[{id:'synthetic',stats:{spend:2500000,impressions:25,swipes:5,video_views:4}}]}}}]});
  return json({request_status:'SUCCESS',adaccounts:[{sub_request_status:'SUCCESS',adaccount:{id,currency:'KWD',timezone:'Asia/Kuwait'}}]});
 }
 throw Error('unexpected mocked destination '+u.origin+u.pathname);
};
await import('../supabase/functions/concierge-social-insights-live/index.mjs');
function reset(extra={},s={}){calls=[];scenario=s;env={SUPABASE_URL:LIVE,SUPABASE_ANON_KEY:'fixture-anon',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',PAWAPP_LIVE_SOCIAL_INSIGHTS_ENABLED:'true',...extra};}
function req(auth='Bearer fixture.jwt.test',method='POST'){return new Request(LIVE+'/functions/v1/concierge-social-insights-live',{method,headers:{origin:ORIGIN,authorization:auth,'content-type':'application/json'},...(method==='POST'?{body:JSON.stringify({adPeriod:'last_30d'})}:{})})}
const outside=()=>calls.filter(c=>!c.url.startsWith(LIVE+'/'));
const meta={PAWAPP_LIVE_META_INSTAGRAM_USER_TOKEN:'fixture',PAWAPP_LIVE_META_FACEBOOK_PAGE_TOKEN:'fixture',PAWAPP_LIVE_META_ADS_USER_TOKEN:'fixture'};
const snapConfig={PAWAPP_LIVE_SNAP_CLIENT_ID:'fixture-id',PAWAPP_LIVE_SNAP_CLIENT_SECRET:'fixture-secret'};
const snap=(expiry)=>({access_token:'fixture-access',refresh_token:'fixture-refresh',expires_at:new Date(Date.now()+expiry).toISOString()});
test('wrong project and disabled feature make no calls',async()=>{for(const v of [{SUPABASE_URL:'https://test.invalid'},{PAWAPP_LIVE_SOCIAL_INSIGHTS_ENABLED:'false'}]){reset(v);assert.equal((await handler(req())).status,503);assert.equal(calls.length,0)}});
test('unauthenticated and wrong HTTP method make no calls',async()=>{reset();assert.equal((await handler(req(''))).status,401);assert.equal((await handler(req('Bearer fixture.jwt.test','GET'))).status,405);assert.equal(calls.length,0)});
test('non-admin denied before provider requests',async()=>{reset(meta,{admin:false});assert.equal((await handler(req())).status,403);assert.equal(outside().length,0)});
test('missing configuration is not zero or connected',async()=>{reset();const r=await handler(req());assert.equal(r.status,200);const d=await r.json();for(const p of ['instagram','facebook','metaAds'])assert.equal(d[p].status,'credentials_required');assert.equal(d.snapchat.status,'authorization_required');assert.equal(outside().length,0)});
test('synthetic Meta reads and Snap totals preserve currency and units',async()=>{reset(meta,{snap:snap(3600000)});const d=await (await handler(req())).json();assert.equal(d.instagram.followers,42);assert.equal(d.facebook.daily[0].value,4);assert.equal(d.metaAds.summary.spend,2.5);assert.equal(d.snapchat.spend,2.5);assert.equal(d.snapchat.impressions,25);assert.equal(d.snapchat.swipes,5);assert.ok(outside().every(x=>x.method==='GET'));});
test('Meta expired authorization is not reported as a zero or a connected account',async()=>{reset(meta,{metaDenied:true});const d=await (await handler(req())).json();assert.equal(d.instagram.status,'authorization_expired');assert.ok(!JSON.stringify(d).includes('PRIVATE-DETAIL'));assert.equal(d.metaAds.summary,undefined)});
test('expired Snap token must not rotate or persist without explicit refresh enable',async()=>{reset(snapConfig,{snap:snap(-10000)});const d=await (await handler(req())).json();assert.equal(d.snapchat.status,'authorization_expired');assert.ok(!calls.some(x=>x.url.includes('accounts.snapchat.com')||x.url.includes('test_store_snap_connection')));});
test('Snap report 401 must not rotate or persist without explicit refresh enable',async()=>{reset(snapConfig,{snap:snap(3600000),snapDenied:true});const d=await (await handler(req())).json();assert.equal(d.snapchat.status,'authorization_expired');assert.ok(!calls.some(x=>x.url.includes('accounts.snapchat.com')||x.url.includes('test_store_snap_connection')));});
