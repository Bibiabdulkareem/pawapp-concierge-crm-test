const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync('release-notes/pet-id-live-source/index.js','utf8'),P='https://faireklbtnbcvvgiyyxd.supabase.co',O='https://bibiabdulkareem.github.io',B='https://clinics.pawapp.net/api/concierge/v1';
async function fixture({role='admin',project=P,env='live',key='fixture-live-key',origin=O,year='2026',fault=''}={}){
 let handler;const calls=[],logs=[];
 const fake=async(url,opt={})=>{
  calls.push({url:String(url),method:opt.method||'GET'});
  if(url===P+'/auth/v1/user')return Response.json({id:'fixture'});
  if(url===P+'/rest/v1/rpc/test_finance_role')return Response.json(role);
  if(url===B+'/health')return Response.json({status:true,environment:env});
  if(url.startsWith(B+'/reports/pet-id/summary')){
   const group=new URL(url).searchParams.get('group_by'),period=group==='month'?'2026-01':'2026';
   const rows=[fault==='unknown'?{period,unknown:6}:{period,total_paid:'6.000',total_refunded:'2.000',net_amount:fault==='badnet'?'5.000':'4.000',new_subscriptions:2,renewals:1,payment_count:3,currency:'KWD'}];
   if(fault==='duplicate'&&group==='month')rows.push(rows[0]);
   return Response.json({status:true,data:{currency:'KWD',timezone:'Asia/Kuwait',group_by:group,rows}});
  }
  if(url.startsWith(B+'/reports/pet-id/'))return Response.json({status:true,data:[{customer_id:'private-customer',email:'private@example.invalid',amount:'9.123',type:'monthly','privateDynamicKey':'private'}]});
  throw Error('unexpected URL');
 };
 vm.runInNewContext(code,{Deno:{env:{get:k=>({SUPABASE_URL:project,SUPABASE_ANON_KEY:'fixture-anon',PAWAPP_PET_ID_LIVE_API_KEY:key})[k]},serve:h=>handler=h},Response,AbortSignal,URL,Intl,Date,fetch:fake,console:{log:s=>logs.push(s)}});
 const r=await handler(new Request('https://fixture.invalid',{method:'POST',headers:{Origin:origin,Authorization:'Bearer fixture','Content-Type':'application/json'},body:JSON.stringify({action:'summary',year})}));
 return {status:r.status,data:await r.json(),calls,logs};
}
(async()=>{
 for(const role of ['admin','accountant']){
  const r=await fixture({role});assert.equal(r.status,200);assert.equal(r.data.summary.monthly[0].netCollections,'4.000');assert.equal(r.data.summary.monthly.length,1);assert.equal(r.data.summary.yearly[0].newSubscriptions,2);assert(r.calls.filter(x=>x.url.startsWith(B)).every(x=>x.method==='GET'));assert.equal(r.calls.filter(x=>x.url.startsWith(B+'/reports/')).length,4);
  for(const x of ['private-customer','private@example.invalid','privateDynamicKey','9.123','fixture-live-key'])assert(!JSON.stringify([r.data,r.logs]).includes(x));
  assert(!JSON.stringify(r.logs).includes('6.000'));assert(!JSON.stringify(r.logs).includes('4.000'));
 }
 for(const [opts,expected] of [[{role:'operations'},403],[{role:'qa_tester'},403],[{role:'marketing_manager'},403],[{project:'https://fccvnotgsmxirhztveai.supabase.co'},503],[{key:'pawc_test_fixture'},503],[{origin:'https://other.invalid'},403],[{env:'test'},502],[{year:'2026&x=y'},400]]){const r=await fixture(opts);assert.equal(r.status,expected);assert(!r.calls.some(x=>x.url.startsWith(B+'/reports')));}
 for(const fault of ['badnet','unknown']){const r=await fixture({fault});assert.equal(r.data.summary.monthly,null);assert.equal(r.data.summary.yearly,null);}
 const d=await fixture({fault:'duplicate'});assert.equal(d.data.summary.monthly,null);
 console.log('PASS live source fixture: GET-only, strict roles, KWD reconciliation, invalid/missing/duplicate rows unavailable, no private values logged');
})().catch(e=>{console.error(e);process.exitCode=1});
