(function(){
'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const digits=s=>String(s||'').normalize('NFKC').replace(/[\u0660-\u0669]/g,d=>String(d.charCodeAt(0)-0x660)).replace(/[\u06f0-\u06f9]/g,d=>String(d.charCodeAt(0)-0x6f0)).replace(/\D/g,'').replace(/^00/,'').replace(/^965(?=\d{8}$)/,'');
const tr=(ar,en)=>window.PawI18n?.t(ar,en)??ar;
const currentCases=()=>typeof db!=='undefined'&&Array.isArray(db.cases)?db.cases:(window.pawPetCases||[]);
function legacyChoices(phone,cases,registry,caseLinks){
 if(!/^\d{8,15}$/.test(phone))return [];
 const covered=new Set(caseLinks.map(l=>String(l.case_id)));
 for(const p of registry)if(p.source_case_id!=null)covered.add(String(p.source_case_id));
 return cases.filter(c=>c.workflow_status!=='cancelled'&&digits(c.client_phone)===phone&&!covered.has(String(c.id))&&String(c.pet_type||'').trim()&&!/^(unknown|n\/a|null|غير محدد|غير معروف)$/i.test(String(c.pet_type).trim())).map(c=>({id:'legacy:'+c.id,source_case_id:c.id,pet_name:c.intake_details?.pet_name||'',pet_type:c.pet_type,breed:c.breed,verified:false}));
}
function choices(phone){
 if(!/^\d{8,15}$/.test(phone))return [];
 const own=pets.filter(p=>digits(p.customer_phone)===phone);
 return own.concat(legacyChoices(phone,currentCases(),own,links));
}
function petLabel(p){
 const kind=String(p.pet_type||'').toLowerCase();
 const type=({dog:tr('كلب','Dog'),cat:tr('قط','Cat'),bird:tr('طائر','Bird'),rabbit:tr('أرنب','Rabbit'),other:tr('أخرى','Other')})[kind]||p.pet_type||tr('حيوان','Pet');
 const legacy=String(p.id).startsWith('legacy:');
 const name=p.pet_name&&!/^(\s*PAW-\d+|حيوان غير مسمى|Unnamed pet)/i.test(p.pet_name)?p.pet_name:'';
 return [name||type,name?type:'',p.breed||'',legacy?tr('سجل سابق','Previous booking')+' PAW-'+String(p.source_case_id).padStart(4,'0'):''].filter(Boolean).join(' — ');
}
let pets=[],links=[],loaded=false,loading=false,loadJob=null;
const client=()=>window.PAWAPP_AUTH?.client;
function roleOK(){return ['admin','operations'].includes(document.body.dataset.pawRole)}
async function load(){
 if(loading)return loadJob;
 if(!client())return;
 loading=true;
 loadJob=(async()=>{try{
  const [a,b]=await Promise.all([client().from('test_pet_registry').select('*').order('created_at',{ascending:false}),client().from('test_pet_case_links').select('case_id,pet_id')]);
  if(a.error)throw a.error;if(b.error)throw b.error;
  pets=a.data||[];links=b.data||[];loaded=true;draw();
  // Populate existing-pet choices even if the employee entered the phone while the registry was loading.
  if($('cPhone'))$('cPhone').dispatchEvent(new Event('input',{bubbles:true}));
 }catch(e){if($('pawPetRegistryStatus'))$('pawPetRegistryStatus').textContent='تعذر تحميل السجل: '+e.message;}
 finally{loading=false;loadJob=null;}})();
 return loadJob;
}
function draw(){
 const root=$('pawPetRegistryPanel');if(!root)return;
 const linked=new Set(links.map(x=>x.pet_id));
 const linkedCases=new Set(links.map(x=>String(x.case_id)));
 const unlinked=pets.filter(p=>!linked.has(p.id)).length;
 const stat=$('pawPetRegistryStatus');
 if(stat)stat.textContent='حيوانات موثقة: '+pets.filter(p=>p.verified!==false).length+' | حيوانات مبدئية بانتظار الاسم والتأكيد: '+pets.filter(p=>p.verified===false).length+' | حجوزات مرتبطة: '+links.length+' | ملفات بدون حجز: '+unlinked+'. لا تُحسب الملفات المبدئية ضمن العدد المؤكد.';
 const list=$('pawPetRegistryList');
 if(list)list.innerHTML=pets.slice(0,35).map(p=>'<div style="padding:7px;border-bottom:1px solid #e5e9f0">'+esc(p.pet_name)+' — '+esc(p.pet_type||'نوع غير مسجل')+' — '+esc(p.customer_phone)+' <span class="hint">'+(linked.has(p.id)?'مرتبط بحجز':'بانتظار ربط حجز')+'</span></div>').join('')||'<div class="hint"><!--paw-i18n-->ما تم توثيق أي حيوان بهوية مستقلة حتى الآن. البيانات القديمة باقية كما هي.</div>';
 const c=$('pawPetCaseId');if(c){const keep=c.value;c.innerHTML='<option value=""><!--paw-i18n-->اختاري العملية</option>';window.pawPetCases?.forEach(x=>{if(linkedCases.has(String(x.id)))return;const o=document.createElement('option');o.value=x.id;o.textContent='PAW-'+String(x.id).padStart(4,'0')+' — '+(x.client_name||'بدون اسم')+' — '+(x.client_phone||'بدون رقم');c.appendChild(o)});c.value=keep;}
 const p=$('pawPetExisting');if(p){const keep=p.value;p.innerHTML='<option value=""><!--paw-i18n-->اختاري الحيوان المسجل</option>'+pets.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.pet_name)+' — '+esc(x.customer_phone)+'</option>').join('');p.value=keep;}
}
function ensure(){
 if($('pawPetRegistryPanel'))return;
 const crm=$('crmCustomerList');if(!crm)return;
 const panel=document.createElement('section');panel.id='pawPetRegistryPanel';panel.className='card';panel.style.margin='12px 0';
 panel.innerHTML='<h3><!--paw-i18n-->سجل الحيوانات المؤكد — TEST</h3><div class="hint" id="pawPetRegistryStatus"><!--paw-i18n-->جارٍ تحميل الحيوانات الموثقة...</div><div class="hint"><!--paw-i18n-->كل حيوان له ملف مستقل. لا ندمج حيوانين متشابهين ولا نحوّل بيانات قديمة إلى حيوانات مؤكدة تلقائياً.</div><div id="pawPetRegistryList"></div><div id="pawPetEditor" style="margin-top:12px"><h4><!--paw-i18n-->توثيق حيوان جديد</h4><div class="grid2"><div class="field"><label><!--paw-i18n-->رقم هاتف العميل</label><input id="pawPetPhone" inputmode="tel" placeholder="رقم العميل"></div><div class="field"><label><!--paw-i18n-->اسم الحيوان</label><input id="pawPetName" placeholder="اسم الحيوان"></div><div class="field"><label><!--paw-i18n-->نوع الحيوان</label><input id="pawPetType" placeholder="Dog / Cat"></div><div class="field"><label><!--paw-i18n-->السلالة</label><input id="pawPetBreed" placeholder="اختياري"></div></div><button class="btn primary" id="pawPetAdd"><!--paw-i18n-->تسجيل حيوان بهوية مستقلة</button><h4><!--paw-i18n-->ربط حيوان مسجل بعملية قديمة</h4><div class="grid2"><div class="field"><label><!--paw-i18n-->الحيوان</label><select id="pawPetExisting"></select></div><div class="field"><label><!--paw-i18n-->العملية</label><select id="pawPetCaseId"></select></div></div><button class="btn" id="pawPetLink"><!--paw-i18n-->ربط الحيوان بالعملية</button></div>';
 crm.before(panel);
 $('pawPetAdd').onclick=async()=>{
  if(!roleOK())return alert('الصلاحية للأدمن والعمليات');
  const phone=digits($('pawPetPhone').value),name=$('pawPetName').value.trim(),type=$('pawPetType').value.trim(),breed=$('pawPetBreed').value.trim();
  if(phone.length!==8||!name||!type)return alert('أدخلي رقم كويتي صحيح واسم الحيوان ونوعه');
  if(pets.some(p=>digits(p.customer_phone)===phone&&p.pet_name.trim().toLowerCase()===name.toLowerCase()))return alert('هذا الحيوان مسجل مسبقاً لنفس الرقم، اختاريه من القائمة');
  const {error}=await client().from('test_pet_registry').insert({customer_phone:phone,pet_name:name,pet_type:type,breed:breed||null});
  if(error)return alert(error.message);
  $('pawPetName').value='';await load();
 };
 $('pawPetLink').onclick=async()=>{
  if(!roleOK())return alert('الصلاحية للأدمن والعمليات');
  const id=Number($('pawPetCaseId').value),pet=pets.find(p=>p.id===$('pawPetExisting').value);
  const c=window.pawPetCases?.find(x=>Number(x.id)===id);
  if(!pet||!c)return alert('اختاري الحيوان والعملية');
  if(!c.client_phone||digits(c.client_phone)!==digits(pet.customer_phone))return alert('رقم عميل العملية لا يطابق صاحب الحيوان. لا يمكن الربط.');
  if(links.some(x=>Number(x.case_id)===id))return alert('هذه العملية مرتبطة بحيوان بالفعل');
  const {error}=await client().from('test_pet_case_links').insert({case_id:id,pet_id:pet.id});
  if(error)return alert(error.message);
  await load();
 };
}
window.pawPetPrefillCase=async function(caseId){
 if(!loaded)await load();
 const link=links.find(x=>Number(x.case_id)===Number(caseId));
 const pet=pets.find(p=>p.id===link?.pet_id);
 const field=$('ePetName');
 if(field)field.value=pet&&pet.verified!==false?pet.pet_name:'';
};
window.pawPetConfirmCase=async function(caseId){
 const name=$('ePetName')?.value.trim();if(!name)return;
 if(!loaded)await load();
 const c=window.pawPetCases?.find(x=>Number(x.id)===Number(caseId));
 if(!c)throw Error('تعذر تحديد صاحب الحيوان');
 const phone=digits($('ePhone')?.value||c.client_phone);
 if(phone.length!==8)throw Error('رقم العميل غير صالح');
 const link=links.find(x=>Number(x.case_id)===Number(caseId));
 const existing=pets.find(p=>p.id===link?.pet_id);
 const match=pets.find(p=>p.id!==existing?.id&&digits(p.customer_phone)===phone&&p.pet_name.toLowerCase()===name.toLowerCase()&&p.verified!==false);
 if(match){
  const {error}=await client().from('test_pet_case_links').upsert({case_id:Number(caseId),pet_id:match.id},{onConflict:'case_id'});
  if(error)throw error;
  if(existing&&existing.verified===false)await client().from('test_pet_registry').delete().eq('id',existing.id);
 }else if(existing){
  const {error}=await client().from('test_pet_registry').update({pet_name:name,customer_phone:phone,verified:true,pet_type:$('ePetType')?.value||existing.pet_type,breed:$('eBreed')?.value||null}).eq('id',existing.id);
  if(error)throw error;
 }else{
  const {data,error}=await client().from('test_pet_registry').insert({customer_phone:phone,pet_name:name,pet_type:$('ePetType')?.value||null,breed:$('eBreed')?.value||null,verified:true}).select('id').single();
  if(error)throw error;
  const l=await client().from('test_pet_case_links').upsert({case_id:Number(caseId),pet_id:data.id},{onConflict:'case_id'});
  if(l.error)throw l.error;
 }
 await load();
};
window.pawPetRegistryRefresh=load;
window.pawPetProfileData=function(phone,caseIds){
 const normalize=window.PawFinanceCore?.validPhone;
 if(!normalize||!normalize(phone))return {loaded,pets:[],links:[]};
 const key=normalize(phone),ids=new Set((caseIds||[]).map(String));
 const own=pets.filter(p=>normalize(p.customer_phone)===key);
 const allowed=new Set(own.map(p=>String(p.id)));
 return {loaded,pets:own.map(p=>({id:p.id,pet_name:p.pet_name,pet_type:p.pet_type,breed:p.breed,verified:p.verified})),links:links.filter(l=>ids.has(String(l.case_id))&&allowed.has(String(l.pet_id))).map(l=>({case_id:l.case_id,pet_id:l.pet_id}))};
};
window.pawPetLinkNewCase=async function(caseId){
 if(!loaded)await load();
 if(!loaded)throw Error(tr('تعذر قراءة سجل الحيوانات','Pet registry unavailable'));
 const phone=digits($('cPhone')?.value),selected=$('pawPetBookingSelect')?.value||'',name=$('pawPetBookingName')?.value.trim()||'';
 if(!/^\d{8,15}$/.test(phone))return;
 const type=$('cPetType')?.value||null,breed=$('cBreed')?.value||null;
 let petId=selected;
 async function sourcePet(sourceId,details){
  // A unique source_case_id prevents duplicate placeholder pets on retries.
  const prior=await client().from('test_pet_registry').select('id,customer_phone').eq('source_case_id',sourceId).maybeSingle();
  if(prior.error)throw prior.error;
  if(prior.data){if(digits(prior.data.customer_phone)!==phone)throw Error('Pet owner mismatch');return prior.data.id;}
  const {data,error}=await client().from('test_pet_registry').insert({customer_phone:phone,pet_name:details.pet_name||'PAW-'+String(sourceId).padStart(4,'0'),pet_type:details.pet_type||null,breed:details.breed||null,verified:!!details.pet_name,source_case_id:sourceId}).select('id').single();
  if(error)throw error;return data.id;
 }
 if(selected.startsWith('legacy:')){
  const sourceId=Number(selected.slice(7)),old=currentCases().find(c=>Number(c.id)===sourceId);
  if(!old||old.workflow_status==='cancelled'||digits(old.client_phone)!==phone)throw Error('الحيوان المختار لا يتبع رقم العميل');
  const oldLink=await client().from('test_pet_case_links').select('pet_id').eq('case_id',sourceId).maybeSingle();
  if(oldLink.error)throw oldLink.error;
  if(oldLink.data){
   const owner=await client().from('test_pet_registry').select('id,customer_phone').eq('id',oldLink.data.pet_id).single();
   if(owner.error||digits(owner.data?.customer_phone)!==phone)throw Error('Pet owner mismatch');
   petId=owner.data.id;
  }else{
   petId=await sourcePet(sourceId,{pet_name:'',pet_type:old.pet_type,breed:old.breed});
   const oldInsert=await client().from('test_pet_case_links').insert({case_id:sourceId,pet_id:petId});
   if(oldInsert.error)throw oldInsert.error;
  }
 }else if(petId){
  const pet=pets.find(x=>String(x.id)===petId);
  if(!pet||digits(pet.customer_phone)!==phone)throw Error('الحيوان المختار لا يتبع رقم العميل');
 }else{
  const match=name?pets.find(x=>digits(x.customer_phone)===phone&&x.pet_name.trim().toLowerCase()===name.toLowerCase()):null;
  if(match)petId=match.id;
  else petId=await sourcePet(Number(caseId),{pet_name:name,pet_type:type,breed});
 }
 const {error}=await client().from('test_pet_case_links').insert({case_id:caseId,pet_id:petId});
 if(error)throw error;
 await load();
};
function booking(){
 const input=$('cPhone');if(!input||$('pawPetBookingWrap'))return;
 const wrap=document.createElement('div');wrap.id='pawPetBookingWrap';wrap.className='field';
 wrap.innerHTML='<label><!--paw-i18n-->الحيوان المرتبط بالحجز</label><select id="pawPetBookingSelect"><option value=""><!--paw-i18n-->حيوان جديد أو غير مسجل</option></select><input id="pawPetBookingName" placeholder="اسم الحيوان الجديد (اختياري)" data-paw-i18n-attrs="placeholder" style="margin-top:6px"><div class="hint"><!--paw-i18n-->اختاري الحيوان السابق أو اكتبي اسم حيوان جديد. لن يتكرر العدد عند اختيار حيوان مسجل.</div>';
 input.parentElement.insertAdjacentElement('afterend',wrap);
 const update=()=>{
  const phone=digits(input.value),sel=$('pawPetBookingSelect'),prev=sel.value;
  sel.innerHTML='<option value="">'+esc(tr('حيوان جديد','New pet'))+'</option>'+choices(phone).map(p=>'<option value="'+esc(p.id)+'">'+esc(petLabel(p))+'</option>').join('');
  if([...sel.options].some(o=>o.value===prev))sel.value=prev;
  $('pawPetBookingName').disabled=!!sel.value;
 };
 input.addEventListener('input',update);
 $('pawPetBookingSelect').addEventListener('change',()=>{
  const selected=$('pawPetBookingSelect').value;
  $('pawPetBookingName').disabled=!!selected;
  if(!selected)return;
  const pet=choices(digits(input.value)).find(x=>String(x.id)===selected);
  if(!pet)return;
  const type=$('cPetType'),breed=$('cBreed');
  const kind=String(pet.pet_type||'').toLowerCase();
  const normalized=({dog:'كلب',cat:'قط',bird:'طائر',rabbit:'أرنب',other:'أخرى'})[kind]||pet.pet_type;
  if(type&&[...type.options].some(o=>o.value===normalized))type.value=normalized;
  if(breed)breed.value=pet.breed||'';
 });document.addEventListener('paw-language-change',update);update();
}

document.addEventListener('DOMContentLoaded',()=>{
 const check=()=>{if($('crmCustomerList')){ensure();if(!loaded)load();}};
 check();booking();new MutationObserver(check).observe(document.body,{childList:true,subtree:false});
});
})();