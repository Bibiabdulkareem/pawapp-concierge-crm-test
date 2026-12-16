import assert from 'node:assert/strict';
const old={access_token:'old-fixture',refresh_token:'refresh-fixture',expires_at:new Date(Date.now()-120000).toISOString()};
let current={...old},lease=null,refreshes=0;
const env={SUPABASE_URL:'https://faireklbtnbcvvgiyyxd.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',PAWAPP_LIVE_SNAP_CLIENT_ID:'fixture-client',PAWAPP_LIVE_SNAP_CLIENT_SECRET:'fixture-secret',PAWAPP_LIVE_SNAP_REFRESH_ENABLED:'true'};
globalThis.Deno={env:{get:k=>env[k]}};
const out=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
globalThis.fetch=async(url,opts={})=>{
 const u=new URL(url), path=u.pathname, body=typeof opts.body==='string'?JSON.parse(opts.body):null;
 if(path.endsWith('/test_read_snap_credentials'))return out(current);
 if(path.endsWith('/pawapp_snap_refresh_acquire')){
   if(lease)return out({status:'busy'});
   lease=body.p_lease_id;return out({status:'acquired',credentials:current});
 }
 if(path.endsWith('/pawapp_snap_refresh_finish')){
   assert.equal(body.p_lease_id,lease);lease=null;
   if(body.p_credentials){current=JSON.parse(body.p_credentials);return out('stored');}
   return out('released');
 }
 if(path.endsWith('/test_store_snap_connection')){current=JSON.parse(body.credentials);return new Response(null,{status:204});}
 if(u.origin==='https://accounts.snapchat.com'){
   refreshes++;assert.equal(opts.body.get('grant_type'),'refresh_token');assert.equal(opts.body.get('refresh_token'),'refresh-fixture');
   await new Promise(r=>setTimeout(r,20));
   return out({access_token:'new-fixture',refresh_token:'rotated-fixture',expires_in:3600});
 }
 if(u.origin==='https://adsapi.snapchat.com'){
   assert.equal(opts.headers.Authorization,'Bearer new-fixture');
   const id='d7442769-a523-474e-a910-d5bf26008fdb',base={request_status:'success'};
   if(path.endsWith('/campaigns'))return out({...base,campaigns:[]});
   if(path.endsWith('/stats'))return out({...base,total_stats:[{sub_request_status:'success',total_stat:{id,breakdown_stats:{campaign:[]}}}]});
   return out({...base,adaccounts:[{sub_request_status:'success',adaccount:{id,currency:'KWD',timezone:'Asia/Kuwait'}}]});
 }
 throw Error('Unexpected network fixture');
};
const base='../release-notes/edge-functions/concierge-social-insights-live/snapchat.mjs';
const a=await import(base+'?worker=a'),b=await import(base+'?worker=b');
const r=await Promise.all([a.snapchatMetrics('maximum'),b.snapchatMetrics('maximum')]);
assert.equal(refreshes,1,'Two workers must not rotate the same refresh token');
assert.ok(r.some(x=>x.status==='connected'));assert.ok(r.every(x=>['connected','refreshing'].includes(x.status)));
assert.equal((await b.snapchatMetrics('maximum')).status,'connected');assert.equal(refreshes,1);
current={...old};delete env.PAWAPP_LIVE_SNAP_REFRESH_ENABLED;
assert.equal((await a.snapchatMetrics('maximum')).status,'refresh_disabled');
assert.equal(refreshes,1);
console.log('PASS Snapchat expiry, durable one-worker refresh and reused rotated credentials');
