const assert=require('node:assert/strict');
for(const dir of ['','live/']){
 const ui=require('../'+dir+'website-booking-ui.js');
 const c={id:901,source:dir?'website':'booking_form_test',workflow_status:'new_request',finance_revision:1,total_amount:0,pawapp_amount:0,provider_amount:0,transport_total_amount:0,transport_pawapp_amount:0,transport_provider_amount:0,pawapp_received_from_provider:0,transport_pawapp_received_from_provider:0,client_paid:false,transport_client_paid:false};
 assert.equal(typeof ui.canDiscardUnpriced,'function','unpriced website removal guard missing');
 assert.equal(ui.canDiscardUnpriced(c,[],true),true);
 assert.equal(ui.canDiscardUnpriced({...c,workflow_status:'provider_confirmed'},[],true),true);
 for(const bad of [{source:'phone_call'},{workflow_status:'appointment_completed'},{total_amount:'1.000'},{pawapp_amount:'0.001'},{transport_total_amount:'1.000'},{client_paid:true},{transport_client_paid:true},{pawapp_received_from_provider:'0.001'},{total_amount:'oops'},{finance_revision:null}])assert.equal(ui.canDiscardUnpriced({...c,...bad},[],true),false,JSON.stringify(bad));
 assert.equal(ui.canDiscardUnpriced(c,[],false),false);
 assert.equal(ui.canDiscardUnpriced(c,[{total:0n,paid:1n}],true),false);
}
console.log('PASS unpriced removal guard');
const fs=require('node:fs');
for(const dir of ['','live/']){
 const ui=require('../'+dir+'website-booking-ui.js'), W=require('../'+dir+'website-requests-core.js'),F=require('../'+dir+'finance-core.js');
 const c={id:901,source:dir?'website':'booking_form_test',workflow_status:'new_request',finance_revision:1};
 const ids=new Set(['901']),removed={...c,workflow_status:'cancelled'};
 assert.equal(W.queue([c],ids).length,1);assert.equal(W.queue([removed],ids).length,0);assert.equal(ui.outstanding(removed,[]).length,0);assert.equal(W.calendarTarget(removed),null);assert.equal(F.project({cases:[removed],providers:[]}).summary.caseCount,0);
 const a=fs.readFileSync(dir+'finance-ui.js','utf8'),b=fs.readFileSync(dir+'website-booking-ui.js','utf8');
 assert.match(a,/canDiscard:canDiscardWebsite,discard:discardWebsite,afterDiscard:refreshDiscardedWebsite/);assert.match(a,/window\.deleteCaseFromOperations=async function/);assert.match(b,/pwDiscardRequest/);assert.match(b,/ctx\.discard\(c.id,c.finance_revision\)/);
 console.log('PASS queue/calendar/financial projection and both buttons '+(dir||'TEST'));
}
