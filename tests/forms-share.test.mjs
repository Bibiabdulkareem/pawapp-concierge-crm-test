import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url), f=require('../forms-share-test.js');
const u='https://bibiabdulkareem.github.io/pawapp-concierge-crm-test/';
const auth={user:{id:'fixture'},access:{role:'operations'},client:{supabaseUrl:'https://fccvnotgsmxirhztveai.supabase.co'}};
assert(f.allowed(auth,u));assert(!f.allowed(auth,u+'live/'));assert(!f.allowed({...auth,access:{role:'accountant'}},u));assert(!f.allowed({...auth,client:{supabaseUrl:'https://faireklbtnbcvvgiyyxd.supabase.co'}},u));assert(!f.allowed(null,u));assert(!f.allowed(auth,'https://example.com/'));
assert.equal(f.FORMS.length,2);
assert.equal(f.link('booking'),u+'booking/');assert.equal(f.link('pet'),u+'pet-information-test/');
for(const id of ['booking','pet'])for(const lang of ['ar','en']){const w=new URL(f.whatsapp(id,lang));assert.equal(w.origin,'https://wa.me');assert.equal(w.pathname,'/');const msg=w.searchParams.get('text');assert(msg.includes('TEST')||msg.includes('اختبار'));assert(msg.includes(f.link(id)));assert(!msg.includes('/live/'));assert(!w.searchParams.has('phone'))}
assert.throws(()=>f.link('other'));console.log('PASS test-only role, origin, two direct form links, recipient-free WhatsApp drafts');
