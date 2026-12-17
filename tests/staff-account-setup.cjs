const assert=require('node:assert/strict');
const {controller,parseCallback}=require('../live/staff-account-setup.js');
const goodUser={id:'staff-fixture',email:'staff@example.invalid',email_confirmed_at:'2026-12-17T00:00:00Z'};
const redirect='https://example.invalid/concierge/live/';
function fixture({role='operations',active=true,matching=true,verified=true}={}){
 let send=0,verify=0,updates=0,exits=0,reads=0,activation=0,recovery=0,adopt=0,ts=100000;
 const auth={
  async signInWithOtp(x){send++;assert.equal(x.email,'staff@example.invalid');assert.equal(x.options.shouldCreateUser,false);return {data:{user:null,session:null},error:null};},
  async resend(x){activation++;assert.equal(x.type,'signup');assert.equal(x.email,goodUser.email);assert.equal(x.options.emailRedirectTo,redirect);return {data:{},error:null};},
  async resetPasswordForEmail(email,opts){recovery++;assert.equal(email,goodUser.email);assert.equal(opts.redirectTo,redirect);return {data:{},error:null};},
  async setSession(x){adopt++;assert.equal(x.access_token,'fixture-access');assert.equal(x.refresh_token,'fixture-refresh');return {data:{session:{},user:goodUser},error:null};},
  async getUser(){return {data:{user:verified?goodUser:{...goodUser,email_confirmed_at:null}},error:null};},
  async verifyOtp(x){verify++;assert.equal(x.type,'email');assert.equal(x.email,'staff@example.invalid');return x.token==='12345678'?{data:{session:{},user:verified?goodUser:{...goodUser,email_confirmed_at:null}},error:null}:{error:new Error('wrong code')};},
  async updateUser(x){updates++;assert.equal(x.password,'FixturePassword!2026');return {data:{user:goodUser},error:null};},
  async signOut(x){exits++;assert.equal(x.scope,'local');return {error:null};}
 };
 const proof={auth,from(table){assert.equal(table,'test_employee_access');reads++;return {select(){return this},eq(){return this},async maybeSingle(){return {data:matching?{auth_user_id:goodUser.id,email:goodUser.email,role,is_active:active}:null,error:null}}}}};
 return {c:controller(proof,()=>ts),count:()=>({send,verify,updates,exits,reads,activation,recovery,adopt}),advance:n=>ts+=n};
}
(async()=>{
 let f=fixture();
 assert.equal(await f.c.request('staff@example.invalid'),true);
 assert.equal(await f.c.request('staff@example.invalid'),false);
 assert.equal(await f.c.verify('123'),false);
 assert.equal(await f.c.verify('87654321'),false);
 assert.equal(await f.c.verify('12345678'),true);
 assert.equal(f.count().updates,0);
 assert.equal(await f.c.finish(),true);
 assert.equal(f.count().updates,0);
 assert.equal(f.count().exits,1);
 f=fixture({role:'marketing_manager'});
 assert.equal(await f.c.setPassword('FixturePassword!2026','FixturePassword!2026'),false);
 await f.c.request('staff@example.invalid');await f.c.verify('12345678');
 assert.equal(await f.c.setPassword('short','short'),false);
 assert.equal(await f.c.setPassword('FixturePassword!2026','different'),false);
 assert.equal(await f.c.setPassword('FixturePassword!2026','FixturePassword!2026'),true);
 assert.equal(f.count().updates,1);
 assert.equal(f.count().exits,1);
 for(const opts of [{active:false},{matching:false},{verified:false}]){
  f=fixture(opts);await f.c.request('staff@example.invalid');assert.equal(await f.c.verify('12345678'),false);assert.equal(await f.c.setPassword('FixturePassword!2026','FixturePassword!2026'),false);assert.equal(f.count().updates,0);
 }
 f=fixture({role:'admin'});await f.c.request('staff@example.invalid');assert.equal(await f.c.verify('12345678'),true);assert.equal(await f.c.setPassword('FixturePassword!2026','FixturePassword!2026'),false);assert.equal(await f.c.finish(),true);
 f=fixture();await f.c.request('staff@example.invalid');f.advance(300001);assert.equal(await f.c.verify('12345678'),false);assert.equal(f.count().verify,0);
 f=fixture();await f.c.request('staff@example.invalid');for(let i=0;i<5;i++)assert.equal(await f.c.verify('87654321'),false);assert.equal(await f.c.verify('12345678'),false);assert.equal(f.count().verify,5);

 // Existing unconfirmed accounts use explicit resend/recovery, never signup or magiclink.
 f=fixture();
 assert.equal(await f.c.request(goodUser.email,'activation',redirect),true);
 assert.equal(f.count().activation,1);assert.equal(f.count().send,0);assert.equal(f.count().recovery,0);
 f=fixture({role:'marketing_manager'});
 assert.equal(await f.c.request(goodUser.email,'recovery',redirect),true);
 assert.equal(f.count().recovery,1);assert.equal(f.count().send,0);
 assert.equal(await f.c.request(goodUser.email,'recovery',redirect),false);
 // Activation return never changes the existing password; recovery returns an isolated session.
 const fragment='#access_token=fixture-access&refresh_token=fixture-refresh&type=signup';
 const signup=parseCallback(fragment);
 assert.equal(signup.kind,'activation');
 f=fixture();assert.equal(await f.c.adopt(signup,goodUser.email),true);
 assert.equal(await f.c.setPassword('FixturePassword!2026','FixturePassword!2026'),false);
 assert.equal(await f.c.finish(),true);assert.equal(f.count().updates,0);assert.equal(f.count().exits,1);
 const recovered=parseCallback('#access_token=fixture-access&refresh_token=fixture-refresh&type=recovery');
 f=fixture({role:'marketing_manager'});assert.equal(await f.c.adopt(recovered,goodUser.email),true);
 assert.equal(await f.c.setPassword('FixturePassword!2026','FixturePassword!2026'),true);
 assert.equal(f.count().updates,1);assert.equal(f.count().exits,1);
 for(const opts of [{role:'admin'},{active:false},{matching:false},{verified:false}]){
   f=fixture(opts);const ok=await f.c.adopt(recovered,goodUser.email);
   assert.equal(await f.c.setPassword('FixturePassword!2026','FixturePassword!2026'),false);assert.equal(f.count().updates,0);
   if(ok)await f.c.finish();
 }
 f=fixture();assert.equal(await f.c.adopt(recovered,'another@example.invalid'),false);assert.equal(f.count().exits,1);
 assert.equal(parseCallback('#section=reports'),null);
 assert.equal(parseCallback('#error_code=otp_expired&error=access_denied').kind,'invalid');
 assert.equal(parseCallback('#type=recovery&access_token=fixture-access').kind,'invalid');
 console.log('PASS isolated staff email setup: no account creation, existing password retained, approved staff only, password policy, rate limits and OTP-only session never used for CRM login');
})().catch(e=>{console.error(e);process.exitCode=1});
