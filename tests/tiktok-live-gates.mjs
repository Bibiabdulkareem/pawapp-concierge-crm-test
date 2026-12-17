import assert from "node:assert/strict";
import {PROJECT,CALLBACK,createHandler,gate,parseReport,inSeoulRanges} from "../release-notes/edge-functions/concierge-tiktok-callback-live/index.mjs";
const c={enabled:true,confirmed:true};
const ranges={prefixes:[{ip_prefix:"192.0.2.0/24",region:"ap-northeast-2",network_border_group:"ap-northeast-2",service:"AMAZON"},{ip_prefix:"198.51.100.0/24",region:"ap-south-1",network_border_group:"ap-south-1",service:"AMAZON"}]};
const p={status:"probe_ok",region:"ap-northeast-2",publicIp:"192.0.2.12",rangeVerified:true};
assert.equal(gate(c,"ap-northeast-2",p),true);
for(const q of [{...c,enabled:false},{...c,confirmed:false}])assert.equal(gate(q,"ap-northeast-2",p),false);
assert.equal(gate(c,"ap-south-1",p),false);
assert.equal(gate(c,"ap-northeast-2",{...p,publicIp:"192.0.2.13"}),true);
assert.equal(gate(c,"ap-northeast-2",{...p,rangeVerified:false}),false);
assert.equal(gate(c,"ap-northeast-2",{...p,publicIp:"999.0.0.1"}),false);
assert.equal(inSeoulRanges("192.0.2.12",ranges),true);
assert.equal(inSeoulRanges("192.0.2.250",ranges),true);
assert.equal(inSeoulRanges("198.51.100.12",ranges),false);
assert.equal(inSeoulRanges("192.0.3.1",ranges),false);
assert.equal(inSeoulRanges("192.0.2.12",{prefixes:[{...ranges.prefixes[0],network_border_group:"GLOBAL"}]}),false);
assert.equal(inSeoulRanges("192.0.2.12",{prefixes:[{...ranges.prefixes[0],ip_prefix:"0.0.0.0/0"}]}),false);
assert.equal(inSeoulRanges("192.0.2.12",{}),false);
const data={code:0,data:{page_info:{total_page:1},list:[{dimensions:{advertiser_id:"12345"},metrics:{spend:"1.000",impressions:"100",clicks:"2"}}]}};
assert.deepEqual(parseReport(data,"12345"),{kind:"reported",metrics:{spend:"1.000",impressions:"100",clicks:"2"}});
assert.equal(parseReport(data,"54321"),null);assert.equal(parseReport({...data,code:403},"12345"),null);
assert.deepEqual(parseReport({code:0,data:{page_info:{total_page:0},list:[]}},"12345"),{kind:"empty",metrics:null});
let requests=0;const fetcher=async()=>{requests++;throw Error("Network forbidden in fixture");};
const h=createHandler(n=>({SUPABASE_URL:PROJECT,SB_REGION:"ap-south-1"})[n],fetcher);
assert.equal((await h(new Request(CALLBACK))).status,200);
assert.equal((await h(new Request(CALLBACK+"?state=11111111-1111-4111-8111-111111111111&auth_code=fixture"))).status,303);
assert.equal((await h(new Request(CALLBACK,{method:"POST",body:JSON.stringify({action:"internal_exchange"})}))).status,403);
assert.equal(requests,0);
assert.equal((await createHandler(()=>undefined,fetcher)(new Request(CALLBACK))).status,503);
assert.equal(requests,0);
console.log("PASS: isolated gates, blocked unconfigured callback, rejected untrusted worker, region/IP mismatch, report validation and empty versus failure. No real network.");

