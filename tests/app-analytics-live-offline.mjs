import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {createHandler,gaRows,metrics,streams,parsePlay,readPlayReports} from '../supabase/functions/concierge-app-analytics-live/index.mjs';
import {storageError} from '../supabase/functions/concierge-app-analytics-live/store-readers.mjs';
const live='https://faireklbtnbcvvgiyyxd.supabase.co',testProject='https://fccvnotgsmxirhztveai.supabase.co',origin='https://bibiabdulkareem.github.io';
const env=(over={})=>name=>({SUPABASE_URL:live,SUPABASE_ANON_KEY:'QA-fake-key',...over})[name];
const req=(method='POST',headers={})=>new Request(live+'/functions/v1/concierge-app-analytics-live',{method,headers});
const auth={authorization:'Bearer synthetic.fixture.jwt',origin};
const noNetwork=async()=>{throw Error('unexpected network')};
test('LIVE config separate from TEST and frontend endpoints match',()=>{
 const src=fs.readFileSync(new URL('../supabase/functions/concierge-app-analytics-live/index.mjs',import.meta.url),'utf8');
 assert.ok(src.includes(live));assert.ok(!src.includes(testProject));assert.ok(!src.includes('PAWAPP_TEST_'));
 for(const key of ['APPLE_PRIVATE_KEY','APPLE_KEY_ID','APPLE_ISSUER_ID','GOOGLE_ANALYTICS_SERVICE_ACCOUNT_JSON'])assert.ok(src.includes('PAWAPP_LIVE_'+key));
 assert.ok(fs.readFileSync(new URL('../live/app-analytics.js',import.meta.url),'utf8').includes("invoke('concierge-app-analytics-live'"));
 assert.ok(fs.readFileSync(new URL('../app-analytics.js',import.meta.url),'utf8').includes("invoke('concierge-app-analytics-test'"));
});
test('wrong project fails closed without network',async()=>{let calls=0;const r=await createHandler(env({SUPABASE_URL:testProject}),async()=>{calls++;throw Error('network')})(req('POST',auth));assert.equal(r.status,503);assert.equal(calls,0)});
test('missing environment key fails closed',async()=>assert.equal((await createHandler(env({SUPABASE_ANON_KEY:undefined}),noNetwork)(req('POST',auth))).status,503));
test('preflight correct origin',async()=>{const r=await createHandler(env(),noNetwork)(req('OPTIONS',{origin}));assert.equal(r.status,204);assert.equal(r.headers.get('access-control-allow-origin'),origin)});
test('wrong origin blocked',async()=>assert.equal((await createHandler(env(),noNetwork)(req('POST',{...auth,origin:'https://invalid.example'}))).status,403));
test('GET blocked',async()=>assert.equal((await createHandler(env(),noNetwork)(req('GET',auth))).status,405));
test('missing or malformed authorization blocked',async()=>{for(const authorization of ['', 'Bearer invalid'])assert.equal((await createHandler(env(),noNetwork)(req('POST',{origin,authorization}))).status,401)});
test('unauthorized role no provider call',async()=>{const seen=[];const r=await createHandler(env(),async(url,init)=>{seen.push(url);assert.equal(url,live+'/rest/v1/rpc/can_test_manage_marketing');assert.equal(init.headers.Authorization,auth.authorization);return Response.json(false)})(req('POST',auth));assert.equal(r.status,403);assert.equal(seen.length,1)});
test('authorization outage fails closed',async()=>assert.equal((await createHandler(env(),noNetwork)(req('POST',auth))).status,503));
test('missing LIVE credentials truthful unavailable; no TEST fallback',async()=>{const calls=[];const r=await createHandler(env({PAWAPP_TEST_APPLE_PRIVATE_KEY:'fake-test',PAWAPP_TEST_GOOGLE_ANALYTICS_SERVICE_ACCOUNT_JSON:'fake-test'}),async url=>{calls.push(url);assert.equal(url,live+'/rest/v1/rpc/can_test_manage_marketing');return Response.json(true)})(req('POST',auth));assert.equal(r.status,200);const d=await r.json();assert.equal(d.ok,true);for(const k of ['apple','android','ga'])assert.equal(d[k].status,'configuration_required');assert.equal(calls.length,1);assert.equal(r.headers.get('cache-control'),'no-store')});
const ga={dimensionHeaders:[{name:'streamId'}],metricHeaders:metrics.map(name=>({name})),rowCount:1,rows:[{dimensionValues:[{value:streams.ios}],metricValues:['5','3','7','6','20'].map(value=>({value}))}]};
test('GA separates platforms, missing stream not zero',()=>{const r=gaRows(ga);assert.equal(r.ios.activeUsers,5);assert.equal(r.ios.newUsers,3);assert.equal(r.android,null)});
test('GA rejects thresholded or duplicate stream',()=>{assert.throws(()=>gaRows({...ga,metadata:{subjectToThresholding:true}}));assert.throws(()=>gaRows({...ga,rowCount:2,rows:[...ga.rows,...ga.rows]}))});
const header='Date,Package Name,Country,Daily Device Installs,Daily User Installs,Daily Device Uninstalls\n';
const bytes=x=>new TextEncoder().encode(x);
test('Play aggregates correct package and period',()=>{const r=parsePlay(bytes(header+'2026-11-03,com.paw.customer,KW,5,4,1\n2026-11-03,com.paw.customer,SA,2,1,0\n'),'2026-11','installs');assert.equal(r.status,'report_available');assert.equal(r.counts['Daily Device Installs'],7);assert.equal(r.counts['Daily User Installs'],5);assert.equal(r.reportedDays,1)});
test('Play rejects wrong app and duplicate partition',()=>{assert.throws(()=>parsePlay(bytes(header+'2026-11-03,other.app,KW,5,4,1\n'),'2026-11','installs'));const row='2026-11-03,com.paw.customer,KW,5,4,1\n';assert.throws(()=>parsePlay(bytes(header+row+row),'2026-11','installs'))});
test('Play 403 remains error, never a zero count',async()=>{const r=await readPlayReports(async()=>Response.json({error:{errors:[{reason:'forbidden'}]}},{status:403}),'synthetic-token',new Date('2026-12-15T12:00:00Z'));assert.equal(r.status,'provider_error');assert.equal(r.reports.installs.httpStatus,403);assert.equal(r.reports.installs.counts,undefined)});
test('provider error message not leaked',async()=>{const e=await storageError(Response.json({error:{message:'QA-private-detail',errors:[{reason:'forbidden'}]}},{status:403}));assert.equal(e.reason,'forbidden');assert.ok(!JSON.stringify(e).includes('QA-private-detail'))});


const fixtureNow=new Date('2026-12-16T09:00:00Z');
const fixtureRow='2026-11-03,com.paw.customer,KW,5,4,1\n';
function playFixture(csv,{size,throwMedia=false}={}){
 const data=bytes(csv);
 return async(url)=>{
  const u=new URL(url),name=decodeURIComponent(u.pathname.split('/').at(-1));
  if(!name.includes('/installs/'))return Response.json({error:{errors:[{reason:'notFound'}]}},{status:404});
  if(u.searchParams.get('alt')!=='media')return Response.json({name,size:String(size??data.length),generation:'123'});
  if(throwMedia)throw Error('PRIVATE_NETWORK_DETAIL');
  return new Response(data);
 };
}
test('Play downloaded report counts unchanged',async()=>{const r=await readPlayReports(playFixture(header+fixtureRow),'synthetic-token',fixtureNow);assert.equal(r.status,'partial_report');assert.equal(r.reports.installs.counts['Daily Device Installs'],5)});
test('Play documented alternate uninstall column',()=>{const r=parsePlay(bytes(header.replace('Daily Device Uninstalls','Daily Device Uninstallations')+fixtureRow),'2026-11','installs');assert.equal(r.counts['Daily Device Uninstalls'],1)});
test('Play diagnostic: media size mismatch',async()=>{const r=await readPlayReports(playFixture(header+fixtureRow,{size:1}),'synthetic-token',fixtureNow);assert.equal(r.reports.installs.reason,'media_size_mismatch');assert.equal(r.reports.installs.counts,undefined)});
test('Play diagnostic: CSV schema error is redacted',async()=>{const r=await readPlayReports(playFixture('Date,Package Name,Country,PRIVATE_COLUMN\n2026-11-03,com.paw.customer,KW,1\n'),'synthetic-token',fixtureNow);assert.equal(r.reports.installs.reason,'csv_schema');assert.ok(!JSON.stringify(r).includes('PRIVATE_COLUMN'))});
test('Play diagnostic: network error is redacted',async()=>{const r=await readPlayReports(playFixture(header+fixtureRow,{throwMedia:true}),'synthetic-token',fixtureNow);assert.equal(r.reports.installs.reason,'media_request_failed');assert.ok(!JSON.stringify(r).includes('PRIVATE_NETWORK_DETAIL'))});

import {gzipSync} from 'node:zlib';
function transcodedFixture({raw=false,conflict=false}={}){
 const plain=Buffer.concat([Buffer.from([255,254]),Buffer.from(header+fixtureRow,'utf16le')]),stored=gzipSync(plain);
 return async url=>{
  const u=new URL(url),name=decodeURIComponent(u.pathname.split('/').at(-1));
  if(!name.includes('/installs/'))return Response.json({error:{errors:[{reason:'notFound'}]}},{status:404});
  if(u.searchParams.get('alt')!=='media')return Response.json({name,size:String(stored.length),generation:'123',contentEncoding:'gzip'});
  return new Response(raw?stored:plain,{headers:{'x-goog-stored-content-encoding':'gzip','x-goog-stored-content-length':String(conflict?1:stored.length),'x-goog-generation':'123',...(raw?{'content-encoding':'gzip'}:{})}});
 };
}
test('Play validates provider-decompressed UTF-16 report',async()=>{
 const r=await readPlayReports(transcodedFixture(),'synthetic-token',fixtureNow);
 assert.equal(r.reports.installs.status,'report_available');assert.equal(r.reports.installs.counts['Daily Device Installs'],5);
});
test('Play handles stored gzip report',async()=>{
 const r=await readPlayReports(transcodedFixture({raw:true}),'synthetic-token',fixtureNow);
 assert.equal(r.reports.installs.status,'report_available');assert.equal(r.reports.installs.counts['Daily Device Installs'],5);
});
test('Play rejects conflicting storage length',async()=>{
 const r=await readPlayReports(transcodedFixture({conflict:true}),'synthetic-token',fixtureNow);
 assert.equal(r.reports.installs.status,'unavailable');assert.equal(r.reports.installs.counts,undefined);
});

test('Play selected cross-month dates are summed only once; unavailable days remain partial',async()=>{
 const range={from:'2026-11-30',to:'2026-12-02'};
 const r=await readPlayReports(async url=>{
  const u=new URL(url),name=decodeURIComponent(u.pathname.split('/').at(-1));
  if(!name.includes('/installs/'))return Response.json({error:{errors:[{reason:'notFound'}]}},{status:404});
  const csv=name.includes('_202611_')?header+'2026-11-29,com.paw.customer,KW,100,100,0\n2026-11-30,com.paw.customer,KW,4,3,1\n':header+'2026-12-01,com.paw.customer,KW,5,4,0\n';
  const data=bytes(csv);
  return u.searchParams.get('alt')!=='media'?Response.json({name,size:String(data.length),generation:'123'}):new Response(data);
 },'synthetic-token',fixtureNow,range);
 const a=r.reports.installs;
 assert.equal(a.counts['Daily Device Installs'],9);
 assert.equal(a.counts['Daily User Installs'],7);
 assert.equal(a.reportedDays,2);
 assert.equal(a.expectedDays,3);
 assert.equal(a.coverage,'partial');
 assert.equal(a.firstDate,'2026-11-30');
 assert.equal(a.lastDate,'2026-12-01');
});
test('Play exact daily filter never includes neighboring days',()=>{
 const r=parsePlay(bytes(header+fixtureRow+'2026-11-04,com.paw.customer,KW,99,99,0\n'),'2026-11','installs',{from:'2026-11-03',to:'2026-11-03'});
 assert.equal(r.counts['Daily Device Installs'],5);
});
test('Selected range rejects invalid dates before any provider query',async()=>{
 const r=await createHandler(env(),async url=>{assert.equal(url,live+'/rest/v1/rpc/can_test_manage_marketing');return Response.json(true)})(new Request(live+'/functions/v1/concierge-app-analytics-live',{method:'POST',headers:auth,body:JSON.stringify({range:{from:'2026-02-30',to:'2026-03-01'}})}));
 assert.equal(r.status,400);
});
