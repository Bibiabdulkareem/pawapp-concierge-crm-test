const project='https://faireklbtnbcvvgiyyxd.supabase.co';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const unpack=id=>{const parts=String(id).split(':');if(parts.length!==2||!parts.every(x=>uuid.test(x)))throw Error('Invalid administrator reference');return parts;};
const platform=p=>{if(!['youtube','googleAds'].includes(p))throw Error('Invalid platform');return p;};
export function createStore(env,fetcher=fetch){
 if(env('SUPABASE_URL')!==project)throw Error('LIVE boundary');
 const service=env('SUPABASE_SERVICE_ROLE_KEY'),anon=env('SUPABASE_ANON_KEY');
 if(!service||!anon)throw Error('Missing server configuration');
 async function rpc(name,body={},auth=null){
  const r=await fetcher(project+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:auth?anon:service,Authorization:auth||'Bearer '+service,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('Google storage HTTP '+r.status);
  const t=await r.text();return t?JSON.parse(t):null;
 }
 return {
  async admin(auth){
   const token=String(auth).match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];if(!token)return null;
   let c;try{const b=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');c=JSON.parse(atob(b));}catch{return null;}
   if(!uuid.test(c?.sub||'')||!uuid.test(c?.session_id||''))return null;
   // The database verifies the JWT and current MFA session before using its claims.
   if(await rpc('can_test_manage_marketing',{},auth)!==true)return null;
   return c.sub+':'+c.session_id;
  },
  async activeAdmin(id){const [u,s]=unpack(id);return await rpc('test_marketing_oauth_session_active',{p_user_id:u,p_session_id:s})===true;},
  async putState(row){const [u,s]=unpack(row.adminId);await rpc('test_google_oauth_begin',{p_state_hash:await hash(row.state),p_verifier:row.verifier,p_user_id:u,p_session_id:s,p_platform:platform(row.platform),p_expires_at:row.expiresAt});},
  async consumeState(state){const rows=await rpc('test_google_oauth_consume',{p_state_hash:await hash(state)});const r=rows?.[0];return r?{platform:platform(r.platform),verifier:r.verifier,adminId:r.admin_user_id+':'+r.admin_session_id,expiresAt:r.expires_at}:null;},
  async saveConnection(p,t){await rpc('test_google_connection_save',{p_platform:platform(p),p_credentials:JSON.stringify(t)});},
  async getConnection(p){const rows=await rpc('test_google_connection_get',{p_platform:platform(p)});const r=rows?.[0];if(!r)return null;const t=JSON.parse(r.credentials);if(typeof t.refreshToken!=='string'||!t.refreshToken||!Array.isArray(t.scopes))throw Error('Invalid stored authorization');return t;}
 };
}
