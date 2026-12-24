(function(){
  'use strict';
  const originalFetch = window.fetch.bind(window);
  const tableMap = {
    'employees':'test_employees',
    'providers':'test_providers',
    'services':'test_services',
    'cases':'test_cases',
    'settlements':'test_settlements',
    'client_payments':'test_client_payments',
    'installment_schedule':'test_installment_schedule',
    'followups':'test_followups',
    'activity_log':'test_activity_log',
    'case_attachments':'test_case_attachments'
  };

  const LIVE_PROJECT_URL = 'https://faireklbtnbcvvgiyyxd.supabase.co';
  const LIVE_PUBLIC_KEY = 'sb_publishable_cdvwsXxtfGu2xmE-NZQyBw_7CAglBch';
  window.fetch = function(input, init){
    let url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
    const method = String((init && init.method) || (typeof input !== 'string' && input && input.method) || 'GET').toUpperCase();
    if (url && url.indexOf('/rest/v1/') !== -1) {
      if (new URL(url, location.href).origin !== LIVE_PROJECT_URL) {
        return Promise.reject(new Error('LIVE can only use the live database'));
      }
      const token = window.PAWAPP_AUTH?.session?.access_token;
      const headers = new Headers((init&&init.headers)||(typeof input!=='string'&&input&&input.headers)||{});
      headers.set('apikey',LIVE_PUBLIC_KEY);
      headers.set('Authorization',token?'Bearer '+token:'Bearer '+LIVE_PUBLIC_KEY);
      const rpcName = (url.match(/\/rest\/v1\/rpc\/([a-z0-9_]+)(?:[?#]|$)/i)||[])[1]||'';
      const accountantFinanceRPC = document.body?.dataset.pawRole === 'accountant'
        && method === 'POST'
        && ['test_finance_snapshot','test_finance_action','test_confirm_provider_period_settlement','test_confirm_zero_balance_period'].includes(rpcName);
      const readOnlySnapshotRPC = document.body?.dataset.pawRole === 'read_only'
        && method === 'POST' && rpcName === 'test_finance_snapshot';
      if (document.body && ['read_only','accountant'].includes(document.body.dataset.pawRole)
          && !['GET','HEAD'].includes(method) && !accountantFinanceRPC && !readOnlySnapshotRPC) {
        return Promise.resolve(new Response(JSON.stringify({message:'Read only access'}),{
          status:403,headers:{'Content-Type':'application/json'}
        }));
      }
      for (const [from,to] of Object.entries(tableMap)) {
        url = url.replace('/rest/v1/' + from, '/rest/v1/' + to);
      }
      if (typeof input === 'string')return originalFetch(url,{...(init||{}),headers});
      const request = new Request(input,{...(init||{}),headers});
      return originalFetch(new Request(url,request));
    }
    return originalFetch(input,init);
  };


  const script = document.createElement('script');
  script.src = 'legacy-app.js?v=pawapp-live-isolated-20261214-draft';
  script.onload = function(){
    // Direct customer search by name, phone, or linked operation.
    const normalizeClientSearch=value=>String(value??'').normalize('NFKC').toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه')
      .replace(/[^\p{L}\p{N}]/gu,'');
    const customerSearchMatches=(query,values)=>{
      const key=normalizeClientSearch(query);
      if(!key)return true;
      const digits=String(query??'').replace(/\D/g,'');
      return values.some(value=>{
        const raw=String(value??'');
        return normalizeClientSearch(raw).includes(key) || (digits.length>=4 && raw.replace(/\D/g,'').includes(digits));
      });
    };
    window.deleteCaseFromOperations=async function(caseId){
      if(!(['admin','operations'].includes(window.PAWAPP_AUTH?.access?.role||''))){alert('الحذف متاح للـ Admin و Operations فقط');return;}
      const row=db.cases.find(x=>String(x.id)===String(caseId));if(!row)return;
      const code='PAW-'+String(caseId).padStart(4,'0');
      if(Number(caseId)===352||Number(caseId)===353){
        alert('حذف عمليات أكتوبر التاريخية غير متاح من واجهة LIVE حفاظاً على التسويات.');return;
      }
      // Prevent orphaning approved provider-period settlements. Do not delete linked cases.
      const {data:linked,error:linkedError}=await window.PAWAPP_AUTH.client
        .from('test_provider_period_settlements')
        .select('id,amount,period_from,period_to,case_ids')
        .contains('case_ids',[Number(caseId)]);
      if(linkedError){alert('تعذر التحقق من التسويات المرتبطة؛ تم إيقاف الحذف لحماية الحسابات.');return;}
      if(linked?.length){alert('لا يمكن حذف '+code+' لأن عليها تسوية معتمدة. يلزم إلغاء التسوية التجريبية ومراجعة أثرها المالي أولاً. لم تُحذف أي بيانات.');return;}
      const {data:overlaps,error:overlapError}=await window.PAWAPP_AUTH.client
        .from('test_provider_period_settlements')
        .select('id,amount')
        .eq('provider_id',row.provider_id||row.providerId)
        .lte('period_from',row.service_date)
        .gte('period_to',row.service_date);
      if(overlapError){alert('تعذر فحص الفترة المالية؛ تم إيقاف الحذف.');return;}
      if(overlaps?.length){alert('لا يمكن حذف '+code+' قبل مراجعة التسوية المعتمدة لنفس الفترة. لم تُحذف أي بيانات.');return;}
      const full=confirm('حذف '+code+'\\n\\nموافق: حذف العملية وجميع مبالغها ودفعات العميل وتسويات مقدم الخدمة من LIVE، وإعادة احتساب الإحصائيات.\\n\\nإلغاء: عدم حذف أي شيء، للحفاظ على الحسابات المالية.\\n\\nتنبيه: لا يمكن حذف العملية وحدها مع إبقاء مبالغها في التقارير بدون أرشفة مالية مستقلة.');
      if(!full)return;
      const verify=prompt('للتأكيد النهائي على حذف العملية مع كل مبالغها، اكتبي رقم العملية '+code);
      if(verify!==code){if(verify!==null)alert('لم يتم الحذف: رقم التأكيد غير مطابق');return;}
      try{
        if(row.source!=='booking_form_test'){alert('الحذف المالي الشامل متاح حالياً لطلبات نموذج LIVE فقط. بقية العمليات لم يتم تعديلها.');return;}
        const {data,error}=await window.PAWAPP_AUTH.client.rpc('test_delete_case_with_finance',{p_case_id:Number(caseId)});
        if(error)throw error;
        closeModal('completeCaseModal');
        await loadData();
        if(typeof window.PawFinanceInstall==='function')await window.PawFinanceInstall();
        if(typeof renderCases==='function')renderCases();
        if(typeof renderCRM==='function')renderCRM();
        if(typeof renderDashboard==='function')renderDashboard();
        alert('تم حذف '+code+' مع سجلات الدفع والتسوية المرتبطة به من LIVE. تم تحديث البيانات المعروضة.');
      }catch(e){console.error(e);alert('لم يتم الحذف: '+(e.message||'تعذر إكمال العملية'));}
    };

function testSettlementState(c){const d=String(c.service_date||'').slice(0,10);if(d>='2026-07-01'&&d<'2026-10-01')return 'تمت التسوية';if(!c.client_paid||!c.client_paid_to)return 'تحتاج مراجعة';return 'Pending';}
    window.renderCases = function(){
      const q=(document.getElementById('caseSearch')?.value||'').trim();
      const sf=document.getElementById('caseStatusFilter')?.value||'all';
      const pf=document.getElementById('caseProviderFilter')?.value||'all';
      let h='';
      db.cases.slice().reverse().forEach(c=>{
        const pr=byProvider(c.providerId);
        const staffMeta=c.intake_details||{};
        const staffServices=Array.isArray(staffMeta.staff_requested_services)?staffMeta.staff_requested_services:[];
        const staffDate=String(staffMeta.staff_schedule_date||'');
        const staffName=String(staffMeta.staff_listed_name||'');
        const staffPhone=String(staffMeta.staff_listed_phone||'');
        const staffDuplicate=staffMeta.staff_same_phone_repeat_review===true;
        const hay=['PAW-'+String(c.id).padStart(4,'0'),c.client_name,c.client_phone,c.staff,pr.name,c.service,c.pet_type,c.breed,sourceLabel(c.source),workflowLabel(c.workflow_status),staffName,staffPhone,staffDate,staffMeta.staff_listed_area||'',...staffServices].join(' ').toLowerCase();
        const clientPaid=clientRem(c)<=0.0001 && Number(c.total_amount||0)>0;
        const vendorPaid=rem(c)<=0.0001 && Number(c.provider_amount||0)>0;
        let companyStatus='بانتظار دفع العميل',companyStatusClass='pending';
        if(clientPaid&&c.client_paid_to==='provider'){
          if(v2CollectFromProvider(c)>0.0001){companyStatus='استلمت من العميل • حصة PawApp مستحقة';companyStatusClass='pending';}
          else{companyStatus='استلمت من العميل • مكتمل';companyStatusClass='paid';}
        }else if(clientPaid&&c.client_paid_to==='pawapp'){
          if(v2PayProvider(c)>0.0001){companyStatus='مستحق للشركة';companyStatusClass='pending';}
          else{companyStatus='تم تحويل مستحق الشركة';companyStatusClass='paid';}
        }else if(clientPaid&&!c.client_paid_to){companyStatus='حددي دفع لمن';companyStatusClass='unpaid';}
        if(c.workflow_status==='cancelled' && normalizeClientSearch(q)!==normalizeClientSearch('PAW-'+String(c.id).padStart(4,'0')))return;
        if(q&&!customerSearchMatches(q,[hay,c.client_name,c.client_phone,staffName,staffPhone]))return;
        // Direct lookup should not silently inherit a previously selected filter.
        if(!q && pf!=='all'&&c.providerId!==pf)return;
        if(!q && sf==='client_unpaid'&&clientPaid)return;
        if(!q && sf==='client_paid'&&!clientPaid)return;
        const providerOutstanding=clientPaid&&c.client_paid_to==='pawapp'&&v2PayProvider(c)>0.0001;
        if(!q && sf==='vendor_unpaid'&&!providerOutstanding)return;
        if(!q && sf==='vendor_paid'&&providerOutstanding)return;
        const yesNo=v=>v===true?'نعم':v===false?'لا':'—';
        const missing=!c.providerId||!c.service||Number(c.total_amount||0)<=0||!c.pet_type||!c.location;
        const dueTxt=!clientPaid&&c.client_due_date?c.client_due_date:'—';
        h+=`<tr>
          <td>PAW-${String(c.id).padStart(4,'0')}</td>
          <td>${esc(c.client_name)}${staffName&&staffName.toLowerCase()!==String(c.client_name||'').trim().toLowerCase()?'<div class="hint">اسم القائمة: '+esc(staffName)+'</div>':''}</td>
          <td>${esc(c.pet_type||'—')}</td>
          <td>${esc(c.breed||'—')}</td>
          <td>${yesNo(c.vaccinated)}</td>
          <td>${yesNo(c.microchipped)}</td>
          <td>${esc(pr.name)}</td>
          <td>${staffServices.length?
              '<div style="font-weight:700;line-height:1.5;white-space:normal;min-width:215px;color:#163d77">حسب قائمة الموظفة: '+esc(staffServices.join(' + '))+'</div>'+
              '<div class="hint">نوع العملية المسجل: '+esc(c.service||c.requested_service||'—')+' • بدون إضافة رسوم نقل</div>'
              :esc(c.service||c.requested_service||'—')}
          ${staffDate&&String(c.service_date||'')!==staffDate?'<div class="hint">موعد القائمة: '+esc(staffDate)+'؛ راجعي تاريخ التنفيذ</div>':''}
          ${staffDuplicate?'<div class="hint" style="color:#a15d00">سجل مشابه: PAW-'+String(staffMeta.staff_repeat_peer_case_id||'').padStart(4,'0')+' — يحتاج تدقيق، لا تحذفي</div>':''}
          ${transportDashboardHtml(c)}</td>
          <td>${money(c.amount)}</td>
          <td>${money(paw(c))}</td>
          <td>${money(due(c))}</td>
          <td><span class="status ${clientPaid?'paid':'unpaid'}">${clientPaid?'تم السداد بالكامل':'لم يسدد'}</span></td>
          <td>${dueTxt}</td>
          <td><span class="status ${companyStatusClass}">${companyStatus}</span><div class="hint">التسوية: ${testSettlementState(c)}</div></td>
          <td>${esc(c.staff||'—')}<br><span class="status partial" style="margin-top:4px">${esc(sourceLabel(c.source))}</span></td>
          <td><span class="status partial" style="display:inline-block;margin-bottom:5px">${esc(workflowLabel(c.workflow_status))}</span><br><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn ${missing?'yellow':'soft'}" style="padding:7px" onclick="openCaseDetails('${c.id}')"><!--paw-i18n-->تعديلات</button>${(['admin','operations'].includes(window.PAWAPP_AUTH?.access?.role||''))?'<button class="btn danger" style="padding:7px" onclick="deleteCaseFromOperations(\''+c.id+'\')"><!--paw-i18n-->حذف العملية</button>':''}</div></td>
          <td><button class="btn soft" style="padding:7px" onclick="openCaseDetails('${c.id}')">${clientPaid?'بيانات السداد':'تحديث السداد'}</button></td>
          <td><button class="btn soft" style="padding:7px" onclick="${Number(c.provider_amount||0)>0?'openSettlement(\''+c.id+'\')':'openCaseDetails(\''+c.id+'\')'}">${Number(c.provider_amount||0)<=0?'أكمل السعر':(vendorPaid?'تم الدفع':'تسجيل دفع')}</button></td>
        </tr>`;
      });
      document.getElementById('caseRows').innerHTML=h||'<tr><td colspan="18"><!--paw-i18n-->لا توجد عمليات</td></tr>';
    };

    const originalRenderDashboard = window.renderDashboard;
    window.renderDashboard = function(){
      originalRenderDashboard();

      const upcoming=document.getElementById('upcomingInstallments');
      if(upcoming) upcoming.innerHTML='';

      const today=new Date().toISOString().slice(0,10);
      const reminders=db.cases
        .filter(c=>clientRem(c)>0.0001&&c.client_due_date)
        .sort((a,b)=>String(a.client_due_date).localeCompare(String(b.client_due_date)));
      const dueSection=document.getElementById('clientDueSection');
      const remEl=document.getElementById('clientDueReminders');
      if(dueSection) dueSection.style.display=reminders.length?'block':'none';
      if(remEl){
        remEl.innerHTML=reminders.map(c=>{
          const overdue=String(c.client_due_date)<today;
          return '<div class="card provider"><h3>'+esc(c.client_name)+'</h3><p>PAW-'+String(c.id).padStart(4,'0')+'</p><div class="miniGrid"><div class="mini"><span><!--paw-i18n-->المبلغ المتبقي</span><b>'+money(clientRem(c))+'</b></div><div class="mini"><span><!--paw-i18n-->موعد السداد</span><b>'+c.client_due_date+'</b></div><div class="mini"><span><!--paw-i18n-->الحالة</span><b class="'+(overdue?'red':'blue')+'">'+(overdue?'متأخر':'قادم')+'</b></div></div><div class="actions"><button class="btn soft" onclick="openCaseDetails(\''+c.id+'\')"><!--paw-i18n-->فتح الحالة</button></div></div>';
        }).join('');
      }

      const pf=document.getElementById('dashboardProviderFilter')?.value||'all';
      const vf=document.getElementById('dashboardVendorStatusFilter')?.value||'all';
      let ph='';
      db.providers.forEach(pr=>{
        if(pf!=='all'&&pr.id!==pf)return;
        const cs=db.cases.filter(x=>x.providerId===pr.id);
        if(!cs.length)return;
        let totalDue=0,totalPaid=0,totalRemain=0;
        cs.forEach(x=>{
          totalDue+=due(x);
          totalPaid+=Number(x.providerPaid||0);
          totalRemain+=rem(x);
        });
        const fullyPaid=totalDue>0 && totalRemain<=0.0001;
        if(vf==='paid'&&!fullyPaid)return;
        if(vf==='unpaid'&&fullyPaid)return;
        ph+='<div class="card provider"><h3>'+esc(pr.name)+'</h3><div class="miniGrid"><div class="mini"><span><!--paw-i18n-->العمليات</span><b>'+cs.length+'</b></div><div class="mini"><span><!--paw-i18n-->إجمالي المستحق</span><b>'+money(totalDue)+'</b></div><div class="mini"><span><!--paw-i18n-->تم دفعه</span><b class="green">'+money(totalPaid)+'</b></div></div><div class="miniGrid"><div class="mini"><span><!--paw-i18n-->المتبقي</span><b class="'+(totalRemain>0?'red':'green')+'">'+money(totalRemain)+'</b></div><div class="mini"><span><!--paw-i18n-->حالة الحساب</span><b>'+(fullyPaid?'مسدد':'عليه مستحق')+'</b></div><div class="mini"><span><!--paw-i18n-->الجهة</span><b>'+esc(pr.name)+'</b></div></div><div class="actions"><button class="btn soft" onclick="providerCases(\''+pr.id+'\')"><!--paw-i18n-->التفاصيل</button><button class="btn soft" onclick="exportProviderReport(\''+pr.id+'\')"><!--paw-i18n-->تقرير CSV</button></div></div>';
      });
      document.getElementById('dashboardProviders').innerHTML=ph||'<div class="card"><!--paw-i18n-->ما في نتائج على الفلتر الحالي.</div>';

      let h='';
      db.cases.slice().reverse().slice(0,6).forEach(c=>{
        const pr=byProvider(c.providerId);
        const clientPaid=clientRem(c)<=0.0001 && Number(c.total_amount||0)>0;
        const vacc=c.vaccinated===true?'نعم':c.vaccinated===false?'لا':'—';
        h+=`<tr>
          <td>PAW-${String(c.id).padStart(4,'0')}</td>
          <td>${esc(c.client_name)}</td>
          <td>${esc(c.pet_type||'—')}${c.breed?'<br><span class="hint">'+esc(c.breed)+'</span>':''}</td>
          <td>${vacc}</td>
          <td>${esc(pr.name)}</td>
          <td>${esc(c.service||c.requested_service||'—')}</td>
          <td>${money(c.amount)}</td>
          <td>${money(paw(c))}</td>
          <td>${money(due(c))}</td>
          <td><span class="status ${clientPaid?'paid':'unpaid'}">${clientPaid?'تم السداد':'لم يسدد'}</span></td>
        </tr>`;
      });
      document.getElementById('recent').innerHTML=h||'<tr><td colspan="10"><!--paw-i18n-->لا توجد عمليات</td></tr>';
    };

    window.togglePaymentPlan = function(){
      const p=document.getElementById('cPaymentPlan'); if(p) p.value='full';
      const iw=document.getElementById('installmentsWrap'); if(iw) iw.style.display='none';
      const isw=document.getElementById('installmentScheduleWrap'); if(isw) isw.style.display='none';
      const ir=document.getElementById('installmentRows'); if(ir) ir.innerHTML='';
      const paid=document.getElementById('cClientPaid'); if(paid) paid.disabled=false;
    };

    window.renderProviders = function(){
      const q=(document.getElementById('providerSearch').value||'').toLowerCase();
      let h='';
      db.providers.filter(p=>!q||p.name.toLowerCase().includes(q)).forEach(p=>{
        const cs=db.cases.filter(c=>c.providerId===p.id);
        let sales=0,r=0; cs.forEach(x=>{sales+=x.amount;r+=rem(x)});
        const typ=p.type==='freelancer'?'Freelancer':(p.category==='veterinary'?'Company - Veterinary':'Company - Services');
        const feeTxt=p.feeType==='fixed'?money(p.feeValue)+' ثابت':p.feeValue+'%';
        const services=p.services.length?p.services.map(x=>'<span class="status partial" style="margin:3px">'+esc(x)+'</span>').join(''):'<span class="hint"><!--paw-i18n-->ما في خدمات مضافة</span>';
        h+='<div class="card provider"><h3>'+esc(p.name)+'</h3><p>'+typ+' • '+feeTxt+'</p><div style="margin-top:8px">'+services+'</div><div class="miniGrid"><div class="mini"><span><!--paw-i18n-->العمليات</span><b>'+cs.length+'</b></div><div class="mini"><span><!--paw-i18n-->الإجمالي</span><b>'+money(sales)+'</b></div><div class="mini"><span><!--paw-i18n-->متبقي</span><b>'+money(r)+'</b></div></div><div class="actions"><button class="btn primary" onclick="openServiceManager(\''+p.id+'\')"><!--paw-i18n-->إدارة الخدمات</button><button class="btn soft" onclick="providerCases(\''+p.id+'\')"><!--paw-i18n-->العمليات</button><button class="btn danger" onclick="deleteProvider(\''+p.id+'\')"><!--paw-i18n-->حذف</button></div></div>';
      });
      document.getElementById('providerList').innerHTML=h||'<div class="card"><!--paw-i18n-->لا توجد نتائج</div>';
    };

    window.openServiceManager = async function(providerId){
      const p=db.providers.find(x=>x.id===providerId); if(!p)return;
      document.getElementById('serviceProviderId').value=providerId;
      document.getElementById('serviceModalTitle').textContent='خدمات '+p.name;
      document.getElementById('serviceName').value='';
      const rows=await api('services?select=*&provider_id=eq.'+encodeURIComponent(providerId)+'&order=created_at.asc');
      document.getElementById('serviceList').innerHTML=(rows||[]).map(s=>'<div class="card" style="box-shadow:none;margin-bottom:8px;display:flex;align-items:center;gap:8px"><b style="flex:1">'+esc(s.name)+'</b><button class="btn danger" onclick="deleteProviderService(\''+s.id+'\',\''+providerId+'\')"><!--paw-i18n-->حذف</button></div>').join('')||'<div class="card" style="box-shadow:none"><!--paw-i18n-->ما في خدمات مضافة.</div>';
      document.getElementById('serviceModal').classList.add('show');
    };

    window.addProviderService = async function(){
      const providerId=document.getElementById('serviceProviderId').value;
      const name=document.getElementById('serviceName').value.trim();
      if(!providerId||!name){alert('اكتبي اسم الخدمة');return}
      try{
        await api('services',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({provider_id:providerId,name})});
        await loadData();
        await openServiceManager(providerId);
        toast('تمت إضافة الخدمة');
      }catch(e){console.error(e);alert('تعذر إضافة الخدمة أو الخدمة موجودة من قبل')}
    };

    window.deleteProviderService = async function(serviceId,providerId){
      if(!confirm('حذف الخدمة؟'))return;
      try{
        await api('services?id=eq.'+encodeURIComponent(serviceId),{method:'DELETE'});
        await loadData();
        await openServiceManager(providerId);
      }catch(e){console.error(e);alert('تعذر حذف الخدمة')}
    };

    window.saveProvider = async function(){
      const name=document.getElementById('pName').value.trim();
      if(!name){alert('اكتبي اسم مقدم الخدمة');return}
      try{
        await api('providers',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({
          name:name,
          provider_type:document.getElementById('pType').value,
          category:document.getElementById('pType').value==='company'?document.getElementById('pCategory').value:null,
          phone:document.getElementById('pPhone').value.trim(),
          default_fee_type:document.getElementById('pFeeType').value,
          default_fee_value:Number(document.getElementById('pCommission').value||0)
        })});
        document.getElementById('pName').value='';
        document.getElementById('pPhone').value='';
        closeModal('providerModal');
        await loadData();
        toast('تمت إضافة مقدم الخدمة — الحين أضيفي خدماته');
      }catch(e){console.error(e);alert('تعذر إضافة مقدم الخدمة')}
    };

    window.openNewCase = function(){
      showPage('newcase');
      fillProviders();
      fillStaff();
      document.getElementById('cDate').value=new Date().toISOString().slice(0,10);
      ['cClient','cPhone','cLocation','cBreed','cPetAge','cReason','cAmount','cNotes','cPaymentNote'].forEach(id=>{const e=document.getElementById(id); if(e)e.value=''});
      ['cPetType','cPetFriendly','cVaccinated','cMicrochipped','cHasPetId'].forEach(id=>{const e=document.getElementById(id); if(e)e.value=''});
      document.getElementById('cClientPaid').value='unpaid';
      const src=document.getElementById('cSource'); if(src) src.value='manual_test';
      const qs=document.getElementById('existingCustomerSearch'); if(qs) qs.value='';
      const qr=document.getElementById('existingCustomerResults'); if(qr) qr.innerHTML='';
      const phone=document.getElementById('cPhone'),name=document.getElementById('cClient');
      if(phone&&!phone.dataset.smartCustomerBound){
        phone.dataset.smartCustomerBound='1';
        phone.addEventListener('input',()=>window.smartNewCustomerHint());
        name?.addEventListener('input',()=>window.smartNewCustomerHint());
      }
      const prev=document.getElementById('existingCustomerSearch');
      if(prev&&!prev.dataset.smartCustomerBound){
        prev.dataset.smartCustomerBound='1';
        prev.addEventListener('input',()=>window.searchExistingCustomer());
      }
      window.smartNewCustomerHint();
    };

    function normalizePetType(v){
      const s=String(v||'').trim().toLowerCase();
      const map={
        cat:'قط',dog:'كلب',bird:'طائر',rabbit:'أرنب',other:'أخرى',
        'قطة':'قط','قطه':'قط','كلاب':'كلب','طيور':'طائر','ارنب':'أرنب','أرنب':'أرنب',
        'قط':'قط','كلب':'كلب','طائر':'طائر','أخرى':'أخرى'
      };
      return map[s]||v||'';
    }

    const smartPhoneDigits=value=>{
      let d=String(value||'').normalize('NFKC')
        .replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-0x660))
        .replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-0x6f0))
        .replace(/[^0-9]/g,'');
      if(d.startsWith('00965')&&d.length===13)d=d.slice(5);
      if(d.startsWith('965')&&d.length===11)d=d.slice(3);
      return d;
    };
    const smartNameKey=value=>String(value||'').normalize('NFKC').trim().toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي')
      .replace(/\s+/g,' ');
    function smartExistingFor(phone,name){
      const phoneKey=smartPhoneDigits(phone),nameKey=smartNameKey(name);
      if(phoneKey.length>=8)return db.cases.filter(c=>c.workflow_status!=='cancelled'&&smartPhoneDigits(c.client_phone)===phoneKey).sort((a,b)=>Number(b.id)-Number(a.id));
      if(nameKey.length>=3)return db.cases.filter(c=>c.workflow_status!=='cancelled'&&
        [c.client_name,c.intake_details?.staff_listed_name].some(n=>smartNameKey(n)===nameKey)).sort((a,b)=>Number(b.id)-Number(a.id));
      return [];
    }
    window.smartNewCustomerHint=function(){
      const box=document.getElementById('smartExistingCustomerHint');
      if(!box)return;
      const phone=document.getElementById('cPhone')?.value||'';
      const name=document.getElementById('cClient')?.value||'';
      const matches=smartExistingFor(phone,name);
      if(!matches.length){box.style.display='none';box.innerHTML='';return;}
      const main=matches[0],distinctTypes=[...new Set(matches.map(c=>normalizePetType(c.pet_type)).filter(Boolean))];
      const exactPhone=smartPhoneDigits(phone).length>=8;
      box.style.display='block';
      box.innerHTML='<div style="padding:10px;border:1px solid #b4d3e9;border-radius:10px;background:#f2f8ff">'+
        '<b>العميل موجود مسبقاً: '+esc(main.client_name)+'</b>'+
        '<div class="hint">'+esc(main.client_phone||'')+' • '+matches.length+' عملية سابقة'+(distinctTypes.length?' • أنواع الحيوانات: '+esc(distinctTypes.join('، ')):'')+'</div>'+
        '<button class="btn soft" type="button" style="margin-top:7px" onclick="selectExistingCustomer('+Number(main.id)+')"><!--paw-i18n-->استخدمي بيانات العميل فقط</button>'+
        '<div class="hint" style="margin-top:5px">'+(exactPhone?'اختاري الحيوان الموجود من القائمة أو أضيفي حيواناً مختلفاً.':'تأكدي من رقم التلفون قبل ربط العميل.')+
        ' لا يتم نسخ الخدمة أو السعر أو المدفوعات.</div></div>';
    };
    window.searchExistingCustomer=function(){
      const q=String(document.getElementById('existingCustomerSearch')?.value||'').trim();
      const out=document.getElementById('existingCustomerResults');if(!out)return;
      if(!q){out.innerHTML='<div class="hint"><!--paw-i18n-->اكتبي رقم التلفون أو اسم العميل.</div>';return;}
      const found=db.cases.slice().reverse().filter(x=>x.workflow_status!=='cancelled'&&
        customerSearchMatches(q,[x.client_name,x.client_phone,x.intake_details?.staff_listed_name,x.intake_details?.staff_listed_phone]));
      const seen=new Set(),matches=[];
      for(const c of found){
        const key=smartPhoneDigits(c.client_phone)||'name:'+smartNameKey(c.client_name);
        if(!seen.has(key)){matches.push(c);seen.add(key);}
      }
      out.innerHTML=matches.length?matches.slice(0,10).map(x=>
        '<button type="button" class="card" style="width:100%;text-align:right;box-shadow:none;margin-bottom:7px;cursor:pointer" onclick="selectExistingCustomer('+Number(x.id)+')">'+
        '<b>'+esc(x.client_name)+'</b><div class="hint">'+esc(x.client_phone||'بدون رقم')+
        ' • تعبئة العميل فقط، ثم اختاري الحيوان والخدمة المطلوبة</div></button>'
      ).join(''):'<div class="hint"><!--paw-i18n-->ما لقينا عميل سابق، تقدرين تسجلينه كعميل جديد.</div>';
    };
    window.selectExistingCustomer=function(id){
      const x=db.cases.find(v=>Number(v.id)===Number(id));if(!x)return;
      const name=document.getElementById('cClient'),phone=document.getElementById('cPhone');
      if(name)name.value=x.client_name||'';
      if(phone){
        phone.value=x.client_phone||'';
        phone.dispatchEvent(new Event('input',{bubbles:true}));
      }
      const location=document.getElementById('cLocation');if(location&&!location.value)location.value=x.location||'';
      const box=document.getElementById('existingCustomerResults');
      if(box)box.innerHTML='<div class="status paid"><!--paw-i18n-->تم اختيار ملف العميل. اختاري نفس الحيوان أو حيواناً جديداً، ثم الخدمة والسعر.</div>';
      window.smartNewCustomerHint();
    };

    window.saveCase = async function(){
      const client=document.getElementById('cClient').value.trim();
      const employeeId=document.getElementById('cStaff').value;
      const providerId=document.getElementById('cProvider').value;
      const service=document.getElementById('cService').value;
      const petType=document.getElementById('cPetType').value;
      const base=Number(document.getElementById('cAmount').value||0);
      const feeType=document.getElementById('cFeeType').value;
      const feeValue=Number(document.getElementById('cCommission').value||0);
      const missing=[];
      if(!client) missing.push('اسم العميل');
      if(!petType) missing.push('نوع الحيوان');
      if(!employeeId) missing.push('الموظف المسؤول');
      if(!providerId) missing.push('الشركة / الفريلانسر');
      if(!service) missing.push('الخدمة');
      if(base<=0) missing.push('السعر');
      if(missing.length){
        alert('باقي تكملين: '+missing.join('، '));
        return;
      }
      const total=feeType==='fixed'?base+feeValue:base;
      const pw=feeType==='fixed'?feeValue:total*feeValue/100;
      const providerAmount=total-pw;
      const tri=v=>v==='yes'?true:v==='no'?false:null;
      try{
        const inserted=await api('cases',{
          method:'POST',
          headers:{Prefer:'return=representation'},
          body:JSON.stringify({
            service_date:document.getElementById('cDate').value||new Date().toISOString().slice(0,10),
            client_name:client,
            client_phone:document.getElementById('cPhone').value.trim(),
            employee_id:employeeId,
            provider_id:providerId,
            service_name:service,
            fee_type:feeType,
            fee_value:feeValue,
            total_amount:total,
            pawapp_amount:pw,
            provider_amount:providerAmount,
            client_paid:false,
            payment_method:document.getElementById('cPayMethod').value,
            client_payment_plan:'full',
            client_payment_note:document.getElementById('cPaymentNote').value.trim()||null,
            notes:document.getElementById('cNotes').value.trim()||null,
            source:document.getElementById('cSource')?.value||'manual_test',
            workflow_status:'new_request',
            requested_service:service,
            location:document.getElementById('cLocation').value.trim()||null,
            pet_type:petType,
            breed:document.getElementById('cBreed').value.trim()||null,
            pet_age:document.getElementById('cPetAge').value.trim()||null,
            pet_friendly:tri(document.getElementById('cPetFriendly').value),
            reason:document.getElementById('cReason').value.trim()||null,
            vaccinated:tri(document.getElementById('cVaccinated').value),
            microchipped:tri(document.getElementById('cMicrochipped').value),
            has_pet_id:tri(document.getElementById('cHasPetId').value),
            preferred_date:document.getElementById('cDate').value||new Date().toISOString().slice(0,10),
            appointment_at:document.getElementById('cAppointmentAt')?.value?new Date(document.getElementById('cAppointmentAt').value).toISOString():null,
            ...transportPayload('c',service)
          })
        });
        if(window.pawPetLinkNewCase&&inserted?.[0]?.id){
          try{await window.pawPetLinkNewCase(inserted[0].id)}
          catch(petError){console.warn('Pet linking pending',petError);alert('تم حفظ العملية، لكن تعذر ربط الحيوان: '+petError.message)}
        }
        if(document.getElementById('cClientPaid').value==='paid'){
          await api('client_payments',{
            method:'POST',
            headers:{Prefer:'return=minimal'},
            body:JSON.stringify({
              case_id:inserted[0].id,
              amount:total,
              paid_at:document.getElementById('cDate').value||new Date().toISOString().slice(0,10),
              method:document.getElementById('cPayMethod').value,
              note:document.getElementById('cPaymentNote').value.trim()||null
            })
          });
          await api('cases?id=eq.'+encodeURIComponent(inserted[0].id),{
            method:'PATCH',
            headers:{Prefer:'return=minimal'},
            body:JSON.stringify({client_paid:true})
          });
        }
        await loadData();
        showPage('cases');
        toast('تم حفظ العميل والحيوان والعملية');
      }catch(e){
        console.error(e);
        alert('تعذر حفظ العملية');
      }
    };

    
    function isTransportServiceName(name){
      const s=String(name||'').toLowerCase().replace(/[_-]/g,' ');
      const keys=['taxi','تاكسي','pickup','pick up','باك اب','باك أب','بك اب','dropoff','drop off','دروب اوف','دروب أوف','نقل','توصيل'];
      return keys.some(k=>s.includes(k));
    }

    window.toggleTransportFields = function(prefix){
      const service=document.getElementById(prefix+'Service')?.value||'';
      const wrap=document.getElementById(prefix+'TransportFields');
      if(!wrap) return;
      const show=isTransportServiceName(service);
      wrap.style.display=show?'block':'none';
      if(!show){
        ['TransportDirection','TransportAt','PickupLocation','DropoffLocation'].forEach(sfx=>{
          const el=document.getElementById(prefix+sfx);
          if(el) el.value='';
        });
      }
    };

    function transportPayload(prefix,service){
      if(!isTransportServiceName(service)){
        return {transport_direction:null,transport_at:null,pickup_location:null,dropoff_location:null};
      }
      const at=document.getElementById(prefix+'TransportAt')?.value||'';
      return {
        transport_direction:document.getElementById(prefix+'TransportDirection')?.value||null,
        transport_at:at?new Date(at).toISOString():null,
        pickup_location:document.getElementById(prefix+'PickupLocation')?.value.trim()||null,
        dropoff_location:document.getElementById(prefix+'DropoffLocation')?.value.trim()||null
      };
    }

    function transportDashboardHtml(row){
      const service=row.service||row.requested_service||'';
      if(!isTransportServiceName(service)) return '';
      const bits=[];
      if(row.transport_at){
        const d=new Date(row.transport_at);
        if(Number.isFinite(d.getTime())) bits.push('⏰ '+d.toLocaleString('ar-KW',{dateStyle:'short',timeStyle:'short'}));
      }
      if(row.pickup_location) bits.push('استلام: '+esc(row.pickup_location));
      if(row.dropoff_location) bits.push('توصيل: '+esc(row.dropoff_location));
      return bits.length?'<div class="hint" style="margin-top:4px;line-height:1.5">'+bits.join('<br>')+'</div>':'';
    }

window.sourceLabel = function(src){
      const map={
        booking_form_test:'Concierge Booking — حجز خدمة',
        booking_form:'Concierge Booking — حجز خدمة',
        pet_information_form:'Pet Information — استكمال بيانات حيوان أليف',
        whatsapp_quick:'واتساب سريع',
        phone_call:'مكالمة',
        manual_test:'إدخال داخلي',
        instagram:'Instagram',
        tiktok:'TikTok',facebook:'Facebook',snapchat:'Snapchat',youtube:'YouTube',google:'Google',historical_excel:'Excel',manual:'إدخال داخلي',whatsapp:'واتساب',
        referral:'تحويل / توصية'
      };
      return map[String(src??'').trim().toLowerCase()]||'غير محدد';
    };

    window.editProviderChanged = function(){
      const pid=document.getElementById('eProvider').value;
      const p=db.providers.find(x=>x.id===pid);
      const s=document.getElementById('eService');
      s.innerHTML='<option value=""><!--paw-i18n-->اختاري الخدمة</option>';
      if(p){
        p.services.forEach(x=>s.innerHTML+='<option>'+esc(x)+'</option>');
        document.getElementById('eFeeType').value=p.feeType||'percent';
        document.getElementById('eFeeValue').value=Number(p.feeValue||0);
      }
      calcEditCase();
      toggleTransportFields('e');
    };

    window.calcEditCase = function(){
      const total=Number(document.getElementById('eTotalAmount').value||0);
      const feeType=document.getElementById('eFeeType').value;
      const feeValue=Number(document.getElementById('eFeeValue').value||0);
      const pawAmount=feeType==='fixed'?feeValue:total*feeValue/100;
      const providerAmount=Math.max(0,total-pawAmount);
      document.getElementById('eProviderAmount').value=providerAmount.toFixed(3);
      document.getElementById('eFeeValueLabel').textContent=feeType==='fixed'?'حصة PawApp (د.ك)':'نسبة PawApp %';
    };

    window.toggleEditDueDate = function(){
      const paid=document.getElementById('eClientPaid').value==='paid';
      document.getElementById('eDueDateWrap').style.display=paid?'none':'flex';
      if(paid) document.getElementById('eClientDueDate').value='';
    };

    window.openCaseDetails = function(id){
      const c=db.cases.find(x=>String(x.id)===String(id)); if(!c)return;
      const tri=v=>v===true?'yes':v===false?'no':'';
      document.getElementById('editCaseId').value=id;
      document.getElementById('eClientName').value=c.client_name||'';
      document.getElementById('ePhone').value=c.client_phone||'';
      if(window.pawPetPrefillCase)window.pawPetPrefillCase(id).catch(console.warn);
      document.getElementById('eLocation').value=c.location||'';
      document.getElementById('ePetType').value=normalizePetType(c.pet_type);
      document.getElementById('eBreed').value=c.breed||'';
      document.getElementById('ePetAge').value=c.pet_age||'';
      document.getElementById('ePetFriendly').value=tri(c.pet_friendly);
      document.getElementById('eVaccinated').value=tri(c.vaccinated);
      document.getElementById('eMicrochipped').value=tri(c.microchipped);
      document.getElementById('eHasPetId').value=tri(c.has_pet_id);
      document.getElementById('eReason').value=c.reason||'';

      const ps=document.getElementById('eProvider');
      ps.innerHTML='<option value=""><!--paw-i18n-->اختاري الشركة / الفريلانسر</option>';
      db.providers.forEach(p=>ps.innerHTML+='<option value="'+p.id+'">'+esc(p.name)+'</option>');
      ps.value=c.providerId||'';
      editProviderChanged();
      if(c.service) document.getElementById('eService').value=c.service;
      document.getElementById('eTransportDirection').value=c.transport_direction||'';
      document.getElementById('eTransportAt').value=c.transport_at?new Date(c.transport_at).toISOString().slice(0,16):'';
      document.getElementById('ePickupLocation').value=c.pickup_location||'';
      document.getElementById('eDropoffLocation').value=c.dropoff_location||'';
      toggleTransportFields('e');

      document.getElementById('eTotalAmount').value=Number(c.total_amount||0).toFixed(3);
      document.getElementById('eFeeType').value=c.fee_type||'percent';
      document.getElementById('eFeeValue').value=Number(c.fee_value||0);
      calcEditCase();

      const paid=clientRem(c)<=0.0001 && Number(c.total_amount||0)>0;
      document.getElementById('eClientPaid').value=paid?'paid':'unpaid';
      document.getElementById('eClientDueDate').value=c.client_due_date||'';
      document.getElementById('ePaymentMethod').value=c.payment_method||'KNET';
      toggleEditDueDate();
      document.getElementById('completeCaseModal').classList.add('show');
    };

    // Dedicated safe name correction, never modifies receipts, prices or settlements.
    window.saveCaseCustomerNameOnly=async function(){
      const id=Number(document.getElementById('editCaseId')?.value);
      const name=String(document.getElementById('eClientName')?.value||'').trim();
      if(!Number.isSafeInteger(id)||id<=0)return alert('اختاري العملية أول');
      if(!name)return alert('اكتبي اسم العميل');
      if(!['admin','operations'].includes(window.PAWAPP_AUTH?.access?.role||''))return alert('التعديل للأدمن والموظفة المخوّلة فقط');
      try{
        const {data,error}=await window.PAWAPP_AUTH.client.from('test_cases')
          .update({client_name:name}).eq('id',id).select('id,client_name');
        if(error)throw error;
        if(!data||data.length!==1)throw new Error('لم يتم الحفظ؛ تأكدي من صلاحيات الموظفة');
        await loadData();
        if(typeof window.renderCRM==='function')renderCRM();
        if(typeof window.renderCases==='function')renderCases();
        toast('تم حفظ اسم العميل فقط، بدون تغيير الحسابات');
      }catch(e){console.error(e);alert('تعذر تعديل الاسم: '+(e.message||'خطأ غير معروف'))}
    };

    window.saveCaseDetails = async function(){
      const id=document.getElementById('editCaseId').value;
      const row=db.cases.find(x=>String(x.id)===String(id)); if(!row)return;
      const tri=v=>v==='yes'?true:v==='no'?false:null;
      const providerId=document.getElementById('eProvider').value||null;
      const service=document.getElementById('eService').value||null;
      const total=Number(document.getElementById('eTotalAmount').value||0);
      const feeType=document.getElementById('eFeeType').value;
      const feeValue=Number(document.getElementById('eFeeValue').value||0);
      const pawAmount=feeType==='fixed'?feeValue:total*feeValue/100;
      const providerAmount=Math.max(0,total-pawAmount);
      const paidNow=document.getElementById('eClientPaid').value==='paid';
      const existingPaid=clientPaidAmt(row);
      try{
        await api('cases?id=eq.'+encodeURIComponent(id),{
          method:'PATCH',
          headers:{Prefer:'return=minimal'},
          body:JSON.stringify({
            client_name:document.getElementById('eClientName').value.trim()||row.client_name,
          client_phone:document.getElementById('ePhone').value.trim(),
            location:document.getElementById('eLocation').value.trim()||null,
            pet_type:document.getElementById('ePetType').value||null,
            breed:document.getElementById('eBreed').value.trim()||null,
            pet_age:document.getElementById('ePetAge').value.trim()||null,
            pet_friendly:tri(document.getElementById('ePetFriendly').value),
            vaccinated:tri(document.getElementById('eVaccinated').value),
            microchipped:tri(document.getElementById('eMicrochipped').value),
            has_pet_id:tri(document.getElementById('eHasPetId').value),
            reason:document.getElementById('eReason').value.trim()||null,
            provider_id:providerId,
            service_name:service,
            requested_service:row.requested_service||service,
            fee_type:feeType,
            fee_value:feeValue,
            total_amount:total,
            pawapp_amount:pawAmount,
            provider_amount:providerAmount,
            payment_method:document.getElementById('ePaymentMethod').value,
            client_paid:paidNow,
            client_payment_plan:paidNow?'full':'later',
            client_due_date:paidNow?null:(document.getElementById('eClientDueDate').value||null),
            ...transportPayload('e',service)
          })
        });

        if(paidNow && total>0 && existingPaid<total-0.0001){
          await api('client_payments',{
            method:'POST',
            headers:{Prefer:'return=minimal'},
            body:JSON.stringify({
              case_id:Number(id),
              amount:total-existingPaid,
              paid_at:new Date().toISOString().slice(0,10),
              method:document.getElementById('ePaymentMethod').value,
              note:'تسديد كامل من شاشة الحالة'
            })
          });
        }
        if(window.pawPetConfirmCase){
          try{await window.pawPetConfirmCase(id)}
          catch(petErr){alert('تم حفظ العملية لكن توثيق الحيوان يحتاج مراجعة: '+petErr.message)}
        }
        closeModal('completeCaseModal');
        await loadData();
        toast('تم حفظ بيانات الحالة');
      }catch(e){console.error(e);alert('تعذر حفظ البيانات')}
    };

    function reportLocalDate(d){
      const x=new Date(d); if(!Number.isFinite(x.getTime())) return '';
      return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
    }
    window.reportPresetChanged=function(){
      const preset=document.getElementById('reportPreset')?.value||'month';
      const now=new Date(),to=reportLocalDate(now),fromDate=new Date(now);
      if(preset==='today'){}
      else if(preset==='week') fromDate.setDate(fromDate.getDate()-6);
      else if(preset==='month') fromDate.setDate(1);
      else { renderReports(); return; }
      const from=preset==='today'?to:reportLocalDate(fromDate);
      const f=document.getElementById('reportFrom'),t=document.getElementById('reportTo');
      if(f) f.value=from;if(t)t.value=to;
      renderReports();
    };
    function canonicalCustomerKey(c){
      if(window.PawFinanceCore?.customerKey)return window.PawFinanceCore.customerKey(c);
      let p=String(c.client_phone||'').replace(/[^0-9]/g,'');
      if(p.length===8)p='965'+p;
      if(p.startsWith('00'))p=p.slice(2);
      return p?'phone:'+p:'case:'+c.id;
    }
    function reportRows(){
      const from=document.getElementById('reportFrom')?.value||'0000-01-01';
      const to=document.getElementById('reportTo')?.value||'9999-12-31';
      const pid=document.getElementById('reportProvider')?.value||'all';
      return db.cases.filter(function(c){
        const d=String(c.service_date||'').slice(0,10);
        return d>=from&&d<=to&&(pid==='all'||String(c.providerId)===String(pid));
      });
    }
    window.renderReports=function(){
      const sel=document.getElementById('reportProvider'); if(!sel)return;
      const keep=sel.value||'all';
      sel.innerHTML='<option value="all"><!--paw-i18n-->الكل</option>'+db.providers.map(function(p){return '<option value="'+p.id+'">'+esc(p.name)+'</option>'}).join('');
      if(Array.from(sel.options).some(function(o){return o.value===keep}))sel.value=keep;
      const rows=reportRows(),clientKeys=new Set(),providerIds=new Set();
      let sales=0,pawTotal=0,providerDue=0;
      rows.forEach(function(c){
        const key=canonicalCustomerKey(c);
        if(key)clientKeys.add(key);if(c.providerId)providerIds.add(String(c.providerId));
        sales+=Number(c.total_amount||0);pawTotal+=Number(c.pawapp_amount||0);providerDue+=Number(c.provider_amount||0);
      });
      const missingDates=db.cases.filter(c=>!c.service_date&&(document.getElementById('reportProvider')?.value==='all'||String(c.providerId)===document.getElementById('reportProvider')?.value));
      let dateWarning=document.getElementById('pawReportMissingDates');
      if(!dateWarning){dateWarning=document.createElement('div');dateWarning.id='pawReportMissingDates';dateWarning.className='hint';dateWarning.style.cssText='padding:10px;margin:10px 0;border:1px solid #dbe2ed;border-radius:12px';document.getElementById('reportCases')?.closest('.cards')?.after(dateWarning);}
      if(dateWarning)dateWarning.textContent=missingDates.length?'تنبيه: '+missingDates.length+' عمليات بدون تاريخ خدمة مستبعدة من تقرير الفترة، لكنها محسوبة في إجمالي الداشبورد. لا يُفترض تاريخ لها.':'جميع العمليات لها تاريخ خدمة.';
      const uniqueServices=new Set(rows.map(c=>String(c.service_name||c.requested_service||'').trim().toLowerCase()).filter(Boolean));
      const unknownClients=rows.filter(c=>canonicalCustomerKey(c).startsWith('case:')).length;
      let reportExtra=document.getElementById('pawReportExtraStats');
      if(!reportExtra){reportExtra=document.createElement('div');reportExtra.id='pawReportExtraStats';reportExtra.className='card';reportExtra.style.margin='12px 0';document.getElementById('reportCases')?.closest('.cards')?.after(reportExtra);}
      if(reportExtra)reportExtra.innerHTML='<b><!--paw-i18n-->تفاصيل الإحصائيات</b><div class="hint">أنواع الخدمات المنفذة: '+uniqueServices.size+' | حالات بلا هوية عميل: '+unknownClients+' | عمليات التقرير: '+rows.length+'</div><div class="hint"><!--paw-i18n-->الحيوانات تحتاج معرّف مستقل لكل حيوان حتى يصير عددها مؤكداً، مو مجرد نوع وسلالة.</div>';
      document.getElementById('reportClients').textContent=clientKeys.size;
      document.getElementById('reportProviders').textContent=providerIds.size;
      document.getElementById('reportCases').textContent=rows.length;
      document.getElementById('reportSales').textContent=sales.toFixed(3)+' د.ك';
      document.getElementById('reportPaw').textContent=pawTotal.toFixed(3)+' د.ك';
      document.getElementById('reportProviderDue').textContent=providerDue.toFixed(3)+' د.ك';
      const counts={};
      rows.forEach(function(c){const id=String(c.providerId||'none');counts[id]=(counts[id]||0)+1});
      const box=document.getElementById('reportSummary');
      box.innerHTML=rows.length?Object.entries(counts).sort(function(a,b){return b[1]-a[1]}).map(function(e){
        const p=db.providers.find(function(x){return String(x.id)===e[0]});
        const pr=rows.filter(function(x){return String(x.providerId||'none')===e[0]});
        const clients=new Set(pr.map(canonicalCustomerKey));
        const total=pr.reduce(function(n,x){return n+Number(x.total_amount||0)},0);
        return '<div class="card" style="box-shadow:none"><b>'+esc(p?p.name:'بدون شركة')+'</b><div class="miniGrid" style="margin-top:8px"><div class="mini"><span><!--paw-i18n-->العمليات</span><b>'+e[1]+'</b></div><div class="mini"><span><!--paw-i18n-->العملاء</span><b>'+clients.size+'</b></div><div class="mini"><span><!--paw-i18n-->الإجمالي</span><b>'+total.toFixed(3)+' د.ك</b></div></div></div>';
      }).join(''):'<div class="card"><div class="hint"><!--paw-i18n-->ما في بيانات ضمن الفترة المختارة.</div></div>';
    };
    window.exportGeneralReport=function(){
      const rows=reportRows();if(!rows.length){alert('ما في بيانات للتصدير ضمن الفترة المختارة');return}
      let csv='Case ID,Date,Client,Phone,Provider,Service,Total KD,PawApp KD,Provider Due KD,Source,Settlement Status\n';
      rows.forEach(function(c){const p=byProvider(c.providerId);csv+=[c.id,c.service_date,c.client_name,c.client_phone||'',p.name||'',c.service||c.requested_service||'',Number(c.total_amount||0).toFixed(3),Number(c.pawapp_amount||0).toFixed(3),Number(c.provider_amount||0).toFixed(3),sourceLabel(c.source),testSettlementState(c)].map(function(v){return '"'+String(v).replace(/"/g,'""')+'"'}).join(',')+'\n'});
      const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),el=document.createElement('a');
      el.href=url;el.download='PawApp-report-'+(document.getElementById('reportFrom').value||'from')+'-'+(document.getElementById('reportTo').value||'to')+'.csv';document.body.appendChild(el);el.click();el.remove();setTimeout(function(){URL.revokeObjectURL(url)},1000);
    };
    const showPageBeforeReports=window.showPage;
    window.showPage=function(id){
      showPageBeforeReports(id);
      if(id==='reports'){
        const f=document.getElementById('reportFrom');
        if(f&&!f.value) reportPresetChanged(); else renderReports();
      }
    };

    window.exportProviderReport = function(id){
      const p=byProvider(id),rows=db.cases.filter(c=>c.providerId===id);
      if(!rows.length){alert('ما في عمليات لهذه الشركة / الفريلانسر');return}
      let totalDue=0,totalPaid=0,totalRemain=0;
      let csv='Case ID,Date,Client,Phone,Service,Client Total KD,PawApp KD,Company/Freelancer Due KD,Paid KD,Remaining KD,Client Payment Status,Staff,Source\n';
      rows.forEach(c=>{
        totalDue+=due(c); totalPaid+=Number(c.providerPaid||0); totalRemain+=rem(c);
        const clientStatus=(clientRem(c)<=0.0001&&Number(c.total_amount||0)>0)?'Paid':'Unpaid';
        csv+=[c.id,c.service_date,c.client_name,c.client_phone||'',c.service||c.requested_service||'',Number(c.total_amount||0).toFixed(3),paw(c).toFixed(3),due(c).toFixed(3),Number(c.providerPaid||0).toFixed(3),rem(c).toFixed(3),clientStatus,c.staff||'',sourceLabel(c.source)].map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')+'\n';
      });
      csv+='\nSUMMARY,,,,,,,'+totalDue.toFixed(3)+','+totalPaid.toFixed(3)+','+totalRemain.toFixed(3)+'\n';
      const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8;'});
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;
      a.download=('PawApp-'+p.name+'-report.csv').replace(/\s+/g,'-');
      document.body.appendChild(a);a.click();document.body.removeChild(a);
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    };


    const ATTACHMENT_API='https://faireklbtnbcvvgiyyxd.supabase.co/functions/v1/live-case-attachments';

    function attachmentTypeLabel(v){
      return {
        client_invoice:'فاتورة العميل',
        client_receipt:'إيصال دفع العميل',
        vendor_invoice:'فاتورة الشركة / الفريلانسر',
        vendor_receipt:'إيصال دفع الشركة / الفريلانسر',
        other:'مرفق آخر'
      }[v]||'مرفق';
    }

    async function attachmentAuthHeaders(){
      const token=window.PAWAPP_AUTH?.session?.access_token;
      if(!token) throw new Error('لازم تسجيل الدخول');
      return {Authorization:'Bearer '+token};
    }

    function canEditAttachments(){
      const role=window.PAWAPP_AUTH?.access?.role||'';
      return role==='admin'||role==='operations';
    }

    function ensureAttachmentUI(){
      if(document.getElementById('caseAttachmentsBox')) return;
      const modal=document.querySelector('#completeCaseModal .modal');
      const saveBtn=modal&&modal.querySelector('button[onclick="saveCaseDetails()"]');
      if(!modal||!saveBtn) return;
      const writable=canEditAttachments();
      const box=document.createElement('div');
      box.id='caseAttachmentsBox';
      box.innerHTML=
        '<div class="section"><h2><!--paw-i18n-->الفواتير والمرفقات</h2></div>'+
        '<div class="card" style="box-shadow:none">'+
          (writable?'<div class="grid2">'+
            '<div class="field"><label><!--paw-i18n-->نوع المرفق</label><select id="caseAttachmentType">'+
              '<option value="client_invoice"><!--paw-i18n-->فاتورة العميل</option>'+
              '<option value="client_receipt"><!--paw-i18n-->إيصال دفع العميل</option>'+
              '<option value="vendor_invoice"><!--paw-i18n-->فاتورة الشركة / الفريلانسر</option>'+
              '<option value="vendor_receipt"><!--paw-i18n-->إيصال دفع الشركة / الفريلانسر</option>'+
              '<option value="other"><!--paw-i18n-->مرفق آخر</option>'+
            '</select></div>'+
            '<div class="field"><label><!--paw-i18n-->اختيار الملف</label><input id="caseAttachmentFile" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"></div>'+
          '</div>'+
          '<button class="btn soft" style="width:100%;margin-top:10px" type="button" onclick="uploadCaseAttachment()">+ رفع المرفق</button>':'')+
          '<div id="caseAttachmentList" style="margin-top:10px"></div>'+
          '<div class="hint"><!--paw-i18n-->الصور وPDF حتى 10MB • الوصول حسب حساب الموظف وصلاحيته.</div>'+
        '</div>';
      saveBtn.parentNode.insertBefore(box,saveBtn);
    }

    async function attachmentJson(payload){
      const headers=await attachmentAuthHeaders();
      headers['Content-Type']='application/json';
      const r=await fetch(ATTACHMENT_API,{method:'POST',headers,body:JSON.stringify(payload)});
      const data=await r.json().catch(()=>({}));
      if(!r.ok) throw new Error(data.error||'تعذر تنفيذ الطلب');
      return data;
    }

    window.pawListWebsiteAttachments=async function(id){
      const caseId=Number(id);
      if(!canEditAttachments()||!Number.isSafeInteger(caseId)||caseId<=0)throw new Error('Attachment permission required');
      const data=await attachmentJson({action:'list',case_id:caseId});
      if(!canEditAttachments()||!Array.isArray(data.attachments))throw new Error('Attachments unavailable');
      return data.attachments.filter(x=>String(x.case_id)===String(caseId));
    };

    window.loadCaseAttachments=async function(id){
      ensureAttachmentUI();
      const list=document.getElementById('caseAttachmentList');
      if(!list) return;
      list.innerHTML='<div class="hint"><!--paw-i18n-->جاري تحميل المرفقات...</div>';
      try{
        const data=await attachmentJson({action:'list',case_id:Number(id)});
        const rows=data.attachments||[];
        list.innerHTML=rows.length?rows.map(x=>
          '<div class="card" style="box-shadow:none;margin-top:7px">'+
            '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap">'+
              '<div><b>'+esc(attachmentTypeLabel(x.attachment_type))+'</b><div class="hint">'+esc(x.file_name||'ملف')+'</div></div>'+
              '<div style="display:flex;gap:6px">'+
                (x.signed_url?'<a class="btn soft" href="'+esc(x.signed_url)+'" target="_blank" rel="noopener">'+esc(window.PawI18n?.language==='en'?'Open':'فتح')+'</a>':'<span class="hint">'+esc(window.PawI18n?.language==='en'?'File unavailable':'الملف غير متاح')+'</span>')+
                (canEditAttachments()?'<button class="btn danger" type="button" onclick="deleteCaseAttachment(\''+x.id+'\')"><!--paw-i18n-->حذف</button>':'')+
              '</div>'+
            '</div>'+
          '</div>').join(''):'<div class="hint">ما في مرفقات على هالحالة.</div>';
      }catch(e){list.innerHTML='<div class="hint">'+esc(e.message||'تعذر تحميل المرفقات')+'</div>';}
    };

    window.uploadCaseAttachment=async function(){
      if(!canEditAttachments()){alert('ما عندج صلاحية رفع مرفقات');return}
      const id=document.getElementById('editCaseId').value;
      const file=document.getElementById('caseAttachmentFile')?.files[0];
      const type=document.getElementById('caseAttachmentType')?.value||'other';
      if(!file){alert('اختاري صورة أو PDF');return}
      const fd=new FormData();
      fd.append('case_id',id); fd.append('attachment_type',type); fd.append('file',file);
      try{
        const headers=await attachmentAuthHeaders();
        const rr=await fetch(ATTACHMENT_API,{method:'POST',headers,body:fd});
        const data=await rr.json().catch(()=>({}));
        if(!rr.ok) throw new Error(data.error||'تعذر رفع الملف');
        document.getElementById('caseAttachmentFile').value='';
        await loadCaseAttachments(id);
        toast('تم رفع المرفق');
      }catch(e){alert(e.message||'تعذر رفع المرفق')}
    };

    window.deleteCaseAttachment=async function(attachmentId){
      if(!canEditAttachments()){alert('ما عندج صلاحية حذف المرفقات');return}
      if(!confirm('حذف هذا المرفق؟')) return;
      const id=document.getElementById('editCaseId').value;
      try{
        await attachmentJson({action:'delete',id:attachmentId});
        await loadCaseAttachments(id);
        toast('تم حذف المرفق');
      }catch(e){alert(e.message||'تعذر حذف المرفق')}
    };

    const originalOpenCaseDetailsForAttachments=window.openCaseDetails;
    window.openCaseDetails=function(id){
      originalOpenCaseDetailsForAttachments(id);
      ensureAttachmentUI();
      loadCaseAttachments(id);
    };

    
    function pawPetType(v){
      const t=String(v||'').trim().toLowerCase();
      return ({cat:'قط',cats:'قط',feline:'قط',dog:'كلب',dogs:'كلب',canine:'كلب'})[t]||t;
    }
    function pawGroupedPets(cases){
      // Group real named pets distinctly; keep legacy unnamed records grouped by owner, species and breed.
      const owners=new Map();let missing=0;
      for(const c of cases){
        const type=pawPetType(c.pet_type);
        if(!type||type==='غير محدد'){missing++;continue;}
        const owner=canonicalCustomerKey(c);
        const breed=String(c.breed||'').trim().toLowerCase();
        const petName=String(c.intake_details?.pet_name||'').trim().toLowerCase();
        const family=owner+'|'+type;
        if(!owners.has(family))owners.set(family,{owner,type,named:new Map(),unnamed:new Map(),unknown:[]});
        const g=owners.get(family);
        if(petName){
          const key=petName; // One known pet may have several service bookings
          if(!g.named.has(key))g.named.set(key,{name:petName,breed,cases:[]});
          const item=g.named.get(key);
          if(!item.breed&&breed)item.breed=breed;
          item.cases.push(c);
        }else if(breed){
          if(!g.unnamed.has(breed))g.unnamed.set(breed,[]);
          g.unnamed.get(breed).push(c);
        }else g.unknown.push(c);
      }
      const result=[];
      for(const [family,g] of owners){
        const items=[];
        for(const n of g.named.values())items.push({key:family+'|name:'+n.name,owner:g.owner,cases:n.cases,breed:n.breed});
        for(const [breed,unnamedCases] of g.unnamed){
          const same=items.find(x=>x.breed===breed)||items.find(x=>!x.breed);
          if(same)same.cases.push(...unnamedCases);
          else items.push({key:family+'|breed:'+breed,owner:g.owner,cases:unnamedCases,breed});
        }
        if(g.unknown.length){
          if(items.length)items[0].cases.push(...g.unknown);
          else items.push({key:family+'|unknown',owner:g.owner,cases:g.unknown,breed:''});
        }
        result.push(...items);
      }
      return {groups:result,missing};
    }
    function crmCustomerMetrics(rows,petData){
      const F=window.PawFinanceCore;
      const active=rows.filter(c=>c.workflow_status!=='cancelled');
      const lines=F.allLines(active),sum=F.summarize(lines);
      const estimated=pawGroupedPets(active).groups;
      const verified=petData?.loaded?petData.pets.filter(p=>p.verified!==false).length:null;
      const count=verified===null?estimated.length:Math.max(estimated.length,verified);
      // Do not add overlapping booking estimates to registry records.
      const approximate=estimated.length>0&&(verified===null||estimated.length>verified);
      const unknown=count===0&&(verified===null||!active.some(c=>pawPetType(c.pet_type)&&pawPetType(c.pet_type)!=='غير محدد'));
      return {active,lines,sum,estimated,verified,count,approximate,unknown,unpriced:lines.filter(l=>l.total===0n||l.issues.includes('invalid_price')).length};
    }
    // Keep only a short-lived, in-memory summary for customers actually looked up.
    const crmExternalPetCounts=new Map();
    // Only a staff-opened customer profile requests Pet ID. No list prefetch or polling.
    const crmPetLookupSessions=new WeakMap();
    const crmPetLookupTTL=600000,crmPetMinRefresh=60000;
    function crmPetLookupState(){
      const auth=window.PAWAPP_AUTH;
      if(!auth?.user?.id||!auth.client||!['admin','operations'].includes(auth.access?.role||''))return null;
      let state=crmPetLookupSessions.get(auth);
      if(!state){state={cache:new Map(),inflight:new Map(),blockedUntil:0,blockedCode:null};crmPetLookupSessions.set(auth,state);}
      return {auth,state};
    }
    async function crmPetLookup(phone,force=false){
      const ctx=crmPetLookupState();if(!ctx||!/^\d{9,15}$/.test(phone))throw Error('Unavailable');
      const {auth,state}=ctx,now=Date.now();
      for(const [key,value] of state.cache)if(now-value.at>=crmPetLookupTTL)state.cache.delete(key);
      if(state.inflight.has(phone))return state.inflight.get(phone);
      const old=state.cache.get(phone);
      if(old&&(!force||now-old.at<crmPetMinRefresh))return old;
      if(state.blockedUntil>now)return old||{at:now,result:{data:{status:false,error_code:state.blockedCode||'rate_limited'},error:null}};
      const work=(async()=>{
        let result;
        try{result=await auth.client.functions.invoke('concierge-pet-id-live',{body:{action:'lookup',phone:'+'+phone}});}
        catch{result={data:{status:false,error_code:'connection_error'},error:null};}
        const at=Date.now(),code=result.data?.error_code;
        if(result.error||(!result.data?.status&&code!=='customer_not_found')||(result.data?.status&&(!result.data.data?.customer||!Array.isArray(result.data.data?.pet_ids)))){
          state.blockedUntil=at+(code==='request_busy'?6000:code==='rate_limited'?300000:60000);state.blockedCode=code||'connection_error';
          return {at,result:result.data?.status&&!result.error?{data:{status:false,error_code:'connection_error'},error:null}:result};
        }
        const record={at,result};state.cache.set(phone,record);
        while(state.cache.size>40)state.cache.delete(state.cache.keys().next().value);
        return record;
      })();
      state.inflight.set(phone,work);
      try{return await work;}finally{state.inflight.delete(phone);}
    }
    function crmPetLookupInvalidate(phone){const ctx=crmPetLookupState();if(ctx)ctx.state.cache.delete(phone);}

    function crmCombinedPets(metrics,petData,cards){
      // Counts describe distinct sources, not a deduplicated total of animals.
      const localIds=new Set(petData?.loaded?petData.pets.map(p=>String(p.id)):[]);
      const uniqueCards=new Map();
      for(const c of cards||[])if(c.pet_id_number!=null&&String(c.pet_id_number).trim())uniqueCards.set(String(c.pet_id_number),c);
      const external=[...uniqueCards.values()];
      const active=external.filter(c=>c.subscription?.status==='active').length;
      const overlap=external.filter(c=>c.linked_pet_id&&localIds.has(String(c.linked_pet_id))).length;
      return {count:metrics.count,approximate:metrics.approximate,unknown:metrics.unknown,totalCards:external.length,active,overlap,unmatched:external.length-overlap};
    }
    function crmExternalCount(phone,metrics,petData){
      const cached=crmExternalPetCounts.get(phone);
      if(!cached||Date.now()-cached.at>120000||!['admin','operations'].includes(window.PAWAPP_AUTH?.access?.role||''))return null;
      return crmCombinedPets(metrics,petData,cached.cards);
    }
    function crmPetCountLabel(m,t){
      return m.unknown?t('غير محدد','Unknown'):String(m.count)+(m.approximate?' '+t('(تقديري)','(est.)'):'');
    }
    function crmOutstandingLabel(m,t,F){
      return F.format(m.sum.unpaid)+' '+t('د.ك','DK')+(m.sum.unknownCount||m.unpriced?' + '+t('غير مؤكد','unconfirmed'):'');
    }
    function crmPhoneConflict(rows,ownIds,nextPhone,validPhone){
      const phone=validPhone(nextPhone);
      return !!phone&&rows.some(c=>!ownIds.has(String(c.id))&&validPhone(c.client_phone)===phone);
    }
    let crmPage=1,crmSourceFilter='all',crmLastQuery='';
    function crmSourceKey(value){
      const raw=String(value||'').trim().toLowerCase().replace(/[ _-]+/g,'');
      const map={whatsapp:'whatsapp',whatsappquick:'whatsapp','واتساب':'whatsapp','واتسآب':'whatsapp',instagram:'instagram','انستقرام':'instagram','إنستغرام':'instagram',facebook:'facebook','فيسبوك':'facebook',tiktok:'tiktok','تيكتوك':'tiktok',snapchat:'snapchat',call:'call',phone:'call',phonecall:'call','استشارههاتفيه':'call','استشارةهاتفية':'call',referral:'referral','توصية':'referral',direct:'direct',walkin:'direct',existingcustomer:'existing',google:'google',bookingform:'booking',bookingformtest:'booking',petinformationform:'petform',historicalexcel:'excel',excel:'excel',manualtest:'manual',manual:'manual',youtube:'youtube'};
      return map[raw]||'unknown';
    }
    function crmSourceLabel(key,t){
      const labels={whatsapp:['واتساب','WhatsApp'],instagram:['إنستغرام','Instagram'],facebook:['فيسبوك','Facebook'],tiktok:['تيك توك','TikTok'],snapchat:['سناب شات','Snapchat'],call:['اتصال','Call'],referral:['توصية','Referral'],direct:['مباشر','Direct'],existing:['عميل سابق','Existing customer'],google:['Google','Google'],booking:['نموذج حجز','Booking form'],petform:['نموذج بيانات','Pet form'],excel:['Excel','Excel'],manual:['إدخال داخلي','Internal entry'],youtube:['YouTube','YouTube'],unknown:['غير محدد','Unknown']};
      return t(...(labels[key]||labels.unknown));
    }
    function crmChronology(rows){return rows.slice().sort((a,b)=>String(b.service_date||'').localeCompare(String(a.service_date||''))||Number(b.id)-Number(a.id));}
    function crmFirstSource(rows){const dated=crmChronology(rows.filter(c=>c.service_date));return dated.length?crmSourceKey(dated[dated.length-1].source):'unknown';}
    function crmIcon(key){
      const paths={
        whatsapp:'<circle cx="12" cy="12" r="11" fill="#10aa50" stroke="none"/><path d="M6 19l1-3a7 7 0 1 1 3 3l-4 0z" stroke="white" fill="none"/><path d="M10 8c-2-1-3 1-1 4 1 2 4 4 6 3l1-2-3-1-1 1-2-3 1-1z" fill="white" stroke="none"/>',
        instagram:'<rect x="1" y="1" width="22" height="22" rx="6" fill="#d62976" stroke="none"/><path d="M3 17l1 3 7 2 10-4v-3" fill="#f79e32" stroke="none"/><rect x="5.5" y="5.5" width="13" height="13" rx="4" stroke="white" fill="none"/><circle cx="12" cy="12" r="3.2" stroke="white" fill="none"/><circle cx="16.2" cy="7.9" r=".9" fill="white" stroke="none"/>',
        facebook:'<circle cx="12" cy="12" r="11" fill="#1877f2" stroke="none"/><path d="M14 5h-2a3 3 0 0 0-3 3v3H7v3h2v7h3v-7h3l1-3h-4V9c0-1 .5-1 2-1z" fill="white" stroke="none"/>',
        tiktok:'<rect x="1" y="1" width="22" height="22" rx="6" fill="#182131" stroke="none"/><path d="M14 5v10a4 4 0 1 1-4-4m4-6c1 3 3 4 5 4" stroke="white" stroke-width="2.7" fill="none"/>',
        snapchat:'<rect x="1" y="1" width="22" height="22" rx="6" fill="#ffdf43" stroke="none"/><path d="M12 5c-3 0-4 2-4 5v2l-3 2 3 1 1 3 3-1 3 1 1-3 3-1-3-2v-2c0-3-1-5-4-5z" fill="white" stroke="#182131"/>',
        call:'<path d="M6 3l4 4-2 3c1 3 3 5 6 6l3-2 4 4-2 3C9 22 2 15 3 5z"/>',
        bookings:'<path d="m12 3 9 5-9 5-9-5 9-5zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
        wallet:'<rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 8l14-5m4 8h-6v5h6m-4-2.5h.1"/>',
        share:'<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v5c0 4 14 4 14 0V6M5 11v5c0 4 14 4 14 0v-5M5 16v2c0 4 14 4 14 0v-2"/>',
        pets:'<ellipse cx="5" cy="9" rx="2" ry="3" fill="currentColor" stroke="none"/><ellipse cx="10" cy="5" rx="2" ry="3" fill="currentColor" stroke="none"/><ellipse cx="15" cy="5" rx="2" ry="3" fill="currentColor" stroke="none"/><ellipse cx="20" cy="9" rx="2" ry="3" fill="currentColor" stroke="none"/><path d="M5 17c0-3 4-7 7-7s7 4 7 7c0 4-4 4-7 2-3 2-7 2-7-2z" fill="currentColor" stroke="none"/>',
        date:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 10h18"/>',
        trend:'<path d="m3 17 6-6 4 4 8-10m-6 0h6v6"/>',
        bell:'<path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5l-2 3zm5 3h4"/>',
        notes:'<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M8 9h8m-8 4h8m-8 4h5"/>',
        unknown:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 5m0 3h.01"/>'
      };
      return '<svg class="crm-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+(paths[key]||paths.unknown)+'</svg>';
    }
    function crmIconNode(parent,key){const span=document.createElement('span');span.className='crm-icon-wrap';span.innerHTML=crmIcon(key);parent.prepend(span);}
    function crmSourceBadge(key,t){return '<span class="crm-source '+key+'">'+crmIcon(key)+esc(crmSourceLabel(key,t))+'</span>';}
    function crmDesignStyle(){
      if(document.getElementById('pawCrmDesignStyle'))return;
      const style=document.createElement('style');style.id='pawCrmDesignStyle';
      style.textContent=`#crmCustomerList{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:9px} .crm-compact{width:100%;box-sizing:border-box;text-align:start;background:#fff;border:1px solid #e0e7f0;border-radius:14px;padding:13px;display:grid;grid-template-columns:42px minmax(0,1fr) auto;gap:10px;align-items:center;color:#17335e;font:inherit;cursor:pointer} .crm-compact:hover,.crm-compact:focus-visible{border-color:#e6b931;background:#fffdf3}.crm-avatar{width:42px;height:42px;display:grid;place-items:center;border-radius:50%;background:#e5eaf9;font-weight:800;color:#173b79}.crm-person{min-width:0;overflow-wrap:anywhere}.crm-person b{display:block;font-size:15px}.crm-meta{font-size:12px;color:#67778d;line-height:1.5}.crm-source{font-size:12px;font-weight:700;display:inline-block;padding:3px 7px;border-radius:7px;background:#eef2f8;color:#27456e}.crm-source.whatsapp{color:#166534;background:#e8f5ed}.crm-source.instagram{color:#9d2861;background:#fcebf5}.crm-list-side{display:grid;gap:6px;justify-items:end;max-width:135px}.crm-amount{font-size:12px;font-weight:700;padding:4px 7px;border-radius:8px;background:#eaf5ee;color:#166534;text-align:center}.crm-amount.due{background:#fcecef;color:#a52c40}.crm-amount.review{background:#fff4d8;color:#8a5b00}.crm-filterbar,.crm-pager{display:flex;gap:7px;flex-wrap:wrap;align-items:center;margin:12px 0}.crm-filterbar select{max-width:180px}.crm-profile{display:grid;gap:12px}.crm-profile-head{padding:16px;border:1px solid #e2e9f2;border-top:4px solid #f6c94a;border-radius:14px;background:white}.crm-profile-identity{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.crm-profile-identity .crm-avatar{width:54px;height:54px;font-size:24px}.crm-profile-identity h2{margin:0}.crm-profile-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}.crm-profile-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.crm-kpi{min-width:0;padding:12px;background:#eef3fa;border-radius:12px;overflow-wrap:anywhere}.crm-kpi span{display:block;font-size:12px;color:#526681}.crm-kpi b{display:block;font-size:clamp(15px,2.4vw,22px);margin-top:6px;color:#173b79}.crm-kpi.due{background:#fcecef}.crm-kpi.due b{color:#a52c40}.crm-kpi.share{background:#fff6df}.crm-section{border:1px solid #e0e7f0;border-radius:14px;padding:13px;background:white}.crm-section h3{margin:0 0 10px;font-size:16px;color:#173b79}.crm-history-row{padding:10px 0;border-bottom:1px solid #e6ebf2;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:7px}.crm-history-row:last-child{border-bottom:0}.crm-history-row b{overflow-wrap:anywhere}.crm-history-money{text-align:end;display:grid;gap:4px}.crm-profile details summary{cursor:pointer;font-weight:700;color:#173b79}.crm-profile details[open] summary{margin-bottom:10px}#crmProfileModal .modal{background:#f4f7fb}#crmProfileModal .modalHead{position:sticky;top:0;background:#f4f7fb;z-index:2} @media(max-width:560px){#crmCustomerList{grid-template-columns:1fr}.crm-profile-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.crm-compact{grid-template-columns:36px minmax(0,1fr) auto;padding:10px;gap:8px}.crm-avatar{width:36px;height:36px}.crm-list-side{max-width:112px}.crm-profile-head,.crm-section{padding:11px}}`;
      style.textContent += "\n/* Approved desktop table and mobile compact cards. */\n#crmCustomerList{display:flex;flex-direction:column;gap:8px}\n#crm .title h1{color:#102b5d;font-weight:800}\n#crm .title .btn.yellow{background:#ffd044;color:#142c54;border-radius:12px;font-weight:800}\n#crmSearch{border:1px solid #d6e0ef;border-radius:14px;background:#fff;padding:12px 15px}\n.crm-icon{width:19px;height:19px;flex:none;vertical-align:middle}\n.crm-icon-wrap{display:inline-flex;align-items:center;color:inherit}\n.crm-filterbar{display:flex;align-items:center;gap:7px;flex-wrap:wrap}\n.crm-filter-chips{display:flex;gap:7px;flex-wrap:wrap;align-items:center}\n.crm-filter-chip{border:1px solid #dce4f2;border-radius:11px;padding:8px 12px;display:inline-flex;align-items:center;gap:6px;background:#f2f5fb;color:#153366;font:inherit;font-weight:700;font-size:13px;cursor:pointer}\n.crm-filter-chip.whatsapp{background:#e1f5e9;color:#087536}.crm-filter-chip.instagram{background:linear-gradient(110deg,#fff0db,#f8e0f3,#e8defb);color:#972b6b}\n.crm-filter-chip.active{background:#12336c;color:white;border-color:#12336c}.crm-filter-chip.active:not(.all){box-shadow:inset 0 0 0 1px white}\n.crm-filter-more{display:flex;align-items:center;gap:5px;font-size:12px;color:#526681}.crm-filter-more select{max-width:145px;border-radius:10px;padding:7px;background:white}\n.crm-filterbar #crmFilteredCount{margin-inline-start:auto;color:#16335f;font-weight:700}\n.crm-source{display:inline-flex;align-items:center;gap:5px;border-radius:20px;padding:4px 8px;font-size:12px;white-space:normal}\n.crm-source.instagram{background:linear-gradient(110deg,#fff0de,#f7e2f5,#e8dffb);color:#9d2861}\n.crm-source.whatsapp{background:#e1f6e7;color:#0d7137}.crm-source.facebook{background:#e5efff;color:#155ab0}.crm-source.tiktok{background:#e9edf4;color:#222a3c}.crm-source.snapchat{background:#fff6cb;color:#655000}.crm-source.call{background:#e5edff;color:#245ac0}\n.crm-tablehead,.crm-compact{display:grid;grid-template-columns:minmax(155px,1.5fr) minmax(95px,1fr) minmax(110px,1fr) minmax(72px,.75fr) minmax(82px,.85fr) minmax(125px,1.25fr) 18px;gap:10px;align-items:center}\n.crm-tablehead{background:#e9effa;border-radius:12px;padding:11px 14px;color:#193762;font-size:12px;font-weight:800;text-align:center}\n.crm-tablehead span:first-child{text-align:start}\n.crm-compact{padding:11px 14px;border-radius:13px;box-shadow:0 2px 6px #17335e08;text-align:start;min-height:64px}\n.crm-compact:hover,.crm-compact:focus-visible{background:#fff7df;border-color:#edc74f}\n.crm-compact .crm-person{display:flex;align-items:center;gap:9px;min-width:0}\n.crm-person-text{min-width:0;overflow-wrap:anywhere}.crm-person-text b{font-size:15px;line-height:1.4}\n.crm-avatar{flex:none;background:linear-gradient(140deg,#e7e4ff,#dce7fb);color:#153672;width:40px;height:40px}\n.crm-phone{font-size:13px;color:#425e83;direction:ltr;text-align:center;overflow-wrap:anywhere}\n.crm-source-cell,.crm-count-cell{text-align:center;min-width:0}\n.crm-count-cell{font-weight:700;font-size:13px;color:#163567;display:flex;gap:5px;align-items:center;justify-content:center}\n.crm-amount{justify-self:center;display:inline-flex;align-items:center;justify-content:center;border-radius:20px;font-size:12px;padding:6px 10px;line-height:1.35;overflow-wrap:anywhere}\n.crm-chevron{font-size:23px;font-weight:400;color:#17356c;text-align:end}\n[dir=rtl] .crm-chevron{transform:rotate(180deg)}\n.crm-mobile-meta{display:none}\n.crm-profile{gap:10px}\n#crmProfileModal .modal{width:min(1180px,96vw)!important;max-width:1180px!important;padding:16px;background:#f2f5fb;border-radius:18px}\n#crmProfileModal .modalHead{background:#15366e;color:white;margin:-16px -16px 12px;padding:14px 18px;border-radius:16px 16px 0 0}\n#crmProfileModal .modalHead h3{color:white;margin:0}\n#crmProfileModal .modalHead .close{background:#ffffff25;color:white}\n.crm-profile-head{border-top:0;border-radius:16px;padding:14px;box-shadow:0 3px 12px #17335e0b}\n.crm-profile-identity .crm-avatar{background:linear-gradient(140deg,#e9e3fc,#dfe8fb)}\n.crm-profile-identity .crm-person{flex:1}\n.crm-profile-source{background:#edf3f8;padding:10px 12px;border-radius:12px;display:flex;align-items:center;gap:9px;margin-top:12px;font-size:13px;font-weight:700}\n.crm-profile-actions{margin-top:8px}.crm-profile-actions .btn.soft{background:#e8effd;color:#173a80}\n.crm-repeat{background:#e1f5e9;color:#166534}\n.crm-profile-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}\n.crm-kpi{background:linear-gradient(135deg,#eaf0fb,#f2f5fb);text-align:center;padding:12px 9px;border-radius:13px}\n.crm-kpi .crm-icon-wrap{display:flex;justify-content:center;margin-bottom:5px;color:#2457d8}.crm-kpi .crm-icon{width:25px;height:25px}\n.crm-kpi span{color:#17335e;font-weight:600;font-size:12px}\n.crm-kpi b{font-size:clamp(15px,1.8vw,23px);line-height:1.3;color:#112b60;margin-top:4px}\n.crm-kpi.count{background:#e5f4eb}.crm-kpi.count .crm-icon-wrap,.crm-kpi.count b{color:#167139}\n.crm-kpi.due{background:#fbe9ed}.crm-kpi.due .crm-icon-wrap,.crm-kpi.due b{color:#b12036}\n.crm-kpi.share{background:#fff3e4}.crm-kpi.share .crm-icon-wrap{color:#d88709}\n.crm-kpi.pet,.crm-kpi.date{grid-column:span 2}\n.crm-profile-lower{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);gap:10px;align-items:start}\n.crm-profile-main,.crm-profile-aside{display:grid;gap:10px;min-width:0}\n.crm-section{padding:11px;border-radius:14px;box-shadow:0 2px 8px #17335e08}\n.crm-section h3{display:flex;align-items:center;gap:7px;padding:8px 10px;background:#edf2fa;border-radius:9px;font-size:14px;margin:0 0 7px}\n.crm-section h3 .crm-icon-wrap{color:#235ad4}\n.crm-section.crm-follow h3{background:#fff5df}\n.crm-history-row{grid-template-columns:minmax(0,1fr) auto;padding:9px 7px}\n.crm-history-row .btn.soft{padding:5px 8px;font-size:11px;margin-top:5px;border-radius:8px;min-height:0}\n.crm-history-money b{font-size:14px}.crm-amount.partial{color:#986100;background:#fff0cc}.crm-amount.neutral{color:#61728b;background:#eef1f5}\n.crm-pager{justify-content:center}\n@media(max-width:1050px){\n .crm-tablehead{display:none}\n .crm-compact{grid-template-columns:minmax(0,1fr) minmax(85px,auto) 14px;gap:7px;padding:10px 11px;min-height:74px}\n .crm-phone,.crm-source-cell,.crm-count-cell{display:none}\n .crm-mobile-meta{display:flex;flex-wrap:wrap;gap:5px 9px;align-items:center;font-size:11px;margin-top:4px;color:#536885}\n .crm-mobile-meta .crm-icon{width:16px;height:16px}\n .crm-mobile-meta .crm-source{padding:0;background:none!important;color:inherit}\n .crm-compact .crm-amount{justify-self:end;max-width:118px;text-align:center}\n}\n@media(max-width:700px){\n #crmProfileModal .modal{width:100%!important;max-width:100%!important;max-height:94dvh!important;padding:11px;border-radius:15px}\n #crmProfileModal .modalHead{margin:-11px -11px 9px;padding:12px}\n .crm-profile-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}\n .crm-kpi.pet,.crm-kpi.date{grid-column:auto}\n .crm-kpi{padding:9px 5px}.crm-kpi b{font-size:clamp(12px,3.9vw,17px)}.crm-kpi span{font-size:10px;line-height:1.4}\n .crm-profile-lower{grid-template-columns:1fr}\n .crm-filterbar #crmFilteredCount{margin-inline-start:0;flex-basis:100%}\n .crm-filter-chip{font-size:12px;padding:7px 9px}\n .crm-profile-head{padding:11px}\n}\n@media(max-width:350px){.crm-profile-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.crm-compact .crm-amount{max-width:90px;font-size:10px}}\n";
      document.head.appendChild(style);
    }
    window.renderCRM = function(){
      const t=(ar,en)=>window.PawI18n?.t(ar,en)??ar;crmDesignStyle();
      const serviceLabel=v=>t(v||'الخدمة غير محددة',v?undefined:'Unspecified service');
      window.pawPetCases=db.cases;
      const q=(document.getElementById('crmSearch')?.value||'').trim();
      const groups=new Map();
      db.cases.slice().reverse().filter(x=>x.workflow_status!=='cancelled').forEach(x=>{
        const phone=String(x.client_phone||'');
        const key=canonicalCustomerKey(x);
        if(!groups.has(key)) groups.set(key,{name:x.client_name||'بدون اسم',phone:x.client_phone||'',location:x.location||'',cases:[],pets:new Map()});
        const g=groups.get(key);
        g.cases.push(x);
        // Pet groups are derived consistently below; missing breed never creates an extra pet.

      });
      const all=[...groups.values()];
      const matched=all.filter(g=>{
        const hay=[g.name,g.phone,g.location,...g.cases.map(x=>[
            'PAW-'+String(x.id).padStart(4,'0'),
            x.client_name,x.client_phone,x.intake_details?.staff_listed_name,
            x.intake_details?.staff_listed_phone,x.intake_details?.staff_listed_area,
            ...(Array.isArray(x.intake_details?.staff_requested_services)?x.intake_details.staff_requested_services:[])
          ].filter(Boolean).join(' '))].join(' ').toLowerCase();
        return customerSearchMatches(q,[hay,g.name,g.phone,g.location,...g.cases.flatMap(x=>[x.client_name,x.client_phone,x.intake_details?.staff_listed_name,x.intake_details?.staff_listed_phone])]);
      });
      const customerCount=document.getElementById('crmCustomerCount');
      const petCount=document.getElementById('crmPetCount');
      const caseCount=document.getElementById('crmCaseCount');
      if(customerCount){
        const known=all.filter(g=>window.PawFinanceCore.validPhone(g.phone)).length;
        customerCount.textContent=String(known);
        let note=document.getElementById('crmIdentityNote');
        if(!note){note=document.createElement('div');note.id='crmIdentityNote';note.className='hint';customerCount.parentElement.appendChild(note);}
        const unknownBookings=all.filter(g=>!window.PawFinanceCore.validPhone(g.phone)).reduce((n,g)=>n+g.cases.length,0);note.textContent=unknownBookings+t(' عمليات بدون رقم صالح، غير داخلة في عدد العملاء.',' bookings without a valid phone; excluded from customer count.');
      }
      const petSummary=pawGroupedPets(db.cases.filter(c=>c.workflow_status!=='cancelled'));
      if(petCount)petCount.textContent=String(petSummary.groups.length)+t(' (تقديري)',' (est.)');
      groups.forEach((g,key)=>{
        g.pets=new Map();
        petSummary.groups.filter(p=>p.owner===key).forEach(p=>{
          const sample=p.cases.find(c=>c.breed)||p.cases[0];
          if(sample)g.pets.set(p.key,{pet_type:sample.pet_type||'غير محدد',breed:sample.breed||'',pet_age:sample.pet_age||'',vaccinated:sample.vaccinated,microchipped:sample.microchipped,has_pet_id:sample.has_pet_id});
        });
      });
      let petNote=document.getElementById('pawPetCountNote');
      if(!petNote){petNote=document.createElement('div');petNote.id='pawPetCountNote';petNote.className='hint';petNote.style.cssText='margin:8px 0;padding:8px;border:1px solid #dbe2ed;border-radius:10px';petCount?.closest('.cards')?.after(petNote);}
      if(petNote){const grid=petCount?.closest('.cards');if(grid&&petNote.previousElementSibling!==grid)grid.after(petNote);petNote.textContent=t('عدد الحيوانات تقديري: نفس العميل والنوع يُحسبان كحيوان واحد ما لم تختلف السلالة. السلالة الناقصة لا تنشئ حيواناً جديداً. الاسم اختياري. حالات بلا نوع: ','Estimated pet count: same customer and pet type count as one pet unless breeds differ. Missing breed does not create another pet. Names are optional. Cases without pet type: ')+petSummary.missing+t('. قد يحتاج العدد مراجعة عند وجود حيوانات متشابهة.','. Similar pets may require review.');}
      if(caseCount) caseCount.textContent=String(all.reduce((n,g)=>n+g.cases.length,0));
      const out=document.getElementById('crmCustomerList');
      if(!out) return;
      const F=window.PawFinanceCore;
      if(q!==crmLastQuery){crmPage=1;crmLastQuery=q;}
      for(const g of all){g.cases=crmChronology(g.cases);g.source=crmFirstSource(g.cases);}
      const options=[...new Set(['whatsapp','instagram',...all.map(g=>g.source)])];
      let filters=document.getElementById('crmSourceBar');
      if(!filters){filters=document.createElement('div');filters.id='crmSourceBar';filters.className='crm-filterbar';out.before(filters);}
      const quick=['all','whatsapp','instagram'];
      filters.innerHTML='<div class="crm-filter-chips" aria-label="'+esc(t('فلترة حسب مصدر أول تعامل مؤرخ','Filter by first dated booking source'))+'">'+quick.map(key=>'<button class="crm-filter-chip '+key+(crmSourceFilter===key?' active':'')+'" type="button" data-crm-source="'+key+'" aria-pressed="'+(crmSourceFilter===key)+'">'+(key==='all'?'':crmIcon(key))+esc(key==='all'?t('الكل','All'):crmSourceLabel(key,t))+'</button>').join('')+'</div><label class="crm-filter-more">'+esc(t('مصادر أخرى','Other sources'))+' <select id="crmSourceFilter"><option value="">'+esc(t('اختاري','Choose'))+'</option>'+options.filter(k=>!quick.includes(k)).map(key=>'<option value="'+esc(key)+'">'+esc(crmSourceLabel(key,t))+'</option>').join('')+'</select></label><span id="crmFilteredCount" class="hint"></span>';
      filters.querySelectorAll('[data-crm-source]').forEach(btn=>btn.onclick=()=>{crmSourceFilter=btn.dataset.crmSource;crmPage=1;window.renderCRM();});
      const sel=document.getElementById('crmSourceFilter');sel.value=quick.includes(crmSourceFilter)?'':crmSourceFilter;sel.onchange=()=>{crmSourceFilter=sel.value||'all';crmPage=1;window.renderCRM();};
      const filtered=matched.filter(g=>crmSourceFilter==='all'||g.source===crmSourceFilter);
      const pageSize=20,pages=Math.max(1,Math.ceil(filtered.length/pageSize));crmPage=Math.min(pages,Math.max(1,crmPage));
      const visible=filtered.slice((crmPage-1)*pageSize,crmPage*pageSize);
      document.getElementById('crmFilteredCount').textContent=t('النتائج: ','Results: ')+filtered.length;
      const tableHead='<div class="crm-tablehead">'+[t('العميل','Customer'),t('رقم الهاتف','Phone'),t('المصدر','Source'),t('العمليات','Bookings'),t('الحيوانات','Pets'),t('المستحقات','Outstanding'),''].map(v=>'<span>'+esc(v)+'</span>').join('')+'</div>';
      out.innerHTML=visible.length?tableHead+visible.map(g=>{
        const last=g.cases[0],phone=F.validPhone(g.phone);
        const petData=phone?window.pawPetProfileData?.(phone,g.cases.map(c=>c.id)):null;
        const metrics=crmCustomerMetrics(g.cases,petData),sum=metrics.sum;
        const externalCount=crmExternalCount(phone,metrics,petData);
        const petCount=crmPetCountLabel(externalCount||metrics,t);
        const amount=crmOutstandingLabel(metrics,t,F);
        const name=g.name==='بدون اسم'?(phone?'+'+phone:t('بدون اسم','Unnamed')):g.name;
        const petNumber=petCount;
        const shortMeta='<span class="crm-mobile-meta">'+esc(g.phone||t('بدون رقم','No phone'))+'</span><span class="crm-mobile-meta">'+crmSourceBadge(g.source,t)+'<span>'+crmIcon('bookings')+' '+g.cases.length+' '+esc(t('عملية','bookings'))+'</span><span title="'+esc(petCount)+'">'+crmIcon('pets')+' '+esc(petNumber)+' '+esc(t('حيوان','pets'))+'</span></span>';
        return '<button class="crm-compact" type="button" onclick="crmOpenProfile('+Number(last.id)+')"><span class="crm-person"><span class="crm-avatar" aria-hidden="true">'+esc(String(name).trim().slice(0,1)||'?')+'</span><span class="crm-person-text"><b>'+esc(name)+'</b>'+shortMeta+'</span></span><span class="crm-phone">'+esc(g.phone||t('بدون رقم','No phone'))+'</span><span class="crm-source-cell">'+crmSourceBadge(g.source,t)+'</span><span class="crm-count-cell">'+crmIcon('bookings')+' '+g.cases.length+'</span><span class="crm-count-cell" title="'+esc(petCount)+'">'+crmIcon('pets')+' '+esc(petNumber)+'</span><span class="crm-amount '+(sum.unknownCount||metrics.unpriced?'review':sum.unpaid>0n?'due':'')+'">'+esc(t('المستحق','Due'))+': '+esc(amount)+'</span><span class="crm-chevron" aria-hidden="true">›</span></button>';
      }).join(''):'<div class="card hint">'+esc(t('ما لقينا عميل مطابق.','No matching customers.'))+'</div>';
      let pager=document.getElementById('crmPager');if(!pager){pager=document.createElement('div');pager.id='crmPager';pager.className='crm-pager';out.after(pager);}
      pager.innerHTML='<button type="button" class="btn soft" id="crmPrev" '+(crmPage<=1?'disabled':'')+'>'+esc(t('السابق','Previous'))+'</button><span class="hint">'+esc(t('صفحة ','Page '))+crmPage+' / '+pages+'</span><button type="button" class="btn soft" id="crmNext" '+(crmPage>=pages?'disabled':'')+'>'+esc(t('التالي','Next'))+'</button>';
      document.getElementById('crmPrev').onclick=()=>{if(crmPage>1){crmPage--;window.renderCRM();out.scrollIntoView({block:'start'});}};
      document.getElementById('crmNext').onclick=()=>{if(crmPage<pages){crmPage++;window.renderCRM();out.scrollIntoView({block:'start'});}};
      const registry=document.getElementById('pawPetRegistryPanel');
      if(registry&&!document.getElementById('crmRegistryDetails')){const details=document.createElement('details');details.id='crmRegistryDetails';details.className='card';const summary=document.createElement('summary');summary.textContent=t('إدارة سجل الحيوانات','Manage pet registry');registry.before(details);details.append(summary,registry);}
      const registrySummary=document.querySelector('#crmRegistryDetails > summary');if(registrySummary)registrySummary.textContent=t('إدارة سجل الحيوانات','Manage pet registry');
      window.pawPetRegistryDraw?.();
    };

    function crmCustomerCases(caseId){
      const anchor=db.cases.find(v=>String(v.id)===String(caseId));
      if(!anchor)return {anchor:null,rows:[]};
      const F=window.PawFinanceCore;
      const phone=F.validPhone(anchor.client_phone);
      const rows=phone?db.cases.filter(x=>F.validPhone(x.client_phone)===phone):[anchor];
      return {anchor,rows};
    }

    function ensureCrmCustomerModal(){
      if(document.getElementById('crmCustomerModal')) return;
      const bg=document.createElement('div');
      bg.id='crmCustomerModal';
      bg.className='modalBg';
      bg.innerHTML='<div class="modal">'+
        '<div class="modalHead"><h3><!--paw-i18n-->تعديل بيانات العميل</h3><button class="close" type="button" onclick="closeModal(\'crmCustomerModal\')">×</button></div>'+
        '<input id="crmCustomerCaseId" type="hidden">'+
        '<div class="grid2">'+
          '<div class="field"><label><!--paw-i18n-->اسم العميل</label><input id="crmCustomerName"></div>'+
          '<div class="field"><label><!--paw-i18n-->رقم العميل</label><input id="crmCustomerPhone" inputmode="tel"></div>'+
          '<div class="field full"><label><!--paw-i18n-->المنطقة / الموقع</label><input id="crmCustomerLocation"></div>'+
        '</div>'+
        '<div class="hint" style="margin-top:10px">يتم تحديث بيانات العميل الأساسية في كل عملياته المرتبطة بنفس الرقم.</div>'+
        '<button class="btn primary" type="button" style="width:100%;margin-top:12px" onclick="crmSaveCustomer()"><!--paw-i18n-->حفظ التعديل</button>'+
      '</div>';
      document.body.appendChild(bg);
    }

    window.crmEditCustomer=function(caseId){
      const g=crmCustomerCases(caseId);
      if(!g.anchor) return;
      ensureCrmCustomerModal();
      document.getElementById('crmCustomerCaseId').value=caseId;
      document.getElementById('crmCustomerName').value=g.anchor.client_name||'';
      document.getElementById('crmCustomerPhone').value=g.anchor.client_phone||'';
      document.getElementById('crmCustomerLocation').value=g.anchor.location||'';
      document.getElementById('crmCustomerModal').classList.add('show');
    };

    window.crmSaveCustomer=async function(){
      const id=document.getElementById('crmCustomerCaseId').value;
      const g=crmCustomerCases(id);
      if(!g.anchor||!g.rows.length) return;
      const name=document.getElementById('crmCustomerName').value.trim();
      const phone=document.getElementById('crmCustomerPhone').value.trim();
      const location=document.getElementById('crmCustomerLocation').value.trim();
      if(!name&&!phone){alert('أدخلي اسم العميل أو رقم الهاتف');return;}
      const t=(ar,en)=>window.PawI18n?.t(ar,en)??ar,F=window.PawFinanceCore;
      if(!['admin','operations'].includes(window.PAWAPP_AUTH?.access?.role||''))return;
      const ownIds=new Set(g.rows.map(row=>String(row.id)));
      if(phone!==String(g.anchor.client_phone||'').trim()&&!F.validPhone(phone)){alert(t('أدخلي رقم هاتف صالح قبل تغييره.','Enter a valid phone number before changing it.'));return;}
      if(crmPhoneConflict(db.cases,ownIds,phone,F.validPhone)){alert(t('هذا الرقم مسجل مسبقاً لعميل آخر. لم يتم تغيير الرقم.','This phone is already registered to another customer. The number was not changed.'));return;}
      try{
        for(const row of g.rows){
          await api('cases?id=eq.'+encodeURIComponent(row.id),{
            method:'PATCH',
            headers:{Prefer:'return=minimal'},
            body:JSON.stringify({client_name:name||row.client_name,client_phone:phone,location:location||null})
          });
        }
        closeModal('crmCustomerModal');
        await loadData();
        renderCRM();
        toast('تم تعديل بيانات العميل');
      }catch(e){console.error(e);alert('تعذر تعديل بيانات العميل')}
    };

    window.crmDeleteCustomer=async function(caseId){
      if(!(['admin','operations'].includes(window.PAWAPP_AUTH?.access?.role||''))){alert('الحذف متاح للـ Admin و Operations فقط');return}
      const g=crmCustomerCases(caseId);
      if(!g.anchor||!g.rows.length) return;
      const ids=g.rows.map(function(x){return x.id});
      try{
        let locked=false;
        for(const id of ids){
          const [payments,settlements,attachments]=await Promise.all([
            api('client_payments?select=id&case_id=eq.'+encodeURIComponent(id)),
            api('settlements?select=id&case_id=eq.'+encodeURIComponent(id)),
            api('case_attachments?select=id&case_id=eq.'+encodeURIComponent(id)).catch(function(){return []})
          ]);
          if((payments&&payments.length)||(settlements&&settlements.length)||(attachments&&attachments.length)){locked=true;break}
        }
        if(locked){
          alert('ما نقدر نحذف هذا العميل لأن عنده دفعات / تسويات / مرفقات محفوظة. تقدرين تعدلين بياناته، لكن ما نحذف سجل مالي موجود.');
          return;
        }
        if(!confirm('حذف العميل '+(g.anchor.client_name||'')+' وكل عملياته ('+ids.length+')؟')) return;
        for(const id of ids){
          await api('followups?case_id=eq.'+encodeURIComponent(id),{method:'DELETE'}).catch(function(){});
          await api('cases?id=eq.'+encodeURIComponent(id),{method:'DELETE'});
        }
        await loadData();
        renderCRM();
        toast('تم حذف العميل');
      }catch(e){console.error(e);alert('تعذر حذف العميل')}
    };

    window.crmLoadCustomer = function(caseId){
      const x=db.cases.find(v=>String(v.id)===String(caseId)); if(!x)return;
      openNewCase();
      const tri=v=>v===true?'yes':v===false?'no':'';
      document.getElementById('cClient').value=x.client_name||'';
      document.getElementById('cPhone').value=x.client_phone||'';
      document.getElementById('cLocation').value=x.location||'';
      document.getElementById('cPetType').value=normalizePetType(x.pet_type);
      document.getElementById('cBreed').value=x.breed||'';
      document.getElementById('cPetAge').value=x.pet_age||'';
      document.getElementById('cPetFriendly').value=tri(x.pet_friendly);
      document.getElementById('cVaccinated').value=tri(x.vaccinated);
      document.getElementById('cMicrochipped').value=tri(x.microchipped);
      document.getElementById('cHasPetId').value=tri(x.has_pet_id);
      const box=document.getElementById('existingCustomerResults');
      if(box) box.innerHTML='<div class="status paid">تم تحميل ملف العميل والحيوان</div>';
    };

    window.crmJumpToCase=function(id){
      const status=document.getElementById('caseStatusFilter');if(status)status.value='all';
      const provider=document.getElementById('caseProviderFilter');if(provider)provider.value='all';
      showPage('cases');
      const search=document.getElementById('caseSearch');
      if(search){search.value='PAW-'+String(id).padStart(4,'0');renderCases();}
      // Open the edit modal directly. Name can be changed and saved independently.
      if(typeof window.openCaseDetails==='function')window.openCaseDetails(id);
    };

    window.crmOpenProfile=async function(caseId){
      const g=crmCustomerCases(caseId);if(!g.anchor)return;crmDesignStyle();const key=canonicalCustomerKey(g.anchor);g.rows=db.cases.filter(c=>canonicalCustomerKey(c)===key);
      const F=window.PawFinanceCore,phone=F.validPhone(g.anchor.client_phone);
      const t=(ar,en)=>window.PawI18n?.t(ar,en)??ar,cash=x=>F.format(x)+' '+t('د.ك','DK');
      const rows=crmChronology(g.rows),active=rows.filter(c=>c.workflow_status!=='cancelled'),source=crmFirstSource(active);
      let bg=document.getElementById('crmProfileModal');
      if(!bg){bg=document.createElement('div');bg.id='crmProfileModal';bg.className='modalBg';bg.innerHTML='<div class="modal" style="width:min(900px,100%);max-height:90vh;overflow:auto"><div class="modalHead"><h3 id="crmProfileTitle"></h3><button type="button" class="close" id="crmProfileClose">×</button></div><div id="crmProfileBody" class="crm-profile"></div></div>';document.body.appendChild(bg);}
      document.getElementById('crmProfileTitle').textContent=t('ملف العميل','Customer profile');
      const close=document.getElementById('crmProfileClose');close.setAttribute('aria-label',t('رجوع للعملاء','Back to customers'));close.onclick=()=>closeModal('crmProfileModal');
      const body=document.getElementById('crmProfileBody'),token=String(caseId)+'-'+Date.now();body.dataset.request=token;body.dataset.caseId=String(caseId);body.replaceChildren();
      function node(tag,text,cls,parent=body){const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;parent.appendChild(e);return e;}
      function button(label,fn,parent,cls='btn soft'){const b=node('button',label,cls,parent);b.type='button';b.onclick=fn;return b;}
      const head=node('section',undefined,'crm-profile-head'),identity=node('div',undefined,'crm-profile-identity',head);
      const name=g.anchor.client_name||rows.find(c=>String(c.client_name||'').trim())?.client_name||(phone?'+'+phone:t('بدون اسم','Unnamed'));
      node('span',String(name).trim().slice(0,1)||'?','crm-avatar',identity);
      const person=node('div',undefined,'crm-person',identity);node('h2',name,'',person);node('div',(phone?'+'+phone:t('رقم غير صالح — مراجعة','Invalid phone — review'))+(g.anchor.location?' · '+g.anchor.location:''),'crm-meta',person);
      const labels=node('div',undefined,'crm-profile-actions',head);
      if(active.length>1)node('span',t('عميل متكرر','Repeat customer'),'crm-source crm-repeat',labels);
      const dated=active.filter(c=>c.service_date);
      if(dated.length)node('span',t('منذ ','Since ')+dated[dated.length-1].service_date,'crm-source',labels);
      const action=node('div',undefined,'crm-profile-actions',head);
      if(['admin','operations'].includes(window.PAWAPP_AUTH?.access?.role||'')){
        button(t('تعديل البيانات','Edit details'),()=>{closeModal('crmProfileModal');window.crmEditCustomer(caseId);},action);
        const more=node('details',undefined,'',action);node('summary',t('إجراءات أخرى','More actions'),'',more);
        button(t('حذف العميل','Delete customer'),()=>{closeModal('crmProfileModal');window.crmDeleteCustomer(caseId);},more,'btn danger');
      }
      const sourceBar=node('div',undefined,'crm-profile-source',head);node('span',t('مصدر أول تعامل مؤرخ:','First dated booking source:'),'',sourceBar);const sourceBadge=node('span',crmSourceLabel(source,t),'crm-source '+source,sourceBar);crmIconNode(sourceBadge,source);
      let petKpi=null,petLabel=null,externalCards=null,externalCheckedAt=0;const initialPetData=phone?window.pawPetProfileData?.(phone,rows.map(c=>c.id)):null;const metrics=crmCustomerMetrics(active,initialPetData);
      try{
        const sum=metrics.sum,grid=node('div',undefined,'crm-profile-grid');
        const kpi=(label,value,cls='',icon='bookings')=>{const tile=node('div',undefined,'crm-kpi '+cls,grid);crmIconNode(tile,icon);node('span',label,'',tile);return node('b',value,'',tile);};
        kpi(t('عدد العمليات','Bookings'),active.length,'count','bookings');
        kpi(t('إنفاق العميل حسب السجلات','Customer spend per records'),cash(sum.paid),'','trend');
        kpi(t('المبالغ المستحقة المعروفة','Known outstanding'),crmOutstandingLabel(metrics,t,F),sum.unpaid>0n||sum.unknownCount||metrics.unpriced?'due':'','wallet');
        kpi(t('حصة PawApp المحسوبة','Calculated PawApp share'),cash(sum.paw),'share','share');
        petKpi=kpi(t('حيوانات الكونسيرج','Concierge pets'),crmPetCountLabel(metrics,t),'pet','pets');petLabel=node('small',t('سجل الكونسيرج','Concierge registry'),'hint',petKpi.parentElement);
        kpi(t('آخر خدمة مؤرخة','Last dated service'),dated[0]?.service_date||'—','date','date');
        const fin=node('details',undefined,'crm-section');node('summary',t('تفاصيل الحسابات','Financial details'),'',fin);
        for(const [label,value] of [[t('قيمة الخدمات والنقل','Service & transport value'),sum.total],[t('حصة مقدمي الخدمات','Provider share'),sum.provider],[t('حصة PawApp المحصلة حسب السجلات','PawApp collected per records'),sum.pawCollected],[t('دفعات موثقة في السجل','Recorded payment entries'),sum.recordedPaid],[t('سداد حسب الحالة التاريخية','Paid by historical status'),sum.legacyPaid]])node('p',label+': '+cash(value),'hint',fin);
        if(sum.unknownCount||sum.issueCount)node('p',t('بنود تحتاج مراجعة: ','Items requiring review: ')+sum.issueCount+' · '+t('نقل غير مؤكد: ','Unconfirmed transport: ')+sum.unknownCount,'hint',fin);
      }catch(e){node('p',t('تعذر احتساب الإجماليات.','Unable to calculate totals.'),'hint');}
      const lower=node('div',undefined,'crm-profile-lower'),main=node('div',undefined,'crm-profile-main',lower),aside=node('div',undefined,'crm-profile-aside',lower);const petBox=node('section',undefined,'crm-section',main);crmIconNode(node('h3',t('الحيوانات الأليفة','Registered pets'),'',petBox),'pets');const petBody=node('div',t('جارٍ تحميل سجل الحيوانات...','Loading pet registry...'),'hint',petBox);
      function updateCombinedCount(){
        if(body.dataset.request!==token)return;
        const current=phone?window.pawPetProfileData?.(phone,rows.map(c=>c.id)):null;
        const m=crmCustomerMetrics(active,current);
        const total=externalCards===null?null:crmCombinedPets(m,current,externalCards);
        if(petKpi)petKpi.textContent=crmPetCountLabel(total||m,t);
        if(petLabel)petLabel.textContent=total?t('Pet ID: ','Pet ID: ')+total.totalCards+' · '+t('فعالة: ','Active: ')+total.active:t('سجل الكونسيرج فقط','Concierge registry only');
        if(total&&phone){crmExternalPetCounts.set(phone,{at:externalCheckedAt||Date.now(),cards:externalCards.map(c=>({pet_id_number:c.pet_id_number,subscription:{status:c.subscription?.status},linked_pet_id:c.linked_pet_id}))});}
      }
      // LIVE only: PawApp Pet ID is an external read-only source.
      if(['admin','operations'].includes(window.PAWAPP_AUTH?.access?.role||'')){
        const external=node('section',undefined,'crm-section',main);
        crmIconNode(node('h3',t('بطاقات PawApp Pet ID','PawApp Pet ID cards'),'',external),'pets');
        const content=node('div',undefined,'',external);
        const statusLabels={verified:['موثقة','Verified'],pending:['قيد المراجعة','Pending'],rejected:['مرفوضة','Rejected'],monthly:['شهري','Monthly'],yearly:['سنوي','Yearly'],one_time:['مرة واحدة','One-time'],none:['بدون','None'],active:['فعال','Active'],expired:['منتهي','Expired'],cancelled:['ملغى','Cancelled'],unpaid:['غير مدفوع','Unpaid'],paid:['مدفوع','Paid'],failed:['فشل الدفع','Failed']};
        const label=v=>statusLabels[v]?t(...statusLabels[v]):'—';
        function petStatusBadge(parent,value,kind){
          const known={
            verified:['#e5f5eb','#17643b','✓'],active:['#e5f5eb','#17643b','✓'],paid:['#e5f5eb','#17643b','✓'],
            pending:['#fff2d9','#815400','◷'],unpaid:['#fff2d9','#815400','!'],
            expired:['#fde9e7','#a12d24','◷'],cancelled:['#fde9e7','#a12d24','×'],rejected:['#fde9e7','#a12d24','×'],failed:['#fde9e7','#a12d24','×'],
            monthly:['#eaf0fb','#24477e','▦'],yearly:['#eaf0fb','#24477e','▦'],one_time:['#eaf0fb','#24477e','1'],
            none:['#eef1f5','#566477','–']
          };
          const [bg,fg,icon]=known[value]||['#eef1f5','#566477','?'];
          const text=value==='none'?(kind==='subscription'?t('بدون اشتراك','No subscription'):kind==='payment'?t('لا توجد دفعة','No payment'):label(value)):value==='pending'&&kind==='payment'?t('الدفع معلق','Payment pending'):label(value);
          const pill=node('span',undefined,'',parent);pill.style.cssText='display:inline-flex;align-items:center;gap:5px;background:'+bg+';color:'+fg+';padding:5px 8px;border-radius:999px;font-size:12px;font-weight:750;line-height:1.35;max-width:100%;overflow-wrap:anywhere';
          const symbol=node('span',icon,'',pill);symbol.setAttribute('aria-hidden','true');node('span',text,'',pill);
          return pill;
        }
        const errors={
          customer_not_found:['العميل غير مسجل في تطبيق PawApp بهذا الرقم.','No PawApp account found for this phone.'],
          phone_invalid:['رقم الهاتف غير صالح للبحث.','Invalid phone number.'],
          live_key_missing_or_invalid:['مفتاح LIVE غير مهيأ. راجعي الإدارة.','LIVE key is not configured. Contact administration.'],
          upstream_key_rejected:['تعذر قبول مفتاح الربط من PawApp.','PawApp rejected the connection key.'],
          request_busy:['جاري حماية الاتصال من الطلبات المتزامنة. حاولي بعد 6 ثوانٍ.','Another lookup has just used the request slot. Try again after 6 seconds.'],
          rate_limited:['تم بلوغ حد طلبات PawApp؛ حاولي لاحقاً.','PawApp request limit reached; try again later.'],
          phone_mismatch:['تعذر تأكيد تطابق رقم الهاتف.','Could not verify matching phone number.'],
          environment_mismatch:['بيئة الربط غير مطابقة لـ LIVE.','Connection environment is not LIVE.']
        };
        const errorText=code=>errors[code]?t(...errors[code]):t('تعذر الاتصال بتطبيق PawApp حالياً.','PawApp connection currently unavailable.');
        const alive=()=>body.dataset.request===token&&external.isConnected&&bg.classList.contains('show');
        const dt=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)?x.split('-').reverse().join('/'):'—';
        let pending=false;
        async function loadExternal(force=false){
          if(pending||!alive())return;
          content.replaceChildren();
          if(!phone){node('p',t('رقم هاتف صالح مطلوب للبحث.','A valid phone is required.'),'hint',content);return;}
          pending=true;node('p',t('جارٍ قراءة بطاقات Pet ID...','Loading Pet ID cards...'),'hint',content);
          try{
            const c=window.PAWAPP_AUTH?.client;
            if(!c)throw Error('Unavailable');
            const record=await crmPetLookup(phone,force===true);
            const {data,error}=record.result;externalCheckedAt=record.at;
            if(!alive())return;
            content.replaceChildren();
            if(error||!data?.status){
              const code=data?.error_code;
              node('p',errorText(code),'hint',content);
              if(code==='customer_not_found'){externalCards=[];updateCombinedCount();if(document.getElementById('crmCustomerList'))window.renderCRM?.();}else{externalCards=null;crmExternalPetCounts.delete(phone);updateCombinedCount();button(t('إعادة المحاولة','Retry'),()=>loadExternal(true),content);}
              return;
            }
            const d=data.data, cards=d?.pet_ids;
            if(!Array.isArray(cards)||!d.customer)throw Error('Invalid response');
            externalCards=cards;updateCombinedCount();if(document.getElementById('crmCustomerList'))window.renderCRM?.();
            node('p',t('العميل مسجل في PawApp','Registered in PawApp')+' · '+cards.length+' '+t('بطاقة','card(s)'),'hint',content);
            node('p',t('آخر تحقق: ','Last checked: ')+new Date(externalCheckedAt).toLocaleString(document.documentElement.lang==='ar'?'ar-KW':'en-GB',{timeZone:'Asia/Kuwait'}),'hint',content);
            if(d.customer.other_accounts_with_this_number>0)node('p',t('يوجد أكثر من حساب بهذا الرقم؛ البطاقات المعروضة تخص الحساب الذي أعاده التطبيق.','Multiple accounts use this number; cards shown belong to the returned account.'),'hint',content);
            if(!cards.length)node('p',t('لا توجد بطاقات Pet ID مسجلة.','No Pet ID cards registered.'),'hint',content);
            if(cards.length){
              const count=status=>cards.filter(p=>p.subscription?.status===status).length;
              const overview=node('div',undefined,'',content);overview.style.cssText='display:flex;gap:6px;flex-wrap:wrap;margin:8px 0';
              for(const [status,ar,en,color] of [['active','فعال','Active','#17643b'],['expired','منتهي','Expired','#a12d24'],['unpaid','غير مدفوع','Unpaid','#815400'],['none','بدون اشتراك','No subscription','#566477'],['cancelled','ملغى','Cancelled','#a12d24']]){
                const n=count(status);if(!n)continue;const x=node('span',t(ar,en)+' '+n,'',overview);x.style.cssText='font-size:12px;font-weight:700;color:'+color+';padding:4px 8px;border:1px solid currentColor;border-radius:9px';
              }
            }
            for(const p of cards){
              const card=node('div',undefined,'',content);card.style.cssText='border:1px solid #dce5f2;border-radius:12px;padding:12px;margin:8px 0;min-width:0';
              const head=node('div',undefined,'',card);head.style.cssText='display:flex;align-items:center;gap:9px;min-width:0;margin-bottom:9px';
              const paw=node('span',undefined,'',head);paw.style.cssText='display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;background:#eaf0fb;color:#24477e;border-radius:10px;flex:none';crmIconNode(paw,'pets');
              const identity=node('div',undefined,'',head);identity.style.cssText='flex:1;min-width:0;overflow-wrap:anywhere';
              node('b',p.name||t('حيوان بدون اسم','Unnamed pet'),'',identity);const number=node('div','Pet ID #'+(p.pet_id_number||'—'),'hint',identity);number.dir='ltr';number.style.textAlign='start';
              const sub=p.subscription||{};
              const fields=node('div',undefined,'',card);fields.style.cssText='display:grid;gap:7px';
              function statusRow(title,values){
                const line=node('div',undefined,'',fields);line.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap';
                const caption=node('span',title,'hint',line);caption.style.fontWeight='650';
                const tags=node('div',undefined,'',line);tags.style.cssText='display:flex;flex-wrap:wrap;gap:5px;align-items:center';
                for(const [value,kind] of values)petStatusBadge(tags,value,kind);
                return tags;
              }
              statusRow(t('توثيق البطاقة','Card verification'),[[p.verification,'verification']]);
              statusRow(t('الاشتراك','Subscription'),[...(sub.type&&sub.type!=='none'?[[sub.type,'type']]:[]),[sub.status,'subscription']]);
              const payment=statusRow(t('الدفع','Payment'),[[sub.payment_status,'payment']]);
              if(sub.amount!=null){const amount=node('b',sub.amount+' '+t('د.ك','DK'),'',payment);amount.style.fontSize='12px';}
              const linkRow=node('div',undefined,'',card);linkRow.style.cssText='border-top:1px solid #edf1f5;margin-top:10px;padding-top:8px';
              if(p.linked_pet_id){
                const linked=node('p',t('مرتبط بالحيوان: ','Linked to pet: ')+(p.linked_pet_name||'—'),'hint',linkRow);linked.style.cssText='color:#17643b;font-weight:700;margin:0';
              }else if(window.PAWAPP_AUTH?.access?.role==='admin'&&p.pet_id_number){
                const local=window.pawPetProfileData?.(phone,rows.map(c=>c.id));
                const used=new Set(cards.map(x=>x.linked_pet_id).filter(Boolean));
                const available=(local?.pets||[]).filter(x=>!used.has(x.id));
                if(available.length){
                  const detail=node('details',undefined,'',linkRow);
                  node('summary',t('ربط بحيوان الكونسيرج','Link to Concierge pet'),'',detail);
                  const sel=node('select',undefined,'',detail);sel.style.cssText='width:100%;margin:8px 0;padding:8px;border:1px solid #dce5f2;border-radius:8px';
                  sel.setAttribute('aria-label',t('اختيار الحيوان المطابق','Select matching pet'));
                  const empty=node('option',t('اختاري الحيوان المطابق','Choose matching pet'),'',sel);empty.value='';
                  for(const x of available){const op=node('option',[x.pet_name,x.pet_type,x.breed].filter(Boolean).join(' — '),'',sel);op.value=x.id;}
                  const msg=node('p',t('الربط لا يغير اسم الحيوان أو اشتراكه أو حساباته. تأكدي من الحيوان الصحيح.','Linking does not change names, subscriptions or accounts. Confirm the correct pet.'),'hint',detail);
                  const save=button(t('تأكيد الربط','Confirm link'),async()=>{
                    const chosen=available.find(x=>x.id===sel.value);
                    if(!chosen)return;
                    if(!confirm(t('تأكيد ربط البطاقة ','Confirm linking card ')+p.pet_id_number+' — '+(p.name||'')+' ↔ '+chosen.pet_name))return;
                    save.disabled=true;
                    try{
                      const {data,error}=await window.PAWAPP_AUTH.client.functions.invoke('concierge-pet-id-live',{body:{action:'link',phone:'+'+phone,pet_id:chosen.id,external_pet_id:p.pet_id_number}});
                      if(!alive())return;
                      if(error||!data?.status){msg.textContent=data?.error_code==='link_conflict'?t('الحيوان أو البطاقة مرتبط مسبقاً. حدثي القائمة.','Pet or card already linked. Refresh the list.'):t('تعذر حفظ الربط. تأكدي من تطابق العميل والحيوان.','Link could not be saved. Check the customer and pet.');return;}
                      crmPetLookupInvalidate(phone);
                      await loadExternal();
                    }catch{if(alive())msg.textContent=t('تعذر حفظ الربط.','Link could not be saved.');}
                    finally{save.disabled=false;}
                  },detail);
                  save.disabled=true;sel.onchange=()=>{save.disabled=!sel.value;};
                }else node('p',t('لا يوجد حيوان داخلي متاح للربط.','No unlinked internal pet available.'),'hint',linkRow);
              }else node('p',t('غير مرتبطة بحيوان داخلي','Not linked to an internal pet'),'hint',linkRow);
              const more=node('details',undefined,'',card);more.style.cssText='border-top:1px solid #edf1f5;padding-top:8px;margin-top:10px';
              const summary=node('summary',t('تفاصيل الاشتراك','Subscription details'),'',more);summary.style.cssText='font-size:12px;font-weight:700;color:#24477e;cursor:pointer';
              if(sub.plan_ar||sub.plan_en)node('p',t(sub.plan_ar||sub.plan_en,sub.plan_en||sub.plan_ar),'hint',more);
              if(sub.start_date||sub.end_date)node('p',t('من ','From ')+dt(sub.start_date)+t(' إلى ',' to ')+dt(sub.end_date),'hint',more);
              if(typeof sub.auto_renew==='boolean')node('p',t('التجديد التلقائي: ','Auto-renew: ')+(sub.auto_renew?t('نعم','Yes'):t('لا','No')),'hint',more);
              if(!sub.plan_ar&&!sub.plan_en&&!sub.start_date&&!sub.end_date&&typeof sub.auto_renew!=='boolean')node('p',t('لا توجد تفاصيل إضافية.','No additional details.'),'hint',more);
            }
            node('p',t('عدد حيوانات الكونسيرج منفصل عن عدد بطاقات Pet ID. قد تخص البطاقة حيواناً مسجلاً مسبقاً؛ لا نجمع العددين قبل التحقق. لا تتغير حسابات الكونسيرج.','Concierge pets and Pet ID cards are counted separately. A card may belong to an existing pet; the counts are not added without verification. Concierge accounts are unchanged.'),'hint',content);
            button(t('تحديث البطاقات','Refresh cards'),()=>loadExternal(true),content);
          }catch{
            if(alive()){externalCards=null;crmExternalPetCounts.delete(phone);updateCombinedCount();content.replaceChildren();node('p',errorText('connection_error'),'hint',content);button(t('إعادة المحاولة','Retry'),()=>loadExternal(true),content);}
          }finally{pending=false;}
        }
        if(window.PAWAPP_AUTH?.access?.role==='admin'){
          const check=button(t('اختبار الاتصال','Check connection'),async()=>{
            check.disabled=true;health.textContent=t('جارٍ الاختبار...','Checking...');
            try{const {data,error}=await window.PAWAPP_AUTH.client.functions.invoke('concierge-pet-id-live',{body:{action:'health'}});if(alive())health.textContent=!error&&data?.status&&data.environment==='live'?t('الاتصال ناجح — LIVE','Connection successful — LIVE'):errorText(data?.error_code);}
            catch{if(alive())health.textContent=errorText('connection_error');}finally{check.disabled=false;}
          },external);
          const health=node('p',undefined,'hint',external);health.setAttribute('role','status');
        }
        // Opening one customer profile is the lookup trigger; reuse fresh session cache.
        button(t('جلب بطاقات Pet ID','Load Pet ID cards'),()=>loadExternal(true),content);
        if(phone)queueMicrotask(()=>{if(alive())loadExternal(false);});
      }
      const history=node('section',undefined,'crm-section',main);crmIconNode(node('h3',t('آخر العمليات','Recent bookings'),'',history),'bookings');
      const renderRow=(c,parent)=>{
        const item=node('div',undefined,'crm-history-row',parent),left=node('div',undefined,'',item),right=node('div',undefined,'crm-history-money',item);
        const a=F.summarize(F.allLines([c]));
        node('b','PAW-'+String(c.id).padStart(4,'0')+' · '+t(c.service_name||c.requested_service||'خدمة غير محددة'),'',left);
        node('div',[c.service_date||t('بدون تاريخ','No date'),byProvider(c.providerId||c.provider_id)?.name||t('غير محدد','Unknown')].join(' · '),'crm-meta',left);
        if(c.pet_type||c.breed)node('div',[t(c.pet_type||''),c.breed].filter(Boolean).join(' · '),'crm-meta',left);
        node('b',cash(a.total),'',right);
        const status=c.workflow_status==='cancelled'?t('ملغاة','Cancelled'):a.unknownCount?t('سداد غير مؤكد','Payment unconfirmed'):a.unpaid>0n?a.paid>0n?t('دفع جزئي','Partially paid'):t('غير مدفوع','Unpaid'):a.total>0n?t('تم الدفع','Paid'):t('السعر غير محدد','Unpriced');
        node('span',status,'crm-amount '+(c.workflow_status==='cancelled'||a.total===0n?'neutral':a.unknownCount?'review':a.unpaid>0n?(a.paid>0n?'partial':'due'):''),right);
        button(t('فتح العملية','Open booking'),()=>{closeModal('crmProfileModal');window.crmJumpToCase(c.id);},left);
        const attributionClient=window.PAWAPP_AUTH?.client;
        if(attributionClient&&window.PawCaseAttribution){
          window.PawCaseAttribution.mount(left,c,{rpc:(name,args)=>attributionClient.rpc(name,args),role:window.PAWAPP_AUTH?.access?.role,lang:window.PawI18n?.language||'ar'});
        }
      };
      rows.slice(0,3).forEach(c=>renderRow(c,history));
      if(rows.length>3){const all=node('details',undefined,'',history);node('summary',t('عرض باقي العمليات','Show remaining bookings')+' ('+(rows.length-3)+')','',all);rows.slice(3).forEach(c=>renderRow(c,all));}
      if(!rows.length)node('p',t('لا توجد عمليات.','No bookings.'),'hint',history);
      const follow=node('section',undefined,'crm-section crm-follow',aside);crmIconNode(node('h3',t('المتابعة والتذكيرات','Follow-ups & reminders'),'',follow),'bell');
      const pending=active.filter(c=>c.client_due_date&&F.line(c,'main').unpaid>0n);
      const ids=new Set(rows.map(c=>String(c.id))),fs=(db.followups||[]).filter(x=>ids.has(String(x.case_id))).sort((a,b)=>String(b.followup_at||'').localeCompare(String(a.followup_at||'')));
      for(const c of pending){const l=F.line(c,'main');node('p',t('دفعة مستحقة: ','Payment due: ')+cash(l.unpaid)+' · '+c.client_due_date+' · PAW-'+String(c.id).padStart(4,'0'),'hint',follow);}
      for(const x of fs.filter(x=>!['done','cancelled'].includes(x.status)))node('p',[x.followup_at,x.reason,x.notes].filter(Boolean).join(' · '),'hint',follow);
      if(!pending.length&&!fs.some(x=>!['done','cancelled'].includes(x.status)))node('p',t('لا توجد متابعات مفتوحة.','No open follow-ups.'),'hint',follow);
      if(fs.some(x=>['done','cancelled'].includes(x.status))){const old=node('details',undefined,'',follow);node('summary',t('سجل المتابعات السابقة','Previous follow-ups'),'',old);for(const x of fs.filter(x=>['done','cancelled'].includes(x.status)))node('p',[x.followup_at,x.reason,x.notes].filter(Boolean).join(' · '),'hint',old);}
      const notes=node('details',undefined,'crm-section',aside);node('summary',t('ملاحظات العمليات','Booking notes'),'',notes);
      for(const c of rows.filter(c=>c.notes))node('p','PAW-'+String(c.id).padStart(4,'0')+' · '+c.notes,'hint',notes);
      if(!rows.some(c=>c.notes))node('p',t('لا توجد ملاحظات.','No notes.'),'hint',notes);
      const src=node('details',undefined,'crm-section',aside);node('summary',t('جميع مصادر الطلبات','All recorded booking sources'),'',src);
      const sources=new Map();for(const c of active){const key=crmSourceKey(c.source);sources.set(key,(sources.get(key)||0)+1);}
      for(const [key,n] of sources)node('p',crmSourceLabel(key,t)+' · '+n+' '+t('عملية','booking(s)'),'hint',src);
      node('p',t('مصادر مسجلة داخلياً وليست بيانات متصلة بالسوشال ميديا.','Internally recorded sources, not connected social media data.'),'hint',src);
      bg.classList.add('show');
      try{
        let data=window.pawPetProfileData?.(phone,rows.map(c=>c.id));
        if(!data?.loaded&&phone){await window.pawPetRegistryRefresh?.();data=window.pawPetProfileData?.(phone,rows.map(c=>c.id));}
        if(body.dataset.request!==token)return;petBody.replaceChildren();
        const updated=crmCustomerMetrics(active,phone?data:null);
        updateCombinedCount();
        if(data?.loaded&&phone){
          node('p',t('الحيوانات الموثقة: ','Verified pets: ')+updated.verified,'hint',petBody);
          for(const p of data.pets){const entry=node('div',undefined,'crm-history-row',petBody);node('b',p.pet_name||t('بدون اسم','Unnamed'),'',entry);node('span',[t(p.pet_type||''),p.breed,p.verified===false?t('بانتظار التأكيد','Pending verification'):t('موثق','Verified')].filter(Boolean).join(' · '),'crm-meta',entry);}
        }else node('p',phone?t('سجل الحيوانات غير متاح حالياً.','Pet registry currently unavailable.'):t('رقم غير صالح لمطابقة السجل.','Valid phone required to match registry.'),'hint',petBody);
        if(updated.estimated.length){
          const detail=node('details',undefined,'',petBody);detail.open=updated.approximate||!updated.verified;
          node('summary',t('بيانات الحيوانات من العمليات (تقديرية): ','Pets from bookings (estimated): ')+updated.estimated.length,'',detail);
          for(const item of updated.estimated){const c=item.cases[0];const entry=node('div',undefined,'crm-history-row',detail);node('b',t(c.pet_type||'غير محدد'),'',entry);node('span',[c.breed||'',item.cases.length+' '+t('عملية','booking(s)')].filter(Boolean).join(' · '),'crm-meta',entry);}
          node('p',t('لا نجمع العدد التقديري مع الموثق لتجنب التكرار.','Estimated and verified counts are not added to avoid duplication.'),'hint',detail);
        }else if(!updated.verified)node('p',t('لا توجد بيانات حيوان كافية.','Insufficient pet information.'),'hint',petBody);
      }catch(e){if(body.dataset.request===token)petBody.textContent=t('تعذر قراءة سجل الحيوانات.','Unable to read pet registry.');}
    };

    document.addEventListener('paw-language-change',()=>{
      const modal=document.getElementById('crmProfileModal'), body=document.getElementById('crmProfileBody');
      if(modal?.classList.contains('show')&&body?.dataset.caseId)window.crmOpenProfile(body.dataset.caseId);
    });

    window.crmOpenHistory = function(key){
      const decoded=decodeURIComponent(key);
      showPage('cases');
      const search=document.getElementById('caseSearch');
      if(search){search.value=decoded;renderCases();}
    };

    const originalShowPageCRM=window.showPage;
    window.showPage=function(id){
      originalShowPageCRM(id);
      if(id==='crm') renderCRM();
    };


    function followupStatusLabel(v){
      return {pending:'قيد المتابعة',done:'تم التواصل',no_answer:'ما رد',confirmed:'تم التأكيد',cancelled:'ألغى'}[v]||v||'قيد المتابعة';
    }

    window.renderFollowups = function(){
      const list=document.getElementById('followupList');
      const urgentList=document.getElementById('followupUrgentList');
      const historyList=document.getElementById('followupHistoryList');
      if(!list) return;

      const rows=(db.followups||[]).slice().sort((a,b)=>new Date(a.followup_at)-new Date(b.followup_at));
      const openRows=rows.filter(f=>!(f.status==='done'||f.status==='cancelled'));
      const doneRows=rows.filter(f=>f.status==='done'||f.status==='cancelled').sort((a,b)=>new Date(b.completed_at||b.followup_at)-new Date(a.completed_at||a.followup_at));

      const now=new Date();
      const localDate=d=>{
        const x=new Date(d);
        const y=x.getFullYear(),m=String(x.getMonth()+1).padStart(2,'0'),day=String(x.getDate()).padStart(2,'0');
        return y+'-'+m+'-'+day;
      };
      const today=localDate(now);
      let nToday=0,nLate=0,nUpcoming=0;

      openRows.forEach(f=>{
        const d=localDate(f.followup_at);
        if(d===today) nToday++;
        else if(d<today) nLate++;
        else nUpcoming++;
      });

      document.getElementById('followToday').textContent=String(nToday);
      document.getElementById('followLate').textContent=String(nLate);
      document.getElementById('followUpcoming').textContent=String(nUpcoming);

      const card=f=>{
        const ca=db.cases.find(x=>String(x.id)===String(f.case_id))||{};
        const emp=(db.staff||[]).find(x=>x.id===f.employee_id);
        const dt=new Date(f.followup_at);
        const d=Number.isFinite(dt.getTime())?dt.toLocaleString('ar-KW',{dateStyle:'medium',timeStyle:'short'}):String(f.followup_at||'');
        const isOpen=!(f.status==='done'||f.status==='cancelled');
        return '<div class="card" style="box-shadow:none">'+
          '<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap">'+
            '<div><b>'+esc(ca.client_name||'عميل')+'</b><div class="hint">PAW-'+String(ca.id||f.case_id).padStart(4,'0')+' • '+esc(ca.client_phone||'بدون رقم')+'</div></div>'+
            '<span class="status '+(f.status==='done'?'paid':'')+'">'+esc(followupStatusLabel(f.status))+'</span>'+
          '</div>'+
          '<div style="margin-top:8px"><b>الموعد:</b> '+esc(d)+'</div>'+
          (f.reason?'<div class="hint">السبب: '+esc(f.reason)+'</div>':'')+
          (f.notes?'<div class="hint">ملاحظة: '+esc(f.notes)+'</div>':'')+
          '<div class="hint">الموظف: '+esc(emp?.name||ca.staff||'غير محدد')+'</div>'+
          (isOpen?'<div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:10px">'+
            '<button class="btn soft" onclick="setFollowupStatus(\''+f.id+'\',\'done\')">✓ تم / خلص الموضوع</button>'+
            '<button class="btn soft" onclick="openCaseDetails(\''+String(ca.id||f.case_id)+'\')"><!--paw-i18n-->فتح الحالة</button>'+
            '<button class="btn soft" onclick="setFollowupStatus(\''+f.id+'\',\'no_answer\')"><!--paw-i18n-->ما رد</button>'+
            '<button class="btn soft" onclick="setFollowupStatus(\''+f.id+'\',\'confirmed\')"><!--paw-i18n-->تم التأكيد</button>'+
            '<button class="btn danger" onclick="setFollowupStatus(\''+f.id+'\',\'cancelled\')"><!--paw-i18n-->ألغى</button>'+
          '</div>':'')+
        '</div>';
      };

      const urgent=openRows.filter(f=>{
        const t=new Date(f.followup_at).getTime();
        return Number.isFinite(t)&&t<=Date.now()+15*60*1000;
      });

      if(urgentList) urgentList.innerHTML=urgent.length?urgent.map(card).join(''):'<div class="card"><div class="hint">ما في متابعة تحتاج تدخل الحين.</div></div>';
      list.innerHTML=openRows.length?openRows.map(card).join(''):'<div class="card"><div class="hint">ما في متابعات مفتوحة للحين.</div></div>';
      if(historyList) historyList.innerHTML=doneRows.length?doneRows.map(card).join(''):'<div class="card"><div class="hint">ما في متابعات منتهية للحين.</div></div>';
    };

    window.setFollowupStatus = async function(id,status){
      try{
        await api('followups?id=eq.'+encodeURIComponent(id),{
          method:'PATCH',
          headers:{Prefer:'return=minimal'},
          body:JSON.stringify({status,completed_at:(status==='done'||status==='cancelled')?new Date().toISOString():null})
        });
        await loadData();
        renderFollowups();
        toast('تم تحديث المتابعة');
      }catch(e){console.error(e);alert('تعذر تحديث المتابعة')}
    };

    window.addCaseFollowup = async function(){
      const caseId=document.getElementById('editCaseId').value;
      const at=document.getElementById('caseFollowupAt')?.value;
      const reason=document.getElementById('caseFollowupReason')?.value.trim()||null;
      const notes=document.getElementById('caseFollowupNotes')?.value.trim()||null;
      const row=db.cases.find(x=>String(x.id)===String(caseId));
      const btn=document.querySelector('#caseFollowupBox button[onclick="addCaseFollowup()"]');
      if(!at){alert('اختاري تاريخ ووقت المتابعة');return}
      try{
        if(btn){btn.disabled=true;btn.textContent='جاري الحفظ...';}
        const saved=await api('followups',{
          method:'POST',
          headers:{Prefer:'return=representation'},
          body:JSON.stringify({
            case_id:Number(caseId),
            employee_id:row?.employeeId||row?.employee_id||null,
            followup_at:new Date(at).toISOString(),
            reason,
            notes,
            status:'pending'
          })
        });
        if(!saved||!saved[0]||!saved[0].id) throw new Error('لم يتم تأكيد حفظ المتابعة');
        db.followups=Array.isArray(db.followups)?db.followups:[];
        db.followups.push(saved[0]);
        if(document.getElementById('caseFollowupAt')) document.getElementById('caseFollowupAt').value='';
        if(document.getElementById('caseFollowupReason')) document.getElementById('caseFollowupReason').value='';
        if(document.getElementById('caseFollowupNotes')) document.getElementById('caseFollowupNotes').value='';
        loadCaseFollowups(caseId);
        renderFollowups();
        checkFollowupAlerts(false);
        toast('تم حفظ المتابعة بنجاح');
        try{ await loadData(); }catch(e){ console.warn('refresh after followup save failed',e); }
      }catch(e){
        console.error(e);
        alert('تعذر حفظ المتابعة. ما راح نعتبرها محفوظة إلا إذا أكد النظام الحفظ.');
      }finally{
        if(btn){btn.disabled=false;btn.textContent='+ إضافة متابعة';}
      }
    };

    window.loadCaseFollowups = function(caseId){
      const box=document.getElementById('caseFollowupHistory');
      if(!box) return;
      const rows=(db.followups||[]).filter(f=>String(f.case_id)===String(caseId)).sort((a,b)=>String(b.followup_at||'').localeCompare(String(a.followup_at||'')));
      box.innerHTML=rows.length?rows.map(f=>'<div class="card" style="box-shadow:none;margin-top:7px"><b>'+esc(followupStatusLabel(f.status))+'</b><div class="hint">'+esc(String(f.followup_at||'').replace('T',' ').slice(0,16))+(f.reason?' • '+esc(f.reason):'')+'</div></div>').join(''):'<div class="hint">ما في متابعة مسجلة على هالحالة.</div>';
    };

    function ensureFollowupUI(){
      if(document.getElementById('caseFollowupBox')) return;
      const modal=document.querySelector('#completeCaseModal .modal');
      const saveBtn=modal&&Array.from(modal.querySelectorAll('button')).find(b=>b.textContent.includes('حفظ كل التعديلات'));
      if(!modal||!saveBtn) return;
      const box=document.createElement('div');
      box.id='caseFollowupBox';
      box.innerHTML=
        '<div class="section"><h2><!--paw-i18n-->المتابعة</h2></div>'+
        '<div class="card" style="box-shadow:none">'+
          '<div class="grid2">'+
            '<div class="field"><label>تاريخ ووقت المتابعة</label><input id="caseFollowupAt" type="datetime-local"></div>'+
            '<div class="field"><label>سبب المتابعة</label><input id="caseFollowupReason" placeholder="مثال: تأكيد الموعد"></div>'+
          '</div>'+
          '<div class="field" style="margin-top:8px"><label><!--paw-i18n-->ملاحظة</label><textarea id="caseFollowupNotes" rows="2"></textarea></div>'+
          '<button class="btn soft" style="width:100%;margin-top:9px" type="button" onclick="addCaseFollowup()">+ إضافة متابعة</button>'+
          '<div id="caseFollowupHistory" style="margin-top:8px"></div>'+
        '</div>';
      saveBtn.parentNode.insertBefore(box,saveBtn);
    }

    const originalOpenCaseDetailsForFollowups=window.openCaseDetails;
    window.openCaseDetails=function(id){
      originalOpenCaseDetailsForFollowups(id);
      ensureFollowupUI();
      loadCaseFollowups(id);
    };

    const prevShowPageFollowups=window.showPage;
    window.showPage=async function(id){
      prevShowPageFollowups(id);
      if(id==='followups'){
        try{
          db.followups=await api('followups?select=*&order=followup_at.asc');
        }catch(e){
          console.error('followups refresh failed',e);
          db.followups=db.followups||[];
        }
        renderFollowups();
        checkFollowupAlerts(false);
      }
    };


    const originalLoadDataForFollowups=window.loadData;
    window.loadData=async function(){
      await originalLoadDataForFollowups();
      try{
        db.followups=await api('followups?select=*');
        if(document.getElementById('followupList')) renderFollowups();
      }catch(e){console.error('followups load failed',e);db.followups=[]}
    };


    const followupAlerted=new Set();

    function playFollowupBeep(){
      try{
        const AC=window.AudioContext||window.webkitAudioContext;
        if(!AC) return;
        const ctx=new AC(),osc=ctx.createOscillator(),gain=ctx.createGain();
        osc.type='sine'; osc.frequency.value=880;
        gain.gain.setValueAtTime(0.0001,ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.18,ctx.currentTime+0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001,ctx.currentTime+0.35);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(); osc.stop(ctx.currentTime+0.38);
      }catch(e){console.warn('beep unavailable',e)}
    }

    window.enableBrowserFollowupNotifications=async function(){
      if(!('Notification' in window)){alert('هذا المتصفح ما يدعم إشعارات المتصفح');return}
      try{
        const p=await Notification.requestPermission();
        if(p==='granted'){toast('تم تفعيل تنبيه المتصفح');checkFollowupAlerts(true)}
        else alert('لازم تسمحين بالإشعارات من المتصفح');
      }catch(e){console.error(e);alert('تعذر تفعيل الإشعارات')}
    };

    function checkFollowupAlerts(force){
      const rows=(db.followups||[]).filter(f=>!(f.status==='done'||f.status==='cancelled'));
      const now=Date.now();
      const dueSoon=rows.filter(f=>{
        const t=new Date(f.followup_at).getTime();
        return Number.isFinite(t) && t<=now+15*60*1000;
      });

      const badge=document.getElementById('followupNavBadge');
      const banner=document.getElementById('followupAlertBanner');
      const txt=document.getElementById('followupAlertText');

      // Red badge = ANY open follow-up, even if its time is later.
      if(badge && !document.getElementById('followupFinanceList')){
        badge.textContent=String(rows.length);
        badge.style.display=rows.length?'inline-block':'none';
      }

      // Red banner + sound/browser notification = due within 15 minutes or overdue.
      if(banner){
        banner.style.display=dueSoon.length?'block':'none';
        if(txt) txt.textContent=dueSoon.length===1
          ? 'متابعة واحدة موعدها خلال 15 دقيقة أو متأخرة'
          : 'عندك '+dueSoon.length+' متابعات موعدها خلال 15 دقيقة أو متأخرة';
      }

      dueSoon.forEach(f=>{
        if(!force && followupAlerted.has(f.id)) return;
        followupAlerted.add(f.id);
        const ca=db.cases.find(x=>String(x.id)===String(f.case_id))||{};
        const title='PawApp متابعة';
        const body=(ca.client_name||'عميل')+' • '+(f.reason||'موعد متابعة');
        if(document.visibilityState==='visible') playFollowupBeep();
        if('Notification' in window && Notification.permission==='granted'){
          try{ new Notification(title,{body,tag:'followup-'+f.id,renotify:false}); }catch(e){}
        }
      });

      if(document.getElementById('followupList')) renderFollowups();
    }

    document.addEventListener('click',function onceAudio(){
      try{playFollowupBeep()}catch(e){}
      document.removeEventListener('click',onceAudio);
    },{once:true});

    async function refreshFollowupsFromServer(){
      try{
        const fresh=await api('followups?select=*&order=followup_at.asc');
        db.followups=Array.isArray(fresh)?fresh:[];
        checkFollowupAlerts(false);
      }catch(e){console.error('followup polling failed',e);}
    }

    setInterval(refreshFollowupsFromServer,20000);
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkFollowupAlerts(false)});

    const previousLoadDataForAlerts=window.loadData;
    window.loadData=async function(){
      await previousLoadDataForAlerts();
      checkFollowupAlerts(false);
    };



    /* payment-destination-v2 */
    function v2ClientPaid(c){
      return !!c.client_paid || (clientRem(c)<=0.0001 && Number(c.total_amount||0)>0);
    }
    function v2CollectFromProvider(c){
      if(!v2ClientPaid(c) || c.client_paid_to!=='provider') return 0;
      return Math.max(0,Number(c.pawapp_amount||0)-Number(c.pawapp_received_from_provider||0));
    }
    function v2PayProvider(c){
      if(!v2ClientPaid(c) || c.client_paid_to!=='pawapp') return 0;
      return Math.max(0,Number(c.provider_amount||0)-Number(c.providerPaid||0));
    }
    function v2Route(c){
      if(!v2ClientPaid(c)) return 'لم يسدد';
      if(c.client_paid_to==='pawapp') return 'دفع لـ PawApp';
      if(c.client_paid_to==='provider') return 'دفع للشركة / الفريلانسر';
      return 'تم السداد - حددي دفع لمن';
    }
    window.toggleNewPaymentFields=function(){
      const paid=document.getElementById('cClientPaid')&&document.getElementById('cClientPaid').value==='paid';
      const a=document.getElementById('cPaidToWrap'),b=document.getElementById('cDueDateWrap');
      if(a)a.style.display=paid?'flex':'none';
      if(b)b.style.display=paid?'none':'flex';
      if(paid&&document.getElementById('cClientDueDate'))document.getElementById('cClientDueDate').value='';
    };
    window.toggleEditPaymentFields=function(){
      const paid=document.getElementById('eClientPaid')&&document.getElementById('eClientPaid').value==='paid';
      const route=document.getElementById('ePaidTo')?document.getElementById('ePaidTo').value:'';
      const a=document.getElementById('ePaidToWrap'),b=document.getElementById('eDueDateWrap'),d=document.getElementById('ePawappCollectedWrap');
      if(a)a.style.display=paid?'flex':'none';
      if(b)b.style.display=paid?'none':'flex';
      if(d)d.style.display=(paid&&route==='provider')?'flex':'none';
      if(paid&&document.getElementById('eClientDueDate'))document.getElementById('eClientDueDate').value='';
      const id=document.getElementById('editCaseId')?document.getElementById('editCaseId').value:'';
      const row=db.cases.find(function(x){return String(x.id)===String(id)});
      const s=document.getElementById('eFinancialSummary');
      if(s&&row){
        if(!paid){
          s.innerHTML='<b class="red">المعلق فقط: تحصيل من العميل</b><div class="hint">متبقي على العميل '+money(clientRem(row))+'</div>';
        }else if(!route){
          s.innerHTML='<b class="red">العميل مسدد ✓ لكن ناقص تحديد جهة الدفع</b><div class="hint">اختاري فوق: دفع لـ PawApp أو دفع للشركة / العيادة مباشرة.</div>';
        }else if(route==='provider'){
          const left=Math.max(0,Number(row.pawapp_amount||0)-(document.getElementById('ePawappCollected').value==='yes'?Number(row.pawapp_amount||0):Number(row.pawapp_received_from_provider||0)));
          s.innerHTML=left>0
            ?'<b class="red">العميل مسدد ✓ — المعلق فقط: تحصيل حصة PawApp من الشركة</b><div class="hint">المبلغ المطلوب تحصيله '+money(left)+' • بعد التحصيل اختاري "نعم" في: تم استلام حصة PawApp من الشركة؟</div>'
            :'<b class="green">العميل مسدد ✓ وحصة PawApp مستلمة ✓</b><div class="hint">لا يوجد تحصيل مالي ناقص من الشركة.</div>';
        }else{
          const left=v2PayProvider(row);
          s.innerHTML=left>0
            ?'<b class="red">العميل مسدد لـ PawApp ✓ — المعلق فقط: دفع مستحق الشركة</b><div class="hint">المبلغ المطلوب دفعه للشركة '+money(left)+'</div>'
            :'<b class="green">العميل مسدد ✓ وتمت تسوية مستحق الشركة ✓</b><div class="hint">لا يوجد سداد مالي ناقص.</div>';
        }
      }
    };
    window.toggleEditDueDate=window.toggleEditPaymentFields;

    const v2OpenCase=window.openCaseDetails;
    window.openCaseDetails=function(id){
      v2OpenCase(id);
      const row=db.cases.find(function(x){return String(x.id)===String(id)});
      if(!row)return;
      const paid=v2ClientPaid(row);
      if(document.getElementById('eClientPaid'))document.getElementById('eClientPaid').value=paid?'paid':'unpaid';
      if(document.getElementById('ePaidTo'))document.getElementById('ePaidTo').value=row.client_paid_to||'';
      if(document.getElementById('ePawappCollected'))document.getElementById('ePawappCollected').value=(Number(row.pawapp_amount||0)>0&&Number(row.pawapp_received_from_provider||0)>=Number(row.pawapp_amount||0)-0.0001)?'yes':'no';
      window.toggleEditPaymentFields();
    };

    const v2OpenNewCase=window.openNewCase;
    window.openNewCase=function(){
      v2OpenNewCase();
      if(document.getElementById('cClientPaid'))document.getElementById('cClientPaid').value='unpaid';
      if(document.getElementById('cPaidTo'))document.getElementById('cPaidTo').value='pawapp';
      if(document.getElementById('cClientDueDate'))document.getElementById('cClientDueDate').value='';
      window.toggleNewPaymentFields();
    };

    window.saveCase=async function(){
      const client=document.getElementById('cClient').value.trim();
      const employeeId=document.getElementById('cStaff').value;
      const providerId=document.getElementById('cProvider').value;
      const service=document.getElementById('cService').value;
      const petType=document.getElementById('cPetType').value;
      const base=Number(document.getElementById('cAmount').value||0);
      const feeType=document.getElementById('cFeeType').value;
      const feeValue=Number(document.getElementById('cCommission').value||0);
      const paidNow=document.getElementById('cClientPaid').value==='paid';
      const paidTo=paidNow?(document.getElementById('cPaidTo').value||'pawapp'):null;
      const missing=[];
      if(!client)missing.push('اسم العميل');
      if(!petType)missing.push('نوع الحيوان');
      if(!employeeId)missing.push('الموظف المسؤول');
      if(!providerId)missing.push('الشركة / الفريلانسر');
      if(!service)missing.push('الخدمة');
      if(base<=0)missing.push('السعر');
      if(missing.length){alert('باقي تكملين: '+missing.join('، '));return}
      const total=feeType==='fixed'?base+feeValue:base;
      const pw=feeType==='fixed'?feeValue:total*feeValue/100;
      const providerAmount=Math.max(0,total-pw);
      const tri=function(v){return v==='yes'?true:v==='no'?false:null};
      try{
        const inserted=await api('cases',{
          method:'POST',headers:{Prefer:'return=representation'},
          body:JSON.stringify({
            service_date:document.getElementById('cDate').value||new Date().toISOString().slice(0,10),
            client_name:client,client_phone:document.getElementById('cPhone').value.trim(),
            employee_id:employeeId,provider_id:providerId,service_name:service,
            fee_type:feeType,fee_value:feeValue,total_amount:total,pawapp_amount:pw,provider_amount:providerAmount,
            client_paid:paidNow,client_paid_to:paidTo,pawapp_received_from_provider:0,
            payment_method:document.getElementById('cPayMethod').value,
            client_payment_plan:paidNow?'full':'later',
            client_due_date:paidNow?null:(document.getElementById('cClientDueDate').value||null),
            client_payment_note:document.getElementById('cPaymentNote').value.trim()||null,
            notes:document.getElementById('cNotes').value.trim()||null,
            source:document.getElementById('cSource')?document.getElementById('cSource').value:'manual_test',
            workflow_status:'new_request',requested_service:service,
            location:document.getElementById('cLocation').value.trim()||null,
            pet_type:petType,breed:document.getElementById('cBreed').value.trim()||null,
            pet_age:document.getElementById('cPetAge').value.trim()||null,
            pet_friendly:tri(document.getElementById('cPetFriendly').value),
            reason:document.getElementById('cReason').value.trim()||null,
            vaccinated:tri(document.getElementById('cVaccinated').value),
            microchipped:tri(document.getElementById('cMicrochipped').value),
            has_pet_id:tri(document.getElementById('cHasPetId').value),
            preferred_date:document.getElementById('cDate').value||new Date().toISOString().slice(0,10),
            ...transportPayload('c',service)
          })
        });
        if(paidNow&&paidTo==='pawapp'){
          await api('client_payments',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({
            case_id:inserted[0].id,amount:total,
            paid_at:document.getElementById('cDate').value||new Date().toISOString().slice(0,10),
            method:document.getElementById('cPayMethod').value,
            note:document.getElementById('cPaymentNote').value.trim()||null
          })});
        }
        await loadData();showPage('cases');toast('تم حفظ العملية');
      }catch(e){console.error(e);alert('تعذر حفظ العملية')}
    };

    window.saveCaseDetails=async function(){
      const id=document.getElementById('editCaseId').value;
      const row=db.cases.find(function(x){return String(x.id)===String(id)});if(!row)return;
      const tri=function(v){return v==='yes'?true:v==='no'?false:null};
      const providerId=document.getElementById('eProvider').value||null;
      const service=document.getElementById('eService').value||null;
      const total=Number(document.getElementById('eTotalAmount').value||0);
      const feeType=document.getElementById('eFeeType').value;
      const feeValue=Number(document.getElementById('eFeeValue').value||0);
      const pawAmount=feeType==='fixed'?feeValue:total*feeValue/100;
      const providerAmount=Math.max(0,total-pawAmount);
      const paidNow=document.getElementById('eClientPaid').value==='paid';
      const paidTo=paidNow?(document.getElementById('ePaidTo').value||'pawapp'):null;
      const collected=(paidNow&&paidTo==='provider'&&document.getElementById('ePawappCollected').value==='yes')?pawAmount:0;
      const existingPaid=clientPaidAmt(row);
      try{
        await api('cases?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({
          client_name:document.getElementById('eClientName').value.trim()||row.client_name,
          client_phone:document.getElementById('ePhone').value.trim(),
          employee_id:document.getElementById('eEmployee')?.value||null,
          location:document.getElementById('eLocation').value.trim()||null,
          pet_type:document.getElementById('ePetType').value||null,
          breed:document.getElementById('eBreed').value.trim()||null,
          pet_age:document.getElementById('ePetAge').value.trim()||null,
          pet_friendly:tri(document.getElementById('ePetFriendly').value),
          vaccinated:tri(document.getElementById('eVaccinated').value),
          microchipped:tri(document.getElementById('eMicrochipped').value),
          has_pet_id:tri(document.getElementById('eHasPetId').value),
          reason:document.getElementById('eReason').value.trim()||null,
          provider_id:providerId,service_name:service,requested_service:row.requested_service||service,
          fee_type:feeType,fee_value:feeValue,total_amount:total,pawapp_amount:pawAmount,provider_amount:providerAmount,
          payment_method:document.getElementById('ePaymentMethod').value,
          client_paid:paidNow,client_paid_to:paidTo,pawapp_received_from_provider:collected,
          client_payment_plan:paidNow?'full':'later',
          client_due_date:paidNow?null:(document.getElementById('eClientDueDate').value||null),
          appointment_at:document.getElementById('eAppointmentAt')?.value?new Date(document.getElementById('eAppointmentAt').value).toISOString():null,
          ...transportPayload('e',service)
        })});
        if(paidNow&&paidTo==='pawapp'&&total>0&&existingPaid<total-0.0001){
          await api('client_payments',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({
            case_id:Number(id),amount:total-existingPaid,paid_at:new Date().toISOString().slice(0,10),
            method:document.getElementById('ePaymentMethod').value,note:'تسديد كامل من شاشة الحالة'
          })});
        }
        closeModal('completeCaseModal');await loadData();toast('تم حفظ بيانات الحالة');
      }catch(e){console.error(e);alert('تعذر حفظ البيانات')}
    };

    function providerActivity(pr){
      const mainCases=db.cases.filter(function(c){return c.providerId===pr.id});
      const transportCases=db.cases.filter(function(c){return c.transport_provider_id===pr.id && Number(c.transport_total_amount||0)>0});
      const allCases=[];
      mainCases.forEach(function(c){allCases.push({case:c,role:'main'})});
      transportCases.forEach(function(c){allCases.push({case:c,role:'transport'})});

      const clientMap=new Map();
      allCases.forEach(function(x){
        const c=x.case;
        const key=String(c.client_phone||c.client_name||c.id).toLowerCase();
        if(!clientMap.has(key)) clientMap.set(key,{name:c.client_name||'عميل',phone:c.client_phone||'',cases:[]});
        clientMap.get(key).cases.push(x);
      });

      let sales=0,pawTotal=0,ours=0,theirs=0,attention=0,complete=0;
      const serviceCounts={};
      allCases.forEach(function(x){
        const c=x.case;
        if(x.role==='main'){
          sales+=Number(c.total_amount||0);
          pawTotal+=Number(c.pawapp_amount||0);
          ours+=v2CollectFromProvider(c);
          theirs+=v2PayProvider(c);
          const s=c.service||c.requested_service||'غير محدد';
          serviceCounts[s]=(serviceCounts[s]||0)+1;
        }else{
          sales+=Number(c.transport_total_amount||0);
          pawTotal+=Number(c.transport_pawapp_amount||0);
          const s='Pickup / Drop-off';
          serviceCounts[s]=(serviceCounts[s]||0)+1;
        }
        const needs=!v2ClientPaid(c) || (v2ClientPaid(c)&&!c.client_paid_to) ||
          (x.role==='main' && (v2CollectFromProvider(c)>0.0001 || v2PayProvider(c)>0.0001));
        if(needs) attention++; else complete++;
      });

      return {
        mainCases:mainCases,transportCases:transportCases,allCases:allCases,
        clients:[...clientMap.values()],operations:allCases.length,
        sales:sales,pawTotal:pawTotal,ours:ours,theirs:theirs,
        attention:attention,complete:complete,serviceCounts:serviceCounts
      };
    }

    function financialDashboardTotals(){
      let clientPaidTotal=0,clientUnpaidTotal=0,ours=0,theirs=0,pawTotal=0;
      db.cases.forEach(function(c){
        clientPaidTotal+=clientPaidAmt(c);
        clientUnpaidTotal+=clientRem(c);
        pawTotal+=Number(c.pawapp_amount||0)+Number(c.transport_pawapp_amount||0);
        // Same source of truth used by Follow-up:
        // client paid provider -> PawApp share still collectible from provider.
        // client paid PawApp -> provider share still payable by PawApp.
        ours+=v2CollectFromProvider(c);
        theirs+=v2PayProvider(c);
      });
      return {clientPaidTotal:clientPaidTotal,clientUnpaidTotal:clientUnpaidTotal,ours:ours,theirs:theirs,pawTotal:pawTotal};
    }

    window.renderDashboard=function(){
      const customerKeys=new Set();
      const ft=financialDashboardTotals();
      let clientPaidTotal=ft.clientPaidTotal,clientUnpaidTotal=ft.clientUnpaidTotal,ours=ft.ours,theirs=ft.theirs,pawTotal=ft.pawTotal,needs=0;
      db.cases.forEach(function(c){
        customerKeys.add(String(c.client_phone||c.client_name||c.id).toLowerCase());
        if(financialFollowupItems(c).length || missingFollowupItems(c).length || appointmentFollowupItems(c).length) needs++;
      });

      const set=function(id,val){const e=document.getElementById(id);if(e)e.textContent=val};
      set('kOps',String(db.cases.length));
      set('kCustomers',String(customerKeys.size));
      set('kProviders',String(db.providers.length));
      set('kNeedsFollowup',String(needs));
      set('kClientPaidTotal',money(clientPaidTotal));
      set('kClientUnpaidTotal',money(clientUnpaidTotal));
      set('kOursFromProviders',money(ours));
      set('kOweProviders',money(theirs));

      let recent='';
      db.cases.slice().reverse().slice(0,3).forEach(function(c){
        const pr=byProvider(c.providerId);
        const tp=c.transport_provider_id?byProvider(c.transport_provider_id):null;
        const needsAttention=financialFollowupItems(c).length>0 || missingFollowupItems(c).length>0 || appointmentFollowupItems(c).length>0;
        let transport='';
        if(tp&&Number(c.transport_total_amount||0)>0){
          const tdir=c.transport_direction==='pickup'?'Pickup':c.transport_direction==='dropoff'?'Drop-off':c.transport_direction==='both'?'Pickup + Drop-off':'Pickup / Drop-off';
          transport='<div class="hint" style="margin-top:5px">+ '+esc(tdir)+' • '+esc(tp.name)+' • '+money(c.transport_total_amount)+'</div>';
        }
        recent+='<div class="card provider">'+
          '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h3 style="margin:0">'+esc(c.client_name)+'</h3>'+(needsAttention?'<span class="status unpaid">● تحتاج متابعة</span>':'<span class="status paid"><!--paw-i18n-->مكتملة</span>')+'</div>'+
          '<p>PAW-'+String(c.id).padStart(4,'0')+'</p>'+
          '<div><b>'+esc(c.service||c.requested_service||'—')+'</b><div class="hint">'+esc(pr.name)+'</div>'+transport+'</div>'+
          '<div class="actions"><button class="btn soft" onclick="openCaseWorkflow(\''+c.id+'\',\'missing\')">فتح المطلوب فقط</button></div></div>';
      });
      const box=document.getElementById('dashboardRecentCards');
      if(box)box.innerHTML=recent||'<div class="card">لا توجد عمليات.</div>';
    };

    window.renderProviders=function(){
      const q=(document.getElementById('providerSearch')?.value||'').toLowerCase();
      let h='';
      db.providers.filter(function(p){return !q||p.name.toLowerCase().includes(q)}).forEach(function(p){
        const a=providerActivity(p);
        const typ=p.type==='freelancer'?'فريلانسر':(p.category==='veterinary'?'عيادة / شركة بيطرية':'شركة خدمات');
        const names=a.clients.slice(0,5).map(function(x){return esc(x.name)}).join(' • ');
        h+='<div class="card provider">'+
          '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h3 style="margin:0">'+esc(p.name)+'</h3>'+(a.attention?'<span class="status unpaid">● '+a.attention+' تحتاج متابعة</span>':'<span class="status paid">مستقرة</span>')+'</div>'+
          '<p>'+typ+'</p>'+
          '<div class="miniGrid"><div class="mini"><span><!--paw-i18n-->العملاء</span><b>'+a.clients.length+'</b></div><div class="mini"><span><!--paw-i18n-->العمليات</span><b>'+a.operations+'</b></div><div class="mini"><span><!--paw-i18n-->الخدمات</span><b>'+Object.keys(a.serviceCounts).length+'</b></div></div>'+
          '<div class="miniGrid"><div class="mini"><span><!--paw-i18n-->لنا عندهم</span><b>'+money(a.ours)+'</b></div><div class="mini"><span><!--paw-i18n-->لهم عندنا</span><b>'+money(a.theirs)+'</b></div><div class="mini"><span>الصافي</span><b>'+money(Math.abs(a.ours-a.theirs))+'</b></div></div>'+
          (a.clients.length?'<div class="hint" style="margin-top:9px"><b>العملاء:</b> '+names+(a.clients.length>5?' +'+(a.clients.length-5):'')+'</div>':'')+
          '<div class="actions"><button class="btn primary" onclick="openProviderCRM(\''+p.id+'\')">التفاصيل والتحليل</button><button class="btn soft" onclick="openServiceManager(\''+p.id+'\')"><!--paw-i18n-->الخدمات</button></div>'+
          '</div>';
      });
      const list=document.getElementById('providerList');
      if(list)list.innerHTML=h||'<div class="card"><!--paw-i18n-->لا توجد نتائج</div>';
    };

    window.openProviderCRM=function(id){
      const p=db.providers.find(function(x){return x.id===id});if(!p)return;
      const a=providerActivity(p);
      showPage('providerdetail');
      const set=function(id,val){const e=document.getElementById(id);if(e)e.textContent=val};
      set('providerDetailName',p.name);
      set('providerDetailType',p.type==='freelancer'?'فريلانسر':'شركة / عيادة');
      set('pdClients',String(a.clients.length));
      set('pdOps',String(a.operations));
      set('pdComplete',String(a.complete));
      set('pdPending',String(a.attention));
      set('pdSales',money(a.sales));
      set('pdPaw',money(a.pawTotal));
      set('pdOurs',money(a.ours));
      set('pdTheirs',money(a.theirs));

      const services=Object.entries(a.serviceCounts).sort(function(x,y){return y[1]-x[1]});
      const sb=document.getElementById('pdServices');
      if(sb)sb.innerHTML=services.length?services.map(function(x){
        return '<div class="kpi-line"><span>'+esc(x[0])+'</span><b>'+x[1]+' عملية</b></div>';
      }).join(''):'ما في خدمات مسجلة.';

      let clientsHtml='';
      a.clients.forEach(function(cl){
        const pending=cl.cases.filter(function(x){
          const c=x.case;
          return !v2ClientPaid(c) || !c.client_paid_to || (x.role==='main'&&(v2CollectFromProvider(c)>0.0001||v2PayProvider(c)>0.0001));
        }).length;
        clientsHtml+='<div class="card provider">'+
          '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h3 style="margin:0">'+esc(cl.name)+'</h3>'+(pending?'<span class="status unpaid">● '+pending+' غير مكتملة</span>':'<span class="status paid"><!--paw-i18n-->مكتملة</span>')+'</div>'+
          '<p>'+esc(cl.phone||'بدون رقم')+' • '+cl.cases.length+' عملية</p>'+
          cl.cases.map(function(x){
            const c=x.case;
            const label=x.role==='transport'?'Pickup / Drop-off':(c.service||c.requested_service||'خدمة');
            const amount=x.role==='transport'?Number(c.transport_total_amount||0):Number(c.total_amount||0);
            return '<div class="kpi-line"><span>'+esc(label)+' • PAW-'+String(c.id).padStart(4,'0')+'</span><b>'+money(amount)+'</b></div>';
          }).join('')+
          '</div>';
      });
      const cb=document.getElementById('pdClientList');
      if(cb)cb.innerHTML=clientsHtml||'<div class="card">ما في عملاء مسجلين.</div>';

      const btn=document.getElementById('pdExportBtn');
      if(btn)btn.onclick=function(){exportProviderFullReport(id)};
    };

    window.providerCases=function(id){openProviderCRM(id)};

    window.exportProviderFullReport=function(id){
      const p=db.providers.find(function(x){return x.id===id});if(!p)return;
      const a=providerActivity(p);
      if(!a.operations){alert('ما في عمليات لهذه الجهة');return}
      let csv='Case ID,Date,Client,Phone,Role,Service,Amount KD,PawApp KD,Payment Status,Needs Followup\n';
      a.allCases.forEach(function(x){
        const c=x.case;
        const role=x.role==='transport'?'Transport':'Main';
        const service=x.role==='transport'?'Pickup / Drop-off':(c.service||c.requested_service||'');
        const amount=x.role==='transport'?Number(c.transport_total_amount||0):Number(c.total_amount||0);
        const pawAmt=x.role==='transport'?Number(c.transport_pawapp_amount||0):Number(c.pawapp_amount||0);
        const needs=!v2ClientPaid(c)||!c.client_paid_to||(x.role==='main'&&(v2CollectFromProvider(c)>0.0001||v2PayProvider(c)>0.0001));
        const vals=[c.id,c.service_date||'',c.client_name||'',c.client_phone||'',role,service,amount.toFixed(3),pawAmt.toFixed(3),v2Route(c),needs?'Yes':'No'];
        csv+=vals.map(function(v){return '"'+String(v).replace(/"/g,'""')+'"'}).join(',')+'\n';
      });
      const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8;'});
      const url=URL.createObjectURL(blob),aEl=document.createElement('a');
      aEl.href=url;aEl.download=('PawApp-'+p.name+'-full-report.csv').replace(/\s+/g,'-');
      document.body.appendChild(aEl);aEl.click();document.body.removeChild(aEl);setTimeout(function(){URL.revokeObjectURL(url)},1000);
    };


    window.toggleTransportAddon=function(){
      const yes=document.getElementById('cTransportNeeded')&&document.getElementById('cTransportNeeded').value==='yes';
      const box=document.getElementById('cTransportAddon');
      if(box) box.style.display=yes?'block':'none';
      const sel=document.getElementById('cTransportProvider');
      if(sel){
        const keep=sel.value;
        sel.innerHTML='<option value="">اختاري شركة التوصيل / الفريلانسر</option>';
        db.providers.forEach(function(p){sel.innerHTML+='<option value="'+p.id+'">'+esc(p.name)+'</option>'});
        if([...sel.options].some(function(o){return o.value===keep})) sel.value=keep;
      }
      if(!yes){
        ['cTransportDirection','cTransportProvider','cTransportTotal','cTransportPaw','cTransportAt','cPickupLocation','cDropoffLocation'].forEach(function(id){const e=document.getElementById(id);if(e)e.value=''});
        if(document.getElementById('cTransportProviderAmount'))document.getElementById('cTransportProviderAmount').value='';
        ['calcTransportTotal','calcTransportPaw','calcTransportProvider'].forEach(function(id){const e=document.getElementById(id);if(e)e.textContent=money(0)});
      }
    };

    window.calcTransportAddon=function(){
      const total=Number(document.getElementById('cTransportTotal')?.value||0);
      const pawShare=Number(document.getElementById('cTransportPaw')?.value||0);
      const providerShare=Math.max(0,total-pawShare);
      if(document.getElementById('cTransportProviderAmount'))document.getElementById('cTransportProviderAmount').value=providerShare.toFixed(3);
      if(document.getElementById('calcTransportTotal'))document.getElementById('calcTransportTotal').textContent=money(total);
      if(document.getElementById('calcTransportPaw'))document.getElementById('calcTransportPaw').textContent=money(pawShare);
      if(document.getElementById('calcTransportProvider'))document.getElementById('calcTransportProvider').textContent=money(providerShare);
    };

    const transportOpenNew=window.openNewCase;
    window.openNewCase=function(){
      transportOpenNew();
      if(document.getElementById('cTransportNeeded'))document.getElementById('cTransportNeeded').value='no';
      window.toggleTransportAddon();
    };

    const saveCaseBeforeTransport=window.saveCase;
    window.saveCase=async function(){
      const transportNeeded=document.getElementById('cTransportNeeded')?.value==='yes';
      if(transportNeeded){
        const tp=document.getElementById('cTransportProvider')?.value||'';
        const dir=document.getElementById('cTransportDirection')?.value||'';
        const total=Number(document.getElementById('cTransportTotal')?.value||0);
        const pawShare=Number(document.getElementById('cTransportPaw')?.value||0);
        const miss=[];
        if(!dir)miss.push('نوع Pickup / Drop-off');
        if(!tp)miss.push('شركة التوصيل');
        if(total<=0)miss.push('سعر النقل');
        if(pawShare<0||pawShare>total)miss.push('حصة PawApp من النقل');
        if(miss.length){alert('باقي تكملين بالنقل: '+miss.join('، '));return}
      }
      const beforeRows=db.cases.length;
      await saveCaseBeforeTransport();
      if(!transportNeeded) return;
      await loadData();
      const newest=db.cases.slice().sort(function(a,b){return Number(b.id)-Number(a.id)})[0];
      if(!newest || db.cases.length<=beforeRows) return;
      const total=Number(document.getElementById('cTransportTotal')?.value||0);
      const pawShare=Number(document.getElementById('cTransportPaw')?.value||0);
      const at=document.getElementById('cTransportAt')?.value||'';
      try{
        await api('cases?id=eq.'+encodeURIComponent(newest.id),{
          method:'PATCH',
          headers:{Prefer:'return=minimal'},
          body:JSON.stringify({
            transport_direction:document.getElementById('cTransportDirection')?.value||null,
            transport_provider_id:document.getElementById('cTransportProvider')?.value||null,
            transport_total_amount:total,
            transport_pawapp_amount:pawShare,
            transport_provider_amount:Math.max(0,total-pawShare),
            transport_at:at?new Date(at).toISOString():null,
            pickup_location:document.getElementById('cPickupLocation')?.value.trim()||null,
            dropoff_location:document.getElementById('cDropoffLocation')?.value.trim()||null
          })
        });
        await loadData();
      }catch(e){console.error(e);alert('تم حفظ العملية لكن تعذر حفظ بيانات Pickup / Drop-off')}
    };

    
    const WORKFLOW_META={
      new_request:{label:'New — جديد',next:'التواصل مع العميل'},
      client_contacted:{label:'Client Contacted — تم التواصل مع العميل',next:'تأكيد الطبيب / مقدم الخدمة'},
      provider_confirmed:{label:'Doctor / Provider Confirmed — تم تأكيد الطبيب / مقدم الخدمة',next:'متابعة الموعد وإتمام الخدمة'},
      appointment_completed:{label:'Appointment Completed — تم الموعد / الخدمة',next:'إكمال الدفع والتسويات'},
      payment_completed:{label:'Payment Completed — اكتمل الدفع والتسويات',next:'مراجعة الحالة ثم إغلاقها'},
      closed:{label:'Closed — مغلقة',next:'لا يوجد إجراء مطلوب'},
      cancelled:{label:'Cancelled — ملغاة',next:'لا يوجد إجراء مطلوب'}
    };

    function workflowLabel(status){
      return window.PawI18n?.t((WORKFLOW_META[status]||WORKFLOW_META.new_request).label)??(WORKFLOW_META[status]||WORKFLOW_META.new_request).label;
    }

    function workflowState(c){
      const status=c.workflow_status||'new_request';
      if(status==='cancelled') return {stage:workflowLabel(status),task:'الحالة ملغاة',focus:'complete'};
      if(status==='closed') return {stage:workflowLabel(status),task:'لا يوجد إجراء مطلوب',focus:'complete'};

      const missing=missingFollowupItems(c);
      if(missing.length){
        return {stage:workflowLabel(status),task:'استكمال: '+missing[0],focus:'missing'};
      }

      if(status==='new_request'){
        return {stage:workflowLabel(status),task:'التواصل مع العميل ثم تغيير المرحلة إلى Client Contacted',focus:'all'};
      }
      if(status==='client_contacted'){
        return {stage:workflowLabel(status),task:'تأكيد الطبيب / مقدم الخدمة ثم تغيير المرحلة إلى Provider Confirmed',focus:'all'};
      }

      const appointments=appointmentFollowupItems(c);
      if(status==='provider_confirmed' && appointments.length){
        return {stage:workflowLabel(status),task:appointments[0].label+' • '+formatFollowupDate(appointments[0].at),focus:'appointment'};
      }
      if(status==='provider_confirmed'){
        return {stage:workflowLabel(status),task:'بعد تنفيذ الموعد / الخدمة غيّري المرحلة إلى Appointment Completed',focus:'appointment'};
      }

      const financial=financialFollowupItems(c);
      if(status==='appointment_completed' && financial.length){
        return {stage:workflowLabel(status),task:financial[0].label+' — '+financial[0].detail,focus:'finance'};
      }
      if(status==='appointment_completed'){
        return {stage:workflowLabel(status),task:'الدفع والتسويات مكتملة — لا توجد معلومات مالية ناقصة',focus:'finance'};
      }
      if(status==='payment_completed'){
        return {stage:workflowLabel(status),task:'راجعي الحالة ثم غيّري المرحلة إلى Closed',focus:'all'};
      }

      return {stage:workflowLabel(status),task:(WORKFLOW_META[status]||WORKFLOW_META.new_request).next,focus:'all'};
    }

    window.saveWorkflowStatus=async function(){
      const caseId=document.getElementById('editCaseId')?.value||'';
      const select=document.getElementById('eWorkflowStatus');
      const status=select?.value||'new_request';
      const row=db.cases.find(function(x){return String(x.id)===String(caseId)});
      if(!caseId||!row) return;
      if(row.workflow_status===status){
        focusCaseEditor(row,'all');
        return;
      }
      try{
        await api('cases?id=eq.'+encodeURIComponent(caseId),{
          method:'PATCH',
          headers:{Prefer:'return=minimal'},
          body:JSON.stringify({workflow_status:status})
        });
        row.workflow_status=status;
        focusCaseEditor(row,'all');
        if(window.renderAutomaticFollowups) window.renderAutomaticFollowups();
        if(window.renderCases) window.renderCases();
        toast('تم تحديث مرحلة الحالة');
      }catch(e){
        console.error(e);
        alert('تعذر تحديث مرحلة الحالة');
        select.value=row.workflow_status||'new_request';
      }
    };

    function populateEditEmployees(selectedId){
      const sel=document.getElementById('eEmployee');
      if(!sel) return;
      sel.innerHTML='<option value=""><!--paw-i18n-->اختاري الموظف المسؤول</option>';
      (db.staff||[]).forEach(function(emp){
        sel.innerHTML+='<option value="'+emp.id+'">'+esc(emp.name)+'</option>';
      });
      sel.value=selectedId||'';
    }

    function setEditSectionVisible(id,show){
      const el=document.getElementById(id);
      if(el) el.style.display=show?'':'none';
    }

    window.showAllCaseEditSections=function(){
      ['editClientSectionTitle','editClientSection','editServiceSectionTitle','editServiceSection','editPaymentSectionTitle','editPaymentSection','caseAttachmentsBox','caseFollowupBox'].forEach(function(id){
        setEditSectionVisible(id,true);
      });
      const btn=document.getElementById('workflowShowAllBtn');
      if(btn) btn.style.display='none';
    };

    function focusCaseEditor(c,mode){
      const state=workflowState(c);
      const stage=document.getElementById('workflowStageLabel');
      const task=document.getElementById('workflowTaskLabel');
      const workflowSelect=document.getElementById('eWorkflowStatus');
      if(stage) stage.textContent=state.stage;
      if(task) task.textContent=state.task;
      if(workflowSelect) workflowSelect.value=c.workflow_status||'new_request';

      window.showAllCaseEditSections();
      if(!mode || mode==='all' || state.focus==='complete') return;

      const ids=['editClientSectionTitle','editClientSection','editServiceSectionTitle','editServiceSection','editPaymentSectionTitle','editPaymentSection','caseAttachmentsBox','caseFollowupBox'];
      ids.forEach(function(id){setEditSectionVisible(id,false)});
      const showAll=document.getElementById('workflowShowAllBtn');
      if(showAll) showAll.style.display='block';

      if(mode==='missing'){
        const first=missingFollowupItems(c)[0]||'';
        if(first.includes('الموظف')||first.includes('نوع الحيوان')||first.includes('الموقع')){
          setEditSectionVisible('editClientSectionTitle',true);
          setEditSectionVisible('editClientSection',true);
        }else{
          setEditSectionVisible('editServiceSectionTitle',true);
          setEditSectionVisible('editServiceSection',true);
        }
      }else if(mode==='finance'){
        setEditSectionVisible('editPaymentSectionTitle',true);
        setEditSectionVisible('editPaymentSection',true);
        setEditSectionVisible('caseAttachmentsBox',true);
      }else if(mode==='appointment'){
        setEditSectionVisible('editPaymentSectionTitle',true);
        setEditSectionVisible('editPaymentSection',true);
        setEditSectionVisible('caseFollowupBox',true);
      }
    }

    window.openCaseWorkflow=function(id,mode){
      window.openCaseDetails(id);
      const row=db.cases.find(function(x){return String(x.id)===String(id)});
      if(row) focusCaseEditor(row,mode||workflowState(row).focus);
    };

// Only already-imported, paid-and-closed historical records are exempt.
    // New cases, including backdated cases, still require normal follow-up.
    function isArchivedHistoricalCase(c){
      return c.workflow_status==='closed' && c.client_paid===true &&
        /\[BULK_IMPORT:2026:(?:7|8|9):ROW:\d+\]/.test(String(c.notes||''));
    }

    function financialFollowupItems(c){
      if(isArchivedHistoricalCase(c)||c.workflow_status==='cancelled') return [];
      const items=[];
      const paid=v2ClientPaid(c);
      if(!paid && clientRem(c)>0.0001){
        items.push({kind:'client',label:'تحصيل من العميل',detail:'متبقي على العميل '+money(clientRem(c)),action:'edit'});
      }else if(paid && !c.client_paid_to){
        items.push({kind:'route',label:'تحديد جهة الدفع',detail:'العميل دفع، حددي دفع لـ PawApp أو للشركة',action:'edit'});
      }
      return items;
    }

    function missingFollowupItems(c){
      // Client-facing data quality only. Provider payouts and PawApp commission
      // collections belong exclusively to the settlements ledger.
      if(c.workflow_status==='cancelled') return [];
      if(isArchivedHistoricalCase(c)) return [];
      const items=[];
      const name=String(c.client_name||'').trim();
      const phone=String(c.client_phone||'').replace(/[^0-9]/g,'');
      const pet=String(c.pet_type||'').trim();
      const service=String(c.service||c.service_name||c.requested_service||'').trim();
      if(!name || /^(unknown|غير معروف|بدون اسم|n\/a|null)$/i.test(name)) items.push('اسم العميل الحقيقي');
      if(phone.length<8) items.push('رقم هاتف العميل');
      if(!pet || /^(unknown|غير معروف|n\/a|null)$/i.test(pet)) items.push('نوع الحيوان');
      if(!c.providerId && !c.provider_id) items.push('مقدم الخدمة');
      if(!service || /^(unknown|غير معروف|n\/a|null)$/i.test(service)) items.push('الخدمة المطلوبة');
      // Missing service price is a finance/data-reconciliation issue, not a customer follow-up.
      // Keep it out of the operational follow-up count; review it in finance before settlement.
      // Missing staff assignment and optional location are operational fields,
      // not automatic customer follow-ups for imported historical records.
      if(c.transport_provider_id && Number(c.transport_total_amount||0)>0){
        if(!c.pickup_location) items.push('موقع الاستلام Pickup');
        if(!c.dropoff_location) items.push('موقع التوصيل Drop-off');
      }
      return items;
    }

    function appointmentFollowupItems(c){
      const status=c.workflow_status||'new_request';
      // Once the service/appointment is completed, the appointment reminder is finished
      // and must disappear from Follow-up. Financial items continue separately.
      if(status==='appointment_completed'||status==='payment_completed'||status==='closed'||status==='cancelled'){
        return [];
      }
      const out=[];
      const completedAt=c.appointment_followed_up_at?new Date(c.appointment_followed_up_at):null;
      const reminderAt=c.appointment_reminder_at?new Date(c.appointment_reminder_at):null;

      if(reminderAt && Number.isFinite(reminderAt.getTime()) && (!completedAt || reminderAt>completedAt)){
        out.push({at:reminderAt,type:'snoozed',label:'تذكير مؤجل'});
      }else if(!completedAt){
        if(c.appointment_at){
          const d=new Date(c.appointment_at);
          if(Number.isFinite(d.getTime()) && d.getTime()>=Date.now()-24*60*60*1000){
            out.push({at:d,type:'appointment',label:'موعد العميل'});
          }
        }else if(['booking_form_test','booking_form'].includes(c.source) && c.preferred_date){
          const d=new Date(String(c.preferred_date)+'T12:00:00');
          if(Number.isFinite(d.getTime()) && d.getTime()>=Date.now()-24*60*60*1000){
            out.push({at:d,type:'preferred',label:'موعد مفضل من النموذج'});
          }
        }
      }

      (db.followups||[]).filter(function(f){
        return String(f.case_id)===String(c.id) && !(f.status==='done'||f.status==='cancelled');
      }).forEach(function(f){
        const d=new Date(f.followup_at);
        if(Number.isFinite(d.getTime())) out.push({at:d,type:'manual',label:f.reason||'متابعة'});
      });
      return out.sort(function(a,b){return a.at-b.at});
    }

    function formatFollowupDate(d){
      try{
        return d.toLocaleString('ar-KW',{dateStyle:'medium',timeStyle:'short'});
      }catch(e){return String(d)}
    }

    function followupCaseHeader(c,badge){
      const pr=byProvider(c.providerId);
      const t=(ar,en)=>window.PawI18n?.t(ar,en)??ar;
      const requested=String(c.requested_service||c.service_name||c.service||'').trim();
      return '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">'+
        '<div style="min-width:0;overflow-wrap:anywhere"><h3 style="margin:0">'+esc(c.client_name||t('عميل','Customer'))+'</h3>'+
        '<div class="hint">PAW-'+String(c.id).padStart(4,'0')+' • '+esc(pr.name)+'</div>'+
        '<div data-followup-requested-service style="margin-top:7px;line-height:1.5"><span class="hint">'+esc(t('الخدمة المطلوبة','Requested service'))+': </span><b>'+esc(requested||t('غير محددة','Not specified'))+'</b></div></div>'+
        badge+'</div>';
    }


    function missingTaskKey(label){
      if(label==='اختيار الشركة / الفريلانسر') return 'provider';
      if(label==='اختيار الخدمة') return 'service';
      if(label==='إدخال السعر') return 'price';
      if(label==='تحديد الموظف المسؤول') return 'employee';
      if(label==='نوع الحيوان') return 'pet_type';
      if(label==='الموقع / المنطقة') return 'location';
      if(label==='موقع الاستلام Pickup') return 'pickup_location';
      if(label==='موقع التوصيل Drop-off') return 'dropoff_location';
      return '';
    }

    window.openMissingTask=function(caseId){
      const row=db.cases.find(function(x){return String(x.id)===String(caseId)});
      if(!row) return;

      const label=missingFollowupItems(row)[0]||'';
      const key=missingTaskKey(label);
      if(!key){
        window.openCaseWorkflow(caseId,'missing');
        return;
      }

      const idEl=document.getElementById('missingTaskCaseId');
      const keyEl=document.getElementById('missingTaskKey');
      const labelEl=document.getElementById('missingTaskLabel');
      const field=document.getElementById('missingTaskField');
      if(idEl) idEl.value=caseId;
      if(keyEl) keyEl.value=key;
      if(labelEl) labelEl.textContent=label;
      if(!field) return;

      let html='';
      if(key==='provider'){
        html='<div class="field"><label><!--paw-i18n-->الشركة / الفريلانسر</label><select id="missingTaskValue"><option value=""><!--paw-i18n-->اختاري</option>'+
          db.providers.map(function(p){return '<option value="'+p.id+'">'+esc(p.name)+'</option>'}).join('')+
          '</select></div>';
      }else if(key==='service'){
        const pr=byProvider(row.providerId);
        html='<div class="field"><label><!--paw-i18n-->الخدمة</label><select id="missingTaskValue"><option value=""><!--paw-i18n-->اختاري</option>'+
          (pr.services||[]).map(function(s){return '<option value="'+esc(s)+'">'+esc(s)+'</option>'}).join('')+
          '</select></div>';
      }else if(key==='price'){
        html='<div class="field"><label><!--paw-i18n-->إجمالي ما يدفعه العميل (د.ك)</label><input id="missingTaskValue" type="number" min="0" step="0.001" inputmode="decimal"></div>';
      }else if(key==='employee'){
        html='<div class="field"><label><!--paw-i18n-->الموظف المسؤول</label><select id="missingTaskValue"><option value=""><!--paw-i18n-->اختاري</option>'+
          (db.staff||[]).map(function(e){return '<option value="'+e.id+'">'+esc(e.name)+'</option>'}).join('')+
          '</select></div>';
      }else if(key==='pet_type'){
        html='<div class="field"><label><!--paw-i18n-->نوع الحيوان</label><select id="missingTaskValue"><option value=""><!--paw-i18n-->اختاري</option><option>كلب</option><option>قط</option><option>طائر</option><option>أرنب</option><option>أخرى</option></select></div>';
      }else{
        const title=key==='location'?'المنطقة / الموقع':key==='pickup_location'?'مكان الاستلام':'مكان التوصيل';
        html='<div class="field"><label>'+title+'</label><input id="missingTaskValue"></div>';
      }

      field.innerHTML=html;
      const modal=document.getElementById('missingTaskModal');
      if(modal) modal.classList.add('show');
    };

    window.saveMissingTask=async function(){
      const caseId=document.getElementById('missingTaskCaseId')?.value||'';
      const key=document.getElementById('missingTaskKey')?.value||'';
      const valueEl=document.getElementById('missingTaskValue');
      const raw=valueEl?String(valueEl.value||'').trim():'';
      const row=db.cases.find(function(x){return String(x.id)===String(caseId)});
      if(!caseId||!key||!row) return;
      if(!raw || (key==='price' && Number(raw)<=0)){
        alert('كمّلي المعلومة المطلوبة أول');
        return;
      }

      const patch={};
      if(key==='provider') patch.provider_id=raw;
      else if(key==='service') { patch.service_name=raw; patch.requested_service=row.requested_service||raw; }
      else if(key==='employee') patch.employee_id=raw;
      else if(key==='pet_type') patch.pet_type=raw;
      else if(key==='location') patch.location=raw;
      else if(key==='pickup_location') patch.pickup_location=raw;
      else if(key==='dropoff_location') patch.dropoff_location=raw;
      else if(key==='price'){
        const total=Number(raw);
        const feeType=row.fee_type||'percent';
        const feeValue=Number(row.fee_value||0);
        const pawAmount=feeType==='fixed'?feeValue:total*feeValue/100;
        patch.total_amount=total;
        patch.pawapp_amount=pawAmount;
        patch.provider_amount=Math.max(0,total-pawAmount);
      }

      try{
        await api('cases?id=eq.'+encodeURIComponent(caseId),{
          method:'PATCH',
          headers:{Prefer:'return=minimal'},
          body:JSON.stringify(patch)
        });
        closeModal('missingTaskModal');
        await loadData();
        if(window.renderAutomaticFollowups) window.renderAutomaticFollowups();

        const fresh=db.cases.find(function(x){return String(x.id)===String(caseId)});
        const next=fresh?missingFollowupItems(fresh):[];
        if(next.length){
          toast('تم الحفظ • باقي '+next[0]);
          setTimeout(function(){window.openMissingTask(caseId)},150);
        }else{
          toast('تم استكمال البيانات الأساسية ✓');
        }
      }catch(e){
        console.error(e);
        alert('تعذر حفظ المعلومة');
      }
    };

    // The intake count opens a searchable, read-only navigator.
    let pawIntakeQueueRows=[];
    window.pawCloseIntakeQueue=function(){
      document.getElementById('pawIntakeQueueModal')?.classList.remove('show');
    };
    window.pawFilterIntakeQueue=function(){
      const list=document.getElementById('pawIntakeQueueItems');
      if(!list)return;
      const query=document.getElementById('pawIntakeQueueSearch')?.value.trim()||'';
      const matches=pawIntakeQueueRows.filter(c=>customerSearchMatches(query,[
        c.client_name,c.client_phone,
        c.intake_details?.staff_listed_name,c.intake_details?.staff_listed_phone,
        'PAW-'+String(c.id).padStart(4,'0'),
        c.requested_service,c.service_name
      ]));
      const found=document.getElementById('pawIntakeQueueFound');
      if(found)found.textContent=query?'النتائج: '+matches.length+' من '+pawIntakeQueueRows.length+' طلب':'عدد الطلبات: '+pawIntakeQueueRows.length;
      list.innerHTML=matches.length?matches.map(c=>{
        const code='PAW-'+String(c.id).padStart(4,'0');
        return '<div class="card" style="box-shadow:none;margin:0 0 9px;padding:13px">'+
          '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap">'+
          '<div><b style="font-size:15px">'+esc(c.client_name||'بدون اسم')+'</b><div class="hint">'+esc(c.client_phone||'بدون رقم')+' • '+code+'</div>'+
          '<div class="hint">الطلب: '+esc(c.requested_service||c.service_name||'لم تحدد الخدمة')+'</div></div>'+
          '<span class="status partial">بانتظار استكمال البيانات</span></div>'+
          '<button type="button" class="btn primary" style="margin-top:9px;width:100%" onclick="pawOpenIntakeCase('+Number(c.id)+')">استكمال بيانات وسعر الطلب</button></div>';
      }).join(''):'<div class="card"><div class="hint">ما لقينا عميل مطابق. جربي اسمه أو رقم تلفونه.</div></div>';
    };
    window.pawOpenIntakeQueue=function(){
      let modal=document.getElementById('pawIntakeQueueModal');
      if(!modal){
        modal=document.createElement('div');
        modal.id='pawIntakeQueueModal';
        modal.className='modalBg';
        modal.setAttribute('role','dialog');
        modal.setAttribute('aria-modal','true');
        modal.setAttribute('aria-label','طلبات النماذج غير المكتملة');
        modal.innerHTML='<div class="modal" style="max-height:90vh;min-height:45vh;padding-bottom:max(20px,env(safe-area-inset-bottom))">'+
          '<div class="modalHead"><h3>طلبات النماذج غير المكتملة</h3>'+
          '<button class="close" type="button" aria-label="إغلاق" onclick="pawCloseIntakeQueue()">×</button></div>'+
          '<div class="hint" style="margin-bottom:10px">هذي طلبات تسجيل بدون سعر؛ مو مدفوعات أو تسويات. اختاري العميل لإكمال بياناته فقط.</div>'+
          '<input id="pawIntakeQueueSearch" class="search" inputmode="search" autocomplete="off" placeholder="ابحثي باسم العميل أو رقم التلفون أو العملية" oninput="pawFilterIntakeQueue()">'+
          '<div id="pawIntakeQueueFound" class="hint" style="margin:9px 0"></div>'+
          '<div id="pawIntakeQueueItems" style="max-height:57vh;overflow-y:auto;overscroll-behavior:contain"></div>'+
          '</div>';
        document.body.appendChild(modal);
      }
      const input=document.getElementById('pawIntakeQueueSearch');
      if(input)input.value='';
      modal.classList.add('show');
      window.pawFilterIntakeQueue();
    };
    window.pawOpenIntakeCase=function(id){
      const c=pawIntakeQueueRows.find(x=>Number(x.id)===Number(id));
      if(!c)return alert('الطلب لم يعد ضمن النماذج غير المكتملة. حدّثي الصفحة.');
      window.pawCloseIntakeQueue();
      if(typeof window.pawBookingReview==='function'){
        window.pawBookingReview(Number(id));
      }else{
        window.openCaseDetails(Number(id));
      }
    };

    window.renderAutomaticFollowups=function(){
      const financeBox=document.getElementById('followupFinanceList');
      const appointmentBox=document.getElementById('followupAppointmentList');
      const missingBox=document.getElementById('followupMissingList');
      const intakeBox=document.getElementById('followupIntakeList');
      if(!financeBox||!appointmentBox||!missingBox||!intakeBox) return;

      const financeRows=[],appointmentRows=[],missingRows=[],intakeRows=[];
      db.cases.slice().reverse().forEach(function(c){
        if(c.workflow_status==='cancelled')return;
        // An unpriced, unpaid, unconfirmed form is an intake request, NOT a debt or settlement.
        // Show it only in the low-priority bottom queue; never mark service/due as completed.
        const isForm=['booking_form','booking_form_test','pet_information_form'].includes(c.source);
        const unpriced=Number(c.total_amount||0)<=0;
        const unconfirmed=['new_request','client_contacted'].includes(c.workflow_status||'new_request')
          && !c.appointment_at;
        const isUnpricedIntake=isForm&&unpriced&&c.client_paid!==true&&unconfirmed;
        if(isUnpricedIntake){
          intakeRows.push({c:c});
          return;
        }
        // A paid Pet Information case is handled in the settlement ledger rather
        // than being duplicated in the follow-up intake queue.
        const petInfo=c.source==='pet_information_form';
        const petClientCollected=petInfo&&c.client_paid===true&&c.client_paid_to==='pawapp'&&Number(c.total_amount||0)>0;
        if(petClientCollected)return;
        // A request without a price but with a confirmed appointment gets only its
        // appointment reminder, never a false customer-payment request.
        if(isForm&&unpriced){
          const appointments=appointmentFollowupItems(c);
          if(appointments.length)appointmentRows.push({c:c,items:appointments});
          else intakeRows.push({c:c});
          return;
        }
        const financial=financialFollowupItems(c);
        if(financial.length) financeRows.push({c:c,items:financial});
        const appointments=appointmentFollowupItems(c);
        if(appointments.length) appointmentRows.push({c:c,items:appointments});
        const missing=missingFollowupItems(c);
        if(missing.length) missingRows.push({c:c,items:missing});
      });

      appointmentRows.sort(function(a,b){
        return a.items[0].at-b.items[0].at;
      });

      const set=function(id,v){const e=document.getElementById(id);if(e)e.textContent=String(v)};
      pawIntakeQueueRows=intakeRows.map(x=>x.c);
      if(document.getElementById('pawIntakeQueueModal')?.classList.contains('show'))window.pawFilterIntakeQueue();
      set('fuFinance',financeRows.length);
      set('fuAppointments',appointmentRows.length);
      set('fuMissing',missingRows.length);
      set('fuIntake',intakeRows.length);
      set('fuIntakeSummary',intakeRows.length);
      // Only actionable items show in the urgent navigation badge.
      const navIds=new Set();
      financeRows.concat(appointmentRows,missingRows).forEach(function(x){navIds.add(String(x.c.id))});
      const navBadge=document.getElementById('followupNavBadge');
      if(navBadge){
        navBadge.textContent=String(navIds.size);
        navBadge.style.display=navIds.size?'inline-block':'none';
      }

      financeBox.innerHTML=financeRows.length?financeRows.map(function(x){
        const c=x.c,item=x.items[0];
        let action='';
        if(item.action==='settle'){
          action='<button class="btn primary" onclick="openSettlement(\''+c.id+'\')">تسجيل دفع للشركة</button>'+
                 '<button class="btn soft" onclick="openCaseWorkflow(\''+c.id+'\',\'finance\')">فتح المطلوب فقط</button>';
        }else{
          action='<button class="btn primary" onclick="openCaseWorkflow(\''+c.id+'\',\'finance\')">'+esc(item.label)+'</button>';
        }
        return '<div class="card provider">'+followupCaseHeader(c,'<span class="status unpaid">أولوية مالية</span>')+
          '<div style="margin-top:10px"><b>'+esc(item.label)+'</b><div class="hint">'+esc(item.detail)+'</div></div>'+
          '<div class="actions">'+action+'</div></div>';
      }).join(''):'<div class="card"><b class="green"><!--paw-i18n-->تمام ✓</b><div class="hint">ما في مستحقات تحتاج إجراء حاليًا.</div></div>';

      appointmentBox.innerHTML=appointmentRows.length?appointmentRows.map(function(x){
        const c=x.c,item=x.items[0],now=Date.now();
        const overdue=item.at.getTime()<now;
        const soon=item.at.getTime()<=now+24*60*60*1000;
        const badge=overdue?'<span class="status unpaid">متأخر</span>':soon?'<span class="status partial">خلال 24 ساعة</span>':'<span class="status paid"><!--paw-i18n-->قادم</span>';
        return '<div class="card provider">'+followupCaseHeader(c,badge)+
          '<div style="margin-top:10px"><b>'+esc(item.label)+'</b><div class="hint">'+esc(formatFollowupDate(item.at))+'</div></div>'+
          '<div class="actions">'+
            '<button class="btn primary" onclick="completeAppointmentFollowup(\''+c.id+'\')">✓ تمت الخدمة / الموعد</button>'+
            '<button class="btn soft" onclick="openAppointmentReminder(\''+c.id+'\')">تأجيل التذكير</button>'+
            '<button class="btn soft" onclick="openCaseDetails(\''+c.id+'\')"><!--paw-i18n-->فتح العملية</button>'+
          '</div></div>';
      }).join(''):'<div class="card"><div class="hint"><!--paw-i18n-->ما في مواعيد أو ريميندر قادمة.</div></div>';

      missingBox.innerHTML=missingRows.length?missingRows.map(function(x){
        const c=x.c;
        return '<div class="card provider">'+followupCaseHeader(c,'<span class="status partial"><!--paw-i18n-->بيانات ناقصة</span>')+
          '<div style="margin-top:10px">'+x.items.map(function(r){return '<div class="kpi-line"><span>'+esc(r)+'</span></div>'}).join('')+'</div>'+
          '<div class="actions"><button class="btn primary" onclick="openMissingTask(\''+c.id+'\')"><!--paw-i18n-->استكمال المطلوب</button><button class="btn soft" onclick="openCaseDetails(\''+c.id+'\')"><!--paw-i18n-->فتح العملية</button></div></div>';
      }).join(''):'<div class="card"><b class="green"><!--paw-i18n-->تمام ✓</b><div class="hint"><!--paw-i18n-->ما في بيانات أساسية ناقصة.</div></div>';

      intakeBox.innerHTML=intakeRows.length?intakeRows.map(function(x){
        const c=x.c;
        return '<div class="card provider">'+followupCaseHeader(c,'<span class="status partial"><!--paw-i18n-->نموذج فقط — غير مسعّر</span>')+
          '<div class="hint" style="margin-top:8px"><!--paw-i18n-->طلب غير مكتمل: لا يوجد سعر معتمد ولا دفعة مسجلة. هذا ليس مستحقاً مالياً.</div>'+
          '<div class="actions"><button class="btn soft" onclick="openCaseDetails(\''+c.id+'\')"><!--paw-i18n-->فتح الطلب واستكماله</button></div></div>';
      }).join(''):'<div class="card"><div class="hint"><!--paw-i18n-->ما في طلبات نماذج غير مكتملة حالياً.</div></div>';
    };


    window.completeAppointmentFollowup=async function(caseId){
      const row=db.cases.find(function(x){return String(x.id)===String(caseId)});
      if(!row) return;
      const appointmentAt=row.appointment_at?new Date(row.appointment_at):null;
      const appointmentFinished=appointmentAt && Number.isFinite(appointmentAt.getTime()) && appointmentAt.getTime()<=Date.now();
      const patch={
        appointment_followed_up_at:new Date().toISOString(),
        appointment_reminder_at:null
      };

      // زر "تمت متابعة الموعد" يعني أن الموعد/الخدمة تمت فعلياً.
      // لذلك ننقل الحالة مباشرة إلى Appointment Completed مهما كانت المرحلة القديمة،
      // لأن بعض الحالات القديمة ما زالت محفوظة كـ New رغم وجود موعد منتهي.
      patch.workflow_status='appointment_completed';

      try{
        await api('cases?id=eq.'+encodeURIComponent(caseId),{
          method:'PATCH',
          headers:{Prefer:'return=minimal'},
          body:JSON.stringify(patch)
        });
        row.appointment_followed_up_at=patch.appointment_followed_up_at;
        row.appointment_reminder_at=null;
        if(patch.workflow_status) row.workflow_status=patch.workflow_status;
        await loadData();
        window.renderAutomaticFollowups();
        if(window.renderCases) window.renderCases();
        toast('تمت الخدمة / الموعد وانتقلت الحالة تلقائيًا');
      }catch(e){
        console.error(e);
        alert('تعذر تحديث متابعة الموعد');
      }
    };

    window.openAppointmentReminder=function(caseId){
      const id=document.getElementById('appointmentReminderCaseId');
      const at=document.getElementById('appointmentReminderAt');
      if(id) id.value=caseId;
      if(at){
        const d=new Date(Date.now()+24*60*60*1000);
        const local=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
        at.value=local;
      }
      const modal=document.getElementById('appointmentReminderModal');
      if(modal) modal.classList.add('show');
    };

    window.saveAppointmentReminder=async function(){
      const caseId=document.getElementById('appointmentReminderCaseId')?.value;
      const raw=document.getElementById('appointmentReminderAt')?.value;
      if(!caseId||!raw){alert('اختاري تاريخ ووقت التذكير');return}
      try{
        await api('cases?id=eq.'+encodeURIComponent(caseId),{
          method:'PATCH',
          headers:{Prefer:'return=minimal'},
          body:JSON.stringify({
            appointment_reminder_at:new Date(raw).toISOString(),
            appointment_followed_up_at:null
          })
        });
        closeModal('appointmentReminderModal');
        await loadData();
        window.renderAutomaticFollowups();
        toast('تم تأجيل التذكير');
      }catch(e){
        console.error(e);
        alert('تعذر حفظ التذكير');
      }
    };

    const openCaseBeforeAppointment=window.openCaseDetails;
    window.openCaseDetails=function(id){
      openCaseBeforeAppointment(id);
      const row=db.cases.find(function(x){return String(x.id)===String(id)});
      const el=document.getElementById('eAppointmentAt');
      if(el&&row){
        el.value=row.appointment_at?new Date(row.appointment_at).toISOString().slice(0,16):'';
      }
      if(row){
        populateEditEmployees(row.employee_id||row.employeeId||'');
        focusCaseEditor(row,'all');
      }
    };

    const newCaseBeforeAppointment=window.openNewCase;
    window.openNewCase=function(){
      newCaseBeforeAppointment();
      const el=document.getElementById('cAppointmentAt');
      if(el)el.value='';
    };

    const showPageBeforeAutoFollowup=window.showPage;
    window.showPage=async function(id){
      await showPageBeforeAutoFollowup(id);
      if(id==='followups') window.renderAutomaticFollowups();
    };

    const loadDataBeforeAutoFollowup=window.loadData;
    window.loadData=async function(){
      await loadDataBeforeAutoFollowup();
      if(document.getElementById('followupFinanceList')) window.renderAutomaticFollowups();
      if(typeof window.renderDashboard==='function' && document.getElementById('kOursFromProviders')) window.renderDashboard();
    };

    const saveCaseDetailsBeforeAutoFollowup=window.saveCaseDetails;
    window.saveCaseDetails=async function(){
      await saveCaseDetailsBeforeAutoFollowup();
      if(document.getElementById('followupFinanceList')) window.renderAutomaticFollowups();
      if(typeof window.renderDashboard==='function') window.renderDashboard();
    };


    const activityT=(ar,en)=>window.PawI18n?.t(ar,en)??ar;
    function activityActionLabel(v){
      return activityT({
        case_created:'إنشاء عملية',
        case_updated:'تعديل العملية',
        client_payment_added:'تحصيل من العميل',
        vendor_payment_added:'دفع / تسوية الشركة',
        attachment_added:'إضافة مرفق',
        followup_added:'إضافة متابعة'
      }[v]||v||'تعديل');
    }

    function activityDetailsText(row){
      const d=row.details||{};
      const parts=[];
      if(d.workflow_from!==undefined||d.workflow_to!==undefined) parts.push(activityT('المرحلة: ','Stage: ')+(window.PawI18n?.workflow(d.workflow_from)||workflowLabel(d.workflow_from)) +activityT(' ← ',' → ')+(window.PawI18n?.workflow(d.workflow_to)||workflowLabel(d.workflow_to)));
      if(d.total_from!==undefined||d.total_to!==undefined) parts.push(activityT('الإجمالي: ','Total: ')+Number(d.total_from||0).toFixed(3) +activityT(' ← ',' → ')+Number(d.total_to||0).toFixed(3)+' '+activityT('د.ك','DK'));
      if(d.finance_from||d.finance_to) parts.push(activityT('تعديل حصة PawApp / مستحق الشركة'));
      if(d.client_payment_from||d.client_payment_to) parts.push(activityT('تعديل حالة سداد العميل'));
      if(d.amount!==undefined) parts.push(activityT('المبلغ: ','Amount: ')+Number(d.amount||0).toFixed(3)+' '+activityT('د.ك','DK'));
      if(d.service_from!==undefined||d.service_to!==undefined) parts.push(activityT('الخدمة: ','Service: ')+String(d.service_from||'-') +activityT(' ← ',' → ')+String(d.service_to||'-'));
      if(d.provider_from!==undefined||d.provider_to!==undefined||d.provider_changed) parts.push(activityT('تغيير الشركة / مقدم الخدمة'));
      if(d.responsible_employee_from!==undefined||d.responsible_employee_to!==undefined) parts.push(activityT('تغيير الموظف المسؤول'));
      if(d.transport_updated) parts.push(activityT('تعديل Pickup / Drop-off'));
      if(d.appointment_updated) parts.push(activityT('تعديل الموعد'));
      if(d.client_or_pet_updated) parts.push(activityT('تعديل بيانات العميل / الحيوان'));
      if(d.file_name) parts.push(activityT('الملف: ','File: ')+d.file_name);
      if(d.client_name) parts.push(activityT('العميل: ','Customer: ')+d.client_name);
      return parts.join(' • ')||activityT('تم تسجيل التعديل');
    }

    window.renderActivityLog=async function(){
      const box=document.getElementById('activityLogList');
      if(!box||!window.pawIsAdmin||!window.pawIsAdmin()) return;
      const q=(document.getElementById('activitySearch')?.value||'').trim().toLowerCase();
      try{
        box.innerHTML='<div class="hint"><!--paw-i18n-->جاري تحميل سجل التعديلات...</div>';
        const client=window.PAWAPP_AUTH&&window.PAWAPP_AUTH.client;
        if(!client) throw new Error('لا توجد جلسة دخول');
        const res=await client.from('test_activity_log').select('*').order('created_at',{ascending:false}).limit(200);
        if(res.error) throw res.error;
        const rows=Array.isArray(res.data)?res.data:[];
        const filtered=rows.filter(function(x){
          const emp=(db.staff||[]).find(function(e){return String(e.id)===String(x.employee_id)});
          const hay=[x.actor_email,emp&&emp.name,x.action,activityActionLabel(x.action),'PAW-'+String(x.case_id||'').padStart(4,'0'),activityDetailsText(x)].join(' ').toLowerCase();
          return !q||hay.includes(q);
        });
        box.innerHTML=filtered.length?filtered.map(function(x){
          const dt=new Date(x.created_at);
          const when=Number.isFinite(dt.getTime())?dt.toLocaleString(window.PawI18n?.language==='en'?'en-KW':'ar-KW',{dateStyle:'medium',timeStyle:'short'}):String(x.created_at||'');
          const emp=(db.staff||[]).find(function(e){return String(e.id)===String(x.employee_id)});
          const actor=x.actor_email||(emp&&emp.name)||activityT('سجل قديم — الموظف غير متوفر');
          return '<div class="card" style="box-shadow:none;margin-top:7px">'+
            '<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>'+esc(activityActionLabel(x.action))+'</b><span class="status">PAW-'+String(x.case_id||'').padStart(4,'0')+'</span></div>'+
            '<div style="margin-top:6px">'+esc(activityDetailsText(x))+'</div>'+
            '<div class="hint" style="margin-top:5px">'+activityT('بواسطة: ','By: ')+esc(actor)+' • '+esc(when)+'</div>'+
          '</div>';
        }).join(''):'<div class="hint"><!--paw-i18n-->ما في سجلات مطابقة.</div>';
      }catch(e){console.error(e);box.innerHTML='<div class="hint"><!--paw-i18n-->تعذر تحميل Activity Log.</div>'}
    };

    document.addEventListener('paw-language-change',()=>{if(document.getElementById('admin')?.classList.contains('active'))window.renderActivityLog();});
    const showPageBeforeActivityLog=window.showPage;
    window.showPage=async function(id){
      await showPageBeforeActivityLog(id);
      if(id==='admin'&&window.pawIsAdmin&&window.pawIsAdmin()) renderActivityLog();
    };


    setTimeout(function(){
      const admin=document.getElementById('admin');
      if(admin&&admin.classList.contains('active')&&window.pawIsAdmin&&window.pawIsAdmin()) renderActivityLog();
    },600);

    window.downloadTestBackup=async function(ev){
      const status=document.getElementById('testBackupStatus');
      const btn=ev&&ev.currentTarget?ev.currentTarget:null;
      if(status) status.textContent='جاري تجهيز النسخة...';
      if(btn) btn.disabled=true;
      try{
        const [cases,providers,services,employees,followups,payments,settlements,attachments,activity]=await Promise.all([
          api('cases?select=*'),
          api('providers?select=*'),
          api('services?select=*'),
          api('employees?select=*'),
          api('followups?select=*'),
          api('client_payments?select=*'),
          api('settlements?select=*'),
          api('case_attachments?select=*').catch(function(){return []}),
          api('activity_log?select=*')
        ]);
        const payload={
          backup_type:'pawapp_concierge_test',
          created_at:new Date().toISOString(),
          version:1,
          counts:{
            cases:cases.length,
            providers:providers.length,
            services:services.length,
            employees:employees.length,
            followups:followups.length,
            client_payments:payments.length,
            settlements:settlements.length,
            attachments:attachments.length,
            activity_log:activity.length
          },
          data:{
            test_cases:cases,
            test_providers:providers,
            test_services:services,
            test_employees:employees,
            test_followups:followups,
            test_client_payments:payments,
            test_settlements:settlements,
            test_case_attachments:attachments,
            test_activity_log:activity
          }
        };
        const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'});
        const url=URL.createObjectURL(blob);
        const a=document.createElement('a');
        const stamp=new Date().toISOString().replace(/[:.]/g,'-');
        a.href=url;
        a.download='pawapp-live-backup-'+stamp+'.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function(){URL.revokeObjectURL(url)},1000);
        if(status) status.textContent='تم تجهيز النسخة الاحتياطية • '+cases.length+' عملية';
        toast('تم تحميل النسخة الاحتياطية');
      }catch(e){
        console.error('backup download failed',e);
        if(status) status.textContent='تعذر تجهيز النسخة الاحتياطية';
        alert('تعذر تجهيز النسخة الاحتياطية');
      }finally{
        if(btn) btn.disabled=false;
      }
    };


    window.renderAdminAccess=async function(){
      const box=document.getElementById('adminAccessList');
      const employeeSelect=document.getElementById('adminEmployeeSelect');
      const client=window.PAWAPP_AUTH&&window.PAWAPP_AUTH.client;

      let rows=[];
      try{
        if(client){
          const empRes=await client.from('test_employees').select('id,name').order('name',{ascending:true});
          if(!empRes.error && Array.isArray(empRes.data)) rows=empRes.data;
        }
      }catch(e){console.warn('admin employees load failed',e)}

      if(!rows.length && Array.isArray(db.staff)) rows=db.staff;

      if(employeeSelect){
        const selectedEmployee=employeeSelect.value||'';
        employeeSelect.innerHTML='<option value=""><!--paw-i18n-->اختاري الموظف</option>'+
          rows.map(function(e){
            return '<option value="'+e.id+'">'+esc(e.name||'موظف')+'</option>';
          }).join('');
        if(selectedEmployee&&rows.some(function(e){return String(e.id)===selectedEmployee;}))
          employeeSelect.value=selectedEmployee;
      }

      if(!box) return;

      let accessRows=[];
      try{
        if(client){
          const res=await client.from('test_employee_access')
            .select('employee_id,email,role,is_active,auth_user_id,updated_at')
            .order('updated_at',{ascending:false});
          if(!res.error) accessRows=Array.isArray(res.data)?res.data:[];
        }
      }catch(e){console.warn('admin access list failed',e)}

      box.innerHTML=rows.length?rows.map(function(e){
        const a=accessRows.find(function(x){return String(x.employee_id)===String(e.id)});
        const roleLabel=a?(a.role==='admin'?'Admin':a.role==='accountant'?'Accountant - محاسب':a.role==='read_only'?'Read only':'Operations'):'—';
        const state=a?(a.is_active?(a.auth_user_id?'مفعّل':'جاهز للتفعيل'):'موقوف'):'بدون حساب';
        const cls=a&&a.is_active?(a.auth_user_id?'paid':'partial'):'unpaid';
        return '<div class="card" style="box-shadow:none;margin-bottom:8px">'+
          '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center">'+
            '<div><b>'+esc(e.name||'موظف')+'</b>'+
              '<div class="hint">'+esc(a&&a.email?a.email:'ما في إيميل')+' • '+esc(roleLabel)+'</div></div>'+
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="status '+cls+'">'+esc(state)+'</span>'+
              '<button type="button" class="btn soft" data-employee-account="'+esc(String(e.id))+'">'+esc(window.PawI18n?.language==='en'?(a?.auth_user_id?'Manage account':'Activate account'):(a?.auth_user_id?'إدارة الحساب':'تفعيل / إعادة المحاولة'))+'</button></div>'+
          '</div>'+
        '</div>';
      }).join(''):'<div class="hint">تعذر تحميل أسماء الموظفين. جربي Refresh.</div>';
      box.querySelectorAll('[data-employee-account]').forEach(btn=>{
        btn.addEventListener('click',async()=>{
          if(!employeeSelect||!window.pawIsAdmin?.())return;
          employeeSelect.value=btn.dataset.employeeAccount;
          await window.pawAdminSelectEmployee(employeeSelect.value);
          employeeSelect.scrollIntoView({behavior:'smooth',block:'center'});
          const password=document.getElementById('adminEmployeePassword');
          if(password&&!password.disabled)password.focus({preventScroll:true});
        });
      });
    };

    const showPageBeforeAdmin=window.showPage;
    window.showPage=async function(id){
      if(id==='admin' && !(window.pawIsAdmin&&window.pawIsAdmin())){
        toast('هذه الصفحة للـ Admin فقط');
        return;
      }
      await showPageBeforeAdmin(id);
      if(id==='admin') window.renderAdminAccess();
    };




    // Guard only new manual bookings: reuse customers, but never reuse prices or payments.
    // All comparisons are made against fresh LIVE rows immediately before saving.
    const smartOriginalNewCaseSave=window.saveCase;
    let smartCaseSaving=false;
    window.saveCase=async function(){
      if(smartCaseSaving)return;
      const clientName=document.getElementById('cClient')?.value.trim()||'';
      const rawPhone=document.getElementById('cPhone')?.value||'';
      const phone=smartPhoneDigits(rawPhone);
      const nameKey=smartNameKey(clientName);
      if(!clientName){alert('اسم العميل مطلوب');return;}
      if(phone.length<8){alert('اكتبي رقم تلفون صحيح للعميل (8 أرقام على الأقل) حتى نقدر نكشف التكرار');return;}
      // Persist the same normalized digits used by the duplicate lookup for Arabic/Persian input.
      if(/[٠-٩۰-۹]/.test(rawPhone))document.getElementById('cPhone').value=phone;
      const provider=document.getElementById('cProvider')?.value||'';
      const service=document.getElementById('cService')?.value||'';
      const petType=normalizePetType(document.getElementById('cPetType')?.value||'');
      const breed=smartNameKey(document.getElementById('cBreed')?.value||'');
      const petName=smartNameKey(document.getElementById('pawPetBookingName')?.value||'');
      const selectedPet=document.getElementById('pawPetBookingSelect')?.value||'';
      const serviceDate=document.getElementById('cDate')?.value||new Date().toISOString().slice(0,10);
      if(!provider||!service||!petType)return await smartOriginalNewCaseSave();
      smartCaseSaving=true;
      const button=document.getElementById('smartSaveCaseBtn');
      if(button)button.disabled=true;
      try{
        const sb=window.PAWAPP_AUTH?.client;
        if(!sb)throw Error('سجلي الدخول أولاً');
        const {data,error}=await sb.from('test_cases')
          .select('id,client_name,client_phone,provider_id,service_name,service_date,appointment_at,pet_type,breed,intake_details,workflow_status,total_amount')
          .like('client_phone','%'+phone).order('id',{ascending:false}).limit(500);
        if(error)throw error;
        const liveAndLoaded=[...(data||[]),...db.cases];
        const seenCaseIds=new Set();
        const all=liveAndLoaded.filter(c=>{
          if(smartPhoneDigits(c.client_phone)!==phone||c.workflow_status==='cancelled'||seenCaseIds.has(String(c.id)))return false;
          seenCaseIds.add(String(c.id));return true;
        }).sort((x,y)=>Number(y.id)-Number(x.id));
        const last=all[0];
        if(last && nameKey!==smartNameKey(last.client_name)){
          const useExisting=confirm('رقم التلفون مسجل باسم: '+last.client_name+
            '\nوالاسم المكتوب الآن: '+clientName+
            '\n\nموافق: نعتمد الاسم المسجل لنفس العميل.\nإلغاء: نحتفظ بالاسم الجديد (قد يكون شخصاً آخر يستخدم نفس الرقم).');
          if(useExisting)document.getElementById('cClient').value=last.client_name;
        }
        const sameService=all.filter(c=>String(c.provider_id||'')===String(provider)&&
          smartNameKey(c.service_name)===smartNameKey(service));
        const possible=sameService.filter(c=>{
          const oldType=normalizePetType(c.pet_type||'');
          if(oldType && petType && oldType!==petType)return false;
          return true;
        });
        if(possible.length){
          const ids=possible.map(c=>Number(c.id));
          let links=[];
          const linkRes=await sb.from('test_pet_case_links').select('case_id,pet_id').in('case_id',ids);
          if(linkRes.error)throw linkRes.error;
          links=linkRes.data||[];
          const petIds=[...new Set(links.map(x=>String(x.pet_id)).filter(Boolean))];
          let registeredPetNames=new Map();
          if(petIds.length){
            const petRes=await sb.from('test_pet_registry').select('id,pet_name').in('id',petIds);
            if(petRes.error)throw petRes.error;
            registeredPetNames=new Map((petRes.data||[]).map(x=>[String(x.id),smartNameKey(x.pet_name)]));
          }
          const enriched=possible.map(c=>{
            const linked=links.find(x=>Number(x.case_id)===Number(c.id));
            const oldPetId=linked?String(linked.pet_id):'';
            const oldPetName=registeredPetNames.get(oldPetId)||
              smartNameKey(c.intake_details?.pet_name||c.intake_details?.petName||'');
            let differentPet=false;
            // A registry ID is stronger evidence than a mutable pet name.
            if(selectedPet&&oldPetId)differentPet=selectedPet!==oldPetId;
            else if(petName&&oldPetName&&petName!==oldPetName)differentPet=true;
            const datediff=Math.abs(new Date(serviceDate+'T12:00:00')-new Date(String(c.service_date||'')+'T12:00:00'))/86400000;
            return {c,datediff,differentPet,oldPetId,oldPetName};
          }).filter(x=>Number.isFinite(x.datediff)&&x.datediff<=7&&!x.differentPet);
          const exact=enriched.filter(x=>x.datediff===0);
          if(exact.length){
            // A newer unidentified row cannot hide another known exact duplicate.
            const exactRow=exact.find(x=>x.oldPetId||x.oldPetName)||exact[0];
            const exactId='PAW-'+String(exactRow.c.id).padStart(4,'0');
            // If old pet identity is unknown, a distinct named pet can be added only
            // after explicit review. If an old pet is known, same pet/same service/date is blocked.
            if(petName&&!selectedPet&&!exactRow.oldPetName&&!exactRow.oldPetId){
              const otherPet=confirm('تنبيه تكرار: فيه عملية '+exactId+
                ' بنفس العميل والعيادة والخدمة واليوم، لكن اسم الحيوان القديم غير موثق.'+
                '\n\nإنتي كاتبة الحيوان الجديد: '+petName+
                '\nموافق فقط إذا هذا حيوان مختلف فعلاً وله خدمة مستقلة. إلغاء لمنع التكرار.');
              if(!otherPet)return;
            }else{
              alert('تم العثور على عملية موجودة لنفس العميل والحيوان/النوع والخدمة والعيادة في نفس اليوم: '+exactId+
                '\n\nما حفظنا عملية ثانية حتى ما نكرر المبلغ.\nإذا الخدمة لحيوان آخر، اختاري الحيوان المختلف من القائمة أو اكتبي اسم حيوان جديد محدد، ثم أعيدي الحفظ.');
              return;
            }
          }
          if(enriched.length){
            const nearby=enriched[0].c;
            const accept=confirm('تنبيه: فيه عملية مشابهة لهذا العميل بنفس الخدمة والعيادة خلال أسبوع: PAW-'+
              String(nearby.id).padStart(4,'0')+' بتاريخ '+String(nearby.service_date||'')+
              '.\n\nإذا هذي زيارة/خدمة جديدة فعلاً، اضغطي موافق لتسجيلها مستقلة.\nإذا نفس الخدمة السابقة، اضغطي إلغاء وراجعي العملية الحالية.');
            if(!accept)return;
          }
        }
        return await smartOriginalNewCaseSave();
      }catch(error){
        console.error('Smart duplicate check failed; no case was inserted',error);
        alert('تعذر التأكد من العمليات السابقة؛ لم يتم حفظ العملية. جرّبي تحديث الصفحة: '+(error.message||'خطأ اتصال'));
      }finally{
        smartCaseSaving=false;
        if(button)button.disabled=false;
      }
    };


// The finance boot orchestrator loads the authoritative snapshot once.
    window.pawCheckInitialFollowups=()=>checkFollowupAlerts(false);
    if(!window.__pawFinanceBoot){
      (async()=>{
        try{await loadData();}catch(e){console.error('initial live load failed',e);}
        renderAll();
        checkFollowupAlerts(false);
      })();
    }
  };
  document.head.appendChild(script);
})();