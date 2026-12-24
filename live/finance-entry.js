/* Isolated LIVE boot sequence for the new Supabase environment. */
(async function(){
  'use strict';
  if(window.PAWAPP_AUTH?.client?.supabaseUrl!=='https://faireklbtnbcvvgiyyxd.supabase.co'||!window.PAWAPP_AUTH?.session||!location.pathname.split('/').includes('live'))throw Error('LIVE session required');
  if(window.__pawFinanceBoot)return;
  window.__pawFinanceBoot=true;
  const base=new URL('.',document.currentScript.src);
  const t=(ar,en)=>window.PawI18n?.t(ar,en)??ar;
  const overlay=document.createElement('div');
  overlay.id='financeBootStatus';
  overlay.setAttribute('role','status');
  overlay.style.cssText='position:fixed;inset:0;z-index:20000;background:#f7f9fc;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;direction:rtl;font:600 18px system-ui';
  overlay.dir=window.PawI18n?.language==='en'?'ltr':'rtl';overlay.textContent=t('جاري تحميل حسابات LIVE…');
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
    await script('website-requests-core.js?v=20261224-request-details');
    await script('website-booking-ui.js?v=20261224-request-details');
    await script('finance-ui.js?v=3.24-'+Date.now());
    try{await script('pet-id-accounting-core.js?v=20261224-live');await script('pet-id-accounting-ui.js?v=20261224-real-source2');}catch(e){console.warn('Optional Pet ID report unavailable',e);}
    try{await script('paw-assistant.js?v=20261224-release');}catch(e){console.warn('Optional dashboard assistant unavailable',e);}
    // Optional campaign attribution is deferred; use recorded CRM sources.
    await script('app.js?v=3.24-'+Date.now());
    const start=Date.now();
    while(typeof window.renderAdminAccess!=='function'||typeof window.downloadTestBackup!=='function'){
      if(Date.now()-start>20000)throw new Error('تأخر تحميل النظام. أعيدي المحاولة.');
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    try{await script('social-platforms.js?v=20261219-return1');}catch(e){console.warn('Optional platform insights unavailable',e);}
    try{await script('whatsapp-inbox.js?v=20261204-1');}catch(e){console.warn('Optional inbox module unavailable',e);}
    try{await script('marketing-ui.js?v=20261219-return1');}catch(e){console.warn('Optional marketing module unavailable',e);}
    // Finance install owns the initial snapshot; legacy initializers are skipped.
    await window.PawFinanceInstall();
    window.PawFormsShare?.install();
    if(typeof window.renderStaff==='function')window.renderStaff();
    window.pawCheckInitialFollowups?.();
    await script('customer-phone-lookup.js?v=20261125-i18n3');
    window.PAW_FINANCE_VERSION='3.4';
    overlay.remove();
    // Keep new form submissions reflected in staff counts without reloading during active editing.
    let testRefreshBusy=false;
    async function refreshTestIntake(){
      if(document.visibilityState!=='visible'||!window.PAW_FINANCE_READY||testRefreshBusy)return;
      if(document.querySelector('.modalBg.show'))return;
      testRefreshBusy=true;
      try{
        await window.loadData();
        if(typeof window.pawFinanceRefresh==='function'&&window.pawFinanceRefresh!==window.loadData)await window.pawFinanceRefresh();
      }catch(error){console.warn('LIVE dashboard refresh unavailable',error);}
      finally{testRefreshBusy=false;}
    }
    document.addEventListener('visibilitychange',function(){
      if(document.visibilityState==='visible')refreshTestIntake();
    });
    setInterval(refreshTestIntake,60000);
  }catch(error){
    console.error('LIVE finance initialization failed',error);
    overlay.textContent=t('تعذر فتح الحسابات المحدثة.')+' '+String(error?.message||'');
    const button=document.createElement('button');
    button.className='btn primary';
    button.textContent=t('إعادة تحميل LIVE');
    button.style.margin='16px';
    button.onclick=()=>location.reload();
    overlay.appendChild(button);
    window.PAW_FINANCE_BOOT_ERROR=String(error?.message||error);
  }
})();
