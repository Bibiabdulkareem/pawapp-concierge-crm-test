'use strict';
// Offline assembly only. Returns source strings, never writes/deploys.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const base=require('./website-crm-overlay.cjs');
const root=path.resolve(__dirname,'../..');
const pins={
  "live/auth.js": "1fd2de6ca216a84a833ce8c154cfde80952d136e",
  "website-editor-test.js": "dafb90ba258fadb059c0c2f5379eb9fa443dd07c",
  "qa-role-workspace.js": "094c65d8809a0a4285a987618adc0d0a7861123d",
  "forms-share-test.js": "a1201c9f0e4441f03dba93d3b4f86cb9dee88532",
  "live/marketing-role-workspace.js": "b5bb06b764b3b10b1b0c91ce4e4affff5b70f872"
};
function read(name){
 const raw=fs.readFileSync(path.join(root,name));
 if(crypto.createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex')!==pins[name])throw Error('Pinned source drift: '+name);
 return raw.toString('utf8');
}
function one(s,a,b){if(s.split(a).length!==2)throw Error('Changed anchor: '+a.slice(0,100));return s.replace(a,()=>b);}
function line(s,needle,b){const a=s.split('\n').filter(x=>x.includes(needle));if(a.length!==1)throw Error('Changed line: '+needle);return one(s,a[0],b);}
function build(){
 const r=base.build();
 let auth=read('live/auth.js');
 auth=line(auth,'const SUPABASE_URL =', "  const preview=window.PawWebsiteReleasePreview;\n  if(!['localhost','127.0.0.1'].includes(location.hostname)||preview?.mode!=='offline-fixture'||typeof preview.createAuthClient!=='function')throw Error('Offline staff auth fixture required');\n  const SUPABASE_URL=new URL('/__fixture/auth/',location.origin).href;");
 auth=line(auth,'const SUPABASE_KEY =', "  const SUPABASE_KEY='fixture-only-not-a-credential';");
 auth=one(auth,'const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY,staffCallback?{auth:{detectSessionInUrl:false}}:undefined);','const sb = preview.createAuthClient(SUPABASE_URL, SUPABASE_KEY,staffCallback?{auth:{detectSessionInUrl:false}}:undefined);');
 auth=one(auth,"script.src = window.PAWAPP_AUTH?.access?.role==='marketing_manager'","script.src = window.PAWAPP_AUTH?.access?.role==='qa_tester' ? 'qa-role-workspace.js?v=20261224-preview' : window.PAWAPP_AUTH?.access?.role==='marketing_manager'");
 auth=one(auth,"method==='email'&&['admin','operations','accountant','read_only','marketing_manager'].includes(access.role)","method==='email'&&['admin','operations','accountant','read_only','marketing_manager','qa_tester'].includes(access.role)");
 auth=one(auth,"    }else applyRoleUI(access);","    }else if(access.role==='qa_tester'){\n      document.body.dataset.pawRole=access.role;\n      document.querySelector('main.main')?.replaceChildren();\n      document.querySelector('.bottom')?.replaceChildren();\n      document.querySelectorAll('.fab').forEach(n=>n.hidden=true);\n    }else applyRoleUI(access);");
 r['auth.js']=auth;
 let editor=read('website-editor-test.js');
 editor=line(editor,"const host='https://","if(!window.PawStaffPreview||!['localhost','127.0.0.1'].includes(location.hostname))return;\nconst host=window.PawStaffPreview.root()+'website'");
 editor=one(editor,"if(location.pathname.split('/').includes('live'))return","if(window.PawWebsiteReleasePreview?.mode!=='offline-fixture')return");
 editor=line(editor,"if(!auth?.user?.id||!websiteRoles.has(auth.access?.role)","if(!window.PawStaffPreview.allowed(auth,[...websiteRoles])||document.getElementById('paw-web-editor')||document.getElementById('website'))return");
 editor=one(editor,"auth.client.rpc('paw_test_editor',args)","window.PawStaffPreview.rpc(auth,'paw_live_editor',args)");
 r['website-editor-preview.js']=editor;
 let qa=read('qa-role-workspace.js');
 qa=line(qa,"if(auth?.access?.role!=='qa_tester'","if(!window.PawStaffPreview?.allowed(auth,['qa_tester']))return;");
 qa=one(qa,"auth.client.rpc('paw_test_qa_workspace')","window.PawStaffPreview.rpc(auth,'paw_live_qa_workspace')");
 qa=one(qa,"auth.client.rpc('paw_test_qa_advance',","window.PawStaffPreview.rpc(auth,'paw_live_qa_advance',");
 qa=one(qa,'window.__pawQaReady=true;render();loadData().catch(()=>{});','window.__pawQaReady=true;render();window.PawFormsShare?.install();loadData().catch(()=>{});');
 r['qa-role-workspace.js']=qa;
 let forms=read('forms-share-test.js');
 forms=line(forms,'const TEST_ROOT=',"const fixtureRoot=()=>root.PawStaffPreview.root()+'forms/';");
 forms=line(forms,'const TEST_PROJECT=',"const formRoles=['admin','operations','qa_tester'];");
 forms=one(forms,"path:'pet-information-test/'","path:'pet/'");
 forms=line(forms,'function allowed(auth,href)',"function allowed(auth,href){try{const u=new URL(href);return u.origin===root.location.origin&&root.PawStaffPreview.allowed(auth,formRoles)}catch{return false}}");
 forms=one(forms,'new URL(form.path,TEST_ROOT).href','new URL(form.path,fixtureRoot()).href');
 forms=one(forms,"return 'https://wa.me/?text='+encodeURIComponent(msg)","return root.PawStaffPreview.root()+'whatsapp-draft?text='+encodeURIComponent(msg)");
 // No real share, navigation, or clipboard side effects in the offline fixture.
 forms=one(forms,"if(root.navigator.clipboard?.writeText)await root.navigator.clipboard.writeText(link(form.id));else throw Error('clipboard unavailable')","if(typeof root.PawWebsiteReleasePreview?.copyText==='function')await root.PawWebsiteReleasePreview.copyText(link(form.id));else throw Error('clipboard unavailable')");
 forms=one(forms,"if(!sameUser()){e.preventDefault();modal.close()}","e.preventDefault();if(!sameUser()){modal.close();return}status.textContent=t('معاينة فقط — لم يتم فتح رابط خارجي أو إرسال رسالة.','Preview only — no external link opened or message sent.')");
 r['forms-share-preview.js']=forms;
 r['staff-preview-adapter.js']=";(()=>{\n'use strict';\nconst roleNames=Object.freeze({admin:['paw_live_editor'],operations:['paw_live_editor'],marketing_manager:['paw_live_editor'],qa_tester:['paw_live_editor','paw_live_qa_workspace','paw_live_qa_advance'],accountant:[],read_only:[]});\nconst local=()=>['localhost','127.0.0.1'].includes(window.location.hostname);\nfunction allowed(auth,roles){\n const p=window.PawWebsiteReleasePreview,current=window.PAWAPP_AUTH;\n return local()&&p?.mode==='offline-fixture'&&typeof p.rpc==='function'&&!!auth?.user?.id&&current?.user?.id===auth.user.id&&current?.access?.role===auth.access?.role&&p.verifiedUserId===auth.user.id&&roles.includes(auth.access.role);\n}\nasync function rpc(auth,name,args={}){\n const role=auth?.access?.role;\n if(!Object.hasOwn(roleNames,role)||!allowed(auth,[role])||!roleNames[role].includes(name))throw Error('Offline fixture role or session denied');\n return window.PawWebsiteReleasePreview.rpc(name,args);\n}\nfunction root(){\n if(!local()||window.PawWebsiteReleasePreview?.mode!=='offline-fixture')throw Error('Offline fixture required');\n return new URL('/__fixture/',window.location.origin).href;\n}\nwindow.PawStaffPreview=Object.freeze({allowed,rpc,root});\n})();";
 r['finance-entry.js']=one(r['finance-entry.js'],'    await window.PawFinanceInstall();','    await window.PawFinanceInstall();\n    window.PawFormsShare?.install();');
 const authTag='<script src="auth.js?v=20261218-1fd2de6"></script>';
 r['index.html']=one(r['index.html'],authTag,'<script src="staff-preview-adapter.js"></script>\n<script src="forms-share-preview.js"></script>\n'+authTag+'\n<script defer src="website-editor-preview.js"></script>');
 r['marketing-role-workspace.js']=read('live/marketing-role-workspace.js');
 return r;
}
module.exports={build};