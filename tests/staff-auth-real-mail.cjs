const assert=require('node:assert/strict');
const {createHmac,randomBytes}=require('node:crypto');
const {createClient}=require(process.env.QA_SDK_DIR+'/node_modules/@supabase/supabase-js');
const {controller,parseCallback}=require('../live/staff-account-setup.js');
const origin='http://127.0.0.1:9999',dest='https://staff-recovery.example.invalid/live/',mail='http://127.0.0.1:8025';
const secret=process.env.QA_JWT_SECRET;
assert.ok(secret&&secret.length>=32);
const jwt=role=>{
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 const body=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role,iss:'supabase',aud:'authenticated',exp:Math.floor(Date.now()/1000)+1200});
 return body+'.'+createHmac('sha256',secret).update(body).digest('base64url');
};
let n=0;
const client=(role='anon')=>createClient(origin,jwt(role),{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'qa-local-'+(++n)},global:{fetch:(url,init)=>{
 const u=new URL(typeof url==='string'?url:url.url);
 assert.equal(u.origin,origin);assert.ok(u.pathname.startsWith('/auth/v1/'));
 u.pathname=u.pathname.replace('/auth/v1','');return fetch(u,{...init,redirect:'manual'});
}}});
const ok=async(p,label)=>{const r=await p;if(r.error)throw Error(label+': '+(r.error.code||r.error.status||'request failed'));return r.data;};
const fixture=(email,id,role)=>{
 const auth=client().auth;
 return controller({auth,from(table){assert.equal(table,'test_employee_access');return {select(){return this},eq(){return this},async maybeSingle(){const r=await auth.getUser();return r.error?r:{data:r.data.user?.id===id?{auth_user_id:id,email,role,is_active:true}:null,error:null}}}}});
};
async function getMessage(email){
 for(let i=0;i<60;i++){
  const r=await fetch(mail+'/api/v1/messages');assert.equal(r.status,200);
  const m=(await r.json()).messages.find(x=>(x.To||[]).some(t=>t.Address===email));
  if(m){const v=await fetch(mail+'/api/v1/message/'+encodeURIComponent(m.ID));assert.equal(v.status,200);return v.json();}
  await new Promise(r=>setTimeout(r,250));
 }
 throw Error('SMTP inbox did not receive fixture email');
}
async function openMessage(m){
 const html=m.HTML||m.Text||'';
 const href=html.match(/href=["']([^"']+)["']/i)?.[1]||html.match(/https?:\/\/[^\s<>]+/)?.[0];
 assert.ok(href,'mail contains link');const u=new URL(href.replace(/&amp;/g,'&'));assert.equal(u.origin,origin);assert.equal(u.pathname,'/verify');
 const r=await fetch(u,{redirect:'manual'});assert.ok(r.status>=300&&r.status<400);
 const target=new URL(r.headers.get('location'));assert.equal(target.origin+target.pathname,dest);return parseCallback(target.hash);
}
(async()=>{
 const admin=client('service_role').auth.admin,suffix=randomBytes(5).toString('hex');
 const s='activation-'+suffix+'@example.com',h='recovery-'+suffix+'@example.com';
 const p='Fixture-A!'+randomBytes(12).toString('hex'),q='Fixture-H!'+randomBytes(12).toString('hex');
 const u=(await ok(admin.createUser({email:s,password:p,email_confirm:false}),'activation fixture')).user;
 const v=(await ok(admin.createUser({email:h,email_confirm:false}),'recovery fixture')).user;
 assert.ok(u.id&&v.id&&u.id!==v.id);assert.ok(!u.email_confirmed_at&&!v.email_confirmed_at);
 assert.equal((await client().auth.signInWithPassword({email:s,password:p})).error?.code,'email_not_confirmed');
 let f=fixture(s,u.id,'operations');assert.equal(await f.request(s,'activation',dest),true,'resend endpoint');
 const ac=await openMessage(await getMessage(s));assert.equal(ac.kind,'activation');
 f=fixture(s,u.id,'operations');assert.equal(await f.adopt(ac,s),true);assert.equal(f.canSetPassword(),false);assert.equal(await f.finish(),true);
 const a=client().auth;assert.equal((await ok(a.signInWithPassword({email:s,password:p}),'original password')).user.id,u.id);await ok(a.signOut({scope:'local'}),'signout');
 console.log('PASS real activation email received and verified; original password accepted');
 f=fixture(h,v.id,'marketing_manager');assert.equal(await f.setPassword(q,q),false);assert.equal(await f.request(h,'recovery',dest),true,'recovery endpoint');
 const rc=await openMessage(await getMessage(h));assert.equal(rc.kind,'recovery');
 f=fixture(h,v.id,'marketing_manager');assert.equal(await f.adopt(rc,h),true);assert.equal(await f.setPassword(q,q),true);
 const b=client().auth;assert.equal((await ok(b.signInWithPassword({email:h,password:q}),'new password')).user.id,v.id);await ok(b.signOut({scope:'local'}),'signout');
 console.log('PASS real recovery email received and verified; new password accepted');
})().catch(e=>{console.error('LOCAL QA FAILURE:',e.name,String(e.message).replace(/https?:\/\/[^\s]+/g,'[redacted URL]'));process.exitCode=1;});
