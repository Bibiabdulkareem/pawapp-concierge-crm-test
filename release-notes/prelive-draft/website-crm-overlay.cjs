'use strict';
// Offline review-only assembly. Does not write files, deploy, or use a backend.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..');
const pins={
  "live/finance-ui.js": "cd668b840676f10a707ac3b6f1fa69cfbc5a5f7b",
  "finance-ui.js": "c9fbbad16a16ca5f036f4ac5a7d7485f39fdf16b",
  "live/finance-entry.js": "1fdf6ceb5058c675b0949ffccb6fea10fb436fbc",
  "live/index.html": "1635b6487421a1011a1e6f7cb841b2ea2dfca8e8",
  "index.html": "dcf27adc3d30eb06deb0d8ddce59fc5a6c59ba01",
  "website-booking-ui.js": "b53abf88438c5138196c690aa477ffe05d959a24",
  "website-requests-core.js": "aa1c59e35d23bf9303835a8abfd6b1d5dd781843"
};
const hunks=[[16,0,16,29],[572,1,568,1],[583,2,579,2],[820,1,816,1],[856,0,852,1],[905,1,902,2],[923,4,921,2],[939,1,935,1],[942,1,938,1],[968,1,964,1],[970,1,966,1],[978,1,974,1],[1017,1,1013,1],[1020,0,1016,7],[1025,1,1028,1],[1027,1,1030,1],[1033,1,1036,1],[1490,0,1484,1],[1563,1,1558,1],[1632,2,1627,57]];
function read(name){
 const raw=fs.readFileSync(path.join(root,name));
 const sha=crypto.createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex');
 if(sha!==pins[name])throw Error('Pinned source drift: '+name);
 return raw.toString('utf8');
}
function one(s,old,next){
 if(s.split(old).length!==2)throw Error('Changed overlay anchor: '+old.slice(0,80));
 return s.replace(old,()=>next);
}
function line(s,needle,replacement){
 const hits=s.split('\n').filter(x=>x.includes(needle));
 if(hits.length!==1)throw Error('Changed line anchor: '+needle);
 return one(s,hits[0],replacement);
}
function build(){
 const src=read('finance-ui.js').split('\n'),dst=read('live/finance-ui.js').split('\n');
 for(const [start,remove,from,count] of [...hunks].reverse())dst.splice(start,remove,...src.slice(from,from+count));
 let f=dst.join('\n');
 const guard="function websitePreviewRpc(name,args={}){const p=window.PawWebsiteReleasePreview;if(!p||p.mode!=='offline-fixture'||!['localhost','127.0.0.1'].includes(location.hostname)||typeof p.rpc!=='function')throw Error('Offline website preview adapter required');return p.rpc(name,args);}";
 f=one(f,'const W=window.PawWebsiteRequests;',guard+'\nconst W=window.PawWebsiteRequests;');
 f=line(f,"if(!mayWrite()||location.pathname.split('/').includes('live')||window.PAWAPP_AUTH?.client?.supabaseUrl", " if(!mayWrite()||!window.PawWebsiteReleasePreview||!W){websiteIds=null;return;}");
 f=one(f,"window.PAWAPP_AUTH.client.rpc('paw_test_website_case_ids')","websitePreviewRpc('paw_live_website_case_ids')");
 f=line(f,"if(!mayWrite()||location.pathname.split('/').includes('live')||window.PAWAPP_AUTH.client.supabaseUrl","   if(!mayWrite())throw Error('No permission');");
 f=one(f,"window.PAWAPP_AUTH.client.rpc('paw_test_save_website_bundle',req)","websitePreviewRpc('paw_live_save_website_bundle',req)");
 f=f.replaceAll('WEB-TEST-','WEB-');
 f=one(f,'snapshot=next;model=projected;render();','snapshot=next;model=projected;await loadWebsiteSources();render();');
 f=one(f,"const isUnpricedIntake=['booking_form','booking_form_test','pet_information_form'].includes(c.source)","const isUnpricedIntake=(websiteCase(c)||['booking_form','pet_information_form'].includes(c.source))");
 let entry=read('live/finance-entry.js');
 entry=one(entry,"  if(window.__pawFinanceBoot)return;","  if(!['localhost','127.0.0.1'].includes(location.hostname)||window.PawWebsiteReleasePreview?.mode!=='offline-fixture')throw Error('Offline assembly only');\n  if(window.__pawFinanceBoot)return;");
 entry=one(entry,"    await script('finance-ui.js?v=3.24-'+Date.now());","    await script('website-requests-core.js?v=20261224-preview');\n    await script('website-booking-ui.js?v=20261224-preview');\n    await script('finance-ui.js?v=3.24-'+Date.now());");
 let html=read('live/index.html'),testHtml=read('index.html');
 const section=testHtml.split('\n').find(l=>l.startsWith('<section id="followupWebsiteSection"'));
 if(!section)throw Error('Approved website queue section missing');
 html=one(html,'<details id="followupIntakeDetails"',section+'\n<details id="followupIntakeDetails"');
 const filter=html.split('\n').find(l=>l.includes('id="caseSourceFilter"'));
 if(!filter)throw Error('Source filter missing');
 html=one(html,filter,one(filter,'<option value="booking">','<option value="website"><!--paw-i18n-->الموقع الإلكتروني — Website</option><option value="booking">'));
 html=one(html,'<head>',"<head>\n<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'none'; form-action 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'\">\n<!-- OFFLINE REVIEW ONLY: no production connection or deploy -->");
 let book=read('website-booking-ui.js');
 book=one(book,"مرجع التحويل (اختياري)','Transfer reference (optional)","مرجع التحويل (مطلوب)','Transfer reference (required)");
 book=one(book,"     settlement={amount:F.format(amount),date:val('pwSettleDate'),method:val('pwSettleMethod'),reference:val('pwSettleRef')};","     if(!val('pwSettleRef').trim())throw Error(t('أدخلي مرجع التحويل الفعلي','Enter the actual transfer reference'));\n     settlement={amount:F.format(amount),date:val('pwSettleDate'),method:val('pwSettleMethod'),reference:val('pwSettleRef').trim()};");
 return {'finance-ui.js':f,'finance-entry.js':entry,'index.html':html,'website-booking-ui.js':book,'website-requests-core.js':read('website-requests-core.js')};
}
module.exports={build};
