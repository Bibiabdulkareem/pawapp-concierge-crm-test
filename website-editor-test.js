;(()=>{
const host='https://pawapp-website-qa.onrender.com'
if(location.pathname.split('/').includes('live'))return
function setupWebsitePage(auth,dialog,launch,shell,load){
 const main=document.querySelector('main.main'),nav=document.querySelector('nav.bottom');
 const normal=dialog.tagName==='SECTION'&&main&&nav;
 let oldPage,oldNav;const userId=auth.user.id;
 const english=()=>document.documentElement.lang==='en';
 const tr=(ar,en)=>english()?en:ar;
 launch.type='button';launch.setAttribute('aria-label',tr('الموقع الإلكتروني','Website'));
 if(normal){
  dialog.className='page';dialog.id='website';dialog.setAttribute('aria-label',tr('إدارة الموقع الإلكتروني','Website management'));
  dialog.style.cssText='width:100%;min-width:0;max-width:none;min-height:65vh;';
  launch.className='nav';launch.dataset.p='website';launch.innerHTML='<b aria-hidden="true">◎</b><span>'+tr('الموقع','Website')+'</span>';
  const admin=nav.querySelector('[data-p="admin"]');if(admin)admin.after(launch);else nav.append(launch);
  main.append(dialog);dialog.append(shell);
  shell.style.cssText='width:100%;min-width:0;max-width:none;min-height:65vh;';
  const open=()=>{if(window.PAWAPP_AUTH?.user?.id!==userId)return;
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
 const open=()=>{if(window.PAWAPP_AUTH?.user?.id===userId){dialog.showModal();load()}};
 launch.onclick=open;return {close:()=>dialog.close(),open,normal:false};
}
const websiteGroups=[
 {id:'content',ar:'محتوى الموقع',en:'Website content',desc:'الرئيسية، الصور، الإعلانات والمقالات',descEn:'Home, images, banners and articles',icon:'▧',tabs:['home','banner','guide','partner','pet','lost']},
 {id:'catalog',ar:'العيادات والخدمات',en:'Clinics & services',desc:'إضافة وتعديل العيادات والخدمات المعروضة',descEn:'Manage listed clinics and services',icon:'✚',tabs:['clinic','service']},
 {id:'events',ar:'الفعاليات',en:'Events',desc:'الفعاليات السابقة والقادمة، التفاصيل وصورة الغلاف',descEn:'Past and upcoming events, details and cover photo',icon:'▣',tabs:['event']},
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
if(!auth?.user?.id||auth.client?.supabaseUrl!=='https://fccvnotgsmxirhztveai.supabase.co'||document.getElementById('paw-web-editor')||document.getElementById('website'))return
const standard=auth.access?.role!=='marketing_manager'&&!!document.querySelector('main.main')&&!!document.querySelector('nav.bottom');
const dialog=document.createElement(standard?'section':'dialog'),launch=document.createElement('button'),shell=document.createElement('div');
dialog.dir='rtl';
const panel=shell.attachShadow({mode:'open'});
const navPage=setupWebsitePage(auth,dialog,launch,shell,loadEditor);
const scrollEditor=()=>{dialog.scrollTop=0;if(navPage.normal){document.querySelector('main.main').scrollTop=0;window.scrollTo(0,0)}};
const labels={home:'الرئيسية',clinic:'العيادات',service:'الخدمات',banner:'الإعلانات',event:'الفعاليات',guide:'المقالات',pet:'هوية الأليف',lost:'المفقودات',partner:'الشركاء',settings:'التواصل والروابط',reports:'الإحصائيات',orders:'طلبات الموقع',audit:'سجل التعديلات'}
const names={nameAr:'العنوان بالعربي',nameEn:'العنوان بالإنجليزي',storyAr:'التفاصيل بالعربي',storyEn:'التفاصيل بالإنجليزي',phone:'التليفون الكويتي',whatsapp:'رقم الواتساب الكويتي',map:'رابط الخريطة',url:'رابط الوجهة',areaAr:'المنطقة بالعربي',areaEn:'المنطقة بالإنجليزي',addressAr:'العنوان التفصيلي بالعربي',addressEn:'العنوان التفصيلي بالإنجليزي',hoursAr:'الدوام بالعربي',hoursEn:'الدوام بالإنجليزي',emergency:'طوارئ 24 ساعة',featured:'عرض بالرئيسية',book:'استقبال طلبات الكونسيرج',venueAr:'المكان بالعربي',venueEn:'المكان بالإنجليزي',date:'تاريخ الفعالية',past:'فعالية سابقة',form:'نموذج استقبال الطلب',paused:'إيقاف استقبال الطلبات',photo:'الصورة',mobile:'صورة الموبايل',price:'السعر بالدينار (اختياري)',rank:'ترتيب العرض',start:'بداية العرض بتوقيت الكويت',end:'نهاية العرض بتوقيت الكويت',case:'رقم الطلب الموافق على النشر',pets:'أنواع الحيوانات',apple:'App Store',google:'Google Play',instagram:'Instagram',tiktok:'TikTok'}
const extra={home:'photo',clinic:'areaAr areaEn addressAr addressEn hoursAr hoursEn phone map pets emergency featured book photo',service:'form price photo paused',banner:'photo mobile url',event:'date venueAr venueEn past photo url',guide:'photo url',pet:'photo price url',lost:'case photo',partner:'photo url',settings:'phone whatsapp instagram tiktok apple google'}
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const $=s=>panel.querySelector(s)
let state,section='overview',groupId=null,tabs=[],record,images={},busy=false
const style=`<style>:host{display:block;border:0;border-radius:24px;padding:0;width:min(1040px,96vw);max-width:96vw;height:90dvh;max-height:94dvh;color:#103663;background:#f3f8fe;font:15px/1.6 system-ui}:host::backdrop{background:#00193299}*{box-sizing:border-box}header,nav,.row{display:flex;align-items:center;gap:9px;flex-wrap:wrap}header{background:#003f88;color:white;padding:16px;position:sticky;top:0;z-index:3}header strong{flex:1;font-size:19px}nav{padding:14px;background:white}button,a{border:0;cursor:pointer;font:bold 14px system-ui;text-decoration:none;color:#044483;background:#e6f1fd;padding:11px 14px;border-radius:22px}button.on{background:#06448c;color:white}button.gold{background:#ffe323}button:disabled{opacity:.55}main{padding:16px}article,form,aside{background:white;border:1px solid #d9e6f6;border-radius:17px;margin:10px 0;padding:16px;overflow-wrap:anywhere}article strong{flex:1}small{color:#45617f}h2,h3,p{margin:4px 0 12px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:12px}label{display:block;font-weight:600}input,textarea,select{border:1px solid #c5d7e7;border-radius:12px;padding:10px;width:100%;font:16px system-ui;color:#13395c}input[type=checkbox]{width:20px;height:20px;vertical-align:middle}textarea{min-height:110px}img{max-width:100%;max-height:190px;object-fit:contain}footer{position:sticky;bottom:0;padding:12px;background:#fff;border-top:1px solid #daeaf9}#msg{color:#7f3100;background:#fff5ca;padding:8px;position:sticky;top:72px;z-index:2}#msg:empty{display:none}aside{white-space:pre-wrap}main b{color:#00654d}:host{width:100%;max-width:none;height:auto;max-height:none;min-height:65vh;border-radius:16px;overflow:visible}header{border-radius:15px 15px 0 0}header strong{font-size:17px}header a,header button{font-size:12px;padding:9px 12px}.web-site-link{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:12px 16px;background:#e6f1fd;border-bottom:1px solid #d9e6f6;min-width:0}.web-site-link strong{font-size:14px}.web-site-link a{padding:0;border-radius:0;background:none;overflow-wrap:anywhere;min-width:0;max-width:100%;font-size:13px;text-decoration:underline}.grid>*,label,input,textarea,select{min-width:0;max-width:100%}.web-cover{grid-column:1/-1;min-width:0}.web-cover img{display:block;width:auto;max-width:100%;height:auto;max-height:280px;object-fit:contain;border-radius:12px;margin:10px 0}.web-cover img:not([src]){display:none}.web-image-hint{display:block;margin-top:6px;line-height:1.5}.web-intro{margin:3px 0 20px}.web-intro h2{font-size:24px;margin:0 0 8px}.web-intro p{color:#45617f}.web-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:12px}.web-card{display:flex;flex-direction:column;align-items:flex-start;gap:7px;text-align:start;background:#fff;border:1px solid #d9e6f6;min-width:0;border-radius:16px;padding:18px;color:#103663;min-height:128px}.web-card:hover,.web-card:focus-visible{border-color:#06448c;outline:2px solid #bfd8f4;outline-offset:1px}.web-card strong{font-size:17px}.web-card small{font-weight:400;line-height:1.6}.web-icon{display:grid;place-items:center;width:34px;height:34px;background:#e6f1fd;color:#06448c;border-radius:10px;font-size:20px}.web-advanced{border-top:1px solid #d9e6f6;margin-top:18px;padding-top:12px}.web-advanced summary{cursor:pointer;font-weight:bold;padding:8px 0}.web-advanced[open] .grid{margin-top:10px}@media(max-width:500px){main{padding:12px}.web-grid{grid-template-columns:1fr;gap:8px}.web-card{min-height:0;padding:12px 14px;display:grid;grid-template-columns:36px minmax(0,1fr);column-gap:10px;row-gap:2px}.web-icon{grid-row:span 2}.web-card small{grid-column:2}header{padding:10px;position:relative}#msg{top:0}.web-intro h2{font-size:21px}footer{position:static}article,form,aside{padding:12px}}</style>`
const button=(a,t,c='')=>'<button type="button" class="'+c+'" data-act="'+esc(a)+'">'+esc(t)+'</button>'
async function rpc(args){
 const {data,error}=await auth.client.rpc('paw_test_editor',args)
 if(error)throw Error(error.message);return data
}
async function refresh(msg=''){
 state=await rpc({op:'list'})
 tabs=[...state.allowed,'reports',...(['admin','operations','qa_tester'].includes(state.role)?['orders']:[]),...(state.allowed.length?['audit']:[])]
 if(section!=='overview'&&section!=='group'&&!tabs.includes(section)){section='overview';groupId=null}
 panel.innerHTML=style+'<header><strong>الموقع الإلكتروني · TEST</strong><a target="_blank" rel="noopener noreferrer" href="'+host+'/ar/">فتح الموقع</a>'+button('reload','تحديث')+button('close','رجوع للكونسيرج')+'</header><div class="web-site-link"><strong>رابط موقع PawApp التجريبي</strong><a href="'+host+'/ar/" target="_blank" rel="noopener noreferrer" dir="ltr">'+host.replace('https://','')+'</a></div><nav aria-label="أقسام الموقع"></nav><div id="msg" role="status"></div><main></main>'
 list();$('#msg').textContent=msg
}
const title=id=>state.items.find(x=>x.id===id)?.draft.nameAr||id
function list(){
 record=null
 $('#msg').textContent='';
 const menu=$('nav');menu.hidden=section==='overview';menu.style.display=section==='overview'?'none':'flex';
 menu.innerHTML=section==='overview'?'':button('overview','كل الأقسام')+(section!=='group'&&groupId?button('group:'+groupId,'رجوع للقسم'):'');
 if(section==='overview'||section==='group'){
  $('main').innerHTML=websiteOverview(tabs,labels,section==='group'?groupId:null,button,esc,false);
  scrollEditor();return;
 }
 const rows=state.items.filter(x=>x.kind===section)
 let html='<h2>'+labels[section]+'</h2>'
 const cards=(a,fn)=>a?.length?a.map(x=>'<article class="row">'+fn(x)+'</article>').join(''):'<p>ما في بيانات حالياً</p>'
 if(section==='reports')html+='<p>آخر 30 يوم · مشاهدات الصفحات حسب المصدر</p><h3>الطلبات</h3>'+cards(state.orders,x=>'<strong>'+esc(title(x.service))+' · '+esc(x.src)+'</strong>'+x.total)+'<h3>المشاهدات</h3>'+cards(state.views,x=>'<strong dir="ltr">'+esc(x.path)+' · '+esc(x.src)+'</strong>'+x.total)+(state.finance!=null?'<p>إجمالي قيمة طلبات التست لكل الفترات '+esc(state.finance)+' د.ك</p>':'')
 else if(section==='orders')html+='<p>تنبيهات داخلية فقط · إرسال البريد متوقف لحين تحديد بريد التست</p>'+cards(state.cases,x=>'<strong>#'+x.case_id+' · '+esc(title(x.service))+' · '+esc(x.src)+(x.consent?' · وافق على النشر':'')+'</strong>'+button('case:'+x.case_id,'فتح الطلب'))
 else if(section==='audit')html+=cards(state.audit,x=>'<strong>'+esc(title(x.id))+' · '+esc(x.action)+' · v'+x.rev+'</strong><small>'+new Date(x.at).toLocaleString('ar-KW',{timeZone:'Asia/Kuwait'})+' '+esc(x.actor)+'</small>')
 else html+='<p>احفظ المسودة ثم راجعها. النشر والإخفاء على موقع التست حسب الصلاحية.</p>'+(!rows.length||!['banner','home','pet','settings'].includes(section)?button('new','+ إضافة','on'):'')+cards(rows,x=>'<strong>'+esc(x.draft.nameAr)+'</strong><small>'+(x.active?'منشور':x.published?'خارج فترة العرض':'مسودة أو مخفي')+(x.changed&&x.published?' · تعديل بانتظار النشر':'')+'</small>'+button('edit:'+x.id,'تعديل'))
 $('main').innerHTML=html;scrollEditor()
}
function edit(x){
 record=x||{id:'',rev:0,draft:{}}
 const d=record.draft
 images={photo:d.photo||'',mobile:d.mobile||''}
 const fields=('nameAr nameEn '+(section==='settings'||section==='banner'?'':'storyAr storyEn ')+extra[section]+' rank start end').split(' ')
 function field(k){
 const val=esc(d[k]??''),n='name="'+k+'" ',label=names[k]
 if(k==='pets')return '<div>'+label+['Cat','Dog','Bird','Other'].map(p=>'<label><input type="checkbox" name="pets" value="'+p+'" '+(d.pets?.includes(p)?'checked':'')+'>'+p+'</label>').join('')+'</div>'
 if(k==='form')return '<label>'+label+'<select name="form" '+(x?'disabled':'')+'>'+state.items.filter(y=>y.kind==='service'&&y.id===y.draft.form&&(y.id!=='dog-licensing'||x?.id===y.id)).map(y=>'<option value="'+esc(y.id)+'" '+(y.id===d.form?'selected':'')+'>'+esc(y.draft.nameAr)+'</option>').join('')+'</select></label>'
 if(['photo','mobile'].includes(k))return '<div class="web-cover"><label>'+(section==='event'&&k==='photo'?'صورة غلاف الفعالية':label)+' · 5 MB<input type="file" data-image="'+k+'" accept="image/png,image/jpeg,image/webp"></label><small class="web-image-hint">JPG / PNG / WebP · تُضغط الصورة مع الحفاظ على نسب أبعادها.</small><img alt="معاينة الصورة" id="'+k+'" '+(val?'src="'+val+'"':'')+'>'+button('remove:'+k,'إزالة الصورة')+'</div>'
 if(['featured','emergency','book','past','paused'].includes(k))return '<label><input type="checkbox" '+n+(d[k]?'checked':'')+'>'+label+'</label>'
 const type=['start','end'].includes(k)?'datetime-local':k==='date'?'date':k==='rank'?'number':['map','url','instagram','google','apple','tiktok'].includes(k)?'url':'text'
 return '<label>'+label+(k.startsWith('story')?'<textarea dir="auto" '+n+'>'+val+'</textarea>':'<input dir="auto" '+n+'type="'+type+'" value="'+(type==='datetime-local'?val.slice(0,16):val)+'" '+(k.startsWith('name')?'required':'')+'>')+'</label>'
 }
 const basics={clinic:'nameAr nameEn areaAr areaEn phone map photo book',service:'nameAr nameEn storyAr storyEn form price photo paused',banner:'nameAr nameEn photo mobile url',home:'nameAr nameEn storyAr storyEn photo',event:'nameAr nameEn storyAr storyEn date venueAr venueEn photo',guide:'nameAr nameEn storyAr storyEn photo',pet:'nameAr nameEn storyAr storyEn price photo',lost:'nameAr nameEn storyAr storyEn case photo',partner:'nameAr nameEn storyAr storyEn photo url',settings:'nameAr nameEn phone whatsapp instagram tiktok apple google'}[section]?.split(' ')||['nameAr','nameEn'];
 const basicFields=fields.filter(k=>basics.includes(k)),moreFields=fields.filter(k=>!basics.includes(k));
 $('main').innerHTML='<div class="row">'+button('back','رجوع للقائمة')+'<h2>'+labels[section]+'</h2></div><form><div class="grid">'+basicFields.map(field).join('')+'</div>'+(moreFields.length?'<details class="web-advanced"><summary>خيارات إضافية (اختياري)</summary><div class="grid">'+moreFields.map(field).join('')+'</div></details>':'')+'<aside hidden></aside><footer class="row">'+button('preview','معاينة المحتوى')+button('save','حفظ مسودة','on')+(['admin','qa_tester'].includes(state.role)&&record.id?button('publish','نشر المحفوظ بالتست','gold')+(record.published?button('hide','إخفاء'):''):'')+'</footer></form>'
 $('form').onsubmit=e=>e.preventDefault()
 $('form').oninput=()=>{if($('[data-act=publish]'))$('[data-act=publish]').disabled=true}
 scrollEditor()
}
function collect(){
 const f=new FormData($('form')),d=Object.fromEntries(f)
 if(section==='clinic')d.pets=f.getAll('pets')
 if(section==='service'&&record.id)d.form=record.draft.form
 for(const k of ['photo','mobile'])if(images[k])d[k]=images[k]
 for(const k of ['start','end'])if(d[k])d[k]+='+03:00'
 for(const el of panel.querySelectorAll('input[type=checkbox]:not([name=pets])'))d[el.name]=el.checked
 if(!d.rank)delete d.rank
 return d
}
panel.addEventListener("change",async e=>{
 const k=e.target.dataset.image;if(!k)return
 const file=e.target.files[0];if(!file)return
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
 images[k]=jpg;$('#'+k).src=jpg;$('#msg').textContent=''
 }catch{e.target.value='';$('#msg').textContent='تعذّر تجهيز الصورة. اختاري صورة أصغر.'}finally{busy=false}
})
panel.addEventListener("click",async e=>{
 const action=e.target.closest('[data-act]')?.dataset.act;if(!action||busy)return
 const [op,id]=action.split(':')
 busy=true
 try{
 $('#msg').textContent=''
 if(op==='close')navPage.close()
 else if(op==='reload')await refresh()
 else if(op==='back')list()
 else if(op==='new')edit()
 else if(op==='edit')edit(state.items.find(x=>x.id===id))
 else if(op==='case'){await window.loadData();navPage.close();window.openCaseDetails(+id)}
 else if(op==='remove'){images[id]='';$('#'+id).removeAttribute('src');$('form').oninput()}
 else if(op==='preview'){
 const d=collect(),box=$('aside');box.hidden=false;box.textContent=Object.entries(d).filter(([k,v])=>v&&!['photo','mobile'].includes(k)).map(([k,v])=>names[k]+' • '+v).join('\n')
 for(const img of Object.values(images))if(img){const a=document.createElement('img');a.src=img;box.append(a)}
 box.scrollIntoView({block:'center'})
 }
 else if(['save','publish','hide'].includes(op)){
 if(op==='save'&&!$('form').reportValidity())return
 if(op!=='save'&&!confirm(op==='publish'?'نشر النسخة المحفوظة على التست؟':'إخفاء من موقع التست؟'))return
 const saved=await rpc({op,k:section,i:record.id,v:record.rev,d:op==='save'?collect():{}})
 await refresh(({save:'تم حفظ المسودة',publish:'تم النشر بالتست حسب فترة العرض',hide:'تم الإخفاء'})[op])
 if(op==='save')edit(state.items.find(x=>x.id===saved.id))
 }
 else if(op==='overview'){section='overview';groupId=null;list()}
 else if(op==='group'&&websiteGroups.some(g=>g.id===id&&g.tabs.some(t=>tabs.includes(t)))){groupId=id;section='group';list()}
 else if(labels[op]&&tabs.includes(op)){section=op;groupId=websiteGroups.find(g=>g.tabs.includes(op))?.id||null;list()}
 }catch(err){$('#msg').textContent='تعذّر التنفيذ. راجعي الحقول أو حدّثي القائمة • '+err.message}finally{busy=false}
})
async function loadEditor(){section='overview';groupId=null;panel.innerHTML=style+'<main>جاري التحميل…</main>';try{await refresh()}catch{panel.innerHTML=style+'<main>تعذّر فتح الإدارة. تحققي من صلاحيات التست وتسجيل الدخول.</main>';const b=document.createElement('button');b.textContent='رجوع للكونسيرج';b.onclick=()=>navPage.close();$('main').append(b)}}
if(location.hash==='#website')launch.click()
}
const timer=setInterval(()=>{if(window.PAWAPP_AUTH?.user&&(window.PAWAPP_AUTH.access?.role!=='qa_tester'||window.__pawQaReady)){clearInterval(timer);mount()}},500)
})()
