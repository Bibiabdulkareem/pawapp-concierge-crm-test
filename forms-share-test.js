/* TEST-only Forms sharing. No provider API calls and no automatic message sending. */
(function(root){
'use strict';
const TEST_ROOT='https://bibiabdulkareem.github.io/pawapp-concierge-crm-test/';
const TEST_PROJECT='https://fccvnotgsmxirhztveai.supabase.co';
const FORMS=Object.freeze([
 Object.freeze({id:'booking',path:'booking/',ar:'حجز خدمة الكونسيرج',en:'Booking Concierge',descAr:'طلب خدمة أو موعد جديد',descEn:'Request a service or appointment'}),
 Object.freeze({id:'pet',path:'pet-information-test/',ar:'استكمال بيانات الحيوان',en:'Pet Information',descAr:'بيانات الأليف والتطعيمات والموعد المفضل',descEn:'Pet details, vaccinations and preferred appointment'})
]);
function allowed(auth,href){let u;try{u=new URL(href)}catch{return false}return u.origin===new URL(TEST_ROOT).origin&&u.pathname.startsWith(new URL(TEST_ROOT).pathname)&&!u.pathname.split('/').includes('live')&&auth?.client?.supabaseUrl===TEST_PROJECT&&!!auth?.user?.id&&['admin','operations','qa_tester'].includes(auth?.access?.role)}
function link(id){const form=FORMS.find(f=>f.id===id);if(!form)throw Error('Unknown form');return new URL(form.path,TEST_ROOT).href}
function whatsapp(id,lang){const f=FORMS.find(x=>x.id===id);if(!f)throw Error('Unknown form');const msg=lang==='en'?'PawApp TEST only — '+f.en+'\nPlease use fictional data only.\n'+link(id):'PawApp — اختبار فقط: '+f.ar+'\nيرجى استخدام بيانات وهمية فقط.\n'+link(id);return 'https://wa.me/?text='+encodeURIComponent(msg)}
function install(){
 const auth=root.PAWAPP_AUTH,doc=root.document;
 if(!doc||!allowed(auth,root.location.href)||doc.getElementById('pawFormsDialog'))return false;
 const sameUser=()=>allowed(root.PAWAPP_AUTH,root.location.href)&&root.PAWAPP_AUTH.user.id===auth.user.id;
 const lang=()=>doc.documentElement.lang==='en'?'en':'ar',t=(ar,en)=>lang()==='en'?en:ar;
 const mk=(tag,cls,str)=>{const e=doc.createElement(tag);if(cls)e.className=cls;if(str!==undefined)e.textContent=str;return e};
 const modal=mk('dialog','paw-forms-dialog');modal.id='pawFormsDialog';modal.setAttribute('aria-labelledby','pawFormsTitle');
 modal.innerHTML='<style>.paw-forms-dialog{width:min(600px,calc(100% - 24px));max-height:88dvh;overflow:auto;border:1px solid var(--line,#dce6f2);border-radius:20px;padding:0;color:var(--ink,#143a67);background:#fff;box-sizing:border-box;overscroll-behavior:contain}.paw-forms-dialog::backdrop{background:#0c234e80}.paw-forms-shell{padding:18px;display:grid;gap:14px}.paw-forms-head{display:flex;align-items:center;justify-content:space-between;gap:12px}.paw-forms-head h2{margin:0;font-size:20px}.paw-forms-info{background:#e8f4fd;padding:10px 12px;border-radius:12px;font-size:13px;line-height:1.65}.paw-forms-card{border:1px solid var(--line,#dce6f2);border-radius:14px;padding:14px;display:grid;gap:10px;min-width:0}.paw-forms-card h3,.paw-forms-card p{margin:0}.paw-forms-link{font-size:12px;overflow-wrap:anywhere;direction:ltr;text-align:start;background:#f4f7fb;padding:9px;border-radius:8px;display:block}.paw-forms-actions{display:flex;gap:8px;flex-wrap:wrap}.paw-forms-actions>*{flex:1 1 112px;text-align:center;min-height:42px;display:flex;align-items:center;justify-content:center;text-decoration:none;box-sizing:border-box}.paw-forms-status{margin:0;min-height:1.3em;font-size:13px}.paw-forms-launch{margin-block:8px;min-height:42px}.paw-forms-dialog button:focus-visible,.paw-forms-dialog a:focus-visible{outline:3px solid #003e8e;outline-offset:2px}</style><div class="paw-forms-shell"></div>';
 const shell=modal.querySelector('.paw-forms-shell');doc.body.append(modal);
 const launches=[];
 function draw(){
  shell.replaceChildren();modal.dir=lang()==='ar'?'rtl':'ltr';modal.lang=lang();
  const head=mk('div','paw-forms-head'),h=mk('h2','',t('النماذج','Forms'));h.id='pawFormsTitle';
  const close=mk('button','btn soft',t('إغلاق','Close'));close.type='button';close.onclick=()=>modal.close();head.append(h,close);shell.append(head);
  shell.append(mk('div','paw-forms-info',t('TEST فقط — شاركي مع فريق الاختبار ببيانات وهمية. زر واتساب يفتح رسالة جاهزة؛ اختاري المستلم واضغطي إرسال بنفسج. ما يتم إرسال أي رسالة تلقائيًا.','TEST only — share with testers and use fictional data. WhatsApp opens a draft; choose the recipient and send manually. No automatic messages.')));
  const status=mk('p','paw-forms-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  for(const form of FORMS){
   const card=mk('section','paw-forms-card');card.dataset.formId=form.id;
   card.append(mk('h3','',t(form.ar,form.en)),mk('p','hint',t(form.descAr,form.descEn)),mk('code','paw-forms-link',link(form.id)));
   const row=mk('div','paw-forms-actions'),copy=mk('button','btn soft',t('نسخ الرابط','Copy link'));copy.type='button';copy.dataset.action='copy';
   copy.onclick=async()=>{if(!sameUser()){modal.close();return}try{if(root.navigator.clipboard?.writeText)await root.navigator.clipboard.writeText(link(form.id));else throw Error('clipboard unavailable');status.textContent=t('تم نسخ الرابط','Link copied')}catch{status.textContent=t('تعذّر النسخ تلقائيًا. حددي الرابط الظاهر وانسخيه.','Could not copy automatically. Select and copy the visible link.')}};
   const open=mk('a','btn soft',t('فتح النموذج','Open form'));open.href=link(form.id);open.target='_blank';open.rel='noopener noreferrer';open.dataset.action='open';
   const wa=mk('a','btn primary',t('مشاركة بالواتساب','Share via WhatsApp'));wa.href=whatsapp(form.id,lang());wa.target='_blank';wa.rel='noopener noreferrer';wa.dataset.action='whatsapp';
   for(const a of [open,wa])a.addEventListener('click',e=>{if(!sameUser()){e.preventDefault();modal.close()}});
   row.append(copy,open,wa);card.append(row);shell.append(card);
  }
  shell.append(status);
 }
 function show(){if(!sameUser())return;draw();if(!modal.open)modal.showModal()}
 for(const id of ['dashboard','cases']){
  const page=doc.getElementById(id);if(!page)continue;
  const button=mk('button','btn soft paw-forms-launch',t('📋 النماذج | Forms','📋 Forms'));button.type='button';button.dataset.pawFormsLaunch=id;button.onclick=show;
  const title=page.querySelector('.title');if(title)title.after(button);else page.prepend(button);launches.push(button);
 }
 if(!launches.length){modal.remove();return false}
 return true;
}
const api={FORMS,allowed,link,whatsapp,install};
if(typeof module==='object'&&module.exports)module.exports=api;else root.PawFormsShare=api;
})(typeof window==='object'?window:globalThis);
