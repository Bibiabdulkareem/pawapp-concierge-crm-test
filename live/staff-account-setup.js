/* Existing-staff email setup. The isolated proof session never enters CRM. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.PawStaffAccountSetup=api;
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const allowed=new Set(['operations','accountant','read_only','marketing_manager','admin']);
 const validEmail=v=>typeof v==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
 const strong=v=>typeof v==='string'&&v.length>=12&&/[a-z]/.test(v)&&/[A-Z]/.test(v)&&/[0-9]/.test(v)&&/[^A-Za-z0-9\s]/.test(v);
 const unwrap=async promise=>{const r=await promise;if(r.error)throw r.error;return r.data;};
 // Only accept a completed Supabase implicit activation/recovery redirect.
 // The isolated session is still authenticated against the provider before use.
 function parseCallback(fragment){
  const p=new URLSearchParams(String(fragment||'').replace(/^[#?]/,''));
  if(!['access_token','refresh_token','error','error_code','code'].some(k=>p.has(k))&&!['signup','email','recovery'].includes(p.get('type')))return null;
  if(p.has('error')||p.has('error_code')||p.has('code'))return {kind:'invalid'};
  const type=p.get('type'),access=p.get('access_token'),refresh=p.get('refresh_token');
  if(!['signup','email','recovery'].includes(type)||!access||!refresh||access.length>16384||refresh.length>4096||['type','access_token','refresh_token'].some(k=>p.getAll(k).length!==1))return {kind:'invalid'};
  return {kind:type==='recovery'?'recovery':'activation',access_token:access,refresh_token:refresh};
 }
 function controller(proof,clock=Date.now){
  let email='',kind='code',nextSend=0,expires=0,attempts=0,role=null,verified=false,busy=false,session=false;
  async function close(){
   verified=false;role=null;expires=0;attempts=0;email='';
   if(session){try{const r=await proof.auth.signOut({scope:'local'});if(r.error)throw r.error;}finally{session=false;}}
  }
  async function accept(u,expectedEmail){
   if(!session||!u?.id||!u.email_confirmed_at||!validEmail(u.email)||expectedEmail&&String(u.email).toLowerCase()!==expectedEmail){if(session)await close();return false;}
   email=String(u.email).toLowerCase();
   const a=await unwrap(proof.from('test_employee_access').select('auth_user_id,email,role,is_active').eq('auth_user_id',u.id).eq('is_active',true).maybeSingle());
   if(!a?.is_active||a.auth_user_id!==u.id||String(a.email||'').toLowerCase()!==email||!allowed.has(a.role)){await close();return false;}
   role=a.role;verified=true;expires=clock()+300000;return true;
  }
  return {
   async request(address,method='code',redirect){
    const value=String(address||'').trim().toLowerCase();
    if(busy||session||clock()<nextSend||!validEmail(value)||!['code','activation','recovery'].includes(method))return false;
    if(method!=='code'&&(typeof redirect!=='string'||!/^https:\/\//.test(redirect)))return false;
    busy=true;email='';expires=0;nextSend=clock()+60000;
    try{
     if(method==='activation')await unwrap(proof.auth.resend({type:'signup',email:value,options:{emailRedirectTo:redirect}}));
     else if(method==='recovery')await unwrap(proof.auth.resetPasswordForEmail(value,{redirectTo:redirect}));
     else await unwrap(proof.auth.signInWithOtp({email:value,options:{shouldCreateUser:false}}));
     kind=method;email=value;expires=clock()+300000;attempts=0;return true;
    }catch{return false;}finally{busy=false;}
   },
   async verify(code){
    if(busy||session||!email||clock()>=expires||attempts>=5||!/^[0-9]{8}$/.test(code))return false;
    busy=true;attempts++;
    try{
     const data=await unwrap(proof.auth.verifyOtp({email,token:code,type:kind==='recovery'?'recovery':'email'}));
     session=!!data?.session;
     return await accept(data?.user,email);
    }catch{if(session)try{await close();}catch{}return false;}finally{busy=false;}
   },
   async adopt(callback,expectedEmail=''){
    if(busy||session||!callback||!['activation','recovery'].includes(callback.kind)||!callback.access_token||!callback.refresh_token)return false;
    busy=true;kind=callback.kind;
    try{
     const data=await unwrap(proof.auth.setSession({access_token:callback.access_token,refresh_token:callback.refresh_token}));
     session=!!data?.session;
     if(!session)return false;
     const current=await unwrap(proof.auth.getUser());
     if(current?.user?.id!==data?.user?.id){await close();return false;}
     return await accept(current.user,String(expectedEmail||'').trim().toLowerCase());
    }catch{if(session)try{await close();}catch{}return false;}finally{busy=false;}
   },
   accountEmail(){return verified?email:'';},
   async setPassword(value,confirmation){
    if(busy||!session||!verified||clock()>=expires||role==='admin'||kind==='activation'||!strong(value)||value!==confirmation)return false;
    busy=true;
    try{await unwrap(proof.auth.updateUser({password:value}));await close();return true;}catch{return false;}finally{busy=false;}
   },
   async finish(){
    if(busy||!session||!verified||clock()>=expires)return false;
    busy=true;try{await close();return true;}catch{return false;}finally{busy=false;}
   },
   async cancel(){if(busy)return false;busy=true;try{await close();return true;}catch{return false;}finally{busy=false;}},
   canVerify(){return !!email&&!session&&clock()<expires&&attempts<5;},
   canSetPassword(){return session&&verified&&clock()<expires&&role!=='admin'&&kind!=='activation';},
   wait(){return Math.max(0,Math.ceil((nextSend-clock())/1000));}
  };
 }
 function mount({panel,proof,email,language='ar',onDone,onExit,initialMode='code',callback=null,autoSend=false,redirect}){
  const tr=(ar,en)=>language==='en'?en:ar;
  const flow=controller(proof);let busy=false,closed=false,stage='send',method=initialMode,timer;
  panel.replaceChildren();
  const add=(tag,text,parent=panel)=>{const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;};
  const makeButton=(text,click,parent=panel)=>{const b=add('button',text,parent);b.type='button';b.className='btn soft';b.style.cssText='width:100%;margin-top:10px';b.onclick=click;return b;};
  add('h2',tr('تأكيد البريد أو إعداد كلمة المرور','Confirm email or set password'));
  add('p',tr('هذا الإجراء للحسابات الموجودة فقط. بعد التفعيل سجلي دخولج بكلمة المرور ورمز التحقق المعتاد.','Existing accounts only. After setup, sign in with your password and the usual verification code.'));
  const address=add('p',String(email));address.dir='ltr';address.style.overflowWrap='anywhere';
  const status=add('p','');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const codeForm=add('form','');codeForm.hidden=true;
  const label=add('label',tr('رمز الإيميل (8 أرقام)','Email code (8 digits)'),codeForm);
  const code=add('input','',codeForm);code.id='pawSetupCode';label.htmlFor=code.id;code.type='text';code.inputMode='numeric';code.autocomplete='one-time-code';code.maxLength=8;code.pattern='[0-9]{8}';code.required=true;
  const check=add('button',tr('تأكيد الرمز','Verify code'),codeForm);check.type='submit';check.className='btn primary';check.style.cssText='width:100%;margin-top:10px';
  const options=add('div','');options.hidden=true;
  const keep=makeButton(tr('احتفظ بكلمة المرور الحالية','Keep my current password'),()=>run(async()=>{if(await flow.finish())done(tr('تم تأكيد البريد. سجلي الدخول بكلمة المرور الحالية.','Email verified. Sign in with your current password.'));else fail();}),options);
  const passForm=add('form','',options);passForm.hidden=true;
  const passLabel=add('label',tr('كلمة مرور جديدة (12 خانة على الأقل، حروف كبيرة وصغيرة ورقم ورمز)','New password (12+ characters, upper/lowercase, digit and symbol)'),passForm);
  const pass=add('input','',passForm);pass.id='pawSetupPassword';passLabel.htmlFor=pass.id;pass.type='password';pass.autocomplete='new-password';pass.required=true;
  const confirmLabel=add('label',tr('تأكيد كلمة المرور','Confirm password'),passForm);
  const confirm=add('input','',passForm);confirm.id='pawSetupConfirm';confirmLabel.htmlFor=confirm.id;confirm.type='password';confirm.autocomplete='new-password';confirm.required=true;
  const save=add('button',tr('حفظ كلمة المرور','Save password'),passForm);save.type='submit';save.className='btn primary';save.style.cssText='width:100%;margin-top:10px';
  const change=makeButton(tr('إعداد كلمة مرور / نسيت كلمة المرور','Set or reset password'),()=>{if(flow.canSetPassword()){passForm.hidden=false;change.hidden=true;pass.focus();}},options);
  const selector=add('div','');
  const methods=[['activation',tr('إعادة إرسال إيميل التفعيل','Resend activation email')],['recovery',tr('نسيت كلمة المرور','Reset password')],['code',tr('التحقق بالكود','Verify with email code')]];
  const choice=methods.map(([k,label])=>{const b=makeButton(label,()=>{if(busy||flow.wait()>0||stage!=='send')return;method=k;status.textContent='';update();},selector);b.dataset.method=k;return b;});
  const requestMail=()=>run(async()=>{if(await flow.request(email,method,redirect)){stage='verify';status.textContent=method==='code'?tr('تم طلب إرسال الرمز. افتحي بريدج واكتبي الرمز.','Code requested. Check your email and enter the code.'):tr('تم طلب إرسال الإيميل. افتحي أحدث رسالة واستخدمي الرابط، أو أدخلي الرمز إذا كانت الرسالة تحتوي عليه. إذا لم تصل الرسالة تحققي من البريد غير المرغوب فيه.','Email requested. Open the newest message and follow the link, or enter the code if supplied. Check spam if it does not arrive.');}else fail();});
  const send=makeButton(tr('إرسال رمز إلى البريد','Send email code'),requestMail);
  const exit=makeButton(tr('رجوع إلى تسجيل الدخول','Back to sign in'),()=>run(async()=>{await flow.cancel();stop();onExit();}));
  const fail=()=>{status.textContent=tr('تعذر إكمال التحقق. تأكدي من الرمز والإيميل أو حاولي بعد انتهاء مدة إعادة الإرسال.','Verification could not be completed. Check the email and code or retry after the resend interval.');};
  function update(){
   if(closed)return;
   const wait=flow.wait();
   codeForm.hidden=stage!=='verify'||!flow.canVerify();
   options.hidden=stage!=='options';
   send.hidden=stage==='options'||stage==='callback'||!validEmail(email);send.disabled=busy||wait>0;
   selector.hidden=stage!=='send'||!validEmail(email);selector.style.display=stage==='send'&&validEmail(email)?'':'none';
   for(const b of choice){b.disabled=busy||wait>0||stage!=='send';b.className=b.dataset.method===method?'btn primary':'btn soft';b.setAttribute('aria-pressed',String(b.dataset.method===method));}
   send.textContent=(method==='activation'?tr('إرسال إيميل التفعيل','Send activation email'):method==='recovery'?tr('إرسال إيميل استعادة الباسورد','Send password reset email'):tr('إرسال رمز إلى البريد','Send email code'))+(wait?' ('+wait+'s)':'');
   keep.hidden=method==='recovery';
   change.hidden=!flow.canSetPassword()||!passForm.hidden;
   for(const b of [check,keep,save,change,exit])b.disabled=busy;
  }
  function stop(){closed=true;clearInterval(timer);code.value='';pass.value='';confirm.value='';}
  function done(message){stop();onDone(message);}
  async function run(fn){if(closed||busy)return;busy=true;update();try{await fn();}catch{fail();}finally{busy=false;update();}}
  codeForm.onsubmit=e=>{e.preventDefault();run(async()=>{if(await flow.verify(code.value.trim())){stage='options';if(method==='recovery'&&flow.canSetPassword())passForm.hidden=false;status.textContent=method==='activation'?tr('تم تأكيد البريد. احتفظي بكلمة المرور الحالية.','Email verified. Keep your current password.'):tr('تم تأكيد البريد. احتفظي بالباسورد أو عيّني باسورد جديد إذا ما عندج.','Email verified. Keep your password or set one if needed.');}else fail();code.value='';});};
  passForm.onsubmit=e=>{e.preventDefault();run(async()=>{if(await flow.setPassword(pass.value,confirm.value))done(tr('تم حفظ الباسورد. سجلي الدخول بالطريقة المعتادة.','Password saved. Sign in normally.'));else status.textContent=tr('تأكدي من شروط كلمة المرور وتطابقها، أو أعيدي التحقق.','Check password requirements and confirmation, or verify again.');pass.value='';confirm.value='';});};
  for(const input of [code,pass,confirm])input.style.cssText='width:100%;box-sizing:border-box;margin:8px 0;padding:12px';
  timer=setInterval(update,1000);update();
  if(autoSend&&method==='activation'&&!callback&&validEmail(email))void requestMail();
  if(callback){
   // The callback is never processed by the primary CRM client.
   method=callback.kind;stage='callback';send.hidden=true;selector.style.display='none';
   run(async()=>{
    if(!await flow.adopt(callback)){stage='send';method='code';status.textContent=tr('الرابط غير صالح أو انتهت صلاحيته. ارجعي لتسجيل الدخول واطلبي رسالة جديدة.','The link is invalid or expired. Return to sign in and request a new email.');send.hidden=true;return;}
    address.textContent=flow.accountEmail();
    if(method==='activation'){if(await flow.finish())done(tr('تم تأكيد البريد. سجلي الدخول بكلمة المرور الحالية.','Email verified. Sign in with your current password.'));else fail();return;}
    if(!flow.canSetPassword()){await flow.finish();done(tr('تواصلي مع الإدارة لاستعادة الحساب.','Contact your administrator for account recovery.'));return;}
    stage='options';passForm.hidden=false;status.textContent=tr('تم التحقق من البريد. اختاري كلمة مرور جديدة.','Email verified. Set a new password.');
   }).finally(()=>{callback=null;});
  }
  return stop;
 }
 return {controller,mount,parseCallback};
});
