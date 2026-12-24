/* Isolated TEST boot sequence for the new Supabase environment. */
(async function(){
  'use strict';
  if(window.__pawFinanceBoot)return;
  window.__pawFinanceBoot=true;
  const base=new URL('.',document.currentScript.src);
  const t=(ar,en)=>window.PawI18n?.t(ar,en)??ar;
  const overlay=document.createElement('div');
  overlay.id='financeBootStatus';
  overlay.setAttribute('role','status');
  overlay.style.cssText='position:fixed;inset:0;z-index:20000;background:#f7f9fc;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;direction:rtl;font:600 18px system-ui';
  overlay.dir=window.PawI18n?.language==='en'?'ltr':'rtl';overlay.textContent=t('جاري تحميل حسابات TEST…');
  document.body.appendChild(overlay);
  async function script(path){
    await new Promise((resolve,reject)=>{
      const node=document.createElement('script');
      node.src=new URL(path,base).href;
      node.async=false;
      node.onload=resolve;
      node.onerror=()=>reject(new Error('تعذر تحميل ملف النظام: '+path.split('?')[0]));
      document.body.appendChild(node);
    });
  }
  try{
    if(!window.PAWAPP_AUTH?.client)throw new Error('سجلي الدخول أولًا.');
    await script('finance-core.js?v=3.24-'+Date.now());
    await script('accountant-format-hotfix.js?v=20261104-1');
    await script('website-requests-core.js?v=20261221-2');
    await script('website-booking-ui.js?v=20261222-2');
    await script('finance-ui.js?v=3.24-'+Date.now());
    try{await script('paw-assistant.js?v=20261203-compact-home');}catch(e){console.warn('Optional dashboard assistant unavailable',e);}
    // Optional campaign attribution is deferred; use recorded CRM sources.
    await script('app.js?v=3.24-'+Date.now());
    const start=Date.now();
    while(typeof window.renderAdminAccess!=='function'||typeof window.downloadTestBackup!=='function'){
      if(Date.now()-start>20000)throw new Error('تأخر تحميل النظام. أعيدي المحاولة.');
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    try{await script('social-platforms.js?v=20261208-tiktok1');}catch(e){console.warn('Optional platform insights unavailable',e);}
    try{await script('whatsapp-inbox.js?v=20261204-1');}catch(e){console.warn('Optional inbox module unavailable',e);}
    try{await script('marketing-ui.js?v=20261219-campaign-flow1');}catch(e){console.warn('Optional marketing module unavailable',e);}
    await window.loadData();
    await window.PawFinanceInstall();
    try{
      await script('pet-id-accounting-core.js?v=20261223-1');
      await script('pet-id-accounting-ui.js?v=20261224-contract1');
      window.PawPetIdReport.mount();
    }catch(e){console.warn('Optional TEST Pet ID report unavailable',e);}
    try{await script('forms-share-test.js?v=20261222-1');window.PawFormsShare?.install();}catch(e){console.warn('TEST forms sharing unavailable',e);}
    await script('customer-phone-lookup.js?v=20261125-i18n3');
    window.PAW_FINANCE_VERSION='3.4';
    overlay.remove();
    // TEST only. The table policy also checks the employee's case visibility.
    function websiteAlerts(){
      const auth=window.PAWAPP_AUTH, client=auth?.client;
      if(!auth?.user?.id||!['admin','operations'].includes(auth.access?.role)||location.pathname.includes('/live/')||client?.supabaseUrl!=='https://fccvnotgsmxirhztveai.supabase.co')return;
      const key='paw:test:web:read:'+auth.user.id;
      const panel=document.createElement('aside');
      panel.setAttribute('role','status');
      panel.style.cssText='position:fixed;top:calc(10px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);width:min(94vw,395px);z-index:19000;display:flex;gap:8px;padding:10px;background:#073d7e;color:white;border-radius:16px;box-shadow:0 6px 18px #1233;align-items:center';
      const view=document.createElement('button'),dismiss=document.createElement('button');
      view.className='btn primary';view.style.cssText='flex:1;color:#073d7e;background:#ffe238;white-space:normal';
      dismiss.className='btn soft';dismiss.textContent=t('قرأت','Read');
      panel.append(view,dismiss);
      let alerts=[],seen=[],busy=false,opening=false;
      try{seen=JSON.parse(localStorage.getItem(key)||'[]');if(!Array.isArray(seen))seen=[]}catch{}
      const active=()=>window.PAWAPP_AUTH?.user?.id===auth.user.id&&document.visibilityState==='visible'&&!document.querySelector('.modalBg.show');
      function draw(){
        const first=alerts[0];
        if(!active()||!first){panel.remove();return}
        view.textContent=t('طلب موقع تجريبي','TEST web request')+' #'+first.case_id+(first.has_photo?t(' مع صورة',' with photo'):'')+' · '+t('فتح','Open')+(alerts.length>1?' ('+alerts.length+')':'');
        if(!panel.isConnected)document.body.append(panel);
      }
      function read(id){
        seen=[id,...seen].slice(0,100);
        try{localStorage.setItem(key,JSON.stringify(seen))}catch{}
        alerts=alerts.filter(a=>a.case_id!==id);draw();
      }
      dismiss.onclick=()=>{if(!opening&&alerts.length)read(alerts[0].case_id)};
      view.onclick=async()=>{
        if(!active()||opening||!alerts.length)return;
        const id=alerts[0].case_id;
        opening=true;view.disabled=true;
        try{
          await window.loadData();
          if(!active())return;
          window.openCaseDetails(id);
          if(document.querySelector('.modalBg.show'))read(id);
        }catch{view.textContent=t('تعذّر الفتح، جرّب مرة ثانية','Unable to open, tap to retry')}
        finally{opening=false;view.disabled=false}
      };
      async function poll(){
        if(!active()){panel.remove();return}
        if(busy||opening)return;
        busy=true;
        try{
          const {data,error}=await client.from('test_web_alerts').select('case_id,has_photo,created_at').order('created_at',{ascending:false}).limit(30);
          if(error){panel.remove();return}
          alerts=data.filter(a=>!seen.includes(a.case_id));draw();
        }catch{panel.remove()}finally{busy=false}
      }
      document.addEventListener('visibilitychange',poll);
      setInterval(poll,15000);poll();
    }
    websiteAlerts();

    // Keep new form submissions reflected in staff counts without reloading during active editing.
    let testRefreshBusy=false;
    async function refreshTestIntake(){
      if(document.visibilityState!=='visible'||!window.PAW_FINANCE_READY||testRefreshBusy)return;
      if(document.querySelector('.modalBg.show'))return;
      testRefreshBusy=true;
      try{
        await window.loadData();
        if(typeof window.pawFinanceRefresh==='function')await window.pawFinanceRefresh();
      }catch(error){console.warn('TEST dashboard refresh unavailable',error);}
      finally{testRefreshBusy=false;}
    }
    document.addEventListener('visibilitychange',function(){
      if(document.visibilityState==='visible')refreshTestIntake();
    });
    setInterval(refreshTestIntake,60000);
  }catch(error){
    console.error('TEST finance initialization failed',error);
    overlay.textContent=t('تعذر فتح الحسابات المحدثة.')+' '+String(error?.message||'');
    const button=document.createElement('button');
    button.className='btn primary';
    button.textContent=t('إعادة تحميل TEST');
    button.style.margin='16px';
    button.onclick=()=>location.reload();
    overlay.appendChild(button);
    window.PAW_FINANCE_BOOT_ERROR=String(error?.message||error);
  }
})();
