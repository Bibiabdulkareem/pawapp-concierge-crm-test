(() => {
  'use strict';

  const SUPABASE_URL = 'https://faireklbtnbcvvgiyyxd.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_cdvwsXxtfGu2xmE-NZQyBw_7CAglBch';
  // Capture recovery/activation redirects before the primary SDK can adopt them.
  const staffCallback=window.PawStaffAccountSetup?.parseCallback(location.hash)||window.PawStaffAccountSetup?.parseCallback(location.search)||null;
  if(staffCallback)history.replaceState(null,'',location.pathname);
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY,staffCallback?{auth:{detectSessionInUrl:false}}:undefined);

  let mode = 'login';
  let appLoaded = false;

  const el = id => document.getElementById(id);
  const t=(ar,en)=>window.PawI18n?.t(ar,en)??ar;
  let authBusy=false,authMessageRaw='',authMessageOk=false;

  function setMessage(message, ok = false) {
    authMessageRaw=message||'';authMessageOk=ok;
    const box = el('authMessage');
    if (!box) return;
    box.textContent = t(authMessageRaw);
    box.className = 'authMsg ' + (message ? (ok ? 'authSuccess' : 'authError') : '');
  }

  function setBusy(busy) {
    authBusy=!!busy;
    const btn = el('authPrimaryBtn');
    if (!btn) return;
    btn.disabled = authBusy;
    btn.textContent = t(authBusy ? 'جاري...' : (mode === 'login' ? 'دخول' : 'تفعيل الحساب'));
  }

  function renderMode(preserveMessage=false) {
    const subtitle = el('authSubtitle');
    const btn = el('authPrimaryBtn');
    const switchBtn = el('authModeBtn');
    const password = el('authPassword');

    if (mode === 'login') {
      if (subtitle) subtitle.textContent = t('تسجيل الدخول للموظفين');
      if (btn) btn.textContent = t('دخول');
      if (switchBtn) switchBtn.textContent = t('أول مرة؟ فعّلي الحساب');
      if (password) password.autocomplete = 'current-password';
    } else {
      if (subtitle) subtitle.textContent = t('تفعيل حساب موظف تمت الموافقة عليه');
      if (btn) btn.textContent = t('تفعيل الحساب');
      if (switchBtn) switchBtn.textContent = t('عندي حساب بالفعل');
      if (password) password.autocomplete = 'new-password';
    }
    setBusy(authBusy);
    if(preserveMessage)setMessage(authMessageRaw,authMessageOk);else setMessage('');
  }

  document.addEventListener('paw-language-change',()=>renderMode(true));

  async function verifyAccess(user) {
    const { data, error } = await sb
      .from('test_employee_access')
      .select('id,email,role,is_active,employee_id,auth_user_id')
      .eq('auth_user_id', user.id)
      .eq('is_active', true)
      .maybeSingle();

    if (error) throw error;
    return data || null;
  }

  function loadAppOnce() {
    if (appLoaded) return;
    appLoaded = true;
    const script = document.createElement('script');
    script.src = window.PAWAPP_AUTH?.access?.role==='qa_tester' ? 'qa-role-workspace.js?v=20261224-release' : window.PAWAPP_AUTH?.access?.role==='marketing_manager' ? 'marketing-role-workspace.js?v=20261209-campaign2' : 'finance-entry.js?v=3.24-'+Date.now();
    script.async = false;
    script.onerror = () => {
      appLoaded = false;
      setMessage('تعذر تحميل النظام. جربي Refresh.');
    };
    document.body.appendChild(script);
  }

  function applyReadOnlyUI() {
    const role = document.body.dataset.pawRole || '';
    const readOnly = role === 'read_only';
    const accountant = role === 'accountant';
    const noWrite = readOnly || accountant;

    document.querySelectorAll('[data-p="newcase"], .fab').forEach(node => {
      node.style.display = noWrite ? 'none' : '';
    });

    const blockedActions = [
      'saveCase','saveCaseDetails','saveClientPayment','saveSettlement','saveProvider','saveStaff',
      'saveAppointmentReminder','addCaseFollowup','addProviderService','editProviderService','deleteProvider','deleteProviderService',
      'crmEditCustomer','crmSaveCustomer','crmDeleteCustomer','deleteCaseFromOperations',
      'deleteCaseAttachment','uploadCaseAttachment','completeAppointmentFollowup','setFollowupStatus',
      'openNewCase','openSettlement','openServiceManager',
      'saveCaseCustomerNameOnly','saveMissingTask','openProvider','openStaff','deleteStaff',
      'openClientPayment','openMissingTask','openAppointmentReminder','pawIntakeSave',
      'pawSaveSeptemberReview','pawCommitImport','pawOpenImport','pawAdminCreateEmployee'
    ];
    const readOnlyFinanceActions = [
      'pawFinanceOpen','pawFinanceSaveAction','pawAccountantConfirmSettlement',
      'pawConfirmPeriodSettlement','pawConfirmZeroSettlement','pawAccountantExportExcel'
    ];

    document.querySelectorAll('button[onclick]').forEach(btn => {
      const handler = btn.getAttribute('onclick') || '';
      const blocked = (noWrite && blockedActions.some(name => handler.includes(name + '(')))
        || (readOnly && readOnlyFinanceActions.some(name => handler.includes(name + '(')));
      if (blocked) {
        btn.style.display = 'none';
        btn.dataset.readOnlyHidden = '1';
      } else if (btn.dataset.readOnlyHidden === '1') {
        btn.style.display = '';
        delete btn.dataset.readOnlyHidden;
      }
    });

    document.querySelectorAll('.modalBg input, .modalBg select, .modalBg textarea').forEach(field => {
      const accountantInvoicePin = accountant && field.id === 'attachmentPin';
      // Accountants can enter settlement evidence in the finance action dialog only.
      const accountantSettlementField = accountant && !!field.closest('#financeActionModal, #pawAccountingSettleModal');
      const personalPasswordField = !!field.closest('#myPasswordModal');
      if (noWrite && !accountantInvoicePin && !accountantSettlementField && !personalPasswordField) {
        field.disabled = true;
        field.dataset.readOnlyDisabled = '1';
      } else if (field.dataset.readOnlyDisabled === '1') {
        field.disabled = false;
        delete field.dataset.readOnlyDisabled;
      }
    });
  }

  let readOnlyObserver = null;

  function applyRoleUI(access) {
    const isAdmin = access && access.role === 'admin';
    const role = access?.role || '';
    document.querySelectorAll('[data-p="admin"]').forEach(node => {
      node.style.display = isAdmin ? '' : 'none';
    });
    document.querySelectorAll('[data-p="reports"]').forEach(node => {
      node.style.display = ['admin','operations','accountant'].includes(role) ? '' : 'none';
    });
    const adminPage = document.getElementById('admin');
    if (adminPage && !isAdmin) adminPage.classList.remove('active');
    document.body.dataset.pawRole = access?.role || '';

    applyReadOnlyUI();
    if (!readOnlyObserver) {
      readOnlyObserver = new MutationObserver(() => applyReadOnlyUI());
      readOnlyObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  window.pawIsAdmin = function() {
    return window.PAWAPP_AUTH?.access?.role === 'admin';
  };

  // LIVE pilot: require TOTP in the UI first. Server-side enforcement is a separate migration.
  let mfaPending=false, entering=null;
  const mfaText=(ar,en)=>document.documentElement.lang==='en'?en:ar;
  async function checked(promise){const r=await promise;if(r.error)throw r.error;return r.data;}
  function showMfa(factor){
    mfaPending=true;
    const gate=el('authGate'),card=gate.querySelector('.authCard');
    gate.classList.remove('hidden');
    gate.style.overflowY='auto';gate.style.alignItems='safe center';
    card.style.maxHeight='100%';card.style.overflowY='auto';
    for(const child of card.children)if(child.id!=='pawMfaPanel'){child.hidden=true;child.style.setProperty('display','none','important');}
    for(const field of card.querySelectorAll('input[type="password"],input[autocomplete="current-password"]')){field.value='';field.disabled=true;}
    let panel=el('pawMfaPanel');if(!panel){panel=document.createElement('section');panel.id='pawMfaPanel';card.append(panel);}
    panel.replaceChildren();
    const add=(tag,txt,parent=panel)=>{const n=document.createElement(tag);n.textContent=txt;parent.append(n);return n;};
    add('h1','PawApp Concierge — LIVE');
    add('h2',mfaText('التحقق بخطوتين','Two-step verification'));
    const help=add('p',factor?mfaText('أدخلي الرمز الحالي من تطبيق المصادقة.','Enter the current code from your authenticator.'):mfaText('فعّلي تطبيق المصادقة أول مرة. لا تشاركين رمز الإعداد أو رمز الدخول مع أي شخص.','Set up an authenticator for the first time. Never share your setup key or code.'));
    const error=add('p','');error.setAttribute('role','status');
    const form=add('form','');form.hidden=!factor;
    const label=add('label',mfaText('رمز التحقق (6 أرقام)','Verification code (6 digits)'),form);
    const code=add('input','',form);code.id='pawMfaCode';label.htmlFor=code.id;code.type='text';code.inputMode='numeric';code.autocomplete='one-time-code';code.maxLength=6;code.pattern='[0-9]{6}';code.required=true;code.style.cssText='width:100%;margin:8px 0 12px;padding:12px;font-size:20px;text-align:center';
    const verify=add('button',mfaText('تحقق ودخول','Verify and sign in'),form);verify.type='submit';verify.className='btn primary';verify.style.width='100%';
    let current=factor;
    form.onsubmit=async ev=>{ev.preventDefault();if(!current||verify.disabled)return;const value=code.value.trim();if(!/^\d{6}$/.test(value))return;verify.disabled=true;error.textContent='';
      try{
        const challenge=await checked(sb.auth.mfa.challenge({factorId:current.id}));
        await checked(sb.auth.mfa.verify({factorId:current.id,challengeId:challenge.id,code:value}));
        const assurance=await checked(sb.auth.mfa.getAuthenticatorAssuranceLevel());if(assurance.currentLevel!=='aal2'||assurance.nextLevel!=='aal2')throw new Error('MFA verification not confirmed');
        code.value='';panel.replaceChildren();location.reload();
      }catch(e){code.value='';error.textContent=mfaText('تعذر التحقق. تأكدي من الرمز والوقت في الهاتف وجربي رمزاً جديداً.','Verification failed. Check your device time and try a new code.');}
      finally{verify.disabled=false;}
    };
    if(!factor){
      const setup=add('button',mfaText('إعداد Authenticator','Set up authenticator'));setup.type='button';setup.className='btn primary';setup.style.cssText='width:100%;margin-bottom:12px';
      setup.onclick=async()=>{if(setup.disabled)return;setup.disabled=true;error.textContent='';
        try{
          const list=await checked(sb.auth.mfa.listFactors());
          const verified=list.totp?.find(f=>f.status==='verified');if(verified){showMfa(verified);return;}
          for(const f of list.all||[])if(f.factor_type==='totp'&&f.status==='unverified')await checked(sb.auth.mfa.unenroll({factorId:f.id}));
          const data=await checked(sb.auth.mfa.enroll({factorType:'totp',friendlyName:'PawApp Concierge LIVE'}));current={id:data.id};
          const setupBox=document.createElement('div');panel.insertBefore(setupBox,form);
          add('p',mfaText('اختاري طريقة الإعداد المناسبة لج. الطريقتان تستخدمان نفس الحماية.','Choose either setup method. Both use the same verification.'),setupBox);
          const manual=add('details','',setupBox);manual.open=true;manual.style.cssText='border:1px solid #dbe4f0;border-radius:12px;padding:12px;margin:10px 0';
          add('summary',mfaText('إعداد من نفس التلفون (بدون QR)','Set up on this phone (without QR)'),manual).style.cssText='font-weight:700;color:#193b70;cursor:pointer';
          add('p',mfaText('انسخي مفتاح الإعداد. بالآيفون افتحي تطبيق كلمات السر (Passwords)، اختاري حساب الكونسيرج، ثم تعديل ← إعداد رمز تحقق ← إدخال مفتاح الإعداد. أو استخدمي تطبيق Authenticator واختاري إدخال مفتاح يدوياً (Time-based).','Copy the setup key. On iPhone, open Passwords, select the Concierge account, then Edit, Set Up Code, and Enter Setup Key. Or use an authenticator app and choose manual time-based key entry.'),manual);
          const key=add('input','',manual);key.type='text';key.readOnly=true;key.value=String(data.totp.secret||'');key.dir='ltr';key.autocomplete='off';key.spellcheck=false;key.setAttribute('aria-label',mfaText('مفتاح الإعداد السري','Secret setup key'));key.style.cssText='width:100%;box-sizing:border-box;font-family:monospace;padding:10px;background:#eef4ff;margin-bottom:10px';
          const copy=add('button',mfaText('نسخ مفتاح الإعداد','Copy setup key'),manual);copy.type='button';copy.className='btn soft';copy.style.width='100%';
          const copied=add('p','',manual);copied.setAttribute('role','status');
          copy.onclick=async()=>{try{await navigator.clipboard.writeText(key.value);copied.textContent=mfaText('تم النسخ. الصقيه في تطبيق المصادقة فقط.','Copied. Paste it only into your authenticator.');}catch(e){key.focus();key.select();key.setSelectionRange(0,key.value.length);copied.textContent=mfaText('حددي المفتاح واضغطي نسخ من قائمة الهاتف.','Select the key and choose Copy from your device menu.');}};
          add('p',mfaText('لا تشاركين المفتاح أو تصورينه. لا تحدثين الصفحة قبل إكمال الإعداد.','Never share or screenshot the key. Do not refresh until setup is complete.'),manual);
          const qr=String(data.totp?.qr_code||'');if(qr.startsWith('data:image/svg+xml')){const scan=add('details','',setupBox);scan.style.cssText='border:1px solid #dbe4f0;border-radius:12px;padding:12px;margin:10px 0';add('summary',mfaText('مسح QR من جهاز آخر','Scan QR from another device'),scan).style.cssText='font-weight:700;color:#193b70;cursor:pointer';const img=document.createElement('img');img.src=qr;img.alt='Authenticator QR';img.style.cssText='display:block;width:180px;max-width:100%;margin:12px auto';scan.append(img);manual.ontoggle=()=>{if(manual.open)scan.open=false;};scan.ontoggle=()=>{if(scan.open)manual.open=false;};}
          setup.remove();form.hidden=false;help.textContent=mfaText('بعد إضافة الحساب، اكتبي الرمز من تطبيق المصادقة.','After adding the account, enter the code from your authenticator.');
        }catch(e){error.textContent=mfaText('تعذر إعداد المصادقة. تأكدي من تفعيل TOTP في إعدادات LIVE أو تواصلي مع الإدارة.','Could not set up MFA. Check TOTP settings or contact the administrator.');setup.disabled=false;}
      };
    }
    const note=add('p',mfaText('إذا فقدتي جهاز المصادقة، تواصلي مع الإدارة لاستعادة الدخول بعد التحقق من هويتج.','If you lose your authenticator, contact the administrator for identity-verified recovery.'));note.style.marginTop='12px';
    const exit=add('button',mfaText('خروج','Sign out'));exit.className='btn soft';exit.type='button';exit.onclick=async()=>{exit.disabled=true;await sb.auth.signOut({scope:'local'});location.reload();};
  }
  async function showStaffEmailVerification(session){
    if(!window.PawStaffEmailVerification)throw new Error('Verification module not loaded. Refresh the page.');
    mfaPending=true;
    const gate=el('authGate'),card=gate.querySelector('.authCard');
    gate.classList.remove('hidden');
    gate.style.overflowY='auto';gate.style.alignItems='safe center';
    card.style.maxHeight='100%';card.style.overflowY='auto';
    for(const child of card.children)if(child.id!=='pawMfaPanel'){child.hidden=true;child.style.setProperty('display','none','important');}
    for(const field of card.querySelectorAll('input[type="password"],input[autocomplete="current-password"]')){field.value='';field.disabled=true;}
    let panel=el('pawMfaPanel');if(!panel){panel=document.createElement('section');panel.id='pawMfaPanel';card.append(panel);}
    const proof=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'paw-live-email-verification'}});
    await window.PawStaffEmailVerification.mount({panel,primary:sb,proof,email:session.user.email,userId:session.user.id,language:document.documentElement.lang,onVerified:()=>location.reload(),onExit:async()=>{await sb.auth.signOut({scope:'local'});location.reload();}});
  }
  function enterApp(session){
    if(appLoaded||mfaPending)return Promise.resolve();
    if(entering)return entering;
    entering=enterAppChecked(session).finally(()=>{entering=null;});
    return entering;
  }
  async function enterAppChecked(session) {
    const access = await verifyAccess(session.user);
    if (!access) {
      await sb.auth.signOut();
      throw new Error('هذا الإيميل ما عنده Access للنظام.');
    }

    const method=await checked(sb.rpc('test_my_auth_method'));
    if(access.role==='admin'&&method==='totp'){
      const assurance=await checked(sb.auth.mfa.getAuthenticatorAssuranceLevel());
      if(assurance.currentLevel!=='aal2'||assurance.nextLevel!=='aal2'){
        const factors=await checked(sb.auth.mfa.listFactors());
        if(el('authPassword'))el('authPassword').value='';
        showMfa(factors.totp?.find(f=>f.status==='verified')||null);
        return;
      }
      if(await checked(sb.rpc('is_test_admin'))!==true)throw new Error('Administrator verification required. Please sign out and sign in again.');
    }else if(method==='email'&&['admin','operations','accountant','read_only','marketing_manager','qa_tester'].includes(access.role)){
      if(await checked(sb.rpc('paw_test_email_stepup_status'))!==true){
        await showStaffEmailVerification(session);
        return;
      }
    }else{
      throw new Error('Account is not authorized.');
    }
    if(access.role==='admin'&&method==='email'&&await checked(sb.rpc('is_test_admin'))!==true)throw new Error(mfaText('سجلي خروج ودخول مرة ثانية لإكمال التحقق بعد تغيير الصلاحية.','Sign out and sign in again to verify your new role.'));
    if(access.role==='marketing_manager' && await checked(sb.rpc('can_test_manage_marketing'))!==true)throw new Error('Marketing verification required. Please sign out and sign in again.');
    window.PAWAPP_AUTH = {
      client: sb,
      session,
      user: session.user,
      access
    };

    const gate = el('authGate');
    if (gate) gate.classList.add('hidden');

    const bar = el('authUserBar');
    const email = el('authUserEmail');
    if (bar) bar.style.display = 'flex';
    if (email) email.textContent = access.email || session.user.email || '';

    window.PawI18n?.activateUser(session.user.id);
    if(access.role==='marketing_manager'){
      document.body.dataset.pawRole=access.role;
      document.querySelector('main.main')?.replaceChildren();
      document.querySelector('.bottom')?.setAttribute('hidden','');
      document.querySelectorAll('.fab').forEach(n=>n.hidden=true);
    }else if(access.role==='qa_tester'){
      document.body.dataset.pawRole=access.role;
      document.querySelector('main.main')?.replaceChildren();
      document.querySelector('.bottom')?.replaceChildren();
      document.querySelectorAll('.fab').forEach(n=>n.hidden=true);
    }else applyRoleUI(access);
    loadAppOnce();
  }

  let openingStaffSetup=false;
  window.pawOpenStaffSetup=async function(initialMode='code',callback=null,autoSend=false){
    if(authBusy||appLoaded||mfaPending||openingStaffSetup||!window.PawStaffAccountSetup)return;
    openingStaffSetup=true;
    try{
    const email=(el('authEmail')?.value||'').trim().toLowerCase();
    if(!callback&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){setMessage(mfaText('اكتبي إيميل الحساب أولاً.','Enter your account email first.'));return;}
    const card=document.querySelector('#authGate .authCard');if(!card)return;
    const primarySession=await sb.auth.getSession();
    if(primarySession.data?.session){setMessage(mfaText('سجلي خروج أولاً ثم أعيدي المحاولة.','Sign out first and try again.'));return;}
    mfaPending=true;
    const password=el('authPassword');if(password)password.value='';
    const children=Array.from(card.children).map(child=>({child,hidden:child.hidden,display:child.style.getPropertyValue('display'),priority:child.style.getPropertyPriority('display')}));
    for(const {child} of children){child.hidden=true;child.style.setProperty('display','none','important');}
    const panel=document.createElement('section');panel.id='pawStaffSetup';card.append(panel);
    const proof=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'paw-live-staff-account-setup'}});
    const back=message=>{panel.remove();for(const {child,hidden,display,priority} of children){child.hidden=hidden;if(display)child.style.setProperty('display',display,priority);else child.style.removeProperty('display');}mfaPending=false;mode='login';renderMode();if(message)setMessage(message,true);};
    window.PawStaffAccountSetup.mount({panel,proof,email:callback?'':email,language:document.documentElement.lang,onDone:back,onExit:()=>back(''),initialMode,callback,autoSend,redirect:location.origin+location.pathname});
    }catch{setMessage(mfaText('تعذر فتح استعادة الحساب. حدثي الصفحة وحاولي مرة ثانية.','Account recovery unavailable. Refresh and try again.'));}
    finally{openingStaffSetup=false;}
  };

  window.pawAuthToggleMode = function() {
    mode = mode === 'login' ? 'activate' : 'login';
    renderMode();
  };

  window.pawAuthSubmit = async function() {
    if(authBusy||mfaPending||openingStaffSetup)return;
    let needsActivation=false;
    const email = (el('authEmail')?.value || '').trim().toLowerCase();
    const password = el('authPassword')?.value || '';

    if (!email) {
      setMessage('اكتبي الإيميل.');
      return;
    }
    if (mode === 'activate' ? password.length < 12 : !password) {
      setMessage(mode==='activate'?mfaText('الباسورد الجديد لازم يكون 12 حرفاً أو أكثر.','New password must be at least 12 characters.'):mfaText('اكتبي كلمة المرور.','Enter your password.'));
      return;
    }

    setBusy(true);
    setMessage('');

    try {
      if (mode === 'activate') {
        const { data: approved, error: approvedError } = await sb.rpc('is_test_email_preapproved', { p_email: email });
        if (approvedError) throw approvedError;
        if (!approved) throw new Error('هذا الإيميل ما عنده Access مسبق للنظام.');

        const { data, error } = await sb.auth.signUp({
          email,
          password,
          options:{emailRedirectTo:location.origin+location.pathname}
        });
        if (error) throw error;

        if (data.session) {
          await enterApp(data.session);
        } else {
          mode = 'login';
          renderMode();
          setMessage('تم إنشاء الحساب. افتحي رسالة التأكيد اللي وصلت للإيميل، وبعدها ارجعي وسجلي دخول.', true);
        }
      } else {
        const { data, error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await enterApp(data.session);
      }
    } catch (err) {
      const msg = String(err?.message || '');
      if (err?.code==='email_not_confirmed'||msg.toLowerCase().includes('email not confirmed')) {
        if(mode==='login')needsActivation=true;
        else setMessage(mfaText('البريد غير مؤكد. اختاري إعادة إرسال إيميل التفعيل.','Email not confirmed. Resend the activation email.'));
      } else if (err?.code==='invalid_credentials'||msg.includes('Invalid login credentials')) {
        setMessage('الإيميل أو الباسورد غير صحيح. إذا نسيتي الباسورد اختاري نسيت كلمة المرور.');
      } else if (msg.includes('User already registered')) {
        setMessage('هذا الإيميل مفعّل من قبل. اختاري "عندي حساب بالفعل".');
      } else {
        setMessage(msg || 'تعذر تسجيل الدخول.');
      }
    } finally {
      setBusy(false);
    }
    if(needsActivation)await window.pawOpenStaffSetup('activation',null,true);
  };


  function strongStaffPassword(value) {
    return value.length >= 12 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value) && /[^A-Za-z0-9\s]/.test(value);
  }
  const staffPasswordHint=()=>mfaText('الباسورد المؤقت: 12 خانة على الأقل، حرف كبير وصغير، رقم ورمز. اختاري باسورد غير شائع.','Temporary password: at least 12 characters, uppercase, lowercase, a number and a symbol. Choose a password that is not commonly used.');

  // Temporary staff passwords exist only in the current form; reveal/copy is explicit.
  function syncStaffPasswordTools() {
    const field=el('adminEmployeePassword');
    const show=el('adminEmployeePasswordToggle');
    const copy=el('adminEmployeePasswordCopy');
    const allowed=window.PAWAPP_AUTH?.access?.role==='admin' && !!field && !field.disabled && !!el('adminEmployeeSelect')?.value;
    if (!field) return;
    if (!allowed) field.type='password';
    const visible=field.type==='text';
    if (show) {
      show.disabled=!allowed;
      show.setAttribute('aria-pressed',String(visible));
      show.setAttribute('aria-label',visible?mfaText('إخفاء الباسورد','Hide password'):mfaText('إظهار الباسورد','Show password'));
      const label=el('adminEmployeePasswordToggleLabel');
      if (label) label.textContent=visible?mfaText('إخفاء','Hide'):mfaText('إظهار','Show');
      const eye=el('adminEmployeePasswordEyeSlash');
      if (eye) eye.style.display=visible?'':'none';
    }
    if (copy) copy.disabled=!allowed||!field.value;
  }
  function clearStaffPassword() {
    const field=el('adminEmployeePassword');
    if (field) { field.value=''; field.type='password'; }
    const status=el('adminEmployeePasswordStatus');
    if(status) status.textContent='';
    syncStaffPasswordTools();
  }
  window.pawStaffPasswordChanged=function() {
    const status=el('adminEmployeePasswordStatus');
    if(status) status.textContent='';
    syncStaffPasswordTools();
  };
  window.pawToggleStaffPassword=function() {
    const field=el('adminEmployeePassword');
    if(window.PAWAPP_AUTH?.access?.role!=='admin'||!field||field.disabled||!el('adminEmployeeSelect')?.value)return;
    field.type=field.type==='password'?'text':'password';
    syncStaffPasswordTools();
  };
  window.pawCopyStaffPassword=async function() {
    const field=el('adminEmployeePassword');
    const status=el('adminEmployeePasswordStatus');
    if(window.PAWAPP_AUTH?.access?.role!=='admin'||!field||field.disabled||!field.value||!el('adminEmployeeSelect')?.value)return;
    try {
      if(!navigator.clipboard?.writeText)throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(field.value);
      if(status) status.textContent=mfaText('تم نسخ الباسورد المؤقت','Temporary password copied');
    } catch(_) {
      field.type='text';
      syncStaffPasswordTools();
      field.focus();
      field.select();
      if(status) status.textContent=mfaText('الباسورد محدد؛ انسخيه من قائمة النسخ في جهازج.','Password selected; use your device’s Copy command.');
    }
  };
  document.addEventListener('paw-language-change',syncStaffPasswordTools);
  document.addEventListener('DOMContentLoaded',syncStaffPasswordTools);

  // Use the existing employee record; never create a duplicate by guessing the name.
  window.pawAdminSelectEmployee = async function(employeeId) {
    if (window.PAWAPP_AUTH?.access?.role !== 'admin') return;
    const select = el('adminEmployeeSelect');
    const option = select?.selectedOptions?.[0];
    const name = el('adminEmployeeName');
    const email = el('adminEmployeeEmail');
    const password = el('adminEmployeePassword');
    const role = el('adminEmployeeRole');
    const message = el('adminCreateUserMessage');
    if (name) name.value = employeeId && option ? option.textContent.trim() : '';
    if (email) { email.value = ''; email.readOnly = false; }
    if (password) { password.disabled = false; }
    clearStaffPassword();
    const action = el('adminCreateUserButton');
    if (action) action.textContent = mfaText('حفظ الصلاحية وإنشاء حساب الدخول','Save role and create login');
    if (role) role.value = 'operations';
    if (message) message.textContent = '';
    if (!employeeId) return;
    const {data,error} = await sb.from('test_employee_access')
      .select('id,email,role,is_active,auth_user_id')
      .eq('employee_id', employeeId).limit(2);
    if (select?.value !== employeeId) return;
    if (error || (data||[]).length > 1) {
      if (message) message.textContent = 'تعذر قراءة حساب الموظف، راجعي الإدارة.';
      return;
    }
    const a = (data||[])[0];
    if (a) {
      if (email) { email.value = a.email||''; email.readOnly = !!a.auth_user_id; }
      if (role) role.value = a.role||'operations';
      if (password) password.disabled = !!a.auth_user_id;
      syncStaffPasswordTools();
      if (action) action.textContent = a.auth_user_id ? mfaText('تحديث الصلاحية','Update role') : mfaText('إعادة محاولة تفعيل الحساب','Retry account activation');
      if (message) message.textContent = a.auth_user_id
        ? 'هذا الموظف عنده حساب دخول. تقدرين تغيرين الصلاحية، لكن الباسورد يتغيّر من حساب الموظف نفسه.'
        : mfaText('الصلاحية محفوظة، لكن حساب الدخول مو مفعّل. اكتبي باسورد مؤقت جديد ثم اضغطي إعادة محاولة التفعيل.','Role saved; login not activated. Enter a new temporary password, then retry activation.');
    } else if (message) {
      message.textContent = 'اختاري الإيميل والصلاحية وحطي باسورد مؤقت لهذا الموظف.';
    }
  };

  window.pawAdminCreateEmployee = async function() {
    if (window.PAWAPP_AUTH?.access?.role !== 'admin') return alert('Admin فقط');
    const employeeId = el('adminEmployeeSelect')?.value || '';
    const selected = el('adminEmployeeSelect')?.selectedOptions?.[0];
    const email = (el('adminEmployeeEmail')?.value || '').trim().toLowerCase();
    const password = el('adminEmployeePassword')?.value || '';
    const role = el('adminEmployeeRole')?.value || '';
    const message = el('adminCreateUserMessage');
    const button = el('adminCreateUserButton');
    function status(value) { if (message) message.textContent = t(value); }
    if (!employeeId || !selected || !selected.textContent.trim()) return status('اختاري الموظف من القائمة أولاً.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return status('اكتبي إيميل صحيح للموظف.');
    if (!['operations','accountant','read_only','marketing_manager','admin'].includes(role)) return status('الصلاحية غير صحيحة.');
    if (button?.disabled) return;
    if (button) button.disabled = true;
    try {
      status('جاري فحص بيانات الموظف...');
      const employee = await sb.from('test_employees').select('id,name')
        .eq('id',employeeId).maybeSingle();
      if (employee.error || !employee.data) throw new Error('الموظف غير موجود. حدّثي القائمة.');
      const own = await sb.from('test_employee_access')
        .select('id,email,role,is_active,auth_user_id')
        .eq('employee_id',employeeId).limit(2);
      if (own.error) throw own.error;
      if ((own.data||[]).length > 1) throw new Error('يوجد أكثر من حساب لهذا الموظف، يلزم مراجعة الإدارة.');
      const existing = (own.data||[])[0] || null;

      // Never move another employee's login to this employee, even when email is identical.
      const others = await sb.from('test_employee_access')
        .select('employee_id,email').ilike('email',email).limit(3);
      if (others.error) throw others.error;
      if ((others.data||[]).some(a=>String(a.employee_id)!==String(employeeId)))
        throw new Error('الإيميل مستخدم لحساب موظف آخر؛ اختاري إيميل مختلف.');

      if (existing?.auth_user_id) {
        if ((existing.email||'').toLowerCase() !== email)
          throw new Error('لا يمكن تغيير إيميل حساب مفعّل من هنا؛ يلزم تغيير الإيميل بحساب المستخدم.');
        if (password) throw new Error('الحساب مفعّل مسبقاً. امسحي الباسورد المؤقت؛ تغيير الباسورد يتم من حساب الموظف.');
        const updated = await sb.from('test_employee_access')
          .update({role,is_active:true,updated_at:new Date().toISOString()})
          .eq('id',existing.id).select('id,role').single();
        if (updated.error) throw updated.error;
        status('تم تحديث صلاحية '+employee.data.name+' بنجاح. حساب الدخول الحالي والباسورد ما تغيروا.');
      } else {
        if (!strongStaffPassword(password)) throw new Error(staffPasswordHint());
        if (role==='admin') throw new Error(mfaText('فعّلي حساب الموظف أولاً بصلاحية موظف، ثم تحققي من الإيميل قبل رفع الصلاحية للأدمن.','Activate and email-verify the staff account before promoting to admin.'));
        let result;
        if (existing) {
          result = await sb.from('test_employee_access')
            .update({email,role,is_active:true,updated_at:new Date().toISOString()})
            .eq('id',existing.id).select('id').single();
        } else {
          result = await sb.from('test_employee_access')
            .insert({employee_id:employeeId,email,role,is_active:true})
            .select('id').single();
        }
        if (result.error) throw result.error;

        // Sign-up with an isolated client leaves the Admin's own session untouched.
        // Credentials are sent to Supabase Auth, not stored in employee/access rows.
        const secondary = window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{
          auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
        });
        const signup = await secondary.auth.signUp({email,password});
        if (signup.error) {
          const reason=String(signup.error.message||'');
          status(/password|weak/i.test(reason) ? staffPasswordHint()+' '+mfaText('لم يتم إنشاء حساب الدخول. غيري الباسورد واضغطي إعادة محاولة التفعيل.','Login not created. Change the password and retry activation.') : mfaText('تم حفظ الصلاحية لكن لم يتم تفعيل حساب الدخول: ','Role saved, but login was not activated: ')+reason);
          if (button) button.textContent=mfaText('إعادة محاولة تفعيل الحساب','Retry account activation');
          if (window.renderAdminAccess) await window.renderAdminAccess();
          return;
        }
        const checked = await sb.from('test_employee_access')
          .select('auth_user_id').eq('id',result.data.id).maybeSingle();
        if (checked.error) throw checked.error;
        if (!checked.data?.auth_user_id) {
          status('تم حفظ الصلاحية، لكن حساب الدخول لم يرتبط بعد. جربي تفعيل الحساب من شاشة الدخول أو راجعي رسالة التأكيد.');
          return;
        }
        status(mfaText('تم تفعيل الحساب. أعطي الموظفة الباسورد المؤقت بطريقة آمنة. سيصل كود التحقق عند تسجيل الدخول، وليس عند إضافة الاسم.','Account activated. Share the temporary password securely. The verification code is sent at sign-in, not when adding the employee.'));
        if (button) button.textContent=mfaText('تحديث الصلاحية','Update role');
        if (el('adminEmployeePassword')) el('adminEmployeePassword').disabled=true;
      }
      clearStaffPassword();
      if (window.renderAdminAccess) await window.renderAdminAccess();
    } catch (err) {
      status('تعذر إكمال العملية: '+String(err?.message||err));
    } finally {
      if (button) button.disabled = false;
    }
  };

  window.pawOpenMyPassword = function() {
    if (!window.PAWAPP_AUTH?.session) return;
    const panel = el('myPasswordModal');
    if (!panel) return;
    if (el('myNewPassword')) el('myNewPassword').value = '';
    if (el('myConfirmPassword')) el('myConfirmPassword').value = '';
    if (el('myPasswordMessage')) el('myPasswordMessage').textContent = '';
    panel.classList.add('show');
  };

  window.pawCloseMyPassword = function() {
    const panel = el('myPasswordModal');
    if (panel) panel.classList.remove('show');
  };

  window.pawChangeMyPassword = async function() {
    const newPassword = el('myNewPassword')?.value || '';
    const confirmPassword = el('myConfirmPassword')?.value || '';
    const message = el('myPasswordMessage');

    if (newPassword.length < 12) {
      if (message) message.textContent=t('الباسورد الجديد لازم يكون 12 حرفاً أو أكثر.');
      return;
    }
    if (newPassword !== confirmPassword) {
      if (message) message.textContent=t('تأكيد الباسورد مو مطابق.');
      return;
    }

    const { error } = await sb.auth.updateUser({ password: newPassword });
    if (error) {
      if (message) message.textContent=t('تعذر تغيير الباسورد: ','Unable to change password: ')+error.message;
      return;
    }

    if (el('myNewPassword')) el('myNewPassword').value='';
    if (el('myConfirmPassword')) el('myConfirmPassword').value='';
    if (message) message.textContent=t('تم حفظ الباسورد الجديد بنجاح.');
  };

  window.pawAuthSignOut = async function() {
    clearStaffPassword();
    await sb.auth.signOut();
    location.reload();
  };

  async function boot() {
    renderMode();

    const { data } = await sb.auth.getSession();
    if(staffCallback&&!data?.session){
      if(staffCallback.kind==='invalid'){setMessage(mfaText('رابط التفعيل أو الاستعادة غير صالح أو منتهي. اكتبي إيميلج واطلبي رسالة جديدة.','Activation or recovery link is invalid or expired. Enter your email and request a new message.'));return;}
      await window.pawOpenStaffSetup(staffCallback.kind,staffCallback);
      return;
    }
    if (data?.session) {
      try {
        await enterApp(data.session);
        return;
      } catch (e) {
        setMessage(String(e?.message || 'تعذر التحقق من الصلاحية.'));
      }
    }

    const gate = el('authGate');
    if (gate) gate.classList.remove('hidden');
  }

  sb.auth.onAuthStateChange((event, session) => {
    // Do not call Auth APIs while the auth callback lock is held.
    if(event==='SIGNED_OUT'&&appLoaded){setTimeout(()=>location.reload(),0);return;}
    if(event==='SIGNED_IN'&&session&&!staffCallback&&!appLoaded&&!authBusy&&!mfaPending){
      setTimeout(()=>enterApp(session).catch(e=>setMessage(String(e?.message||'تعذر التحقق من الصلاحية.'))),0);
    }
  });

  boot();
})();