import test from 'node:test';
import assert from 'node:assert/strict';
import {sendNotice, makeNotice, authorizedProbe, authorizedTestToken, authorizedDashboardKey} from '../supabase/functions/website-test-email-probe/smtp.mjs';
const from='no-reply@pawapp.net', to='owner@example.invalid';
function fake(rejectAt=''){
 const responses=['220 test ESMTP\r\n','250-test\r\n250 AUTH PLAIN\r\n','235 ok\r\n','250 ok\r\n',rejectAt==='rcpt'?'550 refused\r\n':'250 ok\r\n','354 start\r\n','250 accepted\r\n'];
 let i=0, writes=[];
 return {writes, async read(p){const s=responses[i++];if(!s)return null;const b=new TextEncoder().encode(s);p.set(b);return b.length},async write(p){writes.push(new TextDecoder().decode(p));return p.length},close(){}};
}
test('only exact service credential authorizes a probe',()=>{
 assert.equal(authorizedProbe('Bearer fixture','fixture'),true);
 for(const a of ['', 'Bearer public','Bearer fixtureX'])assert.equal(authorizedProbe(a,'fixture'),false);
 assert.equal(authorizedProbe('Bearer undefined',undefined),false);
});
test('SMTP sends only to intended recipient and requires acceptance',async()=>{
 const c=fake();const result=await sendNotice(c,'fixturepassword',to,makeNotice({test:true,reference:'WEB-TEST-1',requestedAt:'2026-12-29T12:00:00Z'}));
 assert.equal(result,'accepted');
 assert(c.writes.includes('MAIL FROM:<'+from+'>\r\n'));assert(c.writes.includes('RCPT TO:<'+to+'>\r\n'));assert(c.writes.some(x=>x.endsWith('\r\n.\r\n')));
});
test('rejected recipient cannot receive DATA',async()=>{
 const c=fake('rcpt');await assert.rejects(sendNotice(c,'fixturepassword',to,makeNotice({test:true,reference:'WEB-TEST-1',requestedAt:'2026-12-29T12:00:00Z'})),/smtp_rcpt_550/);
 assert(!c.writes.includes('DATA\r\n'));
});
test('invalid recipient or injected header is rejected',async()=>{
 const c=fake();await assert.rejects(sendNotice(c,'fixturepassword','a@example.invalid\r\nBcc: other@example.invalid',makeNotice({test:true,reference:'WEB-TEST-1',requestedAt:'2026-12-29T12:00:00Z'})),/invalid_recipient/);
 assert.equal(c.writes.length,0);
});

test('dedicated test token is independent of database keys and fails closed',()=>{
 const t='fixture-only-long-random-test-token-123456';
 assert.equal(authorizedTestToken(t,t),true);
 for(const a of [null,'','wrong',' '+t,t+'x'])assert.equal(authorizedTestToken(a,t),false);
 assert.equal(authorizedTestToken('short','short'),false);
 assert.equal(authorizedTestToken(t,undefined),false);
});

test('dashboard probe accepts only the configured TEST default secret API key',()=>{
 const key='sb_secret_fixture_only_not_a_real_key';const keys=JSON.stringify({default:key,other:'sb_secret_other_fixture'});
 assert.equal(authorizedDashboardKey(key,keys),true);
 for(const a of [null,'','sb_publishable_fixture','sb_secret_other_fixture',key+'x'])assert.equal(authorizedDashboardKey(a,keys),false);
 for(const v of [undefined,'invalid-json','{}','null','[]',JSON.stringify({default:'not-secret'})])assert.equal(authorizedDashboardKey(key,v),false);
});
