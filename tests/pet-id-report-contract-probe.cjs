const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const code=fs.readFileSync('release-notes/pet-id-report-contract-probe/index.js','utf8');
const P='https://fccvnotgsmxirhztveai.supabase.co',O='https://pawapp-concierge-pet-id-test.onrender.com',B='https://dev.pawapp.net/api/concierge/v1';
const mock=(v,status=200)=>Response.json(v,{status});
async function fixture({role='admin',project=P,key='pawc_test_fixture_not_real',origin=O,method='POST',token='Bearer fixture',upstreamStatus=200,env='test',action='schema'}={}){
 let handler;const calls=[],logs=[];
 const fake=async(url,opt={})=>{
  calls.push({url:String(url),method:opt.method||'GET'});
  if(url===P+'/auth/v1/user')return mock({id:'fixture'});
  if(url===P+'/rest/v1/rpc/test_finance_role')return mock(role);
  if(url===B+'/health')return mock({status:true,environment:env});
  if(url.startsWith(B+'/reports/pet-id/'))return mock({status:true,data:[{email:'private@example.invalid',name:'Private Person',customer_id:'private-customer',amount:'2.000',type:'monthly',created_at:'2026-12-01'}],meta:{current_page:1,last_page:2}},upstreamStatus);
  throw Error('unapproved URL');
 };
 vm.runInNewContext(code,{Response,AbortSignal,Intl,Date,Set,Object,JSON,Deno:{env:{get:k=>({SUPABASE_URL:project,SUPABASE_ANON_KEY:'fixture-anon',PAWAPP_PET_ID_TEST_API_KEY:key})[k]},serve:h=>{handler=h}},fetch:fake,console:{log:s=>logs.push(s)}});
 const req=new Request('https://fixture.invalid',{method,headers:{Origin:origin,Authorization:token,'Content-Type':'application/json'},...(method==='POST'?{body:JSON.stringify({action})}:{})});
 const r=await handler(req);const data=r.status===204?null:await r.json();return {status:r.status,data,calls,logs};
}
(async()=>{
 for(const role of ['admin','accountant']){
  const r=await fixture({role});assert.equal(r.status,200);assert.equal(r.data.ok,true);assert.equal(r.calls.filter(x=>x.url.startsWith(B+'/reports/pet-id/')).length,3);assert(r.calls.filter(x=>x.url.startsWith(B)).every(x=>x.method==='GET'));assert(r.calls.some(x=>x.url.includes('group_by=month')));const s=JSON.stringify([r.data,r.logs]);for(const forbidden of ['private@example.invalid','Private Person','private-customer','2.000','2026-12-01','pawc_test_fixture_not_real'])assert(!s.includes(forbidden));assert(s.includes('decimal_3_string'));assert(s.includes('current_page'));assert(s.includes('monthly'));
 }
 for(const role of ['operations','qa_tester','marketing_manager','read_only',null]){const r=await fixture({role});assert.equal(r.status,403);assert(!r.calls.some(x=>x.url.startsWith(B)));}
 for(const [opts,status] of [[{project:'https://faireklbtnbcvvgiyyxd.supabase.co'},503],[{key:'pawc_live_fixture'},503],[{origin:'https://unknown.invalid'},403],[{method:'GET'},405],[{token:''},401],[{action:'other'},400],[{env:'live'},502]]){
  const r=await fixture(opts);assert.equal(r.status,status);assert(!r.calls.some(x=>x.url.startsWith(B+'/reports')));
 }
 const bad=await fixture({upstreamStatus:401});assert.equal(bad.status,200);assert.equal(bad.data.ok,false);assert(Object.values(bad.data.reports).every(x=>x.http===401&&!x.schema));
 const pre=await fixture({method:'OPTIONS'});assert.equal(pre.status,204);assert.equal(pre.calls.length,0);
 console.log('PASS TEST-only report schema probe: GET-only upstream, verified role gates, strict environment, no raw data/key exposure, failed source not represented as zero');
})().catch(e=>{console.error(e);process.exitCode=1});
