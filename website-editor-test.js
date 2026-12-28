;(()=>{
const host='https://pawapp-website-qa.onrender.com'
const websiteRoles=new Set(['admin','operations','marketing_manager','qa_tester']);
if(location.pathname.split('/').includes('live'))return
function setupWebsitePage(auth,dialog,launch,shell,load){
 const main=document.querySelector('main.main'),nav=document.querySelector('nav.bottom');
 const normal=dialog.tagName==='SECTION'&&main&&nav;
 let oldPage,oldNav;const userId=auth.user.id;
 const english=()=>document.documentElement.lang==='en';
 const tr=(ar,en)=>english()?en:ar;
 launch.type='button';launch.dataset.websiteLauncher='true';launch.setAttribute('aria-label',tr('الموقع الإلكتروني','Website'));
 if(normal){
  dialog.className='page';dialog.id='website';dialog.setAttribute('aria-label',tr('إدارة الموقع الإلكتروني','Website management'));
  dialog.style.cssText='width:100%;min-width:0;max-width:none;min-height:65vh;';
  launch.className='nav';launch.dataset.p='website';launch.innerHTML='<b aria-hidden="true">◎</b><span>'+tr('الموقع','Website')+'</span>';
  const admin=nav.querySelector('[data-p="admin"]');if(admin)admin.after(launch);else nav.append(launch);
  main.append(dialog);dialog.append(shell);
  shell.style.cssText='width:100%;min-width:0;max-width:none;min-height:65vh;';
  const open=()=>{if(window.PAWAPP_AUTH?.user?.id!==userId||!websiteRoles.has(window.PAWAPP_AUTH?.access?.role))return;
   if(dialog.classList.contains('active'))return;
   oldPage=main.querySelector('.page.active');oldNav=nav.querySelector('.nav.active');
   main.querySelectorAll('.page.active').forEach(p=>p.classList.remove('active'));
   nav.querySelectorAll('.nav.active').forEach(p=>p.classList.remove('active'));
   dialog.classList.add('active');launch.classList.add('active');main.scrollTop=0;window.scrollTo(0,0);load();
  };
  const close=()=>{dialog.classList.remove('active');launch.classList.remove('active');if(oldPage?.isConnected)oldPage.classList.add('active');else main.querySelector('#dashboard')?.classList.add('active');if(oldNav?.isConnected)oldNav.classList.add('active');else nav.querySelector('[data-p="dashboard"]')?.classList.add('active');};
  launch.onclick=open;
  nav.addEventListener('click',e=>{const target=e.target.closest('.nav');if(target&&target!==launch&&dialog.classList.contains('active'))close()},true);
  return {close,open,normal:true};
 }
 dialog.id='paw-web-editor';dialog.style.cssText='border:0;border-radius:18px;padding:0;width:min(1040px,96vw);max-width:96vw;height:90dvh;max-height:94dvh;background:#f3f8fe;overflow:auto';
 launch.className='btn soft';launch.textContent=tr('إدارة الموقع','Website management');
 launch.style.cssText='position:fixed;bottom:calc(88px + env(safe-area-inset-bottom));left:10px;z-index:1500;';
 document.body.append(dialog,launch);dialog.append(shell);
 const open=()=>{if(window.PAWAPP_AUTH?.user?.id===userId&&websiteRoles.has(window.PAWAPP_AUTH?.access?.role)){dialog.showModal();load()}};
 launch.onclick=open;return {close:()=>dialog.close(),open,normal:false};
}
const websiteGroups=[
 {id:'content',ar:'محتوى الموقع',en:'Website content',desc:'الرئيسية، الصور، الإعلانات والمقالات',descEn:'Home, images, banners and articles',icon:'▧',tabs:['home','banner','guide','partner','pet','lost']},
 {id:'catalog',ar:'العيادات والخدمات',en:'Clinics & services',desc:'إضافة وتعديل العيادات والخدمات المعروضة',descEn:'Manage listed clinics and services',icon:'✚',tabs:['clinic','service']},
 {id:'events',ar:'الفعاليات',en:'Events',desc:'الفعاليات السابقة والقادمة، التفاصيل والصور والأيقونات',descEn:'Past and upcoming events, details, galleries and icons',icon:'▣',tabs:['event']},
 {id:'requests',ar:'طلبات الموقع',en:'Website requests',desc:'متابعة الطلبات الواردة من الموقع',descEn:'Follow incoming website requests',icon:'▤',tabs:['orders']},
 {id:'contact',ar:'التواصل والروابط',en:'Contact & links',desc:'أرقام التواصل وروابط التطبيق',descEn:'Contact details and app links',icon:'↗',tabs:['settings']},
 {id:'insights',ar:'التقارير',en:'Reports',desc:'إحصائيات الموقع وسجل التعديلات',descEn:'Website metrics and change history',icon:'▥',tabs:['reports','audit']}
];
function websiteOverview(tabs,labels,groupId,button,esc,english=false){
 const groups=websiteGroups.filter(g=>g.tabs.some(t=>tabs.includes(t)));
 const card=(id,title,desc,icon)=>'<button type="button" class="web-card" data-act="'+esc(id)+'"><span aria-hidden="true" class="web-icon">'+icon+'</span><strong>'+esc(title)+'</strong><small>'+esc(desc)+'</small></button>';
 if(!groupId)return '<div class="web-intro"><h2>'+(english?'Manage your website':'إدارة موقع PawApp')+'</h2><p>'+(english?'Choose what you want to manage.':'اختاري القسم اللي تبين تعدلينه.')+'</p></div><div class="web-grid">'+groups.map(g=>card(g.id==='events'?'event':'group:'+g.id,english?g.en:g.ar,english?g.descEn:g.desc,g.icon)).join('')+'</div>';
 const group=groups.find(g=>g.id===groupId);if(!group)return '';
 return '<h2>'+esc(english?group.en:group.ar)+'</h2><div class="web-grid">'+group.tabs.filter(t=>tabs.includes(t)).map(t=>card(t,labels[t],english?'Open section':'عرض وتعديل','›')).join('')+'</div>';
}
function mount(){
const auth=window.PAWAPP_AUTH
if(!auth?.user?.id||!websiteRoles.has(auth.access?.role)||auth.client?.supabaseUrl!=='https://fccvnotgsmxirhztveai.supabase.co'||document.getElementById('paw-web-editor')||document.getElementById('website'))return
const standard=auth.access?.role!=='marketing_manager'&&!!document.querySelector('main.main')&&!!document.querySelector('nav.bottom');
const dialog=document.createElement(standard?'section':'dialog'),launch=document.createElement('button'),shell=document.createElement('div');
let english=document.documentElement.lang.toLowerCase().startsWith('en');
const tr=(ar,en)=>english?en:ar;
const setDirection=()=>{english=document.documentElement.lang.toLowerCase().startsWith('en');dialog.dir=english?'ltr':'rtl';dialog.lang=english?'en':'ar';};
setDirection();
const panel=shell.attachShadow({mode:'open'});
const navPage=setupWebsitePage(auth,dialog,launch,shell,loadEditor);
const scrollEditor=()=>{dialog.scrollTop=0;if(navPage.normal){document.querySelector('main.main').scrollTop=0;window.scrollTo(0,0)}};
const labelsAr={home:'الرئيسية',clinic:'العيادات',service:'الخدمات',banner:'الإعلانات',event:'الفعاليات',guide:'المقالات',pet:'هوية الأليف',lost:'المفقودات',partner:'الشركاء',settings:'التواصل والروابط',reports:'الإحصائيات',orders:'طلبات الموقع',audit:'سجل التعديلات'}
const namesAr={nameAr:'العنوان بالعربي',nameEn:'العنوان بالإنجليزي',storyAr:'التفاصيل بالعربي',storyEn:'التفاصيل بالإنجليزي',phone:'التليفون الكويتي',whatsapp:'رقم الواتساب الكويتي',map:'رابط الخريطة',url:'رابط الوجهة',areaAr:'المنطقة بالعربي',areaEn:'المنطقة بالإنجليزي',addressAr:'العنوان التفصيلي بالعربي',addressEn:'العنوان التفصيلي بالإنجليزي',hoursAr:'الدوام بالعربي',hoursEn:'الدوام بالإنجليزي',emergency:'طوارئ 24 ساعة',featured:'عرض بالرئيسية',book:'استقبال طلبات الكونسيرج',venueAr:'المكان بالعربي',venueEn:'المكان بالإنجليزي',date:'تاريخ الفعالية',gallery:'ألبوم الصور',icon:'أيقونة الفعالية',past:'فعالية سابقة',form:'نموذج استقبال الطلب',paused:'إيقاف استقبال الطلبات',photo:'الصورة',mobile:'صورة الموبايل',price:'السعر بالدينار (اختياري)',rank:'ترتيب العرض',start:'بداية العرض بتوقيت الكويت',end:'نهاية العرض بتوقيت الكويت',case:'رقم الطلب الموافق على النشر',pets:'أنواع الحيوانات',apple:'App Store',google:'Google Play',instagram:'Instagram',tiktok:'TikTok'}
const eventIcons={"PawPrint":{"label":"بصمة أليف","svg":"<svg width=\"28\" height=\"28\" aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"11\" cy=\"4\" r=\"2\"/><circle cx=\"18\" cy=\"8\" r=\"2\"/><circle cx=\"20\" cy=\"16\" r=\"2\"/><path d=\"M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z\"/></svg>"},"HeartHandshake":{"label":"مشاركة وشراكة","svg":"<svg width=\"28\" height=\"28\" aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M19.414 14.414C21 12.828 22 11.5 22 9.5a5.5 5.5 0 0 0-9.591-3.676.6.6 0 0 1-.818.001A5.5 5.5 0 0 0 2 9.5c0 2.3 1.5 4 3 5.5l5.535 5.362a2 2 0 0 0 2.879.052 2.12 2.12 0 0 0-.004-3 2.124 2.124 0 1 0 3-3 2.124 2.124 0 0 0 3.004 0 2 2 0 0 0 0-2.828l-1.881-1.882a2.41 2.41 0 0 0-3.409 0l-1.71 1.71a2 2 0 0 1-2.828 0 2 2 0 0 1 0-2.828l2.823-2.762\"/></svg>"},"CalendarDays":{"label":"فعالية","svg":"<svg width=\"28\" height=\"28\" aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 2v4\"/><path d=\"M16 2v4\"/><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path d=\"M3 10h18\"/><path d=\"M8 14h.01\"/><path d=\"M12 14h.01\"/><path d=\"M16 14h.01\"/><path d=\"M8 18h.01\"/><path d=\"M12 18h.01\"/><path d=\"M16 18h.01\"/></svg>"},"Dog":{"label":"كلاب","svg":"<svg width=\"28\" height=\"28\" aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M11.25 16.25h1.5L12 17z\"/><path d=\"M16 14v.5\"/><path d=\"M4.42 11.247A13.152 13.152 0 0 0 4 14.556C4 18.728 7.582 21 12 21s8-2.272 8-6.444a11.702 11.702 0 0 0-.493-3.309\"/><path d=\"M8 14v.5\"/><path d=\"M8.5 8.5c-.384 1.05-1.083 2.028-2.344 2.5-1.931.722-3.576-.297-3.656-1-.113-.994 1.177-6.53 4-7 1.923-.321 3.651.845 3.651 2.235A7.497 7.497 0 0 1 14 5.277c0-1.39 1.844-2.598 3.767-2.277 2.823.47 4.113 6.006 4 7-.08.703-1.725 1.722-3.656 1-1.261-.472-1.855-1.45-2.239-2.5\"/></svg>"},"Cat":{"label":"قطط","svg":"<svg width=\"28\" height=\"28\" aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 5c.67 0 1.35.09 2 .26 1.78-2 5.03-2.84 6.42-2.26 1.4.58-.42 7-.42 7 .57 1.07 1 2.24 1 3.44C21 17.9 16.97 21 12 21s-9-3-9-7.56c0-1.25.5-2.4 1-3.44 0 0-1.89-6.42-.5-7 1.39-.58 4.72.23 6.5 2.23A9.04 9.04 0 0 1 12 5Z\"/><path d=\"M8 14v.5\"/><path d=\"M16 14v.5\"/><path d=\"M11.25 16.25h1.5L12 17l-.75-.75Z\"/></svg>"},"Heart":{"label":"رعاية","svg":"<svg width=\"28\" height=\"28\" aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5\"/></svg>"},"Sparkles":{"label":"احتفال","svg":"<svg width=\"28\" height=\"28\" aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z\"/><path d=\"M20 2v4\"/><path d=\"M22 4h-4\"/><circle cx=\"4\" cy=\"20\" r=\"2\"/></svg>"},"Camera":{"label":"تغطية وتصوير","svg":"<svg width=\"28\" height=\"28\" aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z\"/><circle cx=\"12\" cy=\"13\" r=\"3\"/></svg>"},"ShoppingBag":{"label":"معرض وتسوق","svg":"<svg width=\"28\" height=\"28\" aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M16 10a4 4 0 0 1-8 0\"/><path d=\"M3.103 6.034h17.794\"/><path d=\"M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z\"/></svg>"},"BookOpen":{"label":"توعية وورش","svg":"<svg width=\"28\" height=\"28\" aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M12 7v14\"/><path d=\"M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z\"/></svg>"}};
const labelsEn={home:'Home',clinic:'Clinics',service:'Services',banner:'Advertisements',event:'Events',guide:'Articles',pet:'Pet ID',lost:'Lost pets',partner:'Partners',settings:'Contact and links',reports:'Analytics',orders:'Website requests',audit:'Change history'};
const namesEn={nameAr:'Arabic title',nameEn:'English title',storyAr:'Arabic details',storyEn:'English details',phone:'Kuwait phone number',whatsapp:'Kuwait WhatsApp number',map:'Map link',url:'Destination link',areaAr:'Arabic area',areaEn:'English area',addressAr:'Arabic address',addressEn:'English address',hoursAr:'Arabic hours',hoursEn:'English hours',emergency:'24-hour emergency',featured:'Show on homepage',book:'Accept concierge requests',venueAr:'Arabic venue',venueEn:'English venue',date:'Event date',gallery:'Gallery',icon:'Event icon',past:'Past event',form:'Request form',paused:'Pause requests',photo:'Image',mobile:'Mobile image',price:'Price in KWD (optional)',rank:'Display order',start:'Display starts (Kuwait time)',end:'Display ends (Kuwait time)',case:'Request ID with publishing consent',pets:'Animal types',apple:'App Store',google:'Google Play',instagram:'Instagram',tiktok:'TikTok'};
let labels=english?labelsEn:labelsAr,names=english?namesEn:namesAr;
const draftTitle=d=>english?(d?.nameEn||d?.nameAr||''):(d?.nameAr||d?.nameEn||'');
const iconTitle=id=>english?({PawPrint:'Paw',HeartHandshake:'Partnership',CalendarDays:'Event',Dog:'Dogs',Cat:'Cats',Heart:'Care',Sparkles:'Celebration',Camera:'Photography',ShoppingBag:'Shopping',BookOpen:'Education'}[id]||id):eventIcons[id]?.label||id;
const EVENT_GALLERY_MAX=8,EVENT_GALLERY_IMAGE_MAX=80000;
const eventGalleryImage=v=>typeof v==='string'&&v.length<=EVENT_GALLERY_IMAGE_MAX&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(v);
const extra={home:'photo',clinic:'areaAr areaEn addressAr addressEn hoursAr hoursEn phone map pets emergency featured book photo',service:'form price photo paused',banner:'photo mobile url',event:'date venueAr venueEn past photo gallery icon url',guide:'photo url',pet:'photo price url',lost:'case photo',partner:'photo url',settings:'phone whatsapp instagram tiktok apple google'}
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const $=s=>panel.querySelector(s)
const feedback=(message,kind='info')=>{const node=$('[data-action-feedback]');if(node){node.textContent=message;node.dataset.kind=kind;}};
const detachFeedback=()=>{const node=$('[data-action-feedback]'),main=$('main');if(node&&main&&main.contains(node))main.before(node);};
function conflictNotice(){
 conflicted=true;
 for(const op of ['save','publish','hide']){const btn=$('[data-act="'+op+'"]');if(btn)btn.disabled=true;}
 feedback(tr('لم يتم الحفظ أو النشر لأن نسخة المحتوى تغيّرت. تعديلاتج ما زالت بالنموذج. انسخيها قبل مراجعة النسخة الأحدث.','Not saved or published because the content version changed. Your edits are still in this form. Copy them before reviewing the latest version.'),'error');
 const foot=$('form footer');if(foot&&!$('[data-act="review-latest"]'))foot.insertAdjacentHTML('beforeend',button('review-latest',tr('مراجعة النسخة الأحدث','Review latest version')));
}
function applySavedDraft(saved,submitted){
 if(!saved||typeof saved.id!=='string'||!saved.id||!Number.isInteger(saved.rev)||saved.rev<=record.rev||(record.id&&saved.id!==record.id))throw Error('unconfirmed_revision');
 const prior=record;
 const next={...prior,id:saved.id,kind:section,rev:saved.rev,draft:submitted,published:!!prior.published,active:!!prior.active,changed:!!prior.changed||JSON.stringify(prior.draft)!==JSON.stringify(submitted)};
 state.items=[next,...state.items.filter(x=>x.id!==next.id)];record=next;summaryStale=true;conflicted=false;
 if(websiteRoles.has(state.role)&&state.allowed.includes(section)){
  if(!$('[data-act="publish"]'))$('form footer').insertAdjacentHTML('beforeend',button('publish',tr('نشر المحفوظ بالتست','Publish saved draft on TEST'),'gold'));
  $('[data-act="publish"]').disabled=false;
 }
}
const galleryMessage=message=>{const node=$('[data-gallery-message]');if(node)node.textContent=message;};
function clinicPhoneIssue(required=false,focus=false){
 if(section!=='clinic')return false;
 const input=$('[name="phone"]');if(!input)return false;
 const invalid=(required||input.value!=='')&&!/^[0-9]{8}$/.test(input.value);
 let error=$('[data-field-error="phone"]');
 if(invalid){if(!error){error=document.createElement('small');error.dataset.fieldError='phone';error.id='web-clinic-phone-error';error.setAttribute('role','alert');input.after(error);}
 error.textContent=tr('أدخلي رقم هاتف كويتي من ٨ أرقام بدون رمز الدولة.','Enter an 8-digit Kuwait phone number without the country code.');
 input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby',error.id);if(focus){input.scrollIntoView({block:'center'});input.focus({preventScroll:true});}}
 else{error?.remove();input.removeAttribute('aria-invalid');input.removeAttribute('aria-describedby');}
 return invalid;
}
let state,section='overview',groupId=null,tabs=[],record,images={},gallery=[],busy=false,conflicted=false,summaryStale=false,dirty=false,recoveryStored=false,recoveryConflict=null
const style=`<style>:host{display:block;border:0;border-radius:24px;padding:0;width:min(1040px,96vw);max-width:96vw;height:90dvh;max-height:94dvh;color:#103663;background:#f3f8fe;font:15px/1.6 system-ui}:host::backdrop{background:#00193299}*{box-sizing:border-box}header,nav,.row{display:flex;align-items:center;gap:9px;flex-wrap:wrap}header{background:#003f88;color:white;padding:16px;position:sticky;top:0;z-index:3}header strong{flex:1;font-size:19px}nav{padding:14px;background:white}button,a{border:0;cursor:pointer;font:bold 14px system-ui;text-decoration:none;color:#044483;background:#e6f1fd;padding:11px 14px;border-radius:22px}button.on{background:#06448c;color:white}button.gold{background:#ffe323}button:disabled{opacity:.55}main{padding:16px}article,form,aside{background:white;border:1px solid #d9e6f6;border-radius:17px;margin:10px 0;padding:16px;overflow-wrap:anywhere}article strong{flex:1}small{color:#45617f}h2,h3,p{margin:4px 0 12px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:12px}label{display:block;font-weight:600}input,textarea,select{border:1px solid #c5d7e7;border-radius:12px;padding:10px;width:100%;font:16px system-ui;color:#13395c}input[type=checkbox]{width:20px;height:20px;vertical-align:middle}textarea{min-height:110px}img{max-width:100%;max-height:190px;object-fit:contain}footer{position:sticky;bottom:0;padding:12px;background:#fff;border-top:1px solid #daeaf9}#msg{color:#7f3100;background:#fff5ca;padding:8px;position:sticky;top:72px;z-index:2}#msg:empty{display:none}aside{white-space:pre-wrap}main b{color:#00654d}:host{width:100%;max-width:none;height:auto;max-height:none;min-height:65vh;border-radius:16px;overflow:visible}header{border-radius:15px 15px 0 0}header strong{font-size:17px}header a,header button{font-size:12px;padding:9px 12px}.web-site-link{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:12px 16px;background:#e6f1fd;border-bottom:1px solid #d9e6f6;min-width:0}.web-site-link strong{font-size:14px}.web-site-link a{padding:0;border-radius:0;background:none;overflow-wrap:anywhere;min-width:0;max-width:100%;font-size:13px;text-decoration:underline}.grid>*,label,input,textarea,select{min-width:0;max-width:100%}.web-cover{grid-column:1/-1;min-width:0}.web-cover img{display:block;width:auto;max-width:100%;height:auto;max-height:280px;object-fit:contain;border-radius:12px;margin:10px 0}.web-cover img:not([src]){display:none}.web-image-hint{display:block;margin-top:6px;line-height:1.5}.web-intro{margin:3px 0 20px}.web-intro h2{font-size:24px;margin:0 0 8px}.web-intro p{color:#45617f}.web-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:12px}.web-card{display:flex;flex-direction:column;align-items:flex-start;gap:7px;text-align:start;background:#fff;border:1px solid #d9e6f6;min-width:0;border-radius:16px;padding:18px;color:#103663;min-height:128px}.web-card:hover,.web-card:focus-visible{border-color:#06448c;outline:2px solid #bfd8f4;outline-offset:1px}.web-card strong{font-size:17px}.web-card small{font-weight:400;line-height:1.6}.web-icon{display:grid;place-items:center;width:34px;height:34px;background:#e6f1fd;color:#06448c;border-radius:10px;font-size:20px}.web-event-gallery,.web-event-icons{grid-column:1/-1;min-width:0;border:1px solid #d9e6f6;border-radius:14px;padding:14px}.web-event-gallery h3,.web-event-icons legend{font-weight:700;margin:0 0 8px}.web-gallery-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,115px),1fr));gap:10px;margin:12px 0}.web-gallery-item{min-width:0;border:1px solid #d9e6f6;border-radius:12px;padding:8px;background:#f3f8fe}.web-gallery-item img{width:100%;height:100px;object-fit:contain;display:block;background:white;border-radius:7px}.web-gallery-item .row{justify-content:center;margin-top:7px;gap:4px}.web-gallery-item button{padding:7px 8px;font-size:12px}.web-gallery-count{font-weight:700;color:#044483}.web-icon-choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,95px),1fr));gap:8px}.web-icon-choice{display:flex;align-items:center;flex-direction:column;text-align:center;gap:5px;border:1px solid #c5d7e7;border-radius:12px;padding:9px;cursor:pointer;min-width:0;font-size:12px;line-height:1.35}.web-icon-choice input{width:auto;max-width:18px;margin:0}.web-icon-choice:has(input:checked){border:2px solid #06448c;background:#e6f1fd}.web-event-preview-photos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px}.web-event-preview-photos img{width:100%;height:130px;object-fit:contain;border-radius:10px;background:#f3f8fe}.web-clinic-pets{grid-column:1/-1;min-width:0;border:1px solid #c5d7e7;border-radius:14px;padding:12px}.web-clinic-pets legend{font-weight:700;padding:0 5px}.web-clinic-pets p{font-size:13px;color:#45617f;margin:3px 0 10px}.web-clinic-pet-options{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,118px),1fr));gap:8px}.web-clinic-pet-options label{display:flex;gap:8px;align-items:center;padding:8px 10px;border:1px solid #d9e6f6;border-radius:10px;min-height:44px}.web-clinic-pet-options label:has(input:checked){background:#e6f1fd;border-color:#06448c}.web-clinic-pet-options input{flex:0 0 20px;margin:0}.web-advanced{border-top:1px solid #d9e6f6;margin-top:18px;padding-top:12px}.web-advanced summary{cursor:pointer;font-weight:bold;padding:8px 0}.web-advanced[open] .grid{margin-top:10px}@media(max-width:500px){main{padding:12px}.web-grid{grid-template-columns:1fr;gap:8px}.web-card{min-height:0;padding:12px 14px;display:grid;grid-template-columns:36px minmax(0,1fr);column-gap:10px;row-gap:2px}.web-icon{grid-row:span 2}.web-card small{grid-column:2}header{padding:10px;position:relative}#msg{top:0}.web-intro h2{font-size:21px}footer{position:static}article,form,aside{padding:12px}}[data-action-feedback]{position:relative;flex:0 0 100%;box-sizing:border-box;width:100%;min-width:0;max-width:100%;margin:4px 0 8px;background:#e5eefb;color:#183e79;padding:12px 14px;border:1px solid #b7cdea;border-radius:12px;font-weight:700;text-align:start;line-height:1.55;overflow-wrap:anywhere}[data-action-feedback][data-kind=success]{background:#e7f6ed;color:#155b32;border-color:#b6dec5}[data-action-feedback][data-kind=error]{background:#fff2db;color:#763b00;border-color:#ebc57f}[data-action-feedback]:empty,[data-gallery-message]:empty{display:none}[data-gallery-message]{color:#7f3100;background:#fff5ca;padding:9px;border-radius:8px;margin:6px 0}[data-field-error=phone]{display:block;color:#a52a2a;font-weight:600;margin-top:5px}</style>`
const button=(a,t,c='')=>'<button type="button" class="'+c+'" data-act="'+esc(a)+'">'+esc(t)+'</button>'
function assertEditorAccount(){
 if(window.PAWAPP_AUTH?.user?.id!==auth.user.id||window.PAWAPP_AUTH?.access?.role!==auth.access?.role||!websiteRoles.has(auth.access?.role))throw Error('role denied');
}
async function rpc(args){
 assertEditorAccount();
 let response=await auth.client.rpc('paw_test_editor',args);
 // Retry only an explicit JWT rejection before database execution.
 if(response.error&&response.status===401&&['PGRST301','PGRST303'].includes(response.error.code)&&typeof auth.client.auth?.refreshSession==='function'){
  const result=await auth.client.auth.refreshSession();
  assertEditorAccount();
  if(result.error||result.data?.session?.user?.id!==auth.user.id)throw Object.assign(Error('verification required'),{status:401});
  response=await auth.client.rpc('paw_test_editor',args);
 }
 if(response.error)throw Object.assign(Error(response.error.message||'request failed'),{code:response.error.code,status:response.status});
 return response.data;
}
function safeEditorLink(value){
 let raw=String(value??'').trim();
 if(!raw)return '';
 if(/[\s\\]/.test(raw))return null;
 if(!/^https:\/\//i.test(raw)){
  if(!/^[A-Za-z0-9.-]+\.[A-Za-z0-9-]+(?:[/?#]|$)/.test(raw))return null;
  raw='https://'+raw;
 }
 try{
  const u=new URL(raw);
  return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^[A-Za-z0-9.-]+\.[A-Za-z0-9-]+$/.test(u.hostname)&&u.href.length<=4000?u.href:null;
 }catch{return null;}
}
const EVENT_EXTRA_LINK_MAX=8;
function extraEventLinkRow(value=''){
 return '<div class="web-event-link-row" style="margin:10px 0"><label>'+tr('رابط إضافي','Additional link')+'<input dir="ltr" name="event_extra_url" type="text" inputmode="url" autocomplete="off" maxlength="4000" value="'+esc(value)+'" placeholder="https://..."></label>'+button('event-link-remove',tr('حذف الرابط','Remove link'))+'</div>';
}
function updateEventLinkLimit(){
 const add=$('[data-act="event-link-add"]');if(add)add.disabled=panel.querySelectorAll('[name="event_extra_url"]').length>=EVENT_EXTRA_LINK_MAX;
}
function normalizeEditorLinks(){
 const field=section==='clinic'?'map':section==='event'?'url':null;
 const input=field&&$('[name="'+field+'"]');if(!input)return true;
 const inputs=[input,...(section==='event'?panel.querySelectorAll('[name="event_extra_url"]'):[])],seen=new Set();
 for(const el of inputs)el.setCustomValidity('');
 for(const el of inputs){
  const link=safeEditorLink(el.value),duplicate=!!link&&seen.has(link);
  if(link===null||duplicate){
   el.setCustomValidity(duplicate?tr('هذا الرابط مضاف من قبل.','This link is already added.'):tr('أدخلي رابط https صحيح بدون مسافات.','Enter a valid HTTPS link without spaces.'));
   el.scrollIntoView({block:'center'});el.reportValidity();return false;
  }
  el.value=link;if(link)seen.add(link);
 }
 return true;
}
// Public clinic/event fields only. Same tab, account, environment and item. Never auto-save to server.
const recoveryKey=()=>record&&['clinic','event'].includes(section)?['paw-site-editor-recovery-v1',auth.client.supabaseUrl,auth.user.id,section,record.id||'new'].map(encodeURIComponent).join(':'):null;
function readRecovery(){
 const key=recoveryKey();if(!key)return null;
 try{
  const cached=JSON.parse(sessionStorage.getItem(key)||'null');
  if(!cached)return null;
  if(!Number.isInteger(cached.rev)||!cached.draft||typeof cached.draft!=='object'||!Number.isFinite(cached.at)||Date.now()-cached.at>86400000){sessionStorage.removeItem(key);return null;}
  return cached;
 }catch{return null;}
}
function rememberDraft(uncertain=false){
 const key=recoveryKey();if(!key||recoveryConflict||!$('form'))return null;
 dirty=true;
 const cached={rev:record.rev,at:Date.now(),uncertain:!!uncertain,draft:collect()};
 try{sessionStorage.setItem(key,JSON.stringify(cached));recoveryStored=true;}
 catch{recoveryStored=false;feedback(tr('تنبيه: تعذّر حفظ نسخة مؤقتة في المتصفح. لا تحدثي الصفحة قبل الحفظ أو نسخ التعديلات.','Temporary browser recovery is unavailable. Save or copy your edits before refreshing.'),'error');}
 return cached;
}
function clearRecovery(key=recoveryKey()){
 if(key){try{sessionStorage.removeItem(key)}catch{}}
 dirty=false;recoveryStored=false;recoveryConflict=null;
}
function showRecoveryConflict(cached){
 recoveryConflict=cached;conflicted=true;
 for(const op of ['save','publish','hide']){const el=$('[data-act="'+op+'"]');if(el)el.disabled=true;}
 feedback(tr('في تعديلات مؤقتة من نسخة مختلفة أو عملية لم تتأكد. راجعيها قبل أي حفظ جديد.','Recovered edits are from a different revision or an unconfirmed action. Review them before saving again.'),'error');
 const foot=$('form footer');if(foot&&!$('[data-act="review-recovery"]'))foot.insertAdjacentHTML('beforeend',button('review-recovery',tr('عرض تعديلاتي المؤقتة','Review recovered edits'))+button('discard-recovery',tr('تجاهل النسخة المؤقتة','Discard recovered edits')));
}
window.addEventListener('beforeunload',e=>{if(dirty&&!recoveryStored){e.preventDefault();e.returnValue='';}});

async function refresh(msg=''){
 const fresh=await rpc({op:'list'})
 if(!fresh||fresh.role!==auth.access?.role||!websiteRoles.has(fresh.role)||!Array.isArray(fresh.allowed))throw Error('role denied');
 state=fresh;summaryStale=false;
 if(!state||state.role!==auth.access?.role||!websiteRoles.has(state.role)||!Array.isArray(state.allowed))throw Error('role denied');
 tabs=[...state.allowed,'reports',...(['admin','operations','qa_tester'].includes(state.role)?['orders']:[]),...(state.allowed.length?['audit']:[])]
 if(section!=='overview'&&section!=='group'&&!tabs.includes(section)){section='overview';groupId=null}
 panel.innerHTML=style+tr('<header><strong>الموقع الإلكتروني · TEST</strong><a target="_blank" rel="noopener noreferrer" href="',"<header><strong>Website management · TEST</strong><a target=\"_blank\" rel=\"noopener noreferrer\" href=\"")+host+'/'+(english?'en':'ar')+tr('/">فتح الموقع</a>',"/\">Open website</a>")+button('reload',tr('تحديث',"Refresh"))+button('close',tr('رجوع للكونسيرج',"Back to Concierge"))+tr('</header><div class="web-site-link"><strong>رابط موقع PawApp التجريبي</strong><a href="',"</header><div class=\"web-site-link\"><strong>PawApp TEST website link</strong><a href=\"")+host+'/'+(english?'en':'ar')+'/" target="_blank" rel="noopener noreferrer" dir="ltr">'+host.replace('https://','')+tr('</a></div><nav aria-label="أقسام الموقع"></nav><div id="msg" role="status"></div><div data-action-feedback role="status" aria-live="polite" aria-atomic="true"></div><main></main>',"</a></div><nav aria-label=\"Website sections\"></nav><div id=\"msg\" role=\"status\"></div><div data-action-feedback role=\"status\" aria-live=\"polite\" aria-atomic=\"true\"></div><main></main>")
 list();$('#msg').textContent=msg
}
const title=id=>draftTitle(state.items.find(x=>x.id===id)?.draft)||id
function list(){
 detachFeedback();conflicted=false;record=null;dirty=false;recoveryStored=false;recoveryConflict=null
 $('#msg').textContent='';
 const menu=$('nav');menu.hidden=section==='overview';menu.style.display=section==='overview'?'none':'flex';
 menu.innerHTML=section==='overview'?'':button('overview',tr('كل الأقسام',"All sections"))+(section!=='group'&&groupId?button('group:'+groupId,tr('رجوع للقسم',"Back to section")):'');
 if(section==='overview'||section==='group'){
  $('main').innerHTML=websiteOverview(tabs,labels,section==='group'?groupId:null,button,esc,english);
  scrollEditor();return;
 }
 const rows=state.items.filter(x=>x.kind===section)
 let html='<h2>'+labels[section]+'</h2>'
 const cards=(a,fn)=>a?.length?a.map(x=>'<article class="row">'+fn(x)+'</article>').join(''):tr('<p>ما في بيانات حالياً</p>',"<p>No data yet</p>")
 if(section==='reports')html+=tr('<p>آخر 30 يوم · مشاهدات الصفحات حسب المصدر</p><h3>الطلبات</h3>',"<p>Last 30 days · Page views by source</p><h3>Requests</h3>")+cards(state.orders,x=>'<strong>'+esc(title(x.service))+' · '+esc(x.src)+'</strong>'+x.total)+tr('<h3>المشاهدات</h3>',"<h3>Views</h3>")+cards(state.views,x=>'<strong dir="ltr">'+esc(x.path)+' · '+esc(x.src)+'</strong>'+x.total)+(state.finance!=null?tr('<p>إجمالي قيمة طلبات التست لكل الفترات ',"<p>Total TEST request value for all periods ")+esc(state.finance)+tr(' د.ك</p>'," KWD</p>"):'')
 else if(section==='orders')html+=tr('<p>تنبيهات داخلية فقط · إرسال البريد متوقف لحين تحديد بريد التست</p>',"<p>Internal alerts only · Email delivery paused until TEST email is configured</p>")+cards(state.cases,x=>'<strong>#'+x.case_id+' · '+esc(title(x.service))+' · '+esc(x.src)+(x.consent?tr(' · وافق على النشر'," · Publishing consent granted"):'')+'</strong>'+button('case:'+x.case_id,tr('فتح الطلب',"Open request")))
 else if(section==='audit')html+=cards(state.audit,x=>'<strong>'+esc(title(x.id))+' · '+esc(x.action)+' · v'+x.rev+'</strong><small>'+new Date(x.at).toLocaleString(english?'en-KW':'ar-KW',{timeZone:'Asia/Kuwait'})+' '+esc(x.actor)+'</small>')
 else html+=tr('<p>احفظ المسودة ثم راجعها. النشر والإخفاء على موقع التست حسب الصلاحية.</p>',"<p>Save and review the draft first. Publish and hide on TEST according to your permissions.</p>")+(!rows.length||!['banner','home','pet','settings'].includes(section)?button('new',tr('+ إضافة',"+ Add"),'on'):'')+cards(rows,x=>'<strong>'+esc(draftTitle(x.draft))+'</strong><small>'+(x.active?tr('منشور',"Published"):x.published?tr('خارج فترة العرض',"Outside display period"):tr('مسودة أو مخفي',"Draft or hidden"))+(x.changed&&x.published?tr(' · تعديل بانتظار النشر'," · Unpublished changes"):'')+'</small>'+button('edit:'+x.id,tr('تعديل',"Edit")))
 $('main').innerHTML=html;scrollEditor()
}
function edit(x){
 detachFeedback();conflicted=false;record=x||{id:'',rev:0,draft:{}}
 dirty=false;recoveryStored=false;recoveryConflict=null;
 const cached=readRecovery(),restorable=cached&&cached.rev===record.rev&&!cached.uncertain;
 const d=restorable?cached.draft:record.draft;
 images={photo:d.photo||'',mobile:d.mobile||''};
 gallery=section==='event'&&Array.isArray(d.gallery)?[...new Set(d.gallery.filter(eventGalleryImage))].slice(0,EVENT_GALLERY_MAX):[]
 const fields=('nameAr nameEn '+(section==='settings'||section==='banner'?'':'storyAr storyEn ')+extra[section]+' rank start end').split(' ')
 function field(k){
 const val=esc(d[k]??''),n='name="'+k+'" ',label=names[k]+(section==='event'&&['date','storyAr','storyEn','venueAr','venueEn'].includes(k)?tr(' · مطلوب للنشر'," · Required to publish"):'')
 if(section==='event'&&k==='url')return '<section class="web-event-links" style="grid-column:1/-1"><h3>'+tr('روابط الفعالية','Event links')+'</h3><label>'+tr('الرابط الرئيسي','Main link')+'<input dir="ltr" name="url" type="text" inputmode="url" autocomplete="off" maxlength="4000" value="'+val+'" placeholder="https://..."></label><div data-event-extra-links>'+(Array.isArray(d.links)?d.links.slice(0,EVENT_EXTRA_LINK_MAX).map(v=>extraEventLinkRow(v)).join(''):'')+'</div>'+button('event-link-add',tr('+ إضافة رابط','+ Add link'),'on')+'<small style="display:block;margin-top:8px">'+tr('أضيفي روابط التسجيل والتغطية والمواقع الأخرى (حتى ٩ روابط إجمالاً). ثم احفظي المسودة وانشريها.','Add registration, highlights or website links (up to 9 total), then save and publish the draft.')+'</small></section>';
 if(section==='clinic'&&k==='map')return '<label>'+label+'<input dir="ltr" name="'+k+'" type="text" inputmode="url" autocomplete="off" value="'+val+'" placeholder="https://..."><small>'+tr('الصقي الرابط ثم احفظي المسودة وانشريها عند اكتمال البيانات.','Paste the link, save the draft and publish when the details are complete.')+'</small></label>';
 if(k==='phone'&&section==='clinic')return '<label>'+label+'<input dir="ltr" name="phone" type="tel" inputmode="numeric" value="'+val+'"><small>'+tr('٨ أرقام بدون رمز الدولة','8 digits without country code')+'</small></label>';
 if(k==='pets')return '<fieldset class="web-clinic-pets" aria-describedby="clinic-pets-hint"><legend>'+label+tr(' · مطلوب للنشر</legend><p id="clinic-pets-hint">اختاري نوعًا واحدًا على الأقل من الحيوانات التي تستقبلها العيادة.</p><div class="web-clinic-pet-options">'," · Required to publish</legend><p id=\"clinic-pets-hint\">Select at least one animal type accepted by the clinic.</p><div class=\"web-clinic-pet-options\">")+[['Cat',tr('قطط',"Cats")],['Dog',tr('كلاب',"Dogs")],['Bird',tr('طيور',"Birds")],['Other',tr('حيوانات أخرى',"Other animals")]].map(([p,t])=>'<label><input type="checkbox" name="pets" value="'+p+'" '+(Array.isArray(d.pets)&&d.pets.includes(p)?'checked':'')+'><span>'+t+'</span></label>').join('')+'</div></fieldset>'
 if(k==='form')return '<label>'+label+'<select name="form" '+(x?'disabled':'')+'>'+state.items.filter(y=>y.kind==='service'&&y.id===y.draft.form&&(y.id!=='dog-licensing'||x?.id===y.id)).map(y=>'<option value="'+esc(y.id)+'" '+(y.id===d.form?'selected':'')+'>'+esc(draftTitle(y.draft))+'</option>').join('')+'</select></label>'
 if(k==='gallery')return tr('<section class="web-event-gallery"><h3>ألبوم صور الفعالية</h3><p>حتى ٨ صور إضافية غير الغلاف. تقدرين تختارين أكثر من صورة مرة وحدة وتغيرين ترتيبها.</p><label>إضافة صور (حتى 5 MB للصورة قبل الضغط)<input type="file" data-gallery-upload accept="image/png,image/jpeg,image/webp" multiple></label><p class="web-gallery-count" data-gallery-count></p><p data-gallery-message role="status" aria-live="polite"></p><div class="web-gallery-grid" data-gallery-grid></div></section>',"<section class=\"web-event-gallery\"><h3>Event gallery</h3><p>Up to 8 additional images besides the cover. Select multiple images and reorder them.</p><label>Add images (up to 5 MB each before compression)<input type=\"file\" data-gallery-upload accept=\"image/png,image/jpeg,image/webp\" multiple></label><p class=\"web-gallery-count\" data-gallery-count></p><p data-gallery-message role=\"status\" aria-live=\"polite\"></p><div class=\"web-gallery-grid\" data-gallery-grid></div></section>");
 if(k==='icon')return tr('<fieldset class="web-event-icons"><legend>اختاري أيقونة الفعالية</legend><div class="web-icon-choices">',"<fieldset class=\"web-event-icons\"><legend>Choose event icon</legend><div class=\"web-icon-choices\">")+[['',tr('تلقائي',"Automatic"),''],...Object.entries(eventIcons).map(([id,x])=>[id,iconTitle(id),x.svg])].map(([id,title,icon])=>'<label class="web-icon-choice"><input type="radio" name="icon" value="'+esc(id)+'" '+((d.icon||'')===id?'checked':'')+'>'+icon+'<span>'+esc(title)+'</span></label>').join('')+'</div></fieldset>';
 if(['photo','mobile'].includes(k))return '<div class="web-cover"><label>'+(section==='event'&&k==='photo'?tr('صورة غلاف الفعالية','Event cover image'):label)+' · 5 MB<input type="file" data-image="'+k+'" accept="image/png,image/jpeg,image/webp"></label><small class="web-image-hint">JPG / PNG / WebP · '+tr('تُضغط الصورة مع الحفاظ على نسب أبعادها.','Images are compressed with their aspect ratios preserved.')+'</small>'+(section==='banner'?'<small class="web-image-hint" data-banner-guidance="'+k+'">'+(k==='photo'?tr('مقاس مقترح 1800 × 360 بكسل (5:1). تظهر الصورة كاملة دون قص.','Recommended 1800 × 360 px (5:1). Image displayed without cropping.'):tr('مقاس مقترح 760 × 420 بكسل. صورة منفصلة للموبايل دون قص.','Recommended 760 × 420 px. Separate mobile image without cropping.'))+'</small>':'')+'<img alt="'+tr('معاينة الصورة','Image preview')+'" id="'+k+'" '+(val?'src="'+val+'"':'')+'>'+button('remove:'+k,tr('إزالة الصورة','Remove image'))+'</div>'
 if(['featured','emergency','book','past','paused'].includes(k))return '<label><input type="checkbox" '+n+(d[k]?'checked':'')+'>'+label+'</label>'
 const type=['start','end'].includes(k)?'datetime-local':k==='date'?'date':k==='rank'?'number':['map','url','instagram','google','apple','tiktok'].includes(k)?'url':'text'
 return '<label>'+label+(k.startsWith('story')?'<textarea dir="auto" '+n+'>'+val+'</textarea>':'<input dir="auto" '+n+'type="'+type+'" value="'+(type==='datetime-local'?val.slice(0,16):val)+'" '+(k.startsWith('name')?'required':'')+'>')+'</label>'
 }
 const basics={clinic:'nameAr nameEn areaAr areaEn phone map pets photo book',service:'nameAr nameEn storyAr storyEn form price photo paused',banner:'nameAr nameEn photo mobile url',home:'nameAr nameEn storyAr storyEn photo',event:'nameAr nameEn storyAr storyEn date venueAr venueEn url photo gallery icon',guide:'nameAr nameEn storyAr storyEn photo',pet:'nameAr nameEn storyAr storyEn price photo',lost:'nameAr nameEn storyAr storyEn case photo',partner:'nameAr nameEn storyAr storyEn photo url',settings:'nameAr nameEn phone whatsapp instagram tiktok apple google'}[section]?.split(' ')||['nameAr','nameEn'];
 const basicFields=fields.filter(k=>basics.includes(k)),moreFields=fields.filter(k=>!basics.includes(k));
 $('main').innerHTML='<div class="row">'+button('back',tr('رجوع للقائمة',"Back to list"))+'<h2>'+labels[section]+'</h2></div><form><div class="grid">'+basicFields.map(field).join('')+'</div>'+(moreFields.length?tr('<details class="web-advanced"><summary>خيارات إضافية (اختياري)</summary><div class="grid">',"<details class=\"web-advanced\"><summary>Additional options (optional)</summary><div class=\"grid\">")+moreFields.map(field).join('')+'</div></details>':'')+'<aside hidden></aside><footer class="row">'+button('preview',tr('معاينة المحتوى',"Preview content"))+button('save',tr('حفظ مسودة',"Save draft"),'on')+(websiteRoles.has(state.role)&&state.allowed.includes(section)&&record.id?button('publish',tr('نشر المحفوظ بالتست',"Publish saved draft on TEST"),'gold')+(record.published?button('hide',tr('إخفاء',"Hide")):''):'')+'</footer></form>'
 const notice=$('[data-action-feedback]');if(notice)$('form footer').prepend(notice);
 if(section==='event'){renderGallery();updateEventLinkLimit();}
 $('form').onsubmit=e=>e.preventDefault()
 $('form').oninput=e=>{if($('[data-act=publish]'))$('[data-act=publish]').disabled=true;const field=e?.target?.name;if(field){const err=panel.querySelector('[data-field-error="'+field+'"]');if(err){err.remove();e.target.removeAttribute('aria-invalid');e.target.removeAttribute('aria-describedby')}if(field==='phone')clinicPhoneIssue();if(['map','url','event_extra_url'].includes(field))e.target.setCustomValidity('');}rememberDraft();}
 if(restorable){dirty=true;recoveryStored=true;if($('[data-act=publish]'))$('[data-act=publish]').disabled=true;feedback(tr('استرجعنا تعديلاتج المؤقتة من نفس التبويب. احفظي المسودة لتثبيتها بالسيرفر.','Recovered your unsaved edits from this tab. Save the draft to commit them to the server.'),'info');}
 else if(cached)showRecoveryConflict(cached);
 scrollEditor()
}
function renderGallery(){
 const grid=$('[data-gallery-grid]'),count=$('[data-gallery-count]'),upload=$('[data-gallery-upload]');if(!grid||!count||!upload)return;
 count.textContent=gallery.length+' / '+EVENT_GALLERY_MAX+tr(' صور إضافية'," additional images");upload.disabled=gallery.length>=EVENT_GALLERY_MAX;
 grid.innerHTML=gallery.map((photo,i)=>'<div class="web-gallery-item"><img src="'+esc(photo)+tr('" alt="صورة ',"\" alt=\"Image ")+(i+1)+tr('"><small>صورة ',"\"><small>Image ")+(i+1)+'</small><div class="row">'+(i>0?button('gallery-up:'+i,tr('سابق',"Previous")):'')+(i<gallery.length-1?button('gallery-down:'+i,tr('التالي',"Next")):'')+button('gallery-remove:'+i,tr('إزالة',"Remove"))+'</div></div>').join('');
}
async function compressEventGallery(file){
 if(file.size>5000000||!['image/jpeg','image/webp','image/png'].includes(file.type))throw Error(tr('اختاري JPG أو PNG أو WebP بحجم 5 MB أو أقل',"Choose JPG, PNG or WebP up to 5 MB"));
 let bitmap,objectUrl;
 try{
  if(typeof createImageBitmap==='function'){try{bitmap=await createImageBitmap(file)}catch{}}
  if(!bitmap){objectUrl=URL.createObjectURL(file);bitmap=await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=objectUrl});}
  const w=bitmap.naturalWidth||bitmap.width,h=bitmap.naturalHeight||bitmap.height;if(!w||!h||w*h>35000000)throw Error(tr('أبعاد الصورة كبيرة جداً',"Image dimensions are too large"));
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)throw Error(tr('تعذّر تجهيز الصورة',"Could not prepare image"));
  for(const edge of [1400,1150,900,700,520,360,240]){
   const scale=Math.min(1,edge/Math.max(w,h));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   for(const q of [.82,.72,.60,.48]){const jpg=canvas.toDataURL('image/jpeg',q);if(eventGalleryImage(jpg))return jpg;}
  }
  throw Error(tr('تعذّر ضغط الصورة. اختاري صورة أصغر.',"Could not compress image. Choose a smaller image."));
 }finally{bitmap?.close?.();if(objectUrl)URL.revokeObjectURL(objectUrl)}
}
function eventPublicationIssues(d){
 const missing=[],date=d?.date;
 const validDate=typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&!date.startsWith('0000-')&&Number.isFinite(Date.parse(date+'T00:00:00Z'))&&new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date;
 if(!validDate)missing.push('date');
 for(const field of ['storyAr','storyEn','venueAr','venueEn'])if(typeof d?.[field]!=='string'||!d[field].trim())missing.push(field);
 return missing;
}
function showEventPublicationIssues(fields){
 const english=document.documentElement.lang.toLowerCase().startsWith('en');
 for(const el of panel.querySelectorAll('[data-field-error]'))el.remove();
 for(const field of fields){
  const input=panel.querySelector('[name="'+field+'"]');if(!input)continue;
  const msg=document.createElement('small');msg.dataset.fieldError=field;msg.id='web-event-error-'+field;msg.setAttribute('role','alert');msg.style.cssText='display:block;color:#a52a2a;font-weight:600;margin-top:5px';
  msg.textContent=field==='date'?(english?'Enter a valid event date before publishing.':'أدخلي تاريخ فعالية صحيح قبل النشر.'):(english?'Complete this field before publishing.':'استكملي هذا الحقل قبل النشر.');
  input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby',msg.id);input.after(msg);
 }
 $('#msg').textContent=english?'Complete the date, details and venue in both languages, then save the draft before publishing.':'استكملي التاريخ والتفاصيل والمكان باللغتين، ثم احفظي المسودة قبل النشر.';
 if(fields.length)panel.querySelector('[name="'+fields[0]+'"]')?.scrollIntoView({block:'center',behavior:'instant'});
}
function clinicPublicationIssues(d){
 const missing=[];
 if(!String(d?.areaAr||'').trim())missing.push(tr('المنطقة بالعربي',"Arabic area"));
 if(!String(d?.areaEn||'').trim())missing.push(tr('المنطقة بالإنجليزي',"English area"));
 if(!/^[0-9]{8}$/.test(String(d?.phone||'')))missing.push(tr('رقم هاتف كويتي من ٨ أرقام',"8-digit Kuwait phone number"));
 if(!Array.isArray(d?.pets)||!d.pets.some(p=>['Cat','Dog','Bird','Other'].includes(p)))missing.push(tr('أنواع الحيوانات',"Animal types"));
 return missing;
}
function collect(){
 const f=new FormData($('form')),d=Object.fromEntries(f)
 if(section==='clinic')d.pets=f.getAll('pets')
 if(section==='event'){d.gallery=gallery.slice();d.links=f.getAll('event_extra_url').map(x=>String(x).trim()).filter(Boolean);delete d.event_extra_url;if(!Object.hasOwn(eventIcons,d.icon||''))delete d.icon;}
 if(section==='service'&&record.id)d.form=record.draft.form
 for(const k of ['photo','mobile'])if(images[k])d[k]=images[k]
 for(const k of ['start','end'])if(d[k])d[k]+='+03:00'
 for(const el of panel.querySelectorAll('input[type=checkbox]:not([name=pets])'))d[el.name]=el.checked
 if(!d.rank)delete d.rank
 return d
}
panel.addEventListener("change",async e=>{
 if(e.target.hasAttribute('data-gallery-upload')){
  const input=e.target,files=Array.from(input.files||[]);if(busy){input.value='';return}if(!files.length)return;
  busy=true;galleryMessage(tr('جاري تجهيز الصور…','Preparing images…'));try{
  const next=[];for(const file of files)next.push(await compressEventGallery(file));
  const unique=[...new Set(next)].filter(p=>!gallery.includes(p));
  if(unique.length>EVENT_GALLERY_MAX-gallery.length){galleryMessage(tr('الحد ٨ صور إضافية غير الغلاف. لم تتم إضافة الصور.','Maximum 8 additional images besides the cover. No images were added.'));return;}
  gallery=[...gallery,...unique];renderGallery();if(unique.length)$('form').oninput();
  galleryMessage(files.length>unique.length?tr('تم تجاهل الصور المكررة. احفظي المسودة لتثبيت التعديلات.','duplicate images skipped. Save the draft to keep changes.'):tr('تم تجهيز الصور. احفظي المسودة قبل النشر.','Images ready. Save the draft before publishing.'));
  }catch(err){galleryMessage(err.message||tr('تعذّر تجهيز الصور. لم تتغير الصور المحفوظة.','Could not prepare images. Saved images are unchanged.'));}finally{input.value='';busy=false;}return;
 }
 const k=e.target.dataset.image;if(!k)return
 const file=e.target.files[0];if(!file||busy)return
 busy=true
 try{
 if(file.size>5000000||!['image/jpeg','image/webp','image/png'].includes(file.type))throw Error()
 let bitmap,objectUrl;
 try{
  if(typeof createImageBitmap==='function'){try{bitmap=await createImageBitmap(file)}catch{}}
  if(!bitmap){
   objectUrl=URL.createObjectURL(file);
   bitmap=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=objectUrl});
  }
  const width=bitmap.naturalWidth||bitmap.width,height=bitmap.naturalHeight||bitmap.height;
  if(!width||!height)throw Error('Invalid image');
  const canvas=document.createElement('canvas'),scale=Math.min(1,1800/Math.max(width,height));
  canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image conversion unavailable');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  var jpg=canvas.toDataURL('image/jpeg',.82);
  if(jpg.length>690000)jpg=canvas.toDataURL('image/jpeg',.55);
 }finally{bitmap?.close?.();if(objectUrl)URL.revokeObjectURL(objectUrl)}
  if(jpg.length>690000)throw Error()
 images[k]=jpg;$('#'+k).src=jpg;$('#msg').textContent='';$('form').oninput()
 }catch{e.target.value='';$('#msg').textContent=tr('تعذّر تجهيز الصورة. اختاري صورة أصغر.',"Could not prepare image. Choose a smaller image.")}finally{busy=false}
})
panel.addEventListener("click",async e=>{
 const action=e.target.closest('[data-act]')?.dataset.act;if(!action||busy)return
 const [op,id]=action.split(':')
 busy=true
 try{
 if(op==='review-recovery'){
  if(!recoveryConflict)return;
  const box=$('aside');box.hidden=false;box.textContent=Object.entries(recoveryConflict.draft).filter(([k])=>!['photo','mobile','gallery','icon'].includes(k)).map(([k,v])=>(names[k]||k)+' • '+String(v??'')).join('\n');
  for(const src of [recoveryConflict.draft.photo,...(Array.isArray(recoveryConflict.draft.gallery)?recoveryConflict.draft.gallery:[])])if(typeof src==='string'&&src.length<=690000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(src)){const img=document.createElement('img');img.src=src;box.append(img)}
  box.scrollIntoView({block:'center'});return;
 }
 if(op==='discard-recovery'){
  if(!recoveryConflict||!confirm(tr('تجاهل التعديلات المؤقتة؟ تأكدي من القائمة أولاً.','Discard the recovered edits? Check the latest list first.')))return;
  const latest=record.id?state.items.find(x=>x.id===record.id&&x.kind===section):null;
  clearRecovery();edit(latest);return;
 }
 if(dirty&&!recoveryStored&&['close','reload','back','new','edit','overview','group'].includes(op)&&!confirm(tr('تعذّر حفظ النسخة المؤقتة. هل تريدين المغادرة بدون حفظ؟','Temporary recovery is unavailable. Leave without saving?')))return;
 if(op==='review-latest'){
  if(!conflicted||!record)return;
  if(!confirm(tr('فتح النسخة الأحدث يلغي التعديلات غير المحفوظة في النموذج. انسخيها أولاً. هل تريدين المتابعة؟','Opening the latest version discards unsaved form changes. Copy them first. Continue?')))return;
  const oldId=record.id||(['home','banner','pet','settings'].includes(section)?section:'');
  try{await refresh();const latest=state.items.find(x=>x.id===oldId&&x.kind===section);if(latest)edit(latest);feedback(tr('تم تحميل النسخة الأحدث.','Latest version loaded.'),'info');}
  catch{conflictNotice();}return;
 }
 if(conflicted){
  if(['save','publish','hide'].includes(op)){conflictNotice();return;}
  if(!['preview','remove','gallery-remove','gallery-up','gallery-down'].includes(op)&&!confirm(tr('عندج تعديلات غير محفوظة. انسخيها قبل مغادرة النموذج. هل تريدين المتابعة؟','You have unsaved edits. Copy them before leaving this form. Continue?')))return;
 }
 $('#msg').textContent='';feedback('');
 if(op==='close')navPage.close()
 else if(op==='reload')await refresh()
 else if(op==='back')list()
 else if(op==='new')edit()
 else if(op==='edit')edit(state.items.find(x=>x.id===id))
 else if(op==='case'){await window.loadData();navPage.close();window.openCaseDetails(+id)}
 else if(op==='remove'){images[id]='';$('#'+id).removeAttribute('src');$('form').oninput()}
 else if(op==='event-link-add'&&section==='event'){
  if(conflicted||panel.querySelectorAll('[name="event_extra_url"]').length>=EVENT_EXTRA_LINK_MAX)return;
  $('[data-event-extra-links]').insertAdjacentHTML('beforeend',extraEventLinkRow());
  updateEventLinkLimit();$('form').oninput();$('[data-event-extra-links]').lastElementChild.querySelector('input').focus();
 }
 else if(op==='event-link-remove'&&section==='event'){
  if(conflicted)return;
  e.target.closest('.web-event-link-row')?.remove();updateEventLinkLimit();$('form').oninput();
 }
 else if(['gallery-remove','gallery-up','gallery-down'].includes(op)&&section==='event'){
  const i=Number(id);if(!Number.isInteger(i)||i<0||i>=gallery.length)return;
  if(op==='gallery-remove')gallery.splice(i,1);else{const j=i+(op==='gallery-up'?-1:1);if(j>=0&&j<gallery.length)[gallery[i],gallery[j]]=[gallery[j],gallery[i]];}
  renderGallery();$('form').oninput();
 }
 else if(op==='preview'){
 const d=collect(),box=$('aside');box.hidden=false;box.textContent=Object.entries(d).filter(([k,v])=>v&&!['photo','mobile','gallery','icon','links'].includes(k)).map(([k,v])=>names[k]+' • '+v).join('\n')
 for(const img of Object.values(images))if(img){const a=document.createElement('img');a.src=img;box.append(a)}
 if(section==='event'){
  const links=[d.url,...d.links].map(safeEditorLink);
  for(const [index,link] of [...new Set(links.filter(Boolean))].entries()){
   const a=document.createElement('a');a.href=link;a.target='_blank';a.rel='noopener noreferrer';a.textContent=tr('فتح رابط الفعالية ','Open event link ')+(index+1);box.append(document.createElement('p'),a);
  }
  if(links.includes(null)){const p=document.createElement('p');p.textContent=tr('أحد روابط الفعالية غير صالح.','An event link is invalid.');box.append(p);}
  if(d.icon&&Object.hasOwn(eventIcons,d.icon)){const label=document.createElement('p');label.textContent=tr('أيقونة الفعالية: ',"Event icon: ")+iconTitle(d.icon);box.append(label)}
  if(gallery.length){const grid=document.createElement('div');grid.className='web-event-preview-photos';for(const [i,src] of gallery.entries()){const im=document.createElement('img');im.src=src;im.alt=tr('صورة ',"Image ")+(i+1);grid.append(im)}box.append(grid)}
 }
 box.scrollIntoView({block:'center'})
 }
 else if(['save','publish','hide'].includes(op)){
 if(op==='save'){
  if(!normalizeEditorLinks()||clinicPhoneIssue(false,true)||!$('form').reportValidity())return;
  rememberDraft();
 }
 if(op==='publish'&&dirty){feedback(tr('احفظي التعديلات أولاً ثم انشري النسخة المحفوظة.','Save your edits first, then publish the saved version.'),'error');return;}
 if(op==='publish'&&section==='event'){
  const missing=eventPublicationIssues(record.draft);if(missing.length){showEventPublicationIssues(missing);return;}
 }
 if(op==='publish'&&section==='clinic'){
  const missing=clinicPublicationIssues(record.draft);
  if(missing.length){clinicPhoneIssue(true,true);$('#msg').textContent=tr('لا يمكن نشر العيادة قبل استكمال: ',"Complete these clinic fields before publishing: ")+missing.join(tr('، ',", "))+tr('. احفظي المسودة ثم انشريها.',". Save the draft, then publish.");return;}
 }
 if(op!=='save'&&!confirm(op==='publish'?tr('نشر النسخة المحفوظة على التست؟',"Publish the saved version on TEST?"):tr('إخفاء من موقع التست؟',"Hide from TEST website?")))return
 const pending={save:tr('جاري الحفظ…','Saving…'),publish:tr('جاري النشر…','Publishing…'),hide:tr('جاري الإخفاء…','Hiding…')}[op];
 const done={save:tr('تم حفظ المسودة','Saved draft'),publish:tr('تم النشر بالتست حسب فترة العرض','Published on TEST according to display dates'),hide:tr('تم الإخفاء','Hidden')}[op];
 const submitted=op==='save'?collect():{},savedRecoveryKey=recoveryKey();
 const controls=Array.from($('form').querySelectorAll('input,textarea,select')).filter(x=>!x.disabled);
 controls.forEach(x=>x.disabled=true);
 feedback(pending,'info');
 let saved;
 try{saved=await rpc({op,k:section,i:record.id,v:record.rev,d:submitted});}
 finally{controls.forEach(x=>x.disabled=false);}
 if(op==='save'){
  applySavedDraft(saved,submitted);
  clearRecovery(savedRecoveryKey);
  feedback(done+(section==='clinic'||section==='event'?tr(' · اضغطي نشر المحفوظ لتظهر التعديلات بالموقع.',' · Publish the saved draft to show the changes on the website.') :''),'success');
 }else{
  // The server committed the action; retain the new revision even if a subsequent list read fails.
  if(!saved||saved.id!==record.id||!Number.isInteger(saved.rev)||saved.rev<=record.rev)throw Error('unconfirmed_revision');
  record.rev=saved.rev;record.published=op==='publish';record.active=false;record.changed=op==='hide';summaryStale=true;
  try{await refresh();feedback(done,'success');}
  catch{feedback(done+' · '+tr('حدّثي القائمة لعرض التغيير.','Refresh the list to view the change.'),'success');}
 }
 }
 else if(op==='overview'){section='overview';groupId=null;list()}
 else if(op==='group'&&websiteGroups.some(g=>g.id===id&&g.tabs.some(t=>tabs.includes(t)))){groupId=id;section='group';list()}
 else if(labels[op]&&tabs.includes(op)){section=op;groupId=websiteGroups.find(g=>g.tabs.includes(op))?.id||null;if(summaryStale&&['audit','reports','orders'].includes(op))await refresh();else list()}
  }catch(err){
 if(op==='save'&&record&&!record.id&&['clinic','event'].includes(section)&&(err.message==='unconfirmed_revision'||err.status===0||err.status>=500||/fetch|network/i.test(err.message))){
  // Creation may have committed even if the response was lost. Never create again blindly.
  const cached=rememberDraft(true);if(cached){showRecoveryConflict(cached);return;}
 }
 if(['save','publish','hide'].includes(op)&&['stale','unconfirmed_revision'].includes(err.message)){conflictNotice();return;}
 if(section==='event'&&err.message==='event_required'){feedback(tr('لم يتم النشر. استكملي الحقول المطلوبة.','Not published. Complete the required fields.'),'error');showEventPublicationIssues(eventPublicationIssues(record.draft));return;}
 if(['save','publish','hide'].includes(op)){
  const messages={names:tr('أدخلي الاسم بالعربي والإنجليزي.','Enter both Arabic and English titles.'),phone:tr('رقم الهاتف لازم يكون ٨ أرقام.','Enter an 8-digit phone number.'),dates:tr('نهاية العرض لازم تكون بعد بدايته.','End time must be after start time.'),banner:tr('ارفعي صورة الديسكتوب وصورة الموبايل قبل النشر.','Upload desktop and mobile images before publishing.'),clinic:tr('استكملي المنطقة بالعربي والإنجليزي والهاتف وأنواع الحيوانات.','Complete both area names, phone and animal types.'),consent:tr('يلزم موافقة صاحب الطلب على النشر.','Publishing consent is required.'),'role denied':tr('ما عندج صلاحية لتنفيذ هالعملية.','You do not have permission for this action.'),'verification required':tr('يلزم إعادة التحقق من تسجيل الدخول. تعديلاتج المؤقتة محفوظة في نفس التبويب إذا كانت الاستعادة متاحة.','Sign-in verification is required again. Your temporary edits stay in this tab when recovery is available.'),https:tr('رابط الموقع أو الخريطة غير صحيح. استخدمي رابط HTTPS.','The website or map link is invalid. Use HTTPS.'),image:tr('صيغة الصورة أو حجمها غير مناسب.','The image format or size is invalid.'),'invalid event gallery or icon':tr('راجعي صور وأيقونة الفعالية.','Check the event images and icon.'),field:tr('أحد الحقول غير مدعوم.','A field is not supported.'),text:tr('أحد النصوص أطول من الحد المسموح.','A text field exceeds its allowed length.'),rank:tr('ترتيب العرض يجب أن يكون رقماً صحيحاً من 0 إلى 9999.','Display order must be a whole number from 0 to 9999.')};
  feedback((op==='save'?tr('لم يتم الحفظ. ','Not saved. '):op==='publish'?tr('لم يتم النشر. ','Not published. '):tr('لم يتم الإخفاء. ','Not hidden. '))+(messages[err.message]||(['PGRST301','PGRST303'].includes(err.code)?messages['verification required']:err.status===0||/fetch|network/i.test(err.message)?tr('تعذّر الاتصال بالسيرفر. لم يتم تأكيد الحفظ.','Could not connect to the server. Saving was not confirmed.'):tr('تعذّر تأكيد العملية. راجعي الاتصال والنسخة الأحدث قبل المحاولة.','Could not confirm the action. Check the connection and latest version before retrying.'))),'error');
 }else $('#msg').textContent=tr('تعذّر التنفيذ. حدّثي القائمة وحاولي مرة ثانية.','Action failed. Refresh the list and try again.');
 }finally{busy=false}
})
async function loadEditor(){setDirection();labels=english?labelsEn:labelsAr;names=english?namesEn:namesAr;section='overview';groupId=null;panel.innerHTML=style+tr('<main>جاري التحميل…</main>',"<main>Loading…</main>");try{await refresh()}catch{panel.innerHTML=style+tr('<main>تعذّر فتح الإدارة. تحققي من صلاحيات التست وتسجيل الدخول.</main>',"<main>Could not open management. Check TEST permissions and sign-in.</main>");const b=document.createElement('button');b.textContent=tr('رجوع للكونسيرج',"Back to Concierge");b.onclick=()=>navPage.close();$('main').append(b)}}
if(location.hash==='#website')launch.click()
}
const timer=setInterval(()=>{if(window.PAWAPP_AUTH?.user&&(window.PAWAPP_AUTH.access?.role!=='qa_tester'||window.__pawQaReady)){clearInterval(timer);mount()}},500)
})()
