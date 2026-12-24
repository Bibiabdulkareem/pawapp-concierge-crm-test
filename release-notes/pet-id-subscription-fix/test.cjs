const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(process.argv[2]||'release-notes/pet-id-subscription-fix/index.js','utf8');
const P='https://faireklbtnbcvvgiyyxd.supabase.co',B='https://clinics.pawapp.net/api/concierge/v1',O='https://bibiabdulkareem.github.io';
const t=(id,type,date,amount,customer_id,subscription_id,subscription_type)=>({transaction_id:id,type,date,amount,currency:'KWD',customer_id,subscription_id,subscription_type});
const tx=[t('old','payment','2025-12-30','2.000',1,1,'monthly'),t('a','payment','2026-01-01','3.000',1,2,'monthly'),t('b','payment','2026-01-02','5.000',1,3,'yearly'),t('c','payment','2026-01-03','7.000',2,4,'one_time'),t('r','refund','2026-01-04','-5.000',1,3,'yearly'),t('d','payment','2026-02-01','2.000',2,5,'monthly')];
const subs=[1,2,3,4,5,6].map((id,i)=>({subscription_id:id,customer_id:id<=3?1:2,type:id===3?'yearly':id===4?'one_time':'monthly',status:id===6?'unpaid':'active',payment_status:id===6?'failed':'paid',is_renewal:id===2||id===5?true:id===4?null:false,start_date:id===1?'2025-12-30':id===5?'2026-02-01':'2026-01-01',end_date:'2026-12-31',paid_at:id===6?null:'2026-01-01',amount:id===6?'0.000':'2.000',currency:'KWD'}));
const totals=(p,g,r,n,rc=0)=>({payments_count:p,paid_amount:g,refunded_amount:r,net_amount:n,refunds_count:rc,currency:'KWD'});
async function run({role='admin',broken='',year='2026',env='live',key='fixture-live'}={}){
 let h;const calls=[],logs=[];
 const fetch=async(url,o={})=>{
  calls.push({url,method:o.method||'GET'});
  if(url===P+'/auth/v1/user')return Response.json({id:'fixture'});
  if(url===P+'/rest/v1/rpc/test_finance_role')return Response.json(role);
  if(url===B+'/health')return Response.json({status:true,environment:env});
  const u=new URL(url),path=u.pathname;
  if(path.endsWith('/summary')){
   const rows=u.searchParams.get('group_by')==='month'?[{period:'2026-01',...totals(3,'15.000','5.000',broken==='mismatch'?'11.000':'10.000',1)},{period:'2026-02',...totals(1,'2.000','0.000','2.000')}]:[{period:'2026',...totals(4,'17.000','5.000','12.000',1)}];
   return Response.json({status:true,data:rows});
  }
  if(path.endsWith('/transactions')||path.endsWith('/subscriptions')){
   const isTx=path.endsWith('/transactions'),rows=isTx?tx:subs,p=Number(u.searchParams.get('page')),per=2;
   let data=rows.slice((p-1)*per,p*per);
   if(!isTx&&broken==='nullable_subscription')data=data.map(x=>x.subscription_id===6?{...x,amount:null,currency:null}:x.subscription_id===2?{...x,amount:null}:x);
   if(!isTx&&broken==='unknown_classification')data=data.map(x=>({...x,is_renewal:null}));
   if(!isTx&&broken==='subscription_500'&&u.searchParams.get('per_page')==='500')return Response.json({}, {status:422});
   if(!isTx&&broken==='subscription_duplicate'&&p===2)data=subs.slice(0,2);
   if(!isTx&&broken==='subscription_missing'&&p===2)return Response.json({}, {status:502});
   if(broken==='duplicate'&&isTx&&p===2)data=tx.slice(0,2);
   if(broken==='missing'&&isTx&&p===2)return Response.json({}, {status:502});
   const allTotals=totals(5,broken==='history'?'20.000':'19.000','5.000',broken==='history'?'15.000':'14.000',1);
   return Response.json({status:true,pagination:{per_page:per,total:rows.length,last_page:Math.ceil(rows.length/per)},data,...(isTx?{totals:allTotals}:{})});
  }
  throw Error('unexpected');
 };
 vm.runInNewContext(src,{Deno:{env:{get:k=>({SUPABASE_URL:P,SUPABASE_ANON_KEY:'fixture',PAWAPP_PET_ID_LIVE_API_KEY:key})[k]},serve:x=>h=x},fetch,Response,AbortSignal,URL,Date,Intl,console:{log:x=>logs.push(x)}});
 const r=await h(new Request('https://fixture.invalid',{method:'POST',headers:{Origin:O,Authorization:'Bearer fixture','Content-Type':'application/json'},body:JSON.stringify({action:'summary',year})}));
 return {status:r.status,data:await r.json(),calls,logs};
}
(async()=>{
 for(const role of ['admin','accountant']){
  const r=await run({role});assert.equal(r.status,200);const d=r.data.detail;assert(d);assert.equal(r.data.summary.monthly[0].gross,'15.000');
  assert.equal(d.periods['2026-01'].people,2);assert.equal(d.periods['2026-01'].newPeople,1);assert.equal(d.periods['2026-01'].byPlan.yearly.people,1);assert.equal(d.periods['2026-01'].byPlan.one_time.people,1);assert.equal(d.periods['2026-01'].knownRenewals,1);assert.equal(d.periods['2026-01'].knownInitialSubscriptions,1);assert.equal(d.periods['2026-01'].unknownClassification,1);
  assert.equal(d.periods['2026'].people,2);assert.equal(d.periods['2026'].newPeople,1);assert.equal(d.transactions.length,5);assert.equal(d.subscriptions.length,5);assert.equal(d.transactions.find(x=>x.id==='r').amount,'5.000');assert.equal(d.subscriptions.find(x=>x.id==='6').paymentStatus,'failed');
  assert.equal(r.calls.filter(x=>x.url.includes('/transactions?')).length,3);assert.equal(r.calls.filter(x=>x.url.includes('/subscriptions?')).length,3);assert(r.calls.filter(x=>x.url.startsWith(B)).every(x=>x.method==='GET'));assert(!JSON.stringify(r.logs).includes('15.000'));
 }
 for(const broken of ['duplicate','missing','history']){const r=await run({broken});assert.equal(r.data.detail,null);assert.equal(r.data.summary.yearly[0].gross,'17.000');}
 const bad=await run({broken:'mismatch'});assert.equal(bad.data.summary.monthly,null);assert(bad.data.detail.periods['2026']);assert(!bad.data.detail.periods['2026-01']);
 for(const [opts,status] of [[{role:'operations'},403],[{role:'qa_tester'},403],[{role:'marketing_manager'},403],[{env:'test'},502],[{key:'pawc_test_invalid'},503],[{year:'2026&bad'},400]]){const r=await run(opts);assert.equal(r.status,status);assert(!r.calls.some(x=>x.url.includes('/reports/')));}

 for(const broken of ['nullable_subscription','subscription_500']){
  const r=await run({broken});assert(r.data.detail.subscriptionsComplete,broken+' must not discard subscription history');assert.equal(r.data.detail.periods['2026-01'].people,2);assert.equal(r.data.detail.periods['2026-01'].knownRenewals,1);assert.equal(r.data.detail.periods['2026-01'].knownInitialSubscriptions,1);assert.equal(r.data.summary.yearly[0].gross,'17.000');
  if(broken==='nullable_subscription')assert.equal(r.data.detail.subscriptions.find(x=>x.id==='6').amount,null);
 }
 for(const broken of ['unknown_classification','subscription_duplicate','subscription_missing']){
  const r=await run({broken});assert.equal(r.data.detail.periods['2026-01'].unknownClassification,3);assert.equal(r.data.detail.periods['2026-01'].knownInitialSubscriptions,null);assert.equal(r.data.detail.periods['2026-01'].knownRenewals,null);assert.equal(r.data.detail.periods['2026-01'].renewedPeople,null);
  assert.equal(r.data.detail.periods['2026-01'].people,2);assert.equal(r.data.summary.yearly[0].gross,'17.000');
  if(broken!=='unknown_classification'){assert.equal(r.data.detail.subscriptionsComplete,false);assert(r.logs.some(x=>x.includes('subscriptionFailure')));}
 }
 console.log('PASS observed API contract: all pages, unique customers, plan and first payment history, explicit renewals, free/unpaid excluded from collections, refunds, reconciliation, incomplete coverage and role gates');
})().catch(e=>{console.error(e);process.exitCode=1});