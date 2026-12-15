import assert from 'node:assert/strict';
const LIVE='https://faireklbtnbcvvgiyyxd.supabase.co', BASE='https://clinics.pawapp.net/fixture';
const P='+12025550100'; // reserved fictional NANP number; all requests mocked
let gate='allow',gateCalls=0;
let handler,role='operations',status=200,environment='live',phone=P,calls=[],unexpected=[];
const cfg={SUPABASE_URL:LIVE,SUPABASE_ANON_KEY:'fixture-anon',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',PAWAPP_LIVE_PET_ID_ENABLED:'true',PAWAPP_PET_ID_LIVE_API_KEY:'fixture-key',PAWAPP_PET_ID_LIVE_BASE_URL:BASE};
const reply=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json'}});
const card=(id,type,status,payment_status,end_date)=>({pet_id_number:id,name:'Fixture',verification:{status:'verified'},subscription:{type,status,payment_status,end_date,amount:'2.000',currency:'KWD'}});
let cards=[card('A','monthly','active','paid','2027-01-01'),card('B','yearly','expired','unpaid','2026-12-01'),card('C','unknown','unknown','unknown',null)];
globalThis.Deno={env:{get:n=>cfg[n]},serve:f=>{handler=f}};
globalThis.fetch=async(input,o={})=>{
 const u=new URL(input),method=o.method||'GET';calls.push({host:u.host,path:u.pathname,method});
 if(u.origin===LIVE&&u.pathname==='/auth/v1/user')return reply({id:'fixture-user'});
 if(u.origin===LIVE&&u.pathname==='/rest/v1/rpc/test_finance_role'){assert.deepEqual(JSON.parse(o.body),{p_write:false});return reply(role);}
 if(u.origin===LIVE&&u.pathname==='/rest/v1/rpc/paw_pet_id_claim_slot'){
  gateCalls++;assert.equal(method,'POST');assert.equal(o.headers.authorization,'Bearer fixture-service');
  return gate==='unavailable'?reply({},503):reply(gate==='allow');
 }
 if(u.origin===new URL(BASE).origin&&u.pathname==='/fixture/customers/lookup'){
  assert.equal(method,'GET');assert.equal(u.searchParams.get('phone'),P);assert.equal(o.redirect,'error');
  return status===200?reply({status:true,environment,query:{phone},data:{customer:{phone,name:'Fixture',other_accounts_with_this_number:0},pet_ids:cards}}):reply({status:false,error_code:'customer_not_found'},status);
 }
 if(u.origin===LIVE&&u.pathname==='/rest/v1/test_pawapp_pet_id_links'&&method==='GET')return reply([]);
 unexpected.push(method+' '+u.pathname);throw Error('unexpected mock route');
};
await import('../release-notes/edge-functions/concierge-pet-id-live/index.js');
const req=(action='lookup',input='\u002b\u0661\u0662\u0660\u0662\u0665\u0665\u0665\u0660\u0661\u0660\u0660')=>handler(new Request(LIVE+'/functions/v1/concierge-pet-id-live',{method:'POST',headers:{Authorization:'Bearer fixture','Content-Type':'application/json'},body:JSON.stringify({action,phone:input})}));
const count=()=>calls.filter(c=>c.host==='clinics.pawapp.net').length;
let d=await (await req('lookup','00000000')).json();assert.equal(d.error_code,'phone_invalid');assert.equal(count(),0);console.log('PASS invalid fixture rejected with no provider calls');
let r=await req();d=await r.json();assert.equal(d.status,true,JSON.stringify({code:d.error_code,unexpected}));assert.equal(d.data.pet_ids.length,3);console.log('PASS fictional phone, 3 cards including inactive');
assert.deepEqual(d.data.pet_ids.map(c=>[c.subscription.type,c.subscription.status,c.subscription.payment_status,c.subscription.end_date]),[['monthly','active','paid','2027-01-01'],['yearly','expired','unpaid','2026-12-01'],[null,null,null,null]]);console.log('PASS plan/status/payment/expiry preserves supplied unpaid status');
assert.equal(count(),1);
const originals=cards.slice();
cards=[...originals,originals[0]];d=await (await req()).json();assert.equal(d.status,true);assert.equal(d.data.pet_ids.length,3,'identical repeated card must count once');
cards=[...originals,{...originals[0],subscription:{...originals[0].subscription,status:'expired'}}];d=await (await req()).json();assert.equal(d.status,false,'conflicting duplicate must not display a verified count');
cards=[...originals,{...originals[0],pet_id_number:null}];d=await (await req()).json();assert.equal(d.error_code,'invalid_card_data');
console.log('PASS duplicate and conflicting card counts, missing IDs');
cards=originals;const beforeLink=count();
role='admin';r=await req('link');assert.equal(r.status,403);assert.equal((await r.json()).error_code,'read_only');assert.equal(count(),beforeLink);
role='accountant';assert.equal((await req()).status,403);assert.equal(count(),beforeLink);
role='operations';status=429;assert.equal((await (await req()).json()).error_code,'rate_limited');
status=404;assert.equal((await (await req()).json()).error_code,'customer_not_found');
status=200;environment='test';assert.equal((await (await req()).json()).error_code,'environment_mismatch');
environment='live';phone='+12025550101';assert.equal((await (await req()).json()).error_code,'phone_mismatch');
phone=P;cards=[];d=await (await req()).json();assert.equal(d.status,true);assert.deepEqual(d.data.pet_ids,[]);
const beforeGate=count();
gate='deny';d=await (await req()).json();assert.equal(d.error_code,'rate_limited');assert.equal(count(),beforeGate);
gate='unavailable';d=await (await req()).json();assert.equal(d.error_code,'rate_limit_unavailable');assert.equal(count(),beforeGate);
assert.ok(gateCalls>0);console.log('PASS shared limiter refuses upstream calls when denied or unavailable');
const n=count();cfg.PAWAPP_LIVE_PET_ID_ENABLED='false';assert.equal((await (await req()).json()).error_code,'configuration_error');assert.equal(count(),n);assert.deepEqual(unexpected,[]);
assert.equal(calls.filter(c=>c.path.includes('pet_id_links')&&c.method!=='GET').length,0);
console.log('PASS read-only, roles, rate limit, not found, mismatch, verified empty, disabled; all requests mocked.');
