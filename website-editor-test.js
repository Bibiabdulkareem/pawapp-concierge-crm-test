;(()=>{
const host='https://pawapp-website-2026.shahad-aleis-8194.chatgpt.site'
if(location.pathname.includes('/live/'))return
function mount(){
const auth=window.PAWAPP_AUTH
if(!auth?.user?.id||auth.client?.supabaseUrl!=='https://fccvnotgsmxirhztveai.supabase.co'||document.getElementById('paw-web-editor'))return
const dialog=document.createElement('dialog'),launch=document.createElement('button')
dialog.id='paw-web-editor';dialog.dir='rtl'
launch.textContent='إدارة الموقع · TEST';launch.className='btn primary'
launch.style.cssText='position:fixed;bottom:calc(88px + env(safe-area-inset-bottom));left:10px;z-index:1500;border-radius:24px;background:#06448c;color:white;padding:10px 15px;font:bold 13px system-ui;box-shadow:0 4px 14px #00285522'
document.body.append(dialog,launch)
const shell=document.createElement('div')
dialog.style.cssText='border:0;border-radius:24px;padding:0;width:min(1040px,96vw);max-width:96vw;height:90dvh;max-height:94dvh;background:#f3f8fe;overflow:auto'
dialog.append(shell)
const panel=shell.attachShadow({mode:'open'})
const labels={home:'الرئيسية',clinic:'العيادات',service:'الخدمات',banner:'الإعلانات',event:'الفعاليات',guide:'المقالات',pet:'هوية الأليف',lost:'المفقودات',partner:'الشركاء',settings:'التواصل والروابط',reports:'الإحصائيات',orders:'طلبات الموقع',audit:'سجل التعديلات'}
const names={nameAr:'العنوان بالعربي',nameEn:'العنوان بالإنجليزي',storyAr:'التفاصيل بالعربي',storyEn:'التفاصيل بالإنجليزي',phone:'التليفون الكويتي',whatsapp:'رقم الواتساب الكويتي',map:'رابط الخريطة',url:'رابط الوجهة',areaAr:'المنطقة بالعربي',areaEn:'المنطقة بالإنجليزي',addressAr:'العنوان التفصيلي بالعربي',addressEn:'العنوان التفصيلي بالإنجليزي',hoursAr:'الدوام بالعربي',hoursEn:'الدوام بالإنجليزي',emergency:'طوارئ 24 ساعة',featured:'عرض بالرئيسية',book:'استقبال طلبات الكونسيرج',venueAr:'المكان بالعربي',venueEn:'المكان بالإنجليزي',date:'تاريخ الفعالية',past:'فعالية سابقة',form:'نموذج استقبال الطلب',paused:'إيقاف استقبال الطلبات',photo:'الصورة',mobile:'صورة الموبايل',price:'السعر بالدينار (اختياري)',rank:'ترتيب العرض',start:'بداية العرض بتوقيت الكويت',end:'نهاية العرض بتوقيت الكويت',case:'رقم الطلب الموافق على النشر',pets:'أنواع الحيوانات',apple:'App Store',google:'Google Play',instagram:'Instagram',tiktok:'TikTok'}
const extra={home:'photo',clinic:'areaAr areaEn addressAr addressEn hoursAr hoursEn phone map pets emergency featured book photo',service:'form price photo paused',banner:'photo mobile url',event:'date venueAr venueEn past photo url',guide:'photo url',pet:'photo price url',lost:'case photo',partner:'photo url',settings:'phone whatsapp instagram tiktok apple google'}
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const $=s=>panel.querySelector(s)
let state,section,record,images={},busy=false
const style=`<style>:host{display:block;border:0;border-radius:24px;padding:0;width:min(1040px,96vw);max-width:96vw;height:90dvh;max-height:94dvh;color:#103663;background:#f3f8fe;font:15px/1.6 system-ui}:host::backdrop{background:#00193299}*{box-sizing:border-box}header,nav,.row{display:flex;align-items:center;gap:9px;flex-wrap:wrap}header{background:#003f88;color:white;padding:16px;position:sticky;top:0;z-index:3}header strong{flex:1;font-size:19px}nav{padding:14px;background:white}button,a{border:0;cursor:pointer;font:bold 14px system-ui;text-decoration:none;color:#044483;background:#e6f1fd;padding:11px 14px;border-radius:22px}button.on{background:#06448c;color:white}button.gold{background:#ffe323}button:disabled{opacity:.55}main{padding:16px}article,form,aside{background:white;border:1px solid #d9e6f6;border-radius:17px;margin:10px 0;padding:16px;overflow-wrap:anywhere}article strong{flex:1}small{color:#45617f}h2,h3,p{margin:4px 0 12px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:12px}label{display:block;font-weight:600}input,textarea,select{border:1px solid #c5d7e7;border-radius:12px;padding:10px;width:100%;font:16px system-ui;color:#13395c}input[type=checkbox]{width:20px;height:20px;vertical-align:middle}textarea{min-height:110px}img{max-width:100%;max-height:190px;object-fit:contain}footer{position:sticky;bottom:0;padding:12px;background:#fff;border-top:1px solid #daeaf9}#msg{color:#7f3100;background:#fff5ca;padding:8px;position:sticky;top:72px;z-index:2}#msg:empty{display:none}aside{white-space:pre-wrap}main b{color:#00654d}</style>`
const button=(a,t,c='')=>'<button type="button" class="'+c+'" data-act="'+esc(a)+'">'+esc(t)+'</button>'
async function rpc(args){
 const {data,error}=await auth.client.rpc('paw_test_editor',args)
 if(error)throw Error(error.message);return data
}
async function refresh(msg=''){
 state=await rpc({op:'list'})
 const tabs=[...state.allowed,'reports',...(['admin','operations'].includes(state.role)?['orders']:[]),...(state.allowed.length?['audit']:[])]
 if(!tabs.includes(section))section=tabs[0]
 panel.innerHTML=style+'<header><strong>إدارة الموقع · TEST</strong><a target="_blank" rel="noopener" href="'+host+'/ar/">فتح الموقع</a>'+button('reload','تحديث')+button('close','إغلاق')+'</header><nav>'+tabs.map(k=>button(k,labels[k],k===section?'on':'')).join('')+'</nav><div id="msg"></div><main></main>'
 list();$('#msg').textContent=msg
}
const title=id=>state.items.find(x=>x.id===id)?.draft.nameAr||id
function list(){
 record=null
 panel.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.act===section))
 $('#msg').textContent=''
 const rows=state.items.filter(x=>x.kind===section)
 let html='<h2>'+labels[section]+'</h2>'
 const cards=(a,fn)=>a?.length?a.map(x=>'<article class="row">'+fn(x)+'</article>').join(''):'<p>ما في بيانات حالياً</p>'
 if(section==='reports')html+='<p>آخر 30 يوم · مشاهدات الصفحات حسب المصدر</p><h3>الطلبات</h3>'+cards(state.orders,x=>'<strong>'+esc(title(x.service))+' · '+esc(x.src)+'</strong>'+x.total)+'<h3>المشاهدات</h3>'+cards(state.views,x=>'<strong dir="ltr">'+esc(x.path)+' · '+esc(x.src)+'</strong>'+x.total)+(state.finance!=null?'<p>إجمالي قيمة طلبات التست لكل الفترات '+esc(state.finance)+' د.ك</p>':'')
 else if(section==='orders')html+='<p>تنبيهات داخلية فقط · إرسال البريد متوقف لحين تحديد بريد التست</p>'+cards(state.cases,x=>'<strong>#'+x.case_id+' · '+esc(title(x.service))+' · '+esc(x.src)+(x.consent?' · وافق على النشر':'')+'</strong>'+button('case:'+x.case_id,'فتح الطلب'))
 else if(section==='audit')html+=cards(state.audit,x=>'<strong>'+esc(title(x.id))+' · '+esc(x.action)+' · v'+x.rev+'</strong><small>'+new Date(x.at).toLocaleString('ar-KW',{timeZone:'Asia/Kuwait'})+' '+esc(x.actor)+'</small>')
 else html+='<p>احفظ المسودة ثم راجعها. النشر والإخفاء للإدارة فقط، على موقع التست.</p>'+(!rows.length||!['banner','home','pet','settings'].includes(section)?button('new','+ إضافة','on'):'')+cards(rows,x=>'<strong>'+esc(x.draft.nameAr)+'</strong><small>'+(x.active?'منشور':x.published?'خارج فترة العرض':'مسودة أو مخفي')+(x.changed&&x.published?' · تعديل بانتظار النشر':'')+'</small>'+button('edit:'+x.id,'تعديل'))
 $('main').innerHTML=html;dialog.scrollTop=0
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
 if(['photo','mobile'].includes(k))return '<div><label>'+label+' · 5 MB<input type="file" data-image="'+k+'" accept="image/png,image/jpeg,image/webp"></label><img id="'+k+'" '+(val?'src="'+val+'"':'')+'>'+button('remove:'+k,'إزالة الصورة')+'</div>'
 if(['featured','emergency','book','past','paused'].includes(k))return '<label><input type="checkbox" '+n+(d[k]?'checked':'')+'>'+label+'</label>'
 const type=['start','end'].includes(k)?'datetime-local':k==='date'?'date':k==='rank'?'number':['map','url','instagram','google','apple','tiktok'].includes(k)?'url':'text'
 return '<label>'+label+(k.startsWith('story')?'<textarea dir="auto" '+n+'>'+val+'</textarea>':'<input dir="auto" '+n+'type="'+type+'" value="'+(type==='datetime-local'?val.slice(0,16):val)+'" '+(k.startsWith('name')?'required':'')+'>')+'</label>'
 }
 $('main').innerHTML='<div class="row">'+button('back','رجوع')+'<h2>'+labels[section]+'</h2></div><form><div class="grid">'+fields.map(field).join('')+'</div><aside hidden></aside><footer class="row">'+button('preview','معاينة المحتوى')+button('save','حفظ مسودة','on')+(state.role==='admin'&&record.id?button('publish','نشر المحفوظ بالتست','gold')+(record.published?button('hide','إخفاء'):''):'')+'</footer></form>'
 $('form').onsubmit=e=>e.preventDefault()
 $('form').oninput=()=>{if($('[data-act=publish]'))$('[data-act=publish]').disabled=true}
 dialog.scrollTop=0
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
 const bitmap=await createImageBitmap(file),canvas=document.createElement('canvas'),scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height))
 canvas.width=bitmap.width*scale;canvas.height=bitmap.height*scale
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close()
 let jpg=canvas.toDataURL('image/jpeg',.82)
 if(jpg.length>690000)jpg=canvas.toDataURL('image/jpeg',.55)
 if(jpg.length>690000)throw Error()
 images[k]=jpg;$('#'+k).src=jpg;$('#msg').textContent=''
 }catch{e.target.value='';$('#msg').textContent='تعذّر تجهيز الصورة. اختاري صورة أصغر.'}finally{busy=false}
})
panel.addEventListener("click",async e=>{
 const action=e.target.dataset.act;if(!action||busy)return
 const [op,id]=action.split(':')
 busy=true
 try{
 $('#msg').textContent=''
 if(op==='close')dialog.close()
 else if(op==='reload')await refresh()
 else if(op==='back')list()
 else if(op==='new')edit()
 else if(op==='edit')edit(state.items.find(x=>x.id===id))
 else if(op==='case'){await window.loadData();dialog.close();window.openCaseDetails(+id)}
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
 else if(labels[op]){section=op;list()}
 }catch(err){$('#msg').textContent='تعذّر التنفيذ. راجعي الحقول أو حدّثي القائمة • '+err.message}finally{busy=false}
})
launch.onclick=async()=>{dialog.showModal();panel.innerHTML=style+'<main>جاري التحميل…</main>';try{await refresh()}catch{panel.innerHTML=style+'<main>تعذّر فتح الإدارة. تحققي من صلاحيات التست وتسجيل الدخول.</main>';const b=document.createElement('button');b.textContent='إغلاق';b.onclick=()=>dialog.close();$('main').append(b)}}
if(location.hash==='#website')launch.click()
}
const timer=setInterval(()=>{if(window.PAWAPP_AUTH?.user){clearInterval(timer);mount()}},500)
})()
