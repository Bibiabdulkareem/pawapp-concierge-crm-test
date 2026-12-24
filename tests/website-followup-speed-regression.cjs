const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),cp=require('node:child_process'),{performance}=require('node:perf_hooks');
const baseline=process.argv[2]==='baseline',base='747ea4afd5775b7f6b81b6d9ad877e9109ae4b0e';
const get=p=>baseline?cp.execFileSync('git',['show',base+':'+p],{encoding:'utf8',maxBuffer:4000000}):fs.readFileSync(p,'utf8');
const app=get('live/app.js'),finance=get('live/finance-ui.js');
const section=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert(i>=0&&j>i,a);return s.slice(i,j)};
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ctx={byProvider:()=>({name:'Unassigned'}),esc:escape,window:{PawI18n:{t:(a,e)=>e}},Map,Set};
const header=vm.runInNewContext(section(app,'function followupCaseHeader','function missingTaskKey')+';followupCaseHeader',ctx);
let h=header({id:1,client_name:'QA',requested_service:'Grooming <fixture>',service_name:'Other'},'<span>Pending</span>');
if(baseline){assert(!h.includes('Grooming'));console.log('RED missing requested service reproduced');}
else{assert(h.includes('Requested service')&&h.includes('Grooming &lt;fixture&gt;')&&!h.includes('Other'));assert(header({id:2,service_name:'Boarding'},'').includes('Boarding'));assert(header({id:3},'').includes('Not specified'));ctx.window.PawI18n.t=(a,e)=>a;assert(header({id:4,requested_service:'زيارة بيطرية منزلية'},'').includes('الخدمة المطلوبة'));console.log('PASS follow-up cards Arabic/English, exact request, fallback and escaping');}
const piece=section(finance,'async function refresh(){','const legacyFollowups=');
const index=section(finance,baseline?'function linesFor(id)':'let indexedModel=null','function findLine(');
(async()=>{
 const events=[],delay=ms=>new Promise(r=>setTimeout(r,ms));
 let active=0,overlap=false,rendered=0;
 const load=async(name,ms)=>{events.push(name+':start');active++;if(name==='website'&&active>1)overlap=true;await delay(ms);active--;events.push(name+':end');};
 const box={Promise,Date,Map,performance,console,loading:null,snapshot:null,model:null,
 rpc:async n=>{assert.equal(n,'test_finance_snapshot');await load('snapshot',25);return {cases:[],lines:[{caseId:'1',amount:1}]};},
 F:{project:x=>x},loadSeptemberReviews:()=>load('reviews',65),loadPeriodSettlements:()=>load('settlements',70),loadRecordedPayments:()=>load('payments',90),loadMonthlyTargets:()=>load('monthly',60),epLoadTargets:()=>load('employee',45),loadWebsiteSources:()=>load('website',90),
 render:()=>{assert.equal(active,0);rendered++;events.push('render');}};
 const api=vm.runInNewContext(piece+'\n'+index+'\n;({refresh,linesFor,replaceModel:x=>model=x})',box);
 const start=performance.now();await api.refresh();const elapsed=Math.round(performance.now()-start);
 assert(events.indexOf('snapshot:end')<events.indexOf('website:start'));assert.equal(rendered,1);
 if(baseline){assert(!overlap);console.log('RED serial website lookup; simulated refresh ms:',elapsed);}
 else{assert(overlap);assert(elapsed<185,'parallel refresh not faster: '+elapsed);console.log('PASS overlap, all reads complete before render; simulated refresh ms:',elapsed);}
 const a=api.linesFor(1);assert.equal(a.length,1);a.pop();assert.equal(api.linesFor(1).length,1);api.replaceModel({lines:[{caseId:'1',amount:2},{caseId:'2',amount:9}]});assert.equal(api.linesFor(1)[0].amount,2);assert.equal(api.linesFor(2)[0].amount,9);
 events.length=0;await Promise.all([api.refresh(),api.refresh()]);assert.equal(rendered,3);assert(events.indexOf('render')<events.lastIndexOf('snapshot:start'));console.log('PASS post-write freshness and serialized refresh, no stale per-case financial index');
 if(!baseline){assert(finance.includes('data-followup-requested-service'));assert(finance.includes("await websiteLiveRpc('paw_live_save_website_bundle',req)"));assert(finance.includes("await rpc('test_finance_action'"));assert(finance.includes("await refresh();\n    const saved=snapshot?.cases.find"));console.log('PASS preserved payment/settlement RPCs and post-save verification');}
})().catch(e=>{console.error(e);process.exitCode=1});
