/* Isolated synthetic UI fixture: no SDK, credentials, or data connection. */
let lang='ar';
const el=id=>document.getElementById(id);
window.PawI18n={language:lang,t:(ar,en)=>lang==='ar'?ar:en};
window.PAWAPP_AUTH={user:{id:'synthetic-preview-fixture'},access:{role:'accountant'},client:{supabaseUrl:'https://fccvnotgsmxirhztveai.supabase.co'}};
function translate(){
document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr';window.PawI18n.language=lang;
el('language').textContent=lang==='ar'?'English':'العربية';
el('breadcrumb').textContent=lang==='ar'?'المحاسبة / التقارير / Pet ID':'Accounting / Reports / Pet ID';
el('notice-title').textContent=lang==='ar'?'معاينة TEST مستقلة':'Isolated TEST preview';
el('notice-body').textContent=lang==='ar'?'بيانات وهمية فقط. لا اتصال بقاعدة البيانات أو الدفعات.':'Fictional data only. No database or payment connection.';
el('foot').textContent=lang==='ar'?'معاينة الواجهة فقط • لا تغييرات على LIVE':'UI preview only • No LIVE changes';
}
el('language').onclick=()=>{lang=lang==='ar'?'en':'ar';translate();document.dispatchEvent(new Event('paw-language-change'))};
translate();window.PawPetIdReport.mount();el('pawPetIdAccounting').querySelector('[data-pid-demo]').click();
