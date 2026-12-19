import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('./snapchat-release-proposal.mjs',import.meta.url),'utf8');
const project=src.match(/const project = '([^']+)'/)[1],id=src.match(/const accountId = '([^']+)'/)[1];
const clock=new Date('2026-12-19T21:16:00Z'), RealDate=Date;
globalThis.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[clock.getTime()]))}static now(){return clock.getTime()}};
let handle,admin=true,mode='positive',calls=[];
globalThis.Deno={serve:f=>{handle=f},env:{get:k=>({SUPABASE_URL:project,SUPABASE_ANON_KEY:'fixture-anon',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',PAWAPP_LIVE_SOCIAL_INSIGHTS_ENABLED:'true',PAWAPP_LIVE_META_ADS_USER_TOKEN:'fixture-meta',PAWAPP_LIVE_META_INSTAGRAM_USER_TOKEN:'fixture-ig',PAWAPP_LIVE_META_FACEBOOK_PAGE_TOKEN:'fixture-fb'}[k])}};
const json=(v,status=200)=>new Response(JSON.stringify(v),{status});
globalThis.fetch=async (url,opts={})=>{
 const u=new URL(String(url));calls.push(u.pathname+u.search);
 if(u.origin===project){
  switch(u.pathname){
   case '/auth/v1/user':return json({id:'fixture-user'});
   case '/rest/v1/test_employee_access':return json(admin?[{id:1}]:[]);
   case '/rest/v1/rpc/is_test_admin':return json(admin);
   case '/rest/v1/rpc/test_meta_whatsapp_metrics':return json({received:0,awaitingDelivery:0,delivered:0,failed:0});
   case '/rest/v1/rpc/test_read_snap_credentials':return json({access_token:'fixture-token',refresh_token:'fixture-refresh',expires_at:'2027-01-01T00:00:00Z'});
   default:throw Error('Unexpected DB fixture path');
  }
 }
 if(u.origin==='https://graph.facebook.com'){
  if(!u.pathname.includes('/act_'))return json({followers_count:5,data:[{values:[]}]});
  if(mode==='expired')return json({error:{code:190,error_subcode:463}},400);
  const q=u.searchParams,period=q.get('date_preset'),camp=q.get('level')==='campaign',place=q.has('breakdowns');
  if(mode==='positive'&&camp&&period!=='maximum')return json({error:{code:100}},400);
  const row={account_currency:'USD',spend:mode==='zero'?'0':'12.50',impressions:mode==='zero'?'0':'100',clicks:mode==='zero'?'0':'5',date_start:period==='last_90d'?'2026-09-21':'2026-11-20',date_stop:'2026-12-19'};
  return json({data:camp?(mode==='zero'?[]:[{...row,campaign_id:'1',campaign_name:'Fixture'}]):[place?{...row,publisher_platform:'instagram'}:row]});
 }
 if(u.origin==='https://adsapi.snapchat.com'){
  const path='/v1/adaccounts/'+id;
  if(u.pathname===path)return json({request_status:'SUCCESS',adaccounts:[{sub_request_status:'SUCCESS',adaccount:{id,currency:'USD',timezone:'Asia/Kuwait'}}]});
  if(u.pathname===path+'/campaigns')return json({request_status:'SUCCESS',campaigns:[{sub_request_status:'SUCCESS',campaign:{id:'fixture-campaign',name:'Fixture'}}]});
  if(u.pathname!==path+'/stats')throw Error('Unexpected Snap fixture path');
  const q=u.searchParams,breakdown=q.has('breakdown'),start=q.get('start_time'),end=q.get('end_time');
  const t={id,...(start?{start_time:start}:{}),...(end?{end_time:end}:{})};
  if(breakdown)t.breakdown_stats={campaign:mode==='lifetime'?[{id:'fixture-campaign',stats:{spend:2500000,impressions:10,swipes:1,video_views:1}}]:[]};
  else{
   if(mode==='missing')return json({},503);
   t.stats=mode==='zero'?{spend:0,impressions:0,swipes:0,video_views:0}:{spend:12500000,impressions:100,swipes:5,video_views:4};
  }
  return json({request_status:'SUCCESS',total_stats:[{sub_request_status:'SUCCESS',total_stat:t}]});
 }
 throw Error('Unexpected fixture origin; no external network');
};
await import('./social-index-proposal.mjs');
const post=async (p,auth=true)=>handle(new Request('https://fixture.invalid',{method:'POST',headers:{...(auth?{Authorization:'Bearer fixture'}:{}),'Content-Type':'application/json'},body:JSON.stringify({adPeriod:p})}));
let res=await post('last_30d',false);assert.equal(res.status,401);assert.equal(calls.length,0);
admin=false;res=await post('last_30d');assert.equal(res.status,403);assert(!calls.some(x=>x.includes('/insights')));
admin=true;calls=[];let r=await (await post('last_30d')).json();
assert.equal(r.metaAds.status,'connected');assert.equal(r.metaAds.summary.spend,12.5);assert.equal(r.metaAds.campaignStatus,'unavailable');
assert.equal(r.snapchat.spend,12.5);assert.equal(r.snapchat.from,'2026-11-20');assert.equal(r.snapchat.to,'2026-12-19');
assert.equal(r.instagram.followers,5);assert.equal(r.facebook.status,'connected');assert.equal(r.whatsapp.status,'available');
mode='zero';r=await (await post('last_90d')).json();assert.equal(r.metaAds.summary.spend,0);assert.equal(r.snapchat.spend,0);assert.equal(r.snapchat.from,'2026-09-21');
mode='missing';r=await (await post('last_30d')).json();assert.equal(r.snapchat.spend,null);assert.equal(r.snapchat.from,null);
mode='expired';r=await (await post('last_30d')).json();assert.equal(r.metaAds.status,'authorization_expired');assert.equal(r.metaAds.diagnostic.apiSubcode,463);assert.equal(r.snapchat.spend,12.5);
mode='lifetime';calls=[];r=await (await post('maximum')).json();assert.equal(r.metaAds.summary.spend,12.5);assert.equal(r.snapchat.spend,2.5);assert.equal(calls.filter(x=>x.includes('/stats?')).length,1);
console.log('PASS: combined handler, admin gates, 30/90 dates, zero vs unavailable, independent platforms, expiry, lifetime; mocked network only');
