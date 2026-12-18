'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{performance}=require('node:perf_hooks');
const ui=fs.readFileSync('live/finance-ui.js','utf8'),entry=fs.readFileSync('live/finance-entry.js','utf8');
function segment(src,from,to){const i=src.indexOf(from),j=src.indexOf(to,i);assert.ok(i>=0&&j>i,'source boundaries');return src.slice(i,j);}
const refreshSource=segment(ui,'async function refresh(){','const legacyFollowups=');
const navSource=segment(ui,"window.showPage=async function(id){if(id==='admin'",'setup();calInstall();');
const pollSource=segment(entry,'async function refreshTestIntake(){','document.addEventListener(\'visibilitychange\'');
function harness(){
 let tick=100000,reads=0,renders=0,parallel=0,peak=0,revision=1,fail=false;
 const history=[];
 const wait=async(label,value)=>{
  parallel++;peak=Math.max(peak,parallel);history.push(label);
  try{await new Promise(r=>setTimeout(r,35));if(fail&&label==='snapshot')throw Error('fixture offline');return value;}
  finally{parallel--;}
 };
 const window={pawIsAdmin:()=>true},DateFixture={now:()=>tick};
 const ctx=vm.createContext({window,Date:DateFixture,console:{warn(){}},rpc:async n=>{assert.equal(n,'test_finance_snapshot');reads++;return wait('snapshot',{revision});},F:{project:n=>({revision:n.revision})},
  loadSeptemberReviews:()=>wait('reviews'),loadPeriodSettlements:()=>wait('settlements'),loadRecordedPayments:()=>wait('payments'),
  loadMonthlyTargets:()=>wait('targets'),epLoadTargets:()=>wait('employee-targets'),
  hydrate(){},render(){renders++;},legacyShowPage:async()=>{},toast(){},
  renderSmartReports(){},renderEmployeePerformance(){},renderDashboard(){},renderProviders(){},renderCases(){},renderFollowups(){}});
 vm.runInContext('let snapshot=null,model=null,loading=null;'+refreshSource+navSource+';globalThis.api={refresh,nav:window.showPage,current:()=>snapshot};',ctx);
 return {api:ctx.api,stats:()=>({reads,renders,peak,history:[...history]}),advance:ms=>tick+=ms,revision:n=>revision=n,fail:x=>fail=x,role:x=>window.pawIsAdmin=()=>x};
}
async function main(){
 const h=harness(),start=performance.now();
 await h.api.refresh();const elapsed=Math.round(performance.now()-start);
 console.log('fixture initial refresh:',elapsed+'ms','peak concurrent requests:',h.stats().peak);
 await h.api.nav('cases');await h.api.nav('reports');await h.api.nav('dashboard');
 console.log('fixture initial plus three page navigations: snapshot requests='+h.stats().reads);
 const checks=[];
 checks.push(['parallel independent reads',h.stats().peak>=5]);
 checks.push(['recent navigation reuses single snapshot',h.stats().reads===1]);
 h.advance(16000);await Promise.all([h.api.nav('cases'),h.api.nav('dashboard'),h.api.nav('reports')]);
 checks.push(['expired navigation shares one refresh',h.stats().reads===2]);
 const count=h.stats().reads;h.revision(2);await h.api.refresh();
 checks.push(['explicit refresh bypasses freshness window',h.stats().reads===count+1&&h.api.current().revision===2]);
 const before=h.stats().reads;const a=h.api.refresh();h.revision(3);const b=h.api.refresh();await Promise.all([a,b]);
 checks.push(['forced calls never lose later write refresh',h.stats().reads===before+2&&h.api.current().revision===3]);
 h.advance(16000);h.fail(true);const prev=h.stats().reads;await h.api.nav('reports');h.fail(false);await h.api.nav('reports');
 checks.push(['failed refresh can retry',h.stats().reads===prev+2]);
 h.role(false);const prior=h.stats().reads;await h.api.nav('admin');checks.push(['admin gate preserved',h.stats().reads===prior]);
 let calls=0;const read=async()=>{calls++},w={loadData:read,pawFinanceRefresh:read,PAW_FINANCE_READY:true};
 const p=vm.createContext({window:w,document:{visibilityState:'visible',querySelector:()=>null},console:{warn(){}}});
 vm.runInContext('let testRefreshBusy=false;'+pollSource+';globalThis.poll=refreshTestIntake;',p);await p.poll();
 checks.push(['background refresh invokes shared loader only once',calls===1]);
 for(const [name,pass] of checks)console.log(pass?'PASS':'FAIL',name);
 assert.ok(checks.every(x=>x[1]),'performance acceptance failed');
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
