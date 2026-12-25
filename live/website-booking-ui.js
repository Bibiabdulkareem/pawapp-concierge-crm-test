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
function canDiscardUnpriced(c,lines,authorized){
 if(!authorized||!c||!['website','booking_form_test'].includes(c.source)||!['new_request','client_contacted','provider_confirmed','doctor_confirmed'].includes(c.workflow_status)||!Number.isInteger(c.finance_revision)||c.finance_revision<0||c.client_paid||c.transport_client_paid||c.transport_provider_id)return false;
 const zero=v=>v==null||((typeof v==='number'||typeof v==='bigint'||typeof v==='string'&&/^0(?:\.0+)?$/.test(v))&&Number(v)===0);
 return ['total_amount','pawapp_amount','provider_amount','transport_total_amount','transport_pawapp_amount','transport_provider_amount','pawapp_received_from_provider','transport_pawapp_received_from_provider','main_paid_recorded','main_provider_paid','transport_paid_recorded','transport_provider_paid'].every(k=>zero(c[k]))&&(lines||[]).every(l=>!l.unknown&&!l.isPaid&&['total','paid','providerPaid','commissionReceived','ours','theirs'].every(k=>zero(l[k])));
}
function create(ctx){
 const {F,t,html,cash}=ctx;
 const W=root.PawWebsiteRequests;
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
  const editable=editStages.has(c.workflow_status),schedule=scheduleStages.has(c.workflow_status),quoteEdit=editable&&!fs.locked,canRecord=!['closed','cancelled'].includes(c.workflow_status)&&!!l&&ctx.canAct(l);
  const provider=prefill?.provider??c.provider_id,employee=prefill?.employee??c.employee_id??ctx.employee(),service=prefill?.service??c.service_id;
  const at=(prefill?.at??ctx.localInput(c.appointment_at))||'';
  const d=document.createElement('div');d.id='pawCompactWebsite';d.className='modalBg show';d.style.zIndex='2147483000';
  const title=t('استكمال طلب الموقع','Complete website booking');
  const stage=({new_request:t('طلب جديد','New request'),client_contacted:t('تم التواصل','Contacted'),provider_confirmed:t('موعد مؤكد','Confirmed appointment'),doctor_confirmed:t('موعد مؤكد','Confirmed appointment'),appointment_completed:t('تم تنفيذ الخدمة','Service completed'),payment_completed:t('اكتمل الدفع والتسوية','Payment and settlement complete'),closed:t('مغلقة','Closed'),cancelled:t('ملغاة','Cancelled')})[c.workflow_status]||c.workflow_status;
  const status=key=>({unpriced:t('السعر غير محدد','Not priced'),unpaid:t('لم يدفع','Unpaid'),partial:t('دفع جزئي','Partially paid'),unknown:t('غير مؤكد','Unconfirmed'),paid:t('تم الدفع','Paid'),awaiting_payment:t('بانتظار دفع العميل','Awaiting payment'),pending:t('لم تتم التسوية','Settlement pending'),settled:t('تمت التسوية','Settled'),review:t('تحتاج مراجعة','Review required')})[key];
  function ledger(line,label,actionId){const a=financeState(line);return '<div class="pw-ledger"><b>'+html(label)+'</b><div>'+html(t('حالة الدفع','Payment'))+' <strong>'+html(status(a.payment))+'</strong></div>'+(line&&line.total>0n?'<div>'+html(t('المدفوع','Paid amount'))+' <strong>'+html(cash(line.paid))+'</strong></div><div>'+html(t('المتبقي','Outstanding'))+' <strong>'+html(cash(line.unpaid))+'</strong></div>':'')+'<div>'+html(t('حالة التسوية','Settlement'))+' <strong>'+html(status(a.settlement))+'</strong></div>'+(line&&line.total>0n&&ctx.canAct(line)&&line.action?button(actionId,line.unknown?t('تأكيد دفع النقل','Confirm transport payment'):line.action==='client_paid'?t('تسجيل دفعة','Record payment'):t('تسجيل تسوية','Record settlement')):'')+'</div>';}
  const today=ctx.localDate();
  const moneyInput=id=>'<input id="'+id+'" type="number" min="0.001" step="0.001" inputmode="decimal" placeholder="0.000">';
  const dateInput=(id,value=today,min='')=>'<input id="'+id+'" type="date" value="'+html(value)+'" '+(min?'min="'+html(min)+'"':'')+'>';
  const methods=id=>'<select id="'+id+'"><option value="">'+html(t('اختاري الطريقة','Choose method'))+'</option><option>KNET</option><option value="كاش">'+html(t('كاش','Cash'))+'</option><option value="تحويل بنكي">'+html(t('تحويل بنكي','Bank transfer'))+'</option><option value="رابط دفع">'+html(t('رابط دفع','Payment link'))+'</option></select>';
  const row=(label,id,initial='—')=>'<div>'+html(label)+' <strong id="'+id+'">'+html(initial)+'</strong></div>';
  const financeFields='<div class="pw-ledger"><b>'+html(t('الدفع والتسوية','Payment & settlement'))+'</b>'+row(t('حالة الدفع المسجلة','Recorded payment status'),'pwPayStatus',status(fs.payment))+row(t('المدفوع سابقاً','Previously paid'),'pwPreviously',cash(l?.paid??0n))+row(t('المتبقي بعد الحفظ','Balance after saving'),'pwRemaining')+row(t('حالة التسوية المسجلة','Recorded settlement status'),'pwSettleStatus',status(fs.settlement))+(canRecord?'<div class="pw-grid" id="pwMoneyEntry" style="display:grid"><div class="pw-wide">'+field('pwPayMode',t('هل استلمتِ دفعة الآن؟','Payment received now?'),'<select id="pwPayMode"><option value="none">'+html(t('لا / استكمال لاحقاً','No / complete later'))+'</option><option value="full">'+html(t('دفع كامل المتبقي','Full balance received'))+'</option><option value="partial">'+html(t('دفعة جزئية','Partial payment'))+'</option></select>')+'</div><div id="pwPayFields" class="pw-wide pw-grid" hidden>'+field('pwPayAmount',t('المبلغ المستلم الآن','Amount received now'),moneyInput('pwPayAmount'))+field('pwRecipient',t('جهة الاستلام','Received by'),'<select id="pwRecipient"><option value="">'+html(t('اختاري جهة الاستلام','Choose recipient'))+'</option><option value="pawapp">PawApp</option><option value="provider">'+html(t('الدكتور / مقدم الخدمة','Doctor / provider'))+'</option></select>')+field('pwPayDate',t('تاريخ الدفع','Payment date'),dateInput('pwPayDate'))+field('pwPayMethod',t('طريقة الدفع','Payment method'),methods('pwPayMethod'))+'<div class="pw-wide" id="pwNextWrap" hidden>'+field('pwNextDue',t('موعد متابعة الدفعة القادمة','Next payment reminder'),dateInput('pwNextDue',c.client_due_date>=today?c.client_due_date:today,today))+'</div></div><div class="pw-wide" id="pwSettlementWrap" hidden>'+row(t('المستحق للتسوية','Settlement outstanding'),'pwSettlementDue')+'<p class="hint" id="pwSettleDirection"></p>'+field('pwSettleMode',t('هل تمت تسوية فعلية؟','Was a settlement actually made?'),'<select id="pwSettleMode"><option value="none">'+html(t('لا / استكمال لاحقاً','No / complete later'))+'</option><option value="yes">'+html(t('نعم، تمت فعلياً','Yes, actually recorded'))+'</option></select>')+'<div id="pwSettleFields" class="pw-grid" hidden>'+field('pwSettleAmount',t('المبلغ المسوّى الآن','Amount settled now'),moneyInput('pwSettleAmount'))+field('pwSettleDate',t('تاريخ التسوية','Settlement date'),dateInput('pwSettleDate'))+field('pwSettleMethod',t('طريقة التسوية','Settlement method'),methods('pwSettleMethod'))+field('pwSettleRef',t('مرجع التحويل (مطلوب)','Transfer reference (required)'),'<input id="pwSettleRef" type="text" maxlength="200" autocomplete="off">')+'</div></div></div>':'')+'<p class="hint">'+html(t('سجّلي المبالغ المستلمة والمسوّاة فعلياً فقط. يمكنك تأكيد الموعد واستكمال الحسابات لاحقاً.','Record only actual payments and settlements. Confirm the appointment and complete accounts later.'))+'</p></div>';
  d.innerHTML='<style>#pawCompactWebsite .modal{width:min(640px,100%);max-height:88dvh;overflow:auto;overscroll-behavior:contain;box-sizing:border-box}#pawCompactWebsite .pw-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}#pawCompactWebsite .pw-field{min-width:0;display:grid;gap:5px}#pawCompactWebsite :is(input,select,button,details){box-sizing:border-box;width:100%;max-width:100%;min-width:0}#pawCompactWebsite .pw-wide{grid-column:1/-1}#pawCompactWebsite .pw-ledger{background:#f3f6fa;padding:12px;border-radius:12px;margin-top:10px;display:grid;gap:8px}#pawCompactWebsite .pw-ledger>div{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}#pawCompactWebsite .pw-actions{display:grid;gap:8px;margin-top:12px}#pawCompactWebsite .pw-summary{overflow-wrap:anywhere}#pawCompactWebsite label{font-size:14px}#pawCompactWebsite .pw-field :is(input,select){min-height:46px;padding:10px 12px;border:1px solid #d5dfeb;border-radius:12px;background:#fff;color:#172c4f;font-size:16px;line-height:1.4}#pawCompactWebsite input[type=date],#pawCompactWebsite input[type=time]{display:block;appearance:auto;-webkit-appearance:auto;height:48px;min-height:48px}#pawCompactWebsite [hidden]{display:none!important}#pawCompactWebsite input::-webkit-date-and-time-value{text-align:start;min-width:0}#pawCompactWebsite details{margin-top:12px}#pawCompactWebsite summary{cursor:pointer;color:#19396f} @media(max-width:480px){#pawCompactWebsite .pw-grid{gap:10px}#pawCompactWebsite .pw-field:has(select){grid-column:1/-1}}</style><div class="modal" role="dialog" aria-modal="true" aria-label="'+html(title)+'"><div class="modalHead"><h3>'+html(title)+'</h3><button id="pwClose" class="close" type="button" style="width:auto" aria-label="'+html(t('إغلاق','Close'))+'">×</button></div><div class="pw-summary card" style="box-shadow:none"><b>'+html(c.client_name||'—')+'</b> · WEB-TEST-'+html(c.id)+'<div class="hint">'+html(stage)+' · '+html([c.client_phone,c.requested_service,c.pet_type,c.location].filter(Boolean).join(' · '))+'</div></div>'+(W?.requestDetails(c,t,html,true)||'')+'<section style="margin:12px 0"><h3>'+html(t('صور ومرفقات الطلب','Request photos and attachments'))+'</h3><div id="pwWebsiteAttachments" aria-live="polite"><p class="hint">'+html(t('جاري تحميل المرفقات...','Loading attachments...'))+'</p></div></section><h3>'+html(t('الحجز','Booking'))+'</h3><div class="pw-grid">'+field('pwProvider',t('الدكتور / مقدم الخدمة','Doctor / provider'),'<select id="pwProvider">'+options(s.providers||[],provider,t('اختاري مقدم الخدمة','Choose provider'))+'</select>')+field('pwService',t('الخدمة','Service'),'<select id="pwService"></select>')+field('pwEmployee',t('الموظفة المسؤولة','Assigned employee'),'<select id="pwEmployee">'+options(s.employees||[],employee,t('اختاري الموظفة','Choose employee'))+'</select>')+field('pwDay',t('التاريخ','Date'),'<input type="date" id="pwDay" value="'+html(at.slice(0,10))+'">')+field('pwTime',t('الوقت بتوقيت الكويت','Kuwait time'),'<input type="time" id="pwTime" value="'+html(at.slice(11,16))+'">')+'</div><h3>'+html(t('السعر والحصص','Price & shares'))+'</h3><div class="pw-grid">'+field('pwPrice',t('إجمالي الخدمة (د.ك)','Service total (KWD)'),'<input id="pwPrice" type="number" min="0.001" step="0.001" inputmode="decimal" value="'+html(prefill?.price??(l?.total>0n?F.format(l.total):''))+'">')+field('pwType',t('طريقة حصة PawApp','PawApp fee type'),'<select id="pwType"><option value="percent">%</option><option value="fixed">'+html(t('مبلغ ثابت','Fixed amount'))+'</option></select>')+field('pwFee',t('العمولة','Fee'),'<input id="pwFee" type="number" min="0" step="0.001" inputmode="decimal" value="'+html(prefill?.fee??c.fee_value??0)+'">')+'<div class="pw-wide pw-ledger"><div>'+html(t('حصة مقدم الخدمة','Provider share'))+' <strong id="pwProviderShare">—</strong></div><div>'+html(t('حصة PawApp','PawApp share'))+' <strong id="pwPawShare">—</strong></div><small id="pwQuoteHint" class="hint"></small></div></div>'+financeFields+(transport?'<details><summary>'+html(t('حساب النقل الإضافي','Additional transport account'))+'</summary>'+ledger(transport,t('النقل','Transport'),'pwTransportFinance')+'</details>':'')+'<details><summary>'+html(t('تفاصيل إضافية ومرفقات','Additional details and attachments'))+'</summary><p class="hint" style="white-space:pre-wrap;overflow-wrap:anywhere">'+html([c.breed,c.pet_age,c.reason].filter(Boolean).join(' · '))+'</p>'+button('pwFull',t('عرض وتعديل كل بيانات الحالة','Open full case details'))+'</details><p id="pwError" role="alert" style="color:#a4262c"></p><div class="pw-actions">'+(schedule?button('pwConfirm',t('حفظ وتأكيد الموعد والانتقال للتقويم','Save, confirm and open calendar'),true):'')+(editable||canRecord?button('pwQuoteSave',t('حفظ البيانات والحسابات','Save details and accounts'),!schedule):'')+(['provider_confirmed','doctor_confirmed'].includes(c.workflow_status)&&Date.parse(c.appointment_at)<=Date.now()?button('pwComplete',t('تم تنفيذ الخدمة','Service completed')):'')+(ctx.canDiscard?.(c)?'<button type="button" id="pwDiscardRequest" class="btn danger">'+html(t('حذف الطلب','Remove request'))+'</button>':'')+'</div></div>';
  document.body.append(d);
  const el=id=>d.querySelector('#'+id),val=id=>el(id).value;
  // Fetch only this verified case, after opening the modal; never prefetch private URLs in the queue.
  Promise.resolve().then(()=>ctx.listAttachments(c.id)).then(rows=>{
   if(d.isConnected&&ctx.canOpen(c)&&W)el('pwWebsiteAttachments').innerHTML=W.attachmentMarkup(rows,c.id,t,html);
  }).catch(()=>{if(d.isConnected)el('pwWebsiteAttachments').textContent=t('تعذر تحميل المرفقات. افتحي الطلب مرة أخرى للمحاولة.','Attachments could not be loaded. Reopen this request to retry.');});
  let dirty=!!prefill;
  const error=msg=>{el('pwError').textContent=msg;};
  function services(initial){const rows=(s.services||[]).filter(x=>String(x.provider_id)===val('pwProvider'));const selected=initial?(rows.find(x=>String(x.id)===String(service))||rows.find(x=>x.name===prefill?.serviceName))?.id:'';el('pwService').innerHTML=options(rows,selected,t('اختاري الخدمة','Choose service'));}
  el('pwType').value=prefill?.type||c.fee_type||'percent';
  function defaults(){const p=(s.providers||[]).find(x=>String(x.id)===val('pwProvider'));if(p&&quoteEdit){el('pwType').value=p.default_fee_type||'percent';el('pwFee').value=String(p.default_fee_value??0);}}
  function preview(){try{if(!val('pwPrice')){el('pwProviderShare').textContent='—';el('pwPawShare').textContent='—';el('pwQuoteHint').textContent=t('أدخلي السعر المتفق عليه.','Enter the agreed price.');return null;}const q=F.quote(val('pwPrice'),val('pwType'),val('pwFee')||'0');if(q.total<=0n)throw Error(t('السعر يجب أن يكون أكبر من صفر.','Price must be positive.'));el('pwProviderShare').textContent=cash(q.provider);el('pwPawShare').textContent=cash(q.paw);el('pwQuoteHint').textContent=fs.locked?t('السعر محمي بسبب دفعات أو تسويات مسجلة.','Price is protected by recorded payments or settlements.'):'';return q;}catch(e){el('pwProviderShare').textContent='—';el('pwPawShare').textContent='—';el('pwQuoteHint').textContent=ctx.message(e);return null;}}
  services(true);if(!prefill&&quoteEdit&&!(l?.total>0n)&&Number(c.fee_value||0)===0)defaults();
  if(canRecord&&l?.route&&['pawapp','provider'].includes(l.route)){el('pwRecipient').value=l.route;if(l.paid>0n)el('pwRecipient').disabled=true;}
  function financialPreview(q=preview()){
   const total=q?.total??0n,previous=l?.paid??0n,remaining=total>previous?total-previous:0n;
   const readAmount=id=>{try{return F.minor(val(id)||'0')}catch{return -1n}};
   let amount=0n,route=l?.route||'',due=0n;
   if(canRecord){
    const mode=val('pwPayMode');
    el('pwMoneyEntry').hidden=!(total>0n);
    el('pwPayMode').disabled=remaining===0n;
    if(remaining===0n)el('pwPayMode').value='none';
    el('pwPayFields').hidden=val('pwPayMode')==='none';
    el('pwNextWrap').hidden=val('pwPayMode')!=='partial';
    if(mode==='full'&&remaining>0n)el('pwPayAmount').value=F.format(remaining);
    el('pwPayAmount').readOnly=val('pwPayMode')==='full';
    if(val('pwPayMode')!=='none'&&remaining>0n){amount=readAmount('pwPayAmount');route=val('pwRecipient');}
    const valid=amount>=0n&&amount<=remaining,complete=total>0n&&valid&&previous+amount===total;
    if(complete&&q&&['pawapp','provider'].includes(route)){due=route==='pawapp'?q.provider-(l?.providerPaid??0n):q.paw-(l?.commissionReceived??0n);if(due<0n)due=0n;}
    el('pwSettlementWrap').hidden=!(complete&&due>0n);
    if(el('pwSettlementWrap').hidden)el('pwSettleMode').value='none';
    el('pwSettlementDue').textContent=cash(due);
    el('pwSettleDirection').textContent=route==='pawapp'?t('دفع مستحق الدكتور','Provider payout'):t('استلام حصة PawApp من الدكتور','PawApp commission received');
    el('pwSettleFields').hidden=val('pwSettleMode')!=='yes';
    if(val('pwSettleMode')==='yes'&&!el('pwSettleAmount').dataset.edited)el('pwSettleAmount').value=F.format(due);
    el('pwRemaining').textContent=total>0n&&valid?cash(remaining-amount):'—';
   }else el('pwRemaining').textContent=total>0n?cash(remaining):'—';
   return {total,previous,remaining,amount,route,due};
  }
  if(canRecord)el('pwSettleAmount').oninput=()=>{el('pwSettleAmount').dataset.edited='1';};
  financialPreview();
  for(const k of ['pwProvider','pwService'])el(k).disabled=!editable||fs.locked;
  el('pwEmployee').disabled=!editable;for(const k of ['pwDay','pwTime'])el(k).disabled=!schedule;
  for(const k of ['pwPrice','pwType','pwFee'])el(k).disabled=!quoteEdit;
  el('pwProvider').onchange=()=>{services(false);defaults();financialPreview();};
  d.addEventListener('input',()=>{dirty=true;financialPreview();});d.addEventListener('change',()=>{dirty=true;financialPreview();});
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
   if(!q&&l?.total>0n){error(t('لا يمكن مسح السعر المسجل.','Cannot clear a saved price.'));return;}
   const f=financialPreview(q);let payment=null,settlement=null;
   try{
    if(canRecord&&val('pwPayMode')!=='none'){
     if(!q||f.amount<=0n||f.amount>f.remaining||!['pawapp','provider'].includes(f.route)||!val('pwPayDate')||val('pwPayDate')>today||!val('pwPayMethod'))throw Error(t('راجعي المبلغ وجهة الاستلام وتاريخ وطريقة الدفع.','Check amount, recipient, payment date and method.'));
     if(val('pwPayMode')==='partial'&&(f.amount>=f.remaining||!val('pwNextDue')||val('pwNextDue')<today))throw Error(t('حددي دفعة جزئية أقل من المتبقي وموعد متابعتها.','Choose a partial amount below the balance and a reminder date.'));
     payment={amount:F.format(f.amount),recipient:f.route,date:val('pwPayDate'),method:val('pwPayMethod')};
     if(f.amount<f.remaining)payment.next_due_date=val('pwNextDue');
    }
    if(canRecord&&val('pwSettleMode')==='yes'){
     const amount=F.minor(val('pwSettleAmount')||'0');
     if(f.due<=0n||amount<=0n||amount>f.due||!val('pwSettleDate')||val('pwSettleDate')>today||!val('pwSettleMethod'))throw Error(t('راجعي مبلغ التسوية الفعلية وتاريخها وطريقتها.','Check actual settlement amount, date and method.'));
     if(!val('pwSettleRef').trim())throw Error(t('أدخلي مرجع التحويل الفعلي','Enter the actual transfer reference'));
     settlement={amount:F.format(amount),date:val('pwSettleDate'),method:val('pwSettleMethod'),reference:val('pwSettleRef').trim()};
    }
    if((payment||settlement)&&!confirm(t('تأكيد تسجيل المبالغ المستلمة والتسوية التي تمت فعلياً؟','Confirm recording actual received amounts and completed settlement?')))return;
   }catch(ex){error(ctx.message(ex));return;}
   const newAt=confirmAppointment?new Date(date+'T'+time+':00+03:00').toISOString():null;
   const sameDetails=String(c.provider_id||'')===p&&String(c.service_id||'')===svc&&String(c.employee_id||'')===e;
   const sameTime=newAt&&c.appointment_at&&Date.parse(newAt)===Date.parse(c.appointment_at);
   const alreadyConfirmed=['provider_confirmed','doctor_confirmed'].includes(c.workflow_status);
   const appointment=confirmAppointment&&!(sameTime&&sameDetails&&alreadyConfirmed)?newAt:null;
   const changedQuote=quoteEdit&&q&&(!sameDetails||F.minor(c.total_amount||0)!==q.total||c.fee_type!==val('pwType')||Number(c.fee_value||0)!==Number(val('pwFee')||0));
   const quote=changedQuote?{total:F.format(q.total),type:val('pwType'),fee:val('pwFee')||'0'}:null;
   if(!quote&&!appointment&&!payment&&!settlement){if(confirmAppointment&&sameTime&&alreadyConfirmed){busy=true;try{await ctx.afterSave(c.id,{id:c.id},{p_provider:p,p_service:svc,p_employee:e,p_appointment:null,p_quote:null},true);close(true);}catch(ex){error(ctx.message(ex));}finally{busy=false;}return;}error(t('لا توجد تعديلات للحفظ.','No changes to save.'));return;}
   const payload={p_case_id:Number(c.id),p_revision:c.finance_revision,p_provider:p,p_service:svc,p_employee:e,p_appointment:appointment,p_quote:quote,p_payment:payment,p_settlement:settlement};
   busy=true;d.querySelectorAll('button').forEach(b=>b.disabled=true);let persisted=false;
   try{const result=await ctx.save(payload);persisted=true;await ctx.afterSave(c.id,result,payload,confirmAppointment);dirty=false;close(true);busy=false;if(!confirmAppointment)open(c.id);}catch(ex){if(persisted){close(true);ctx.savedRefreshFailed();}else error(ctx.message(ex));}finally{busy=false;d.querySelectorAll('button').forEach(b=>b.disabled=false);}
  }
  if(el('pwConfirm'))el('pwConfirm').onclick=()=>save(true);
  if(el('pwQuoteSave'))el('pwQuoteSave').onclick=()=>save(false);
  if(el('pwDiscardRequest'))el('pwDiscardRequest').onclick=async()=>{
   if(busy||!ctx.canDiscard?.(c))return;
   if(!confirm(t('حذف الطلب من المتابعات والتقويم؟ سيبقى سجل الإلغاء للمراجعة.','Remove from follow-ups and calendar? Cancellation history is retained.')))return;
   busy=true;error('');d.querySelectorAll('button').forEach(b=>b.disabled=true);let saved=false;
   try{await ctx.discard(c.id,c.finance_revision);saved=true;close(true);await ctx.afterDiscard(c.id);}
   catch(ex){if(saved)ctx.savedRefreshFailed();else error(ctx.message(ex));}finally{busy=false;d.querySelectorAll('button').forEach(b=>b.disabled=false);}
  };
 }
 return {open};
}
function outstanding(c,lines){
 if(!c||['cancelled','closed'].includes(c.workflow_status))return [];
 const issues=[],main=(lines||[]).find(l=>l.component==='main');
 if(!c.provider_id||!c.service_id||!c.employee_id)issues.push('details');
 if(!main||main.total<=0n)issues.push('unpriced');
 for(const l of lines||[]){if(l.total<=0n)continue;if(l.issues.length)issues.push('review');if(l.unknown||!l.isPaid)issues.push('payment');else if(l.action==='provider_paid'||l.action==='commission_received'||l.ours>0n||l.theirs>0n)issues.push('settlement');}
 return [...new Set(issues)];
}
const api={financeState,outstanding,create,canDiscardUnpriced};if(typeof module==='object'&&module.exports)module.exports=api;else root.PawWebsiteBookingUI=api;
})(typeof window==='object'?window:globalThis);