// Full end-to-end fixture: simulated Kuwait-nearest gateway to pinned Seoul worker.
// Synthetic IDs and token only; fail closed on any unhandled URL. Never contact providers.
const user='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',sid='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const fixed=new Date('2026-12-16T16:00:00Z');
const auth='Bearer fixture.'+Buffer.from(JSON.stringify({session_id:sid})).toString('base64url')+'.fixture';
const fakeKey='fixture-service-role',fakeWorker='fixture-worker-secret-not-a-real-key-1234',fakeToken='fixture-token-not-valid';
function harness({ip='192.0.2.12',ips=null,active=true,admin=true,advertiser='12345',advertisers=null,providerStatus=200,flags=true,regionConfirmed=true,rangeFail=false,metadataStatus=200,metadataAccount='12345',reportCurrency=null,currencyMetricStatus=null,campaignMode='reported'}={}){
 const map={SUPABASE_URL:PROJECT,SUPABASE_SERVICE_ROLE_KEY:fakeKey,SUPABASE_ANON_KEY:'fixture-anon',PAWAPP_LIVE_TIKTOK_WORKER_SECRET:fakeWorker,PAWAPP_LIVE_TIKTOK_APP_SECRET:'fixture-app-secret',PAWAPP_LIVE_TIKTOK_ACTIVATION_ADMIN_ID:user,PAWAPP_LIVE_TIKTOK_ADVERTISER_ID:'12345',PAWAPP_LIVE_TIKTOK_REPORT_DATE:'2026-12-15',PAWAPP_LIVE_TIKTOK_REPORT_CURRENCY:'KWD',PAWAPP_LIVE_TIKTOK_EXPECTED_EGRESS_IP:'192.0.2.12',PAWAPP_LIVE_TIKTOK_ENABLED:'true',PAWAPP_LIVE_TIKTOK_REGION_APPROVED:'true'};
 let state=null,connection=null,exchanges=0,reports=0,regionalCalls=0,probes=0;
 if(!flags)delete map.PAWAPP_LIVE_TIKTOK_ENABLED;
 if(!regionConfirmed)delete map.PAWAPP_LIVE_TIKTOK_REGION_APPROVED;
 const logs=[];
 const out=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});
 let worker;
 const f=async(url,opt={})=>{
  const u=new URL(url);const body=opt.body?JSON.parse(opt.body):null;
  if(u.href===CALLBACK){
   assert.equal(opt.headers['x-region'],'ap-northeast-2');
   assert.equal(opt.headers['x-paw-worker'],fakeWorker);
   regionalCalls++;
   const res=await worker(new Request(url,{method:'POST',headers:opt.headers,body:opt.body}));
   const hh=new Headers(res.headers);hh.set('x-sb-edge-region','ap-northeast-2');
   return new Response(await res.text(),{status:res.status,headers:hh});
  }
  if(u.href==='https://checkip.amazonaws.com/')return new Response((ips?ips[Math.min(probes++,ips.length-1)]:ip)+'\n');
  if(u.href==='https://ip-ranges.amazonaws.com/ip-ranges.json')return rangeFail?new Response(null,{status:503}):out(ranges);
  if(u.origin===PROJECT){
   if(u.pathname==='/auth/v1/user')return opt.headers.Authorization===auth?out({id:user}):out({},401);
   if(u.pathname==='/rest/v1/rpc/is_test_admin')return out(admin);
   if(u.pathname==='/rest/v1/rpc/test_marketing_oauth_session_active'){assert.equal(body.p_user_id,user);assert.equal(body.p_session_id,sid);return out(active);}
   if(u.pathname==='/rest/v1/test_tiktok_connection')return out(connection?[connection]:[]);
   if(u.pathname==='/rest/v1/test_tiktok_oauth_states'){
    if(opt.method==='POST'){assert.equal(body.admin_id,user);assert.equal(body.session_id,sid);assert.equal(state,null);state={...body};return out([state],201);}
    if(opt.method==='PATCH'){
     if(!state||u.searchParams.get('nonce')!=='eq.'+state.nonce||Date.parse(state.expires_at)<=fixed.getTime())return out([]);
     state.expires_at=body.expires_at;return out([{admin_id:user,session_id:sid}]);
    }
    return out(state?[state]:[]);
   }
   if(u.pathname==='/rest/v1/rpc/pawapp_tiktok_reporting_token'){assert.equal(body.p_account,'12345');return out(connection?fakeToken:null);}
   if(u.pathname==='/rest/v1/rpc/test_store_tiktok_connection'){assert.equal(body.token,fakeToken);assert.deepEqual(body.advertisers,['12345']);connection={connected_at:fixed.toISOString()};return new Response(null,{status:204});}
  }
  if(u.origin==='https://business-api.tiktok.com'){
   if(u.pathname==='/open_api/v1.3/oauth2/access_token/'){
    exchanges++;assert.equal(opt.method,'POST');assert.equal(body.auth_code,'fixture-code');assert.equal(body.secret,'fixture-app-secret');
    return providerStatus===200?out({code:0,data:{access_token:fakeToken,advertiser_ids:advertisers??[advertiser]}}):new Response(null,{status:providerStatus});
   }
   if(u.pathname==='/open_api/v1.3/advertiser/info/'){
    assert.equal(opt.headers['Access-Token'],fakeToken);
    assert.deepEqual(JSON.parse(u.searchParams.get('advertiser_ids')),['12345']);
    return metadataStatus===200?out({code:0,data:{list:[{advertiser_id:metadataAccount,currency:'KWD',timezone:'Asia/Kuwait'}]}}):out({code:40001,request_id:'fixture-metadata-rejected'},metadataStatus);
   }
   if(u.pathname==='/open_api/v1.3/report/integrated/get/'){
    reports++;assert.equal(opt.headers['Access-Token'],fakeToken);assert.equal(u.searchParams.get('advertiser_id'),'12345');
    if(u.searchParams.get('data_level')==='AUCTION_CAMPAIGN'){
      assert.deepEqual(JSON.parse(u.searchParams.get('dimensions')),['campaign_id']);
      if(campaignMode==='unavailable')return out({code:40001},403);
      if(campaignMode==='empty')return out({code:0,data:{list:[],page_info:{total_page:0}}});
      return out({code:0,data:{page_info:{total_page:campaignMode==='partial'?2:1},list:[{dimensions:{campaign_id:'45678'},metrics:{campaign_name:'Campaign fixture',currency:'KWD',spend:'1.000',impressions:'100',clicks:'2',video_play_actions:'5'}}]}});
    }
    if(JSON.parse(u.searchParams.get('metrics')).includes('currency')){
      if(currencyMetricStatus)return out({code:currencyMetricStatus,request_id:'fixture-optional-metric'});
      if(reportCurrency)return out({...data,data:{...data.data,list:[{dimensions:{advertiser_id:'12345'},metrics:{...data.data.list[0].metrics,currency:reportCurrency}}]}});
    }
    return out(data);
   }
  }
  throw Error('Unexpected fixture request: '+u.pathname);
 };
 worker=createHandler(n=>n==='SB_REGION'?'ap-northeast-2':map[n],f,()=>fixed,x=>logs.push(x));
 const h=createHandler(n=>n==='SB_REGION'?'ap-south-1':map[n],f,()=>fixed,x=>logs.push(x));
 return {h,logs,count:()=>({exchanges,reports,regionalCalls,connected:!!connection}),post:(action,extra={})=>h(new Request(CALLBACK,{method:'POST',headers:{Authorization:auth},body:JSON.stringify({action,...extra})}))};
}
async function begin(t){
 const response=await t.post('start');assert.equal(response.status,200);
 const started=await response.json();assert.equal(started.status,'ready');
 const url=new URL(started.url);assert.equal(url.origin,'https://business-api.tiktok.com');assert.equal(url.searchParams.get('redirect_uri'),CALLBACK);
 return CALLBACK+'?state='+url.searchParams.get('state')+'&auth_code=fixture-code';
}
const ok=harness({ips:['192.0.2.12','192.0.2.13','192.0.2.14']}),callback=await begin(ok);
assert.equal((await ok.h(new Request(callback))).headers.get('Location').includes('tiktok=authorized'),true);
assert.equal(ok.count().exchanges,1);assert.equal(ok.count().reports,1);assert.equal(ok.count().connected,true);
assert.equal((await ok.h(new Request(callback))).headers.get('Location').includes('tiktok=failed'),true);
assert.equal(ok.count().exchanges,1);assert.equal(ok.count().reports,1);
assert.equal((await ok.post('status')).status,200);
assert.equal((await ok.post('start')).status,409);
for(const row of ok.logs){const line=JSON.stringify(row);for(const secret of [fakeToken,fakeWorker,fakeKey,'fixture-app-secret','fixture-code'])assert.equal(line.includes(secret),false);}
const blocked=harness({ip:'198.51.100.13'});assert.equal((await blocked.post('start')).status,409);assert.equal(blocked.count().exchanges,0);
const missingFlags=harness({flags:false,regionConfirmed:false});
assert.deepEqual(await (await missingFlags.post('status')).json(),{status:'configuration_required',missing:['activation_disabled','region_unconfirmed']});
assert.equal((await missingFlags.post('start')).status,409);assert.equal(missingFlags.count().exchanges,0);
const rangesDown=harness({rangeFail:true});assert.equal((await rangesDown.post('start')).status,409);assert.equal(rangesDown.count().exchanges,0);
const drift=harness({ips:['192.0.2.12','198.51.100.12']});const driftCb=await begin(drift);await drift.h(new Request(driftCb));assert.equal(drift.count().exchanges,0);
const reportDrift=harness({ips:['192.0.2.12','192.0.2.13','198.51.100.12']});const reportCb=await begin(reportDrift);await reportDrift.h(new Request(reportCb));assert.equal(reportDrift.count().exchanges,1);assert.equal(reportDrift.count().reports,0);assert.equal(reportDrift.count().connected,true);
assert.equal((await (await drift.post('status')).json()).status,'attempt_locked');
const noAdmin=harness({admin:false});assert.equal((await noAdmin.post('start')).status,403);assert.equal(noAdmin.count().exchanges,0);
const expiredSession=harness({active:false});const expiredCallback=await begin(expiredSession);await expiredSession.h(new Request(expiredCallback));assert.equal(expiredSession.count().exchanges,0);assert.equal(expiredSession.count().connected,false);
const wrong=harness({advertiser:'54321'});const wrongCallback=await begin(wrong);await wrong.h(new Request(wrongCallback));assert.equal(wrong.count().exchanges,1);assert.equal(wrong.count().reports,0);assert.equal(wrong.count().connected,false);
const denied=harness({providerStatus:403});const deniedCallback=await begin(denied);await denied.h(new Request(deniedCallback));await denied.h(new Request(deniedCallback));assert.equal(denied.count().exchanges,1);assert.equal(denied.count().reports,0);assert.equal(denied.count().connected,false);
console.log('PASS: complete mocked callback, pinned worker, active administrator and session, one exchange, one report, replay lock, wrong account, denied IP, 403 without retry, sanitized logging.');

console.log('PASS dynamic egress: rotated IPs, range feed failure, outside-region denial, missing flags, callback/report drift, existing security controls');

const multi=harness({advertisers:['54321','12345','67890']});const multiCb=await begin(multi);
assert.equal((await multi.h(new Request(multiCb))).headers.get('Location').includes('tiktok=authorized'),true);
assert.equal(multi.count().exchanges,1);assert.equal(multi.count().reports,1);assert.equal(multi.count().connected,true);
assert.deepEqual(multi.logs.find(x=>x.event==='tiktok_account_validation').advertiserCount,3);
assert.equal(multi.logs.find(x=>x.event==='tiktok_account_validation').approvedAccountPresent,true);
for(const ids of [['54321','67890'],[],['12345',null],[12345],['12345','invalid']]){
 const t=harness({advertisers:ids});const cb=await begin(t);await t.h(new Request(cb));await t.h(new Request(cb));
 assert.equal(t.count().exchanges,1);assert.equal(t.count().reports,0);assert.equal(t.count().connected,false);
}
console.log('PASS approved advertiser in multi-account response; only approved advertiser stored and queried, invalid/missing advertiser rejected, no replay');

const persistent=harness();await persistent.h(new Request(await begin(persistent)));
const report=await (await persistent.post('metrics',{period:'maximum'})).json();
assert.equal(report.status,'connected');assert.equal(report.currency,'KWD');assert.equal(report.period,'maximum');assert.equal(report.spend,1);assert.equal(report.impressions,100);assert.equal(report.clicks,2);
assert.equal(persistent.count().exchanges,1);assert.equal(persistent.count().reports,2);
const noToken=harness();assert.equal((await (await noToken.post('metrics',{period:'maximum'})).json()).status,'authorization_required');
assert.equal(noToken.count().reports,0);
console.log('PASS saved token report without reauthorization');

for(const opts of [{metadataStatus:403},{metadataAccount:'54321'}]){
 const t=harness(opts);await t.h(new Request(await begin(t)));
 const report=await (await t.post('metrics',{period:'maximum'})).json();
 assert.equal(report.status,'connected');assert.equal(report.impressions,100);assert.equal(report.clicks,2);
 assert.equal(report.spend,null);assert.equal(report.currency,null);assert.equal(report.currencyVerified,false);
 assert.equal(t.count().exchanges,1);assert.equal(t.count().reports,2);assert.equal(t.count().connected,true);
 const bounded=await (await t.post('metrics',{period:'last_30d'})).json();
 assert.equal(bounded.status,'authorized');assert.equal(bounded.reportStatus,'account_timezone_unverified');
 assert.equal(t.count().reports,2);
}
console.log('PASS lifetime report succeeds without metadata permission; unverified currency withheld; bounded reports fail closed');

const curr=harness({reportCurrency:'KWD',metadataStatus:403});await curr.h(new Request(await begin(curr)));
const currReport=await (await curr.post('metrics',{period:'maximum'})).json();
assert.equal(currReport.status,'connected');assert.equal(currReport.spend,1);assert.equal(currReport.currency,'KWD');assert.equal(currReport.currencyVerified,true);assert.equal(curr.count().exchanges,1);assert.equal(curr.count().reports,2);
const unsupported=harness({currencyMetricStatus:40002,metadataStatus:403});await unsupported.h(new Request(await begin(unsupported)));
const fallback=await (await unsupported.post('metrics',{period:'maximum'})).json();
assert.equal(fallback.status,'connected');assert.equal(fallback.impressions,100);assert.equal(fallback.spend,null);assert.equal(unsupported.count().reports,3);
const permission=harness({currencyMetricStatus:40001});await permission.h(new Request(await begin(permission)));
assert.equal((await (await permission.post('metrics',{period:'maximum'})).json()).status,'authorized');
assert.equal(permission.count().reports,2);assert.equal(permission.count().exchanges,1);
console.log('PASS report-provided currency, bounded invalid-metric fallback, no retry on permission denial');

for(const mode of ['reported','partial','empty','unavailable']){
 const t=harness({campaignMode:mode});await t.h(new Request(await begin(t)));
 const r=await (await t.post('metrics',{period:'maximum',includeCampaigns:true})).json();
 assert.equal(r.status,'connected');assert.equal(r.spend,1);assert.equal(t.count().exchanges,1);assert.equal(t.count().reports,3);
 assert.equal(r.campaignStatus,mode==='reported'||mode==='empty'?'verified':mode);
 if(mode==='unavailable')assert.equal(r.campaigns,undefined);
 else if(mode==='empty')assert.deepEqual(r.campaigns,[]);
 else {assert.equal(r.campaigns[0].name,'Campaign fixture');assert.equal(r.campaigns[0].spend,1);assert.equal(r.campaignsHasMore,mode==='partial');}
}
const dated=harness();await dated.h(new Request(await begin(dated)));
const dr=await (await dated.post('metrics',{period:'last_30d',includeCampaigns:true})).json();
assert.equal(dr.status,'connected');assert.equal(dr.from,'2026-11-16');assert.equal(dr.to,'2026-12-15');assert.equal(dr.campaignStatus,'verified');
console.log('PASS campaign details, partial/empty/unavailable, verified account date window, saved authorization');
