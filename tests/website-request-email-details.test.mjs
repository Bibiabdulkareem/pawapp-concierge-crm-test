import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDetailedNotice} from '../supabase/functions/website-test-email-worker/notice.mjs';
import {classifyFailure} from '../supabase/functions/website-test-email-worker/worker.mjs';
const args={test:true,reference:'WEB-TEST-123',requestedAt:'2027-01-02T12:00:00Z'};
test('includes only approved fields and the authenticated CRM link',()=>{
 const n=makeDetailedNotice(args,{client_name:'[WEB TEST] QA Client',service:'Grooming',phone:'00000000',notes:'private notes'});
 assert.match(n.body,/اسم العميل \/ Client: QA Client/);
 assert.match(n.body,/الخدمة المطلوبة \/ Requested service: Grooming/);
 assert.match(n.body,/WEB-TEST-123/);
 assert.match(n.body,/https:\/\/bibiabdulkareem.github.io\/pawapp-concierge-crm-test\//);
 assert.doesNotMatch(n.body,/00000000|private notes|\[WEB TEST\]/);
 assert.doesNotMatch(n.subject,/QA Client/);
});
test('normalizes unsafe line breaks, strips bidi controls and keeps content bounded',()=>{
 const n=makeDetailedNotice(args,{client_name:'QA\r\nClient\u202e',service:'Grooming'.repeat(200)});
 assert.match(n.body,/Client: QA Client\n/);
 assert.doesNotMatch(n.body,/\r|\u202e/);
 assert.ok(n.body.length<1000);
});
test('missing fields do not invent values; transient lookup failure retries before SMTP',()=>{
 const n=makeDetailedNotice(args,{});
 assert.match(n.body,/Client: غير متوفر \/ Not available/);
 assert.match(n.body,/Requested service: غير متوفر \/ Not available/);
 assert.equal(classifyFailure(Error('details_unavailable')),'retry');
});