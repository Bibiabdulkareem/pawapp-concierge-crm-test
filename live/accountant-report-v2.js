/* Accountant month report v2: paid-only accounting register; source-sheet period for undated imports. */
(function(){
"use strict";
const E=id=>document.getElementById(id);
const F=()=>window.PawFinanceCore;
const money=n=>F().format(n==null?0n:n);
const t=(ar,en)=>window.PawI18n?.t(ar,en)??ar;
const fmt=n=>money(n)+' '+t('د.ك','DK');
const number=n=>Number(n||0);
const code=id=>"PAW-"+String(id).padStart(4,"0");
const sourceName=c=>c.source==="pet_information_form"?"Pet Information":"Concierge";
const affiliation=()=>window.PawProviderAffiliations;
const clinicOf=id=>affiliation()?.clinicFor(id)||"";
const monthEnd=m=>new Date(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5,7)),0)).toISOString().slice(0,10);
const isSheetOctober=c=>String(c.service_date||"")==="" && ["466","467","468","469"].includes(String(c.id)) && c.intake_details?.importSource==="DrMichael_staff_sheet_Oct2026";
let report=null,sequence=0,approving=false,approval=null;
function role(){return window.PAWAPP_AUTH?.access?.role||document.body.dataset.pawRole||"";}
function accountant(){return ["admin","accountant"].includes(role());}
function include(l,m){
 const c=l.raw||{},id=String(l.caseId);
 if(l.cancelled||id==="418"||l.total<=0n||!l.isPaid||!["pawapp","provider"].includes(l.route))return false;
 if(c.service_date && String(c.service_date).slice(0,7)===m)return true;
 return m==="2026-10" && isSheetOctober(c);
}
// Share the existing, unchanged accounting eligibility rule with read-only analytics.
window.PawAccountingPaidScope=Object.freeze({
 include,
 monthOf:l=>l.raw?.service_date?String(l.raw.service_date).slice(0,7):isSheetOctober(l.raw||{})?"2026-10":null
});
function tally(snap,settlements,month){
 const cats=new Map((snap.providers||[]).map(p=>[String(p.id),p.name]));
 const services=new Set((snap.services||[]).map(x=>String(x.provider_id)+"|"+String(x.id)));
 const paid=F().allLines(snap.cases||[]).filter(l=>include(l,month));
 const groups=new Map(),reviews=[];
 for(const l of paid){
   const c=l.raw||{},id=l.providerId||"missing";
   if(!groups.has(id))groups.set(id,{id,name:cats.get(id)||"مقدم خدمة غير محدد",lines:[],review:false});
   const g=groups.get(id);g.lines.push(l);
   if(id==="missing"){g.review=true;reviews.push([code(l.caseId),l.client,g.name,"مقدم الخدمة غير محدد"]); }
   if(l.issues.length){g.review=true;reviews.push([code(l.caseId),l.client,g.name,"مراجعة مالية: "+l.issues.join(", ")]);}
   if(l.component==="main"&&c.provider_id&&(!c.service_id||!services.has(String(c.provider_id)+"|"+String(c.service_id)))){
     g.review=true;reviews.push([code(l.caseId),l.client,g.name,"الخدمة غير مربوطة بمقدم الخدمة"]);
   }
   if(!c.service_date){reviews.push([code(l.caseId),l.client,g.name,"شهر المحاسبة أكتوبر من شيت د. ميشيل؛ تاريخ تنفيذ الخدمة غير معروف"]); }
 }
 const approved=(settlements||[]).filter(x=>x.period_from<=monthEnd(month)&&x.period_to>=month+"-01");
 for(const g of groups.values()){
   g.summary=F().summarize(g.lines);
   g.approved=approved.filter(x=>String(x.provider_id)===g.id);
 }
 const ordered=[...groups.values()].sort((a,b)=>a.name.localeCompare(b.name,"ar"));
 return {month,paid,groups:ordered,totals:F().summarize(paid),reviews,approved,cats,snap};
}
function reconcileMonth(snap,month,paid){
 const lines=F().allLines(snap.cases||[]);
 const dated=lines.filter(l=>!l.cancelled&&String(l.date||'').slice(0,7)===month);
 const key=l=>l.caseId+':'+l.component;
 const included=new Set(paid.map(key));
 const excluded=dated.filter(l=>!included.has(key(l)));
 const additional=paid.filter(l=>String(l.date||'').slice(0,7)!==month);
 const reasons={unpaid:[],unknownRoute:[],unpriced:[],other:[]};
 for(const l of excluded){
  const k=l.total<=0n?'unpriced':!l.isPaid?'unpaid':!['pawapp','provider'].includes(l.route)?'unknownRoute':'other';
  reasons[k].push(l);
 }
 const base=F().summarize(dated),removed=F().summarize(excluded),added=F().summarize(additional),result=F().summarize(paid);
 return {base,removed,added,result,reasons:Object.fromEntries(Object.entries(reasons).map(([k,v])=>[k,F().summarize(v)])),matched:['total','paw','provider'].every(k=>base[k]-removed[k]+added[k]===result[k])};
}
function renderReconciliation(s){
 const target=E("pawAccountCards");if(!target)return;
 let host=E("pawAccountReconciliation");if(!host){host=document.createElement("section");host.id="pawAccountReconciliation";host.className="card";host.style.margin="12px 0";target.after(host);}
 host.replaceChildren();
 const add=(tag,value,parent=host)=>{const n=document.createElement(tag);n.textContent=String(value);parent.appendChild(n);return n;};
 const r=reconcileMonth(s.snap,s.month,s.paid);
 add("h3",t("مطابقة الداشبورد مع التقرير المحاسبي","Dashboard to accounting reconciliation"));
 add("p",t("المقارنة لنفس شهر الخدمة دون فلاتر الشركة أو الخدمة. التقرير يشمل الخدمات المسددة ذات جهة دفع محددة، وفق قواعد التقرير الحالية. ليست مطابقة بنكية.","Comparison for the same service month, without provider or service filters. The report includes fully paid services with a specified payment recipient, under existing report rules. Not bank reconciliation.")).className="hint";
 const wrap=add("div","");wrap.style.overflowX="auto";const table=add("table","",wrap);table.style.minWidth="520px";
 const head=add("tr","",table);for(const v of [t("البند","Item"),t("بنود الخدمة والنقل","Service and transport items"),t("قيمة الخدمات","Service value"),t("حصة PawApp","PawApp share")])add("th",v,head);
 const rows=[
 [t("إجمالي الداشبورد للشهر","Dashboard month total"),r.base],
 [t("ناقص: المستبعد من التقرير","Less: excluded from report"),r.removed],
 [t("منها: غير مسددة بالكامل","Of which: not fully paid"),r.reasons.unpaid],
 [t("منها: جهة الدفع غير محددة","Of which: unspecified payment recipient"),r.reasons.unknownRoute],
 [t("منها: غير مسعرة","Of which: unpriced"),r.reasons.unpriced],
 [t("منها: استثناءات أخرى","Of which: other exclusions"),r.reasons.other],
 [t("زائد: استثناءات الفترة التاريخية","Add: historical period exceptions"),r.added],
 [t("إجمالي التقرير","Accounting report total"),r.result]];
 for(const [label,a] of rows){const tr=add("tr","",table);for(const v of [label,a.lineCount,fmt(a.total),fmt(a.paw)])add("td",v,tr);}
 add("p",r.matched?t("القيمة والحصص متطابقة حسابياً بعد توضيح الاستثناءات. لا يعني ذلك اعتماد السجلات أو الدفع.","Amounts and shares reconcile after exclusions and additions. This does not approve records or payments."):t("فرق حسابي يحتاج مراجعة.","Arithmetic difference requires review.")).style.color=r.matched?"#166534":"#b42318";
}
function settlementLabel(g){
 const outstanding=g.summary.ours+g.summary.theirs;
 if(outstanding>0n)return t("تسوية مفتوحة");
 if(g.approved.length)return t("إقفال الشهر معتمد");
 if(g.lines.some(l=>l.isPaid))return t("مقفلة — تم دفع حصص الجهة بالكامل");
 return t("لا توجد مستحقات");
}
function card(name,value){return '<div class="card stat" style="min-width:0"><span>'+t(name)+'</span><b style="font-size:clamp(14px,2vw,20px)">'+value+'</b></div>';}
function renderView(s){
 const sum=s.totals;
 const undatedIncluded=new Set(s.paid.filter(l=>!l.date).map(l=>l.caseId)).size;
 E("pawAccountStatus").textContent=t("شهر ","Month ")+s.month+t(" | عمليات مسددة فقط، Concierge وPet Information معاً. عمليات بلا تاريخ مدرجة وفق الاستثناء التاريخي: "," | Paid bookings only, Concierge and Pet Information combined. Undated bookings included under the historical exception: ")+undatedIncluded;
 E("pawAccountCards").innerHTML=[
 card("العمليات المدفوعة",sum.caseCount),card("إجمالي الخدمات",fmt(sum.total)),
 card("حصة باو أب",fmt(sum.paw)),card("حصة مقدمي الخدمات",fmt(sum.provider)),
 card("تحصيل العملاء المسجل",fmt(sum.paid)),card("تم دفعه لمقدمي الخدمات",fmt(sum.providerPaid)),
 card("لنا على الجهات",fmt(sum.ours)),card("للجهات علينا",fmt(sum.theirs))].join("");
 renderReconciliation(s);
 E("pawAccountStats").textContent=t("هذا تقرير محاسبي للعمليات المدفوعة فقط. الطلبات بلا سعر أو بلا دفع، ومنها عبدالله عند سندباد، موجودة بالمتابعات لكنها غير محتسبة. لا يجوز اعتبار السجلات غير المتحققة تحصيلاً بنكياً.");
 const tbody=E("pawAccountCompanies");tbody.replaceChildren();
 for(const g of s.groups){
  const tr=document.createElement("tr");
  for(const v of [g.name,g.summary.caseCount,money(g.summary.total),money(g.summary.paw),money(g.summary.provider),money(g.summary.providerPaid),money(g.summary.commissionReceived),money(g.summary.ours),money(g.summary.theirs)]){
   const td=document.createElement("td");td.textContent=String(v);tr.appendChild(td);
  }
  const nameCell=tr.firstElementChild;
  const clinic=clinicOf(g.id);
  if(nameCell&&clinic){
    const tag=document.createElement("span");tag.className="paw-clinic-label";tag.textContent=t("تابع لعيادة ","Affiliated clinic: ")+clinic.replace('عيادة ','');
    nameCell.appendChild(tag);
  }
  let td=document.createElement("td");td.textContent=settlementLabel(g)+(g.review?" • "+t("مراجعة بيانات الخدمة"):"");tr.appendChild(td);
  td=document.createElement("td");
  const due=g.summary.ours+g.summary.theirs;
  if(accountant()&&!g.review&&g.id!=="missing"&&due>0n&&!g.approved.length){
    for(const [direction,amount] of [["pawapp_to_provider",g.summary.theirs],["provider_to_pawapp",g.summary.ours]]){
      if(amount<=0n)continue;
      const b=document.createElement("button");b.type="button";b.className="btn primary";b.style.margin="2px";b.textContent=t("اعتماد ","Approve ")+fmt(amount);
      b.addEventListener("click",()=>openApproval(g,direction,amount));td.appendChild(b);
    }
  }
  if(g.id!=="missing"){
    const btn=document.createElement("button");btn.type="button";btn.className="btn soft";btn.style.margin="2px";btn.textContent=t("تفاصيل");
    btn.addEventListener("click",()=>window.pawOpenMonthlyProvider?.(g.id,s.month,"all"));td.appendChild(btn);
  }
  tr.appendChild(td);tbody.appendChild(tr);
 }
 const review=E("pawAccountReview");review.replaceChildren();
 if(!s.reviews.length){review.textContent=t("لا توجد ملاحظات على العمليات المدفوعة في هذا الشهر.");return;}
 const wrap=document.createElement("div");wrap.style.overflowX="auto";
 const table=document.createElement("table");table.style.minWidth="640px";
 const header=document.createElement("tr");
 for(const t of ["العملية","العميل","الجهة","الملاحظة"]){const th=document.createElement("th");th.textContent=window.PawI18n?.t(t)??t;header.appendChild(th);}
 const thead=document.createElement("thead");thead.appendChild(header);table.appendChild(thead);
 const body=document.createElement("tbody");
 for(const item of s.reviews){const tr=document.createElement("tr");for(const value of item){const td=document.createElement("td");td.textContent=String(value);tr.appendChild(td);}body.appendChild(tr);}
 table.appendChild(body);wrap.appendChild(table);review.appendChild(wrap);
}
async function fresh(){
 const client=window.PAWAPP_AUTH?.client;
 if(!client||!F())throw Error("سجلي الدخول أولاً ثم حدّثي الصفحة.");
 const [a,b]=await Promise.all([client.rpc("test_finance_snapshot"),client.from("test_provider_period_settlements").select("id,provider_id,period_from,period_to,direction,status,amount,paid_at,method,reference")]);
 if(a.error)throw Error(a.error.message);
 if(b.error)throw Error(b.error.message);
 return [a.data,b.data||[]];
}
async function show(){
 const month=E("pawAccountMonth")?.value||"";
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return;
 const n=++sequence;
 E("pawAccountExport").disabled=true;
 E("pawAccountStatus").textContent=t("جاري احتساب العمليات المدفوعة وتسويات جميع الجهات...");
 try{
   const [snap,periods]=await fresh();
   if(n!==sequence)return;
   report=tally(snap,periods,month);
   renderView(report);E("pawAccountExport").disabled=false;
 }catch(err){
   if(n!==sequence)return;
   report=null;
   E("pawAccountStatus").textContent=t("تعذر فتح تقرير الشهر: ","Unable to open monthly report: ")+String(err.message||err);
   E("pawAccountCompanies").replaceChildren();E("pawAccountCards").replaceChildren();E("pawAccountReconciliation")?.remove();
 }
}
window.pawAccountantRender=show;
document.addEventListener("paw-language-change",()=>{if(report&&E("reports")?.classList.contains("active")&&!document.querySelector(".modalBg.show"))renderView(report);});
function safe(v){if(typeof v==="number")return v;const s=String(v??"");return /^\s*[=+@-]/.test(s)?"'"+s:s;}
window.pawAccountantExportExcel=function(){
 if(!accountant())return;
 const s=report;
 if(!s||s.month!==E("pawAccountMonth").value)return alert(t("اعرضي الشهر أولاً","Open the month first"));
 if(!window.PawReportExport)return alert(t("حدثي الصفحة لإتاحة التصدير","Refresh the page to enable export"));
 const nums=g=>[g.summary.caseCount,...["total","paw","provider","paid","providerPaid","commissionReceived","ours","theirs"].map(k=>number(money(g.summary[k])))];
 const head=["الجهة","العيادة التابعة لها","عدد العمليات المدفوعة","إجمالي الخدمات (د.ك)","حصة باو أب (د.ك)","حصة مقدم الخدمة (د.ك)","تحصيل العملاء المسجل (د.ك)","المحوّل لمقدم الخدمة (د.ك)","عمولة محصلة من الجهة (د.ك)","لباو أب على الشركة (د.ك)","للشركة على باو أب (د.ك)","حالة الاعتماد"].map(x=>t(x));
 const summary=[[t("تقرير محاسب PawApp"),s.month],[t("عمليات مسددة فقط. الحالات المكررة والتجريبية والملغاة غير محتسبة. السجلات بلا تاريخ خدمة مُدرجة حسب فترة الشيت المعلنة.")],head,
  ...s.groups.map(g=>[g.name,clinicOf(g.id)||"—",...nums(g),settlementLabel(g)+(g.review?" • "+t("مراجعة بيانات الخدمة"):"")]),
  [t("الإجمالي"),"",...nums({summary:s.totals}),""]];
 const details=[["العملية","شهر المحاسبة","تاريخ الخدمة الفعلي","مصدر العملية","مقدم الخدمة","العيادة التابعة لها","العميل","رقم الهاتف","الخدمة","المكون","الإجمالي د.ك","حصة باو أب د.ك","حصة الجهة د.ك","سداد العميل المسجل د.ك","استلم من العميل","المدفوع لمقدم الخدمة د.ك","عمولة محصلة د.ك","لنا على الجهة د.ك","للجهة علينا د.ك","ملاحظة"].map(x=>t(x)),
 ...s.paid.map(l=>{
   const c=l.raw||{};
   return [code(l.caseId),s.month,c.service_date||"غير معروف — شهر المحاسبة من شيت د. ميشيل",sourceName(c),s.cats.get(l.providerId)||"غير محدد",clinicOf(l.providerId)||"—",l.client,l.phone,l.service,l.component,...["total","paw","provider","paid"].map(k=>number(money(l[k]))),l.route==="pawapp"?"باو أب":"الجهة",...["providerPaid","commissionReceived","ours","theirs"].map(k=>number(money(l[k]))),c.service_date?"":"التاريخ الفعلي غير معروف، ليس تاريخ 31 أكتوبر"]})
 ];
 const checks=[["العملية","العميل","الجهة","ملاحظة"].map(x=>t(x)),...s.reviews];
 const approvals=[["الجهة","العيادة التابعة لها","الاتجاه","من","إلى","المبلغ د.ك","المرجع","تاريخ الدفع","حالة الاعتماد"].map(x=>t(x)),...s.approved.map(x=>[s.cats.get(String(x.provider_id))||"غير محدد",clinicOf(x.provider_id)||"—",x.direction,x.period_from,x.period_to,number(x.amount),x.reference,x.paid_at,x.status])];
 const sheets=[
 {name:t("ملخص الشركات","Company summary"),rows:summary,headerRow:2,totalRow:summary.length-1,mergeNote:true,freezeCols:2,moneyCols:[3,4,5,6,7,8,9,10],statusCol:11,widths:[30,27,17,21,21,21,22,22,21,21,21,36]},
 {name:t("العمليات المدفوعة","Paid cases"),rows:details,moneyCols:[10,11,12,13,15,16,17,18],widths:[16,15,19,23,30,27,30,19,33,16,20,20,20,20,20,20,20,20,20,42]},
 {name:t("مراجعة المحاسب","Accountant review"),rows:checks,widths:[16,30,30,65]},
 {name:t("التسويات المعتمدة","Approved settlements"),rows:approvals,moneyCols:[5],statusCol:8,widths:[30,27,25,17,17,20,25,23,24]}];
 try{window.PawReportExport.save(window.PawReportExport.workbook(sheets.map(x=>({...x,rows:x.rows.map(r=>r.map(safe))})),window.PawI18n?.language!=="en"),"PawApp-Accounting-"+s.month+".xlsx");}
 catch(err){console.error("Accounting export failed",err);alert(t("تعذر تنزيل ملف Excel. حاولي مرة أخرى.","Unable to download Excel. Please try again."));}
};
function openApproval(g,direction,amount){
 if(!accountant()||g.review||amount<=0n||!report)return;
 approval={provider:g.id,direction,amount,month:report.month,from:report.month+"-01",to:monthEnd(report.month)};
 E("pawAccountingSettleTitle").textContent=(direction==="pawapp_to_provider"?t("تحويل باو أب إلى ","PawApp transfer to "):t("تحصيل باو أب من ","PawApp collection from "))+g.name+" — "+fmt(amount);
 E("pawAccountingSettleHelp").textContent=t("اعتمدي التسوية فقط بعد التأكد أن المبلغ دُفع أو حُصّل فعلاً. رقم المرجع اختياري؛ إذا ما عندج رقم، تُسجّل التسوية كتأكيد داخلي من حساب المحاسب، وليس كإيصال بنكي.");
 E("pawAccountingSettleRef").value="";E("pawAccountingSettleDate").value="";E("pawAccountingSettleMethod").value="";
 E("pawAccountingSettleModal").classList.add("show");
}
window.pawAccountantCloseSettlement=function(){if(approving)return;approval=null;E("pawAccountingSettleModal").classList.remove("show");};
window.pawAccountantConfirmSettlement=async function(){
 if(!approval||approving||!accountant())return;
 const p=approval,method=E("pawAccountingSettleMethod").value,reference=E("pawAccountingSettleRef").value.trim()||"بدون مرجع خارجي - تسوية مؤكدة داخل النظام",date=E("pawAccountingSettleDate").value;
 const today=new Date(Date.now()+3*3600000).toISOString().slice(0,10);
 if(!method||!date||date>today)return alert("سجلي طريقة التسوية وتاريخ الدفع أو توثيق التسوية السابقة.");
 if(!confirm("هل تؤكدين أن المبلغ "+fmt(p.amount)+" دُفع أو حُصّل فعلاً؟\n"+(reference.startsWith("بدون مرجع خارجي")?"بدون رقم تحويل خارجي؛ سيتم حفظ تأكيد المحاسب داخلياً.":"مرجع: "+reference)))return;
 approving=true;E("pawAccountingSettleSave").disabled=true;
 try{
  const [data,periods]=await fresh(),now=tally(data,periods,p.month),g=now.groups.find(g=>g.id===p.provider);
  if(!g||g.review||g.approved.some(x=>x.direction===p.direction))throw Error("تحتاج الجهة مراجعة أو أن التسوية معتمدة مسبقاً.");
  const curr=p.direction==="pawapp_to_provider"?g.summary.theirs:g.summary.ours;
  if(curr!==p.amount)throw Error("تغير المبلغ؛ أعيدي فتح التقرير.");
  const res=await window.PAWAPP_AUTH.client.rpc("test_confirm_provider_period_settlement",{p_provider:p.provider,p_from:p.from,p_to:p.to,p_direction:p.direction,p_method:method,p_reference:reference,p_paid_at:date,p_expected:number(money(p.amount))});
  if(res.error)throw Error(res.error.message);
  E("pawAccountingSettleModal").classList.remove("show");approval=null;await show();alert("تم اعتماد التسوية بنجاح.");
 }catch(e){alert("لم تعتمد التسوية: "+String(e.message||e));}
 finally{approving=false;E("pawAccountingSettleSave").disabled=false;}
};
})();