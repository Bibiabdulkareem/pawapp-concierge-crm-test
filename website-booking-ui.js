(function(root){
'use strict';
function financeState(l){
 const locked=!!l&&(l.paid>0n||l.providerPaid>0n||l.commissionReceived>0n);
 if(!l||l.total<=0n)return {payment:'unpriced',settlement:'unpriced',locked};
 const payment=l.unknown?'unknown':l.isPaid?'paid':l.paid>0n?'partial':'unpaid';
 let settlement='awaiting_payment';
 if(l.issues.length)settlement='review';
 else if(l.isPaid){
  if(l.route==='pawapp')settlement=l.providerPaid===l.provider?'settled':'pending';
  else if(l.route==='provider')settlement=l.commissionReceived===l.paw?'settled':'pending';
  else settlement='review';
 }
 return {payment,settlement,locked};
}
function create(ctx){
 const {F,t,html,cash}=ctx;
 let busy=false;
 const editStages=new Set(['new_request','client_contacted','provider_confirmed','doctor_confirmed','appointment_completed']);
 const scheduleStages=new Set(['new_request','client_contacted','provider_confirmed','doctor_confirmed']);
 const field=(id,label,body)=>'<div class="pw-field"><label for="'+id+'">'+html(label)+'</label>'+body+'</div>';
 const options=(rows,selected,placeholder)=>'<option value="">'+html(placeholder)+'</option>'+rows.map(x=>'<option value="'+html(x.id)+'"'+(String(x.id)===String(selected??'')?' selected':'')+'>'+html(x.name)+'</option>').join('');
 const button=(id,label,primary=false)=>'<button type="button" id="'+id+'" class="btn '+(primary?'primary':'soft')+'">'+html(label)+'</button>';
 function open(id,prefill=null){
  const s=ctx.snapshot(),c=s?.cases.find(x=>String(x.id)===String(id));
  if(busy||!c||!ctx.canOpen(c))return;
  document.getElementById('pawCompactWebsite')?.remove();
  const l=ctx.line(c.id,'main'),fs=financeState(l),transport=ctx.line(c.id,'transport');
  const editable=editStages.has(c.workflow_status),schedule=scheduleStages.has(c.workflow_status),quoteEdit=editable&&!fs.locked;
  const provider=prefill?.provider??c.provider_id,employee=prefill?.employee??c.employee_id??ctx.employee(),service=prefill?.service??c.service_id;
  const at=(prefill?.at??ctx.localInput(c.appointment_at))||'';
  const d=document.createElement('div');d.id='pawCompactWebsite';d.className='modalBg show';d.style.zIndex='10002';
  const title=t('استكمال طلب الموقع','Complete website booking');
  const stage=({new_request:t('طلب جديد','New request'),client_contacted:t('تم التواصل','Contacted'),provider_confirmed:t('موعد مؤكد','Confirmed appointment'),doctor_confirmed:t('موعد مؤكد','Confirmed appointment'),appointment_completed:t('تم تنفيذ الخدمة','Service completed'),payment_completed:t('اكتمل الدفع والتسوية','Payment and settlement complete'),closed:t('مغلقة','Closed'),cancelled:t('ملغاة','Cancelled')})[c.workflow_status]||c.workflow_status;
  const status=key=>({unpriced:t('السعر غير محدد','Not priced'),unpaid:t('لم يدفع','Unpaid'),partial:t('دفع جزئي','Partially paid'),unknown:t('غير مؤكد','Unconfirmed'),paid:t('تم الدفع','Paid'),awaiting_payment:t('بانتظار دفع العميل','Awaiting payment'),pending:t('لم تتم التسوية','Settlement pending'),settled:t('تمت التسوية','Settled'),review:t('تحتاج مراجعة','Review required')})[key];
  function ledger(line,label,actionId){const a=financeState(line);return '<div class="pw-ledger"><b>'+html(label)+'</b><div>'+html(t('حالة الدفع','Payment'))+' <strong>'+html(status(a.payment))+'</strong></div>'+(line&&line.total>0n?'<div>'+html(t('المدفوع','Paid amount'))+' <strong>'+html(cash(line.paid))+'</strong></div><div>'+html(t('المتبقي','Outstanding'))+' <strong>'+html(cash(line.unpaid))+'</strong></div>':'')+'<div>'+html(t('حالة التسوية','Settlement'))+' <strong>'+html(status(a.settlement))+'</strong></div>'+(line&&line.total>0n&&ctx.canAct(line)&&line.action?button(actionId,line.unknown?t('تأكيد دفع النقل','Confirm transport payment'):line.action==='client_paid'?t('تسجيل دفعة','Record payment'):t('تسجيل تسوية','Record settlement')):'')+'</div>';}
  d.innerHTML='<style>#pawCompactWebsite .modal{width:min(640px,100%);max-height:88dvh;overflow:auto;overscroll-behavior:contain;box-sizing:border-box}#pawCompactWebsite .pw-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}#pawCompactWebsite .pw-field{min-width:0;display:grid;gap:5px}#pawCompactWebsite :is(input,select,button,details){box-sizing:border-box;width:100%;max-width:100%;min-width:0}#pawCompactWebsite .pw-wide{grid-column:1/-1}#pawCompactWebsite .pw-ledger{background:#f3f6fa;padding:12px;border-radius:12px;margin-top:10px;display:grid;gap:8px}#pawCompactWebsite .pw-ledger>div{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}#pawCompactWebsite .pw-actions{display:grid;gap:8px;margin-top:12px}#pawCompactWebsite .pw-summary{overflow-wrap:anywhere}#pawCompactWebsite label{font-size:14px}#pawCompactWebsite input[type=date],#pawCompactWebsite input[type=time]{appearance:none;-webkit-appearance:none;display:block}#pawCompactWebsite input::-webkit-date-and-time-value{text-align:start;min-width:0}#pawCompactWebsite details{margin-top:12px}#pawCompactWebsite summary{cursor:pointer;color:#19396f} @media(max-width:480px){#pawCompactWebsite .pw-grid{gap:10px}#pawCompactWebsite .pw-field:has(select){grid-column:1/-1}}</style><div class="modal" role="dialog" aria-modal="true" aria-label="'+html(title)+'"><div class="modalHead"><h3>'+html(title)+'</h3><button id="pwClose" class="close" type="button" style="width:auto" aria-label="'+html(t('إغلاق','Close'))+'">×</button></div><div class="pw-summary card" style="box-shadow:none"><b>'+html(c.client_name||'—')+'</b> · WEB-TEST-'+html(c.id)+'<div class="hint">'+html(stage)+' · '+html([c.client_phone,c.requested_service,c.pet_type,c.location].filter(Boolean).join(' · '))+'</div></div><h3>'+html(t('الحجز','Booking'))+'</h3><div class="pw-grid">'+field('pwProvider',t('الدكتور / مقدم الخدمة','Doctor / provider'),'<select id="pwProvider">'+options(s.providers||[],provider,t('اختاري مقدم الخدمة','Choose provider'))+'</select>')+field('pwService',t('الخدمة','Service'),'<select id="pwService"></select>')+field('pwEmployee',t('الموظفة المسؤولة','Assigned employee'),'<select id="pwEmployee">'+options(s.employees||[],employee,t('اختاري الموظفة','Choose employee'))+'</select>')+field('pwDay',t('التاريخ','Date'),'<input type="date" id="pwDay" value="'+html(at.slice(0,10))+'">')+field('pwTime',t('الوقت بتوقيت الكويت','Kuwait time'),'<input type="time" id="pwTime" value="'+html(at.slice(11,16))+'">')+'</div><h3>'+html(t('السعر والحصص','Price & shares'))+'</h3><div class="pw-grid">'+field('pwPrice',t('إجمالي الخدمة (د.ك)','Service total (KWD)'),'<input id="pwPrice" type="number" min="0.001" step="0.001" inputmode="decimal" value="'+html(prefill?.price??(l?.total>0n?F.format(l.total):''))+'">')+field('pwType',t('طريقة حصة PawApp','PawApp fee type'),'<select id="pwType"><option value="percent">%</option><option value="fixed">'+html(t('مبلغ ثابت','Fixed amount'))+'</option></select>')+field('pwFee',t('العمولة','Fee'),'<input id="pwFee" type="number" min="0" step="0.001" inputmode="decimal" value="'+html(prefill?.fee??c.fee_value??0)+'">')+'<div class="pw-wide pw-ledger"><div>'+html(t('حصة مقدم الخدمة','Provider share'))+' <strong id="pwProviderShare">—</strong></div><div>'+html(t('حصة PawApp','PawApp share'))+' <strong id="pwPawShare">—</strong></div><small id="pwQuoteHint" class="hint"></small></div></div>'+ledger(l,t('الدفع والتسوية','Payment & settlement'),'pwFinance')+(transport?'<details><summary>'+html(t('حساب النقل الإضافي','Additional transport account'))+'</summary>'+ledger(transport,t('النقل','Transport'),'pwTransportFinance')+'</details>':'')+'<details><summary>'+html(t('تفاصيل إضافية ومرفقات','Additional details and attachments'))+'</summary><p class="hint" style="white-space:pre-wrap;overflow-wrap:anywhere">'+html([c.breed,c.pet_age,c.reason].filter(Boolean).join(' · '))+'</p>'+button('pwFull',t('عرض وتعديل كل بيانات الحالة','Open full case details'))+'</details><p id="pwError" role="alert" style="color:#a4262c"></p><div class="pw-actions">'+(schedule?button('pwConfirm',t('حفظ وتأكيد الموعد والانتقال للتقويم','Save, confirm and open calendar'),true):'')+(quoteEdit?button('pwQuoteSave',t('حفظ السعر دون تغيير الموعد','Save price without changing appointment')):'')+(['provider_confirmed','doctor_confirmed'].includes(c.workflow_status)&&Date.parse(c.appointment_at)<=Date.now()?button('pwComplete',t('تم تنفيذ الخدمة','Service completed')):'')+'</div></div>';
  document.body.append(d);
  const el=id=>d.querySelector('#'+id),val=id=>el(id).value;
  let dirty=!!prefill;
  const error=msg=>{el('pwError').textContent=msg;};
  function services(initial){const rows=(s.services||[]).filter(x=>String(x.provider_id)===val('pwProvider'));const selected=initial?(rows.find(x=>String(x.id)===String(service))||rows.find(x=>x.name===prefill?.serviceName))?.id:'';el('pwService').innerHTML=options(rows,selected,t('اختاري الخدمة','Choose service'));}
  el('pwType').value=prefill?.type||c.fee_type||'percent';
  function defaults(){const p=(s.providers||[]).find(x=>String(x.id)===val('pwProvider'));if(p&&quoteEdit){el('pwType').value=p.default_fee_type||'percent';el('pwFee').value=String(p.default_fee_value??0);}}
  function preview(){try{if(!val('pwPrice')){el('pwProviderShare').textContent='—';el('pwPawShare').textContent='—';el('pwQuoteHint').textContent=t('أدخلي السعر المتفق عليه.','Enter the agreed price.');return null;}const q=F.quote(val('pwPrice'),val('pwType'),val('pwFee')||'0');if(q.total<=0n)throw Error(t('السعر يجب أن يكون أكبر من صفر.','Price must be positive.'));el('pwProviderShare').textContent=cash(q.provider);el('pwPawShare').textContent=cash(q.paw);el('pwQuoteHint').textContent=fs.locked?t('السعر محمي بسبب دفعات أو تسويات مسجلة.','Price is protected by recorded payments or settlements.'):'';return q;}catch(e){el('pwProviderShare').textContent='—';el('pwPawShare').textContent='—';el('pwQuoteHint').textContent=ctx.message(e);return null;}}
  services(true);if(!prefill&&quoteEdit&&!(l?.total>0n)&&Number(c.fee_value||0)===0)defaults();preview();
  for(const k of ['pwProvider','pwService'])el(k).disabled=!editable||fs.locked;
  el('pwEmployee').disabled=!editable;for(const k of ['pwDay','pwTime'])el(k).disabled=!schedule;
  for(const k of ['pwPrice','pwType','pwFee'])el(k).disabled=!quoteEdit;
  el('pwProvider').onchange=()=>{services(false);defaults();preview();};
  d.addEventListener('input',()=>{dirty=true;preview();});d.addEventListener('change',()=>{dirty=true;preview();});
  function close(force=false){if(busy&&!force)return false;d.remove();return true;}
  el('pwClose').onclick=()=>{if(!dirty||confirm(t('إغلاق دون حفظ التعديلات؟','Close without saving changes?')))close();};
  el('pwFull').onclick=()=>{if(dirty&&!confirm(t('فتح التفاصيل دون حفظ التعديلات؟','Open details without saving changes?')))return;if(close())ctx.full(c.id);};
  for(const [key,component] of [['pwFinance','main'],['pwTransportFinance','transport']])if(el(key))el(key).onclick=()=>{if(dirty){error(t('احفظي التعديلات قبل تسجيل الدفعات أو التسوية.','Save changes before recording payment or settlement.'));return;}if(close())ctx.finance(c.id,component);};
  if(el('pwComplete'))el('pwComplete').onclick=async()=>{if(dirty){error(t('احفظي التعديلات أولاً.','Save changes first.'));return;}if(!confirm(t('هل تم تنفيذ الخدمة فعلاً؟','Was the service actually completed?')))return;if(close()){await ctx.complete(c.id);open(c.id);}};
  async function save(confirmAppointment){
   if(busy)return;error('');const p=val('pwProvider'),svc=val('pwService'),e=val('pwEmployee');
   if(!p||!svc||!e){error(t('اختاري مقدم الخدمة والخدمة والموظفة.','Choose provider, service and employee.'));return;}
   const date=val('pwDay'),time=val('pwTime');if(confirmAppointment&&(!date||!time)){error(t('حددي التاريخ والوقت.','Choose date and time.'));return;}
   const q=preview();if(val('pwPrice')&&!q){error(t('راجعي السعر والعمولة.','Check price and fee.'));return;}
   if(!confirmAppointment&&(!q||!quoteEdit)){error(t('أدخلي سعراً صحيحاً.','Enter a valid price.'));return;}
   if(!q&&!l?.total&&!confirm(t('السعر غير محدد. تأكيد الموعد فقط؟','Price is not set. Confirm appointment only?')))return;
   if(!q&&l?.total>0n){error(t('لا يمكن مسح السعر المسجل.','Cannot clear a saved price.'));return;}
   const payload={p_case_id:Number(c.id),p_revision:c.finance_revision,p_provider:p,p_service:svc,p_employee:e,p_appointment:confirmAppointment?new Date(date+'T'+time+':00+03:00').toISOString():null,p_quote:quoteEdit&&q?{total:F.format(q.total),type:val('pwType'),fee:val('pwFee')||'0'}:null};
   busy=true;d.querySelectorAll('button').forEach(b=>b.disabled=true);let persisted=false;
   try{const result=await ctx.save(payload);persisted=true;await ctx.afterSave(c.id,result,payload,confirmAppointment);dirty=false;close(true);busy=false;if(!confirmAppointment)open(c.id);}catch(ex){if(persisted){close(true);ctx.savedRefreshFailed();}else error(ctx.message(ex));}finally{busy=false;d.querySelectorAll('button').forEach(b=>b.disabled=false);}
  }
  if(el('pwConfirm'))el('pwConfirm').onclick=()=>save(true);
  if(el('pwQuoteSave'))el('pwQuoteSave').onclick=()=>save(false);
 }
 return {open};
}
const api={financeState,create};if(typeof module==='object'&&module.exports)module.exports=api;else root.PawWebsiteBookingUI=api;
})(typeof window==='object'?window:globalThis);
