'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const file='release-notes/prelive-draft/website-staff-overlay.cjs';
assert.ok(fs.existsSync(file),'RED: website staff overlay missing');
const {build}=require('../'+file),r=build();
const old=require('../release-notes/prelive-draft/website-crm-overlay.cjs').build();
for(const [name,source] of Object.entries(r))if(name.endsWith('.js'))new vm.Script(source,{filename:name});
for(const n of ['finance-ui.js','website-booking-ui.js','website-requests-core.js'])assert.equal(r[n],old[n]);
const auth=fs.readFileSync('live/auth.js','utf8');
const part=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert.ok(i>=0&&j>i);return s.slice(i,j)};
assert.equal(part(r['auth.js'],'async function showStaffEmailVerification','async function enterAppChecked'),part(auth,'async function showStaffEmailVerification','async function enterAppChecked'));
assert.equal(part(r['auth.js'],'let openingStaffSetup','window.pawAuthToggleMode'),part(auth,'let openingStaffSetup','window.pawAuthToggleMode'));
assert.match(r['auth.js'],/qa_tester.*qa-role-workspace/);
assert.match(r['auth.js'],/paw_test_email_stepup_status/);
assert.match(r['auth.js'],/admin.*is_test_admin/);
assert.match(r['auth.js'],/qa_tester.*includes\(access.role\)/);
assert.match(r['auth.js'],/Offline staff auth fixture required/);
assert.match(r['index.html'],/staff-preview-adapter\.js/);
assert.match(r['index.html'],/website-editor-preview\.js/);
assert.match(r['index.html'],/forms-share-preview\.js/);
assert.match(r['index.html'],/connect-src 'none'; form-action 'none'/);
assert.match(r['website-editor-preview.js'],/paw_live_editor/);
assert.match(r['qa-role-workspace.js'],/paw_live_qa_workspace/);
assert.match(r['qa-role-workspace.js'],/paw_live_qa_advance/);
for(const n of ['website-editor-preview.js','qa-role-workspace.js','forms-share-preview.js','staff-preview-adapter.js'])assert.doesNotMatch(r[n],/fccvnotgsmxirhztveai|faireklbtnbcvvgiyyxd|https:\/\/wa\.me|onrender\.com|auth\.client\.rpc/);
const make=(role,verified=true,hostname='localhost')=>{
const calls=[],auth={user:{id:'fixture-1'},access:{role},session:{access_token:'fixture-only'}};
const w={location:{hostname,origin:'http://localhost:8080',href:'http://localhost:8080/'},PAWAPP_AUTH:auth,PawWebsiteReleasePreview:{mode:'offline-fixture',verifiedUserId:verified?'fixture-1':'',rpc:(n,args)=>{calls.push(n);return Promise.resolve({data:{},error:null})}}};
vm.runInNewContext(r['staff-preview-adapter.js'],{window:w,URL,Set,Error});
return {w,auth,calls};
};
(async()=>{
const permitted={admin:['paw_live_editor'],operations:['paw_live_editor'],marketing_manager:['paw_live_editor'],qa_tester:['paw_live_editor','paw_live_qa_workspace','paw_live_qa_advance'],accountant:[],read_only:[]};
for(const [role,names] of Object.entries(permitted)){
const {w,auth,calls}=make(role);
for(const name of ['paw_live_editor','paw_live_qa_workspace','paw_live_qa_advance','test_finance_action']){
if(names.includes(name)){await w.PawStaffPreview.rpc(auth,name,{});assert.ok(calls.includes(name));}
else await assert.rejects(async()=>w.PawStaffPreview.rpc(auth,name,{}),/denied|fixture/i);
}
}
for(const [verified,host] of [[false,'localhost'],[true,'example.com']]){
const {w,auth,calls}=make('admin',verified,host);await assert.rejects(async()=>w.PawStaffPreview.rpc(auth,'paw_live_editor',{}),/denied|fixture/i);assert.equal(calls.length,0);
}
const {w,auth,calls}=make('qa_tester');w.PAWAPP_AUTH={...auth,user:{id:'fixture-2'}};await assert.rejects(async()=>w.PawStaffPreview.rpc(auth,'paw_live_editor',{}),/denied|fixture/i);assert.equal(calls.length,0);
const p=make('operations');const box={window:p.w,URL,module:{exports:{}}};vm.runInNewContext(r['forms-share-preview.js'],box);const F=box.module.exports;
assert.equal(F.FORMS.length,2);assert.deepEqual(Array.from(F.FORMS,x=>x.id),['booking','pet']);
assert.equal(F.allowed(p.auth,p.w.location.href),true);
assert.match(F.link('booking'),/^http:\/\/localhost:8080\/__fixture\/forms\/booking\/$/);
assert.match(F.link('pet'),/^http:\/\/localhost:8080\/__fixture\/forms\/pet\/$/);
assert.match(F.whatsapp('booking','en'),/^http:\/\/localhost:8080\/__fixture\/whatsapp-draft\?/);
assert.throws(()=>F.link('other'),/Unknown form/);
console.log('PASS staff overlay: preserved auth checks, separate QA route, editor role matrix, session-change and nonlocal denial, two offline forms without real messaging');
})().catch(e=>{console.error(e);process.exitCode=1});
