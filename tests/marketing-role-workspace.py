from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent.parent
workspace=root/"marketing-role-workspace.js"
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True)
    for width,language in [(390,"ar"),(1440,"en")]:
        for role in ["admin","accountant","operations","marketing_manager"]:
            page=browser.new_page(viewport={"width":width,"height":844})
            page.route("**/*",lambda route:route.abort())
            page.set_content('<main class="main"><section id="dashboard">Existing dashboard</section></main><nav class="bottom">Existing nav</nav><button class="fab">New</button>')
            page.evaluate("""([role,language])=>{
              window.calls=[]; window.PawI18n={language};
              window.PAWAPP_AUTH={access:{role},client:{
                rpc:async(name,args)=>{calls.push([name,args]);return {data:{cases:2,completed:1,phones:1,total:'20000',fee:'5000',collected:'3000',groups:[{key:'instagram',cases:2,completed:1,phones:1,total:'20000',fee:'5000',collected:'3000'}]}}},
                functions:{invoke:async(name,{body})=>{calls.push([name,body]);return {data:{status:'pending_authorization'}}}}
              }};
            }""",[role,language])
            page.add_script_tag(path=str(workspace))
            if role!="marketing_manager":
                assert page.locator("#dashboard").is_visible()
                assert page.evaluate("calls.length")==0
            else:
                page.locator("#marketingWorkspace").wait_for()
                page.get_by_text("5.000 KWD",exact=True).first.wait_for()
                assert page.locator("#dashboard").count()==0
                assert not page.locator(".bottom").is_visible()
                assert page.locator("main").get_attribute("dir")==("rtl" if language=="ar" else "ltr")
                assert page.evaluate("calls.every(x=>['test_marketing_summary','concierge-google-callback-test'].includes(x[0]))")
                assert page.evaluate("calls.some(x=>x[1]?.platform==='googleAds')")
                assert page.get_by_role("button",name="Connect account" if language=="en" else "ربط الحساب").first.is_enabled()
            page.close()
            print("PASS fixture",role,width,language)
    browser.close()
print("PASS isolated UI fixture; no real authentication or provider requests")
