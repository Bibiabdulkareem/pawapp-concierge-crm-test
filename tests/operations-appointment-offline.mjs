import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
// Extract only the actual appointment classifier. No app boot, network, CRM data, or writes.
const now=Date.parse('2026-12-15T19:04:00Z');
class FixtureDate extends Date { static now(){return now;} }
const date='2026-12-16', appointment='2026-12-16T09:00:00+03:00';
let passed=0,failed=0;
for(const file of ['app.js','live/app.js']){
  const source=fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
  const match=source.match(/    function appointmentFollowupItems\(c\)\{[\s\S]*?\n    \}/);
  assert(match,'appointment classifier not found in '+file);
  const db={followups:[]};
  const classify=vm.runInNewContext(match[0]+'\nappointmentFollowupItems',{db,Date:FixtureDate});
  const types=c=>Array.from(classify({id:101,workflow_status:'new_request',...c}),x=>x.type);
  function test(name,run){db.followups=[];try{run();passed++;console.log('PASS '+file+' '+name)}catch(e){failed++;console.error('FAIL '+file+' '+name+': '+e.message)}}
  test('TEST preferred booking date',()=>assert.deepEqual(types({source:'booking_form_test',preferred_date:date}),['preferred']));
  test('LIVE preferred booking date',()=>assert.deepEqual(types({source:'booking_form',preferred_date:date}),['preferred']));
  test('manual booking date alone is not appointment',()=>assert.deepEqual(types({source:'manual',preferred_date:date}),[]));
  test('confirmed appointment takes precedence',()=>assert.deepEqual(types({source:'booking_form',preferred_date:date,appointment_at:appointment}),['appointment']));
  test('snooze overrides appointment',()=>assert.deepEqual(types({appointment_at:appointment,appointment_reminder_at:'2026-12-17T10:00:00+03:00'}),['snoozed']));
  test('completed follow-up does not reappear',()=>assert.deepEqual(types({appointment_at:appointment,appointment_followed_up_at:'2026-12-15T18:00:00+03:00'}),[]));
  test('new reminder after prior follow-up',()=>assert.deepEqual(types({appointment_followed_up_at:'2026-12-15T18:00:00+03:00',appointment_reminder_at:appointment}),['snoozed']));
  for(const workflow_status of ['appointment_completed','payment_completed','closed','cancelled'])test('terminal '+workflow_status,()=>assert.deepEqual(types({workflow_status,appointment_at:appointment}),[]));
  test('manual follow-ups scoped to case and sorted',()=>{db.followups=[{case_id:101,status:'pending',followup_at:'2026-12-16T08:00:00+03:00'},{case_id:101,status:'done',followup_at:appointment},{case_id:102,status:'pending',followup_at:appointment},{case_id:101,status:'cancelled',followup_at:appointment}];assert.deepEqual(types({appointment_at:appointment}),['manual','appointment'])});
  test('invalid date excluded',()=>assert.deepEqual(types({source:'booking_form_test',preferred_date:'bad'}),[]));
  test('older appointment not shown',()=>assert.deepEqual(types({appointment_at:'2026-12-12T09:00:00+03:00'}),[]));
}
console.log(passed+' passed, '+failed+' failed');process.exitCode=failed?1:0;
