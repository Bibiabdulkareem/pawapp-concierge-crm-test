/* PawApp Concierge TEST: password session + separate email confirmation.
   Only the official Supabase Auth SDK handles verification; the original
   password session stays in the primary client. This module has no credentials.
   Enable its integration only with the corresponding server access policies. */
(() => {
  'use strict';
  const unwrap = async request => {
    const {data,error}=await request;
    if(error) throw error;
    return data;
  };
  function controller(primary, proof, email, userId) {
    let challenge=null, expires=0, nextSend=0, attempts=0, running=false;
    return {
      async send(){
        if(running || Date.now()<nextSend) return false;
        running=true;
        try{
          challenge=null;
          const id=await unwrap(primary.rpc('paw_test_email_stepup_start'));
          await unwrap(proof.auth.signInWithOtp({email,options:{shouldCreateUser:false}}));
          challenge=id; expires=Date.now()+300000; attempts=0;
          return true;
        }finally{nextSend=Date.now()+60000;running=false;}
      },
      async confirm(value){
        if(running || !challenge || Date.now()>=expires || attempts>=5) return false;
        if(!/^[0-9]{8}$/.test(value)) return false;
        running=true; attempts++;
        let signedIn=false;
        try{
          const result=await unwrap(proof.auth.verifyOtp({email,token:value,type:'email'}));
          signedIn=!!result.session;
          if(!signedIn || result.user?.id!==userId) return false;
          const ok=await unwrap(proof.rpc('paw_test_email_stepup_finish',{p_challenge:challenge}));
          if(ok!==true) return false;
          return (await unwrap(primary.rpc('paw_test_email_stepup_status')))===true;
        }finally{
          if(signedIn){challenge=null;try{await proof.auth.signOut({scope:'local'});}catch(_){}}
          running=false;
        }
      },
      canConfirm(){return !!challenge && Date.now()<expires && attempts<5;},
      secondsUntilResend(){return Math.max(0,Math.ceil((nextSend-Date.now())/1000));}
    };
  }
  async function mount({panel,primary,proof,email,userId,onVerified,onExit,language='ar'}) {
    const tr=(ar,en)=>language==='en'?en:ar;
    const flow=controller(primary,proof,email,userId);
    panel.replaceChildren();
    const add=(tag,txt,parent=panel)=>{const node=document.createElement(tag);node.textContent=txt;parent.append(node);return node;};
    add('h2',tr('التحقق بالإيميل','Email verification'));
    add('p',tr('أدخلي رمز التحقق المرسل إلى إيميل حسابج.','Enter the verification code sent to your account email.'));
    const address=add('p',email);address.dir='ltr';address.style.overflowWrap='anywhere';
    const status=add('p',tr('جاري إرسال الرمز...','Sending verification code...'));status.setAttribute('role','status');
    const form=add('form','');form.hidden=true;
    const label=add('label',tr('رمز التحقق (8 أرقام)','Verification code (8 digits)'),form);
    const input=add('input','',form);input.id='pawStaffEmailCode';label.htmlFor=input.id;input.type='text';input.inputMode='numeric';input.autocomplete='one-time-code';input.maxLength=8;input.pattern='[0-9]{8}';input.required=true;input.dir='ltr';input.style.cssText='width:100%;box-sizing:border-box;margin:8px 0;padding:12px;text-align:center;font-size:22px';
    const submit=add('button',tr('تحقق ودخول','Verify and sign in'),form);submit.type='submit';submit.className='btn primary';submit.style.width='100%';
    const resend=add('button',tr('إعادة إرسال الرمز','Resend code'));resend.type='button';resend.className='btn soft';resend.style.cssText='width:100%;margin-top:12px';
    const exit=add('button',tr('خروج','Sign out'));exit.type='button';exit.className='btn soft';exit.style.cssText='width:100%;margin-top:12px';
    let busy=false,closed=false;
    const update=()=>{
      if(closed)return;
      const seconds=flow.secondsUntilResend();
      resend.disabled=busy||seconds>0;
      resend.textContent=tr('إعادة إرسال الرمز','Resend code')+(seconds?' ('+seconds+'s)':'');
      submit.disabled=busy;
      exit.disabled=busy;
      form.hidden=!flow.canConfirm();
    };
    const timer=setInterval(update,1000);
    const close=()=>{closed=true;clearInterval(timer);input.value='';};
    async function send(){
      if(busy||closed)return;
      busy=true;update();status.textContent=tr('جاري إرسال الرمز...','Sending verification code...');
      try{
        if(await flow.send()){
          input.value='';
          status.textContent=tr('تم طلب إرسال الرمز. صالح لمدة خمس دقائق لهذا التحقق.','Code requested. This verification expires in five minutes.');
        }else{status.textContent=tr('انتظري قليلاً قبل إعادة الإرسال.','Wait before requesting a new code.');}
      }catch(_){status.textContent=tr('تعذر إرسال الرمز. جربي مرة ثانية أو سجلي خروج ودخول.','Could not send the code. Retry or sign out and sign in again.');}
      finally{busy=false;update();}
    }
    form.onsubmit=async event=>{
      event.preventDefault();if(busy||closed)return;
      busy=true;update();
      try{
        if(await flow.confirm(input.value.trim())){
          close();status.textContent=tr('تم التحقق بنجاح.','Verification successful.');onVerified();return;
        }
        status.textContent=tr('الرمز غير صحيح أو انتهت صلاحيته.','Code is incorrect or expired.');
      }catch(_){status.textContent=tr('تعذر التحقق. جربي الرمز الحالي أو اطلبي رمزاً جديداً.','Could not verify. Try the current code or request a new one.');}
      finally{input.value='';busy=false;update();}
    };
    resend.onclick=send;
    exit.onclick=()=>{if(!busy){close();onExit();}};
    await send();
    return close;
  }
  window.PawStaffEmailVerification={mount,controller};
})();
