'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {build}=require('../release-notes/prelive-candidate/crm-live-assembly.cjs');
const r=build();
const files=['finance-ui.js','finance-entry.js','index.html','website-booking-ui.js','website-requests-core.js','auth.js','website-editor-live.js','qa-role-workspace.js','forms-share-live.js','paw-assistant.js'];
assert.deepEqual(Object.keys(r).sort(),files.sort());
for(const [name,s] of Object.entries(r)){if(name.endsWith('.js'))new vm.Script(s,{filename:name});assert.ok(!s.includes('PawWebsiteReleasePreview'),name+' offline adapter');assert.ok(!s.includes('fccvnotgsmxirhztveai'),name+' TEST project');}
assert.ok(r['finance-ui.js'].includes('paw_live_save_website_bundle')&&r['finance-ui.js'].includes('paw_live_website_case_ids'));
assert.ok(r['finance-ui.js'].includes('concierge-dr-paw-chat-live'));
assert.ok(r['auth.js'].includes("paw_test_email_stepup_status")&&r['auth.js'].includes("qa-role-workspace.js"));
assert.ok(r['website-editor-live.js'].includes('paw_live_editor')&&r['website-editor-live.js'].includes('https://pawapp.net'));
assert.ok(r['qa-role-workspace.js'].includes('paw_live_qa_workspace'));
assert.ok(r['forms-share-live.js'].includes('https://conciergebooking.pawapp.net/pet-information/')&&r['forms-share-live.js'].includes('/live/'));
assert.ok(r['index.html'].includes('followupWebsiteSection')&&r['index.html'].includes('website-editor-live.js'));
assert.ok(!r['index.html'].includes('OFFLINE REVIEW ONLY'));
assert.ok(r['finance-entry.js'].includes('social-platforms.js')&&r['finance-entry.js'].includes('whatsapp-inbox.js'));
console.log('PASS approved selective LIVE CRM assembly, syntax and endpoint checks; no deployment or actual runtime');
