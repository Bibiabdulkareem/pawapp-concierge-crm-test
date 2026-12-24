import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {stripTypeScriptTypes} from 'node:module';
const source=fs.readFileSync('release-notes/intake-origin-hotfix/index.ts','utf8');
const baseline=fs.readFileSync('release-notes/prelive-candidate/website-live-intake/index.ts','utf8');
assert.equal(source.slice(source.indexOf('Deno.serve(')),baseline.slice(baseline.indexOf('Deno.serve(')));
const code=stripTypeScriptTypes(source.replace(/^import .*\n/gm,''));
const accepted=['https://pawapp.net','https://www.pawapp.net','https://pawapp-website-live.onrender.com'];
const denied=['https://unapproved.invalid','https://pawapp.net.evil.invalid','http://pawapp.net','https://pawapp.net/','https://pawapp-website-qa.onrender.com','null',''];
for(const preview of [undefined,'https://pawapp-website-live.onrender.com','https://pawapp-website-live.onrender.com/','invalid origin','https://attacker.invalid']){
 for(const enabled of ['true','false',undefined]){
  for(const url of ['https://faireklbtnbcvvgiyyxd.supabase.co','https://fccvnotgsmxirhztveai.supabase.co']){
   let handler; const values={WEBSITE_LIVE_PUBLIC_ORIGIN:preview,WEBSITE_LIVE_INTAKE_ENABLED:enabled,SUPABASE_URL:url};
   vm.runInNewContext(code,{Deno:{env:{get:k=>values[k]},serve:h=>{handler=h}},Response,URL,createClient:()=>{throw Error('DB must not be called')},console});
   assert.equal(typeof handler,'function');
   for(const origin of [...accepted,...denied]){
    const r=await handler(new Request('https://fixture.invalid',{method:'OPTIONS',headers:{Origin:origin}}));
    const pass=accepted.includes(origin)&&enabled==='true'&&url==='https://faireklbtnbcvvgiyyxd.supabase.co';
    assert.equal(r.status,pass?204:403);assert.equal(r.headers.get('Access-Control-Allow-Origin'),pass?origin:null);
   }
   const r=await handler(new Request('https://fixture.invalid',{method:'POST',headers:{Origin:accepted[0],'Content-Type':'application/json'},body:'{}'}));
   assert.equal(r.status,enabled==='true'&&url==='https://faireklbtnbcvvgiyyxd.supabase.co'?415:403);
  }
 }
}
console.log('PASS exact unchanged intake handler, 330 preflight/invalid POST assertions, strict origins, no database calls');
