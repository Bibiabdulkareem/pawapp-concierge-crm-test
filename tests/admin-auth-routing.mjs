import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const source=readFileSync('auth.js','utf8');
const start=source.indexOf('  async function enterAppChecked(session)');
const end=source.indexOf('  window.pawAuthToggleMode',start);
assert(start>=0&&end>start);
const fn=source.slice(start,end);
async function scenario(role,method,{otp=false,admin=false,marketing=false,aal='aal1',denied=false}={}){
  const calls=[],window={};
  const ctx={window,document:{body:{dataset:{}},querySelector:()=>null,querySelectorAll:()=>[]},
    verifyAccess:async()=>role?{role,email:'fixture@example.invalid'}:null,
    checked:async value=>value,el:()=>null,mfaText:(_,en)=>en,
    showMfa:()=>calls.push('totp'),showStaffEmailVerification:async()=>calls.push('email'),
    applyRoleUI:()=>calls.push('role-ui'),loadAppOnce:()=>calls.push('app'),
    sb:{rpc:async name=>({test_my_auth_method:method,paw_test_email_stepup_status:otp,is_test_admin:admin,can_test_manage_marketing:marketing})[name],
    auth:{signOut:async()=>calls.push('signout'),mfa:{getAuthenticatorAssuranceLevel:async()=>({currentLevel:aal,nextLevel:'aal2'}),listFactors:async()=>({totp:[]})}}}};
  const run=vm.runInNewContext(fn+'\nenterAppChecked',ctx);
  if(denied){await assert.rejects(()=>run({user:{id:'fixture'}}));assert(!window.PAWAPP_AUTH);}
  else await run({user:{id:'fixture'}});
  return calls;
}
assert.deepEqual(await scenario('admin','totp'),['totp']);
assert.deepEqual(await scenario('admin','totp',{aal:'aal2',admin:true}),['role-ui','app']);
assert.deepEqual(await scenario('admin','totp',{aal:'aal2',denied:true}),[]);
assert.deepEqual(await scenario('admin','email'),['email']);
assert.deepEqual(await scenario('admin','email',{otp:true,admin:true}),['role-ui','app']);
assert.deepEqual(await scenario('admin','email',{otp:true,denied:true}),[]);
assert.deepEqual(await scenario('operations','email'),['email']);
assert.deepEqual(await scenario('operations','email',{otp:true}),['role-ui','app']);
assert.deepEqual(await scenario('accountant','email',{otp:true}),['role-ui','app']);
assert.deepEqual(await scenario('marketing_manager','email',{otp:true,marketing:true}),['app']);
assert.deepEqual(await scenario('marketing_manager','email',{otp:true,denied:true}),[]);
assert.deepEqual(await scenario('admin',null,{denied:true}),[]);
assert.deepEqual(await scenario(null,null,{denied:true}),['signout']);
console.log('13 authentication routing scenarios passed (isolated mocked server responses).');
