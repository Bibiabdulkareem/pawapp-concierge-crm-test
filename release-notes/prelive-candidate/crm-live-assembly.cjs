'use strict';
// Assemble approved LIVE-only delta from pinned sources. No disk writes, network, deployment or database changes.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..');
const preview=require('../prelive-draft/website-crm-overlay.cjs');
const LIVE='https://faireklbtnbcvvgiyyxd.supabase.co';
const TEST='https://fccvnotgsmxirhztveai.supabase.co';
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
function one(s,a,b){if(s.split(a).length!==2)throw Error('Changed anchor: '+a.slice(0,100));return s.replace(a,()=>b)}
function line(s,n,b){const hits=s.split('\n').filter(x=>x.includes(n));if(hits.length!==1)throw Error('Changed line: '+n);return one(s,hits[0],b)}
function build(){
 const r=preview.build();
 const guard="const a=window.PAWAPP_AUTH;return a?.client?.supabaseUrl==='"+LIVE+"'&&!!a.session&&!!a.user?.id&&location.pathname.split('/').includes('live')";
 let f=r['finance-ui.js'];
 f=line(f,'function websitePreviewRpc(', "function liveWebsiteSession(){"+guard+";}\\nfunction websiteLiveRpc(name,args={}){if(!liveWebsiteSession()||!mayWrite()||!['paw_live_website_case_ids','paw_live_save_website_bundle'].includes(name))throw Error('Website permission required');return window.PAWAPP_AUTH.client.rpc(name,args);}".replace('\\n','\n'));
 f=f.replaceAll('websitePreviewRpc(','websiteLiveRpc(');
 f=one(f,"if(!mayWrite()||!window.PawWebsiteReleasePreview||!W)","if(!mayWrite()||!liveWebsiteSession()||!W)");
 // Keep the current LIVE finance engine, replace only accepted assistant's report adapter.
 const test=read('finance-ui.js');
 const start=' window.PawDashboardAssistant?.({';
 const end="}catch(e){console.warn('LIVE dashboard assistant unavailable',e);}";
 const i=f.indexOf(start),j=f.indexOf(end,i),k=test.indexOf(start),l=test.indexOf("}catch(e){console.warn('TEST dashboard assistant unavailable',e);}",k);
 if([i,j,k,l].some(n=>n<0))throw Error('Assistant block drift');
 let report=test.slice(k,l).replaceAll(TEST,LIVE).replace("||/\\/live(?:\\/|$)/i.test(location.pathname)","||!location.pathname.split('/').includes('live')").replace('concierge-dr-paw-chat-test','concierge-dr-paw-chat-live');
 // Historical Pet ID and campaign QA endpoint are not promoted as real reports.
 const ca=report.indexOf("   if(admin&&kind==='campaign_platforms'){"),cb=report.indexOf('   if(!srAllowed()',ca);
 if(ca<0||cb<0)throw Error('Campaign block drift');
 report=report.slice(0,ca)+report.slice(cb);
 f=f.slice(0,i)+report+f.slice(j);
 if(f.includes('concierge-dr-paw-chat-test')||f.includes("rpc('test_campaign_id_outcomes_qa'"))throw Error('TEST assistant route remained');
 r['finance-ui.js']=f;
 let entry=r['finance-entry.js'];
 entry=line(entry,"Offline assembly only","  if(window.PAWAPP_AUTH?.client?.supabaseUrl!=='"+LIVE+"'||!window.PAWAPP_AUTH?.session||!location.pathname.split('/').includes('live'))throw Error('LIVE session required');");
 entry=entry.replace('20261215-paid-scope1','20261224-release');
 entry=one(entry,'    await window.PawFinanceInstall();','    await window.PawFinanceInstall();\n    window.PawFormsShare?.install();');
 r['finance-entry.js']=entry;
 let auth=read('live/auth.js');
 auth=one(auth,"script.src = window.PAWAPP_AUTH?.access?.role==='marketing_manager'","script.src = window.PAWAPP_AUTH?.access?.role==='qa_tester' ? 'qa-role-workspace.js?v=20261224-release' : window.PAWAPP_AUTH?.access?.role==='marketing_manager'");
 auth=one(auth,"method==='email'&&['admin','operations','accountant','read_only','marketing_manager'].includes(access.role)","method==='email'&&['admin','operations','accountant','read_only','marketing_manager','qa_tester'].includes(access.role)");
 auth=one(auth,"    }else applyRoleUI(access);","    }else if(access.role==='qa_tester'){\n      document.body.dataset.pawRole=access.role;\n      document.querySelector('main.main')?.replaceChildren();\n      document.querySelector('.bottom')?.replaceChildren();\n      document.querySelectorAll('.fab').forEach(n=>n.hidden=true);\n    }else applyRoleUI(access);");
 r['auth.js']=auth;
 let html=r['index.html'];
 html=line(html,'<!-- OFFLINE REVIEW ONLY:', '');
 html=line(html,'<meta http-equiv="Content-Security-Policy" content="default-src', '');
 html=one(html,'<script src="auth.js?v=20261218-1fd2de6"></script>','<script src="forms-share-live.js?v=20261224-release"></script>\n<script src="auth.js?v=20261224-release"></script>\n<script defer src="website-editor-live.js?v=20261224-release"></script>');
 r['index.html']=html;
 let editor=read('website-editor-test.js').replaceAll(TEST,LIVE).replaceAll('paw_test_editor','paw_live_editor').replaceAll('https://pawapp-website-qa.onrender.com','https://pawapp.net');
 editor=one(editor,"if(location.pathname.split('/').includes('live'))return","if(!location.pathname.split('/').includes('live'))return");
 editor=editor.replaceAll('Website management · TEST','Website management').replaceAll('الموقع الإلكتروني · TEST','الموقع الإلكتروني').replaceAll('Publish saved draft on TEST','Publish saved draft').replaceAll('نشر المحفوظ بالتست','نشر المحفوظ').replaceAll('Email delivery paused until TEST email is configured','No automatic email delivery').replaceAll('إرسال البريد متوقف لحين تحديد بريد التست','لا يتم إرسال البريد تلقائيًا').replaceAll('Publish and hide on TEST according to your permissions.','Publish and hide according to your permissions.').replaceAll('النشر والإخفاء على موقع التست حسب الصلاحية.','النشر والإخفاء على الموقع حسب الصلاحية.').replaceAll('Publish the saved version on TEST?','Publish the saved version on the website?').replaceAll('نشر النسخة المحفوظة على التست؟','نشر النسخة المحفوظة على الموقع؟').replaceAll('Hide from TEST website?','Hide from website?').replaceAll('إخفاء من موقع التست؟','إخفاء من الموقع؟').replaceAll('Published on TEST according to display dates','Published according to display dates').replaceAll('تم النشر بالتست حسب فترة العرض','تم النشر حسب فترة العرض');
 r['website-editor-live.js']=editor;
 let qa=read('qa-role-workspace.js').replaceAll(TEST,LIVE).replaceAll('paw_test_qa_workspace','paw_live_qa_workspace').replaceAll('paw_test_qa_advance','paw_live_qa_advance');
 qa=one(qa,"||location.pathname.split('/').includes('live'))return;","||!location.pathname.split('/').includes('live'))return;");
 qa=one(qa,'window.__pawQaReady=true;render();loadData().catch(()=>{});','window.__pawQaReady=true;render();window.PawFormsShare?.install();loadData().catch(()=>{});');
 qa=qa.replaceAll('Loading TEST data','Loading data').replaceAll('جاري تحميل بيانات TEST','جاري تحميل البيانات').replaceAll('TEST-only account','Restricted website account').replaceAll('حساب اختبار فقط','حساب محدود الصلاحية').replaceAll(' · TEST','').replaceAll('Update TEST request status?','Update request status?').replaceAll('تحديث حالة طلب TEST؟','تحديث حالة الطلب؟');
 r['qa-role-workspace.js']=qa;
 let forms=read('forms-share-test.js').replaceAll(TEST,LIVE).replaceAll('TEST_ROOT','LIVE_ROOT').replaceAll('TEST_PROJECT','LIVE_PROJECT');
 forms=one(forms,"const LIVE_ROOT='https://bibiabdulkareem.github.io/pawapp-concierge-crm-test/';","const LIVE_ROOT='https://bibiabdulkareem.github.io/pawapp-concierge-crm-test/live/';");
 forms=one(forms,"&&!u.pathname.split('/').includes('live')","&&u.pathname.split('/').includes('live')");
 forms=one(forms,"path:'pet-information-test/'","path:'https://conciergebooking.pawapp.net/pet-information/'");
 forms=one(forms,"'PawApp TEST only — '+f.en+'\\nPlease use fictional data only.\\n'+link(id):'PawApp — اختبار فقط: '+f.ar+'\\nيرجى استخدام بيانات وهمية فقط.\\n'+link(id)","'PawApp — '+f.en+'\\n'+link(id):'PawApp — '+f.ar+'\\n'+link(id)");
 forms=forms.replaceAll('TEST فقط — شاركي مع فريق الاختبار ببيانات وهمية. ','').replaceAll('TEST only — share with testers and use fictional data. ','').replace('/* TEST-only Forms sharing.','/* LIVE Forms sharing.');
 r['forms-share-live.js']=forms;
 r['paw-assistant.js']=read('paw-assistant.js').replace('/* TEST only.','/* LIVE read-only.');
 return r;
}
module.exports={build};
