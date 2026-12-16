const project = 'https://faireklbtnbcvvgiyyxd.supabase.co';
const callback = project + '/functions/v1/concierge-snap-callback-live';
const accountId = 'd7442769-a523-474e-a910-d5bf26008fdb';
const snapToken = 'https://accounts.snapchat.com/login/oauth2/access_token';
const accountUrl = 'https://adsapi.snapchat.com/v1/adaccounts/' + accountId;
const origin = 'https://bibiabdulkareem.github.io';
const dashboard = origin + '/pawapp-concierge-crm-test/live/';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const statePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const headers = {
  'Content-Type': 'text/plain; charset=utf-8',
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
  'Vary': 'Origin',
};

export function createHandler(env, request = fetch) {
  const reply = (message, status = 200) => new Response(message, { status, headers });
  const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: {...headers, 'Content-Type':'application/json'} });
  const redirect = status => new Response(null, {status:303, headers:{...headers, Location:dashboard+'?snap='+status+'#admin'} });
  const send = async (url, options) => {
    const result = await request(url, { ...options, signal: AbortSignal.timeout(8000), redirect: 'error' });
    if (!result.ok) throw new Error('Request failed');
    return result;
  };

  return async (req) => {
    if (req.method === 'OPTIONS') return new Response(null,{status:204,headers});
    if (!['GET','HEAD','POST'].includes(req.method)) return reply('Method not allowed.', 405);
    const url = new URL(req.url);
    const clientId = env('PAWAPP_LIVE_SNAP_CLIENT_ID');
    const secret = env('PAWAPP_LIVE_SNAP_CLIENT_SECRET');
    const key = env('SUPABASE_SERVICE_ROLE_KEY');
    const ready = env('SUPABASE_URL') === project && env('PAWAPP_LIVE_SNAP_CALLBACK_ENABLED') === 'true' && Boolean(clientId && secret && key);
    const dbHeaders = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
    async function rpc(name, body, auth) {
      const anon = env('SUPABASE_ANON_KEY');
      if(auth&&!anon)throw Error('Missing auth configuration');
      const r = await send(project+'/rest/v1/rpc/'+name,{method:'POST',headers:auth?{apikey:anon,Authorization:auth,'Content-Type':'application/json'}:dbHeaders,body:JSON.stringify(body)});
      return r.json();
    }
    async function active(row) {
      return uuid.test(row?.admin_user_id||'')&&uuid.test(row?.admin_session_id||'')&&await rpc('test_google_oauth_admin_active',{p_user_id:row.admin_user_id,p_session_id:row.admin_session_id})===true;
    }
    if(req.method==='POST') {
      const auth=req.headers.get('Authorization')||'';
      const token=auth.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];
      if(!token)return json({status:'unauthorized'},401);
      if(!ready||!env('SUPABASE_ANON_KEY'))return json({status:'configuration_required'});
      if(req.headers.has('Origin')&&req.headers.get('Origin')!==origin)return json({status:'forbidden'},403);
      try {
        let claims;try{claims=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))}catch{return json({status:'unauthorized'},401);}
        if(!uuid.test(claims?.sub||'')||!uuid.test(claims?.session_id||''))return json({status:'unauthorized'},401);
        if(await rpc('is_test_admin',{},auth)!==true)return json({status:'forbidden'},403);
        const actor={admin_user_id:claims.sub,admin_session_id:claims.session_id};
        if(!await active(actor))return json({status:'forbidden'},403);
        const body=await req.json().catch(()=>null);
        if(body?.action==='status')return json({status:'ready'});
        if(body?.action!=='start')return json({status:'invalid_action'},400);
        const nonce=crypto.randomUUID();
        await send(project+'/rest/v1/test_snap_oauth_states',{method:'POST',headers:{...dbHeaders,Prefer:'return=minimal'},body:JSON.stringify({nonce,expires_at:new Date(Date.now()+10*60000).toISOString(),...actor})});
        const target=new URL('https://accounts.snapchat.com/login/oauth2/authorize');
        target.search=new URLSearchParams({client_id:clientId,redirect_uri:callback,response_type:'code',scope:'snapchat-marketing-api',state:nonce});
        return json({status:'ready',url:target.href});
      }catch{return json({status:'unavailable'},503);}
    }
    if (req.method === 'HEAD' || !url.search) {
      return reply(req.method === 'HEAD' ? null : 'PawApp Concierge LIVE — Snapchat authorization callback.');
    }
    if (!ready) return reply('Snapchat LIVE authorization is awaiting configuration.', 503);

    const state = url.searchParams.get('state');
    const code = url.searchParams.get('code');
    if (!statePattern.test(state ?? '') || !code || code.length > 2048 || url.searchParams.has('error')) {
      return reply('Snapchat LIVE authorization was declined or invalid.', 400);
    }

    try {
      const stateQuery = new URLSearchParams({
        nonce: 'eq.' + state, expires_at: 'gt.' + new Date().toISOString(), select: 'nonce,admin_user_id,admin_session_id',
      });
      const consumed = await send(project + '/rest/v1/test_snap_oauth_states?' + stateQuery, {
        method: 'DELETE', headers: { ...dbHeaders, Prefer: 'return=representation' },
      });
      const rows=await consumed.json();
      if (!Array.isArray(rows)||rows.length!==1||!await active(rows[0])) {
        return reply('This Snapchat LIVE authorization link expired or was already used.', 400);
      }

      const tokenResponse = await send(snapToken, {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code', client_id: clientId, client_secret: secret,
          redirect_uri: callback, code,
        }),
      });
      const token = await tokenResponse.json();
      if (typeof token.access_token !== 'string' || !token.access_token ||
          typeof token.refresh_token !== 'string' || !token.refresh_token ||
          !Number.isFinite(token.expires_in) || token.expires_in <= 0) {
        return reply('Snapchat did not return a complete grant.', 502);
      }

      const response = await send(accountUrl, { headers: { Authorization: 'Bearer ' + token.access_token } });
      const data = await response.json();
      if (String(data.request_status).toLowerCase() !== 'success' || !Array.isArray(data.adaccounts) ||
          !data.adaccounts.some(item => String(item.sub_request_status).toLowerCase() === 'success' && item.adaccount?.id === accountId)) {
        return reply('Snapchat did not confirm access to the PawApp ad account.', 403);
      }

      if(!await active(rows[0]))return reply('Authorization session is no longer active.',403);
      await send(project + '/rest/v1/rpc/test_store_snap_connection', {
        method: 'POST', headers: dbHeaders,
        body: JSON.stringify({ credentials: JSON.stringify({
          access_token: token.access_token,
          refresh_token: token.refresh_token,
          expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString(),
        }) }),
      });
      return redirect('authorized');
    } catch {
      return reply('Could not complete Snapchat LIVE authorization. Please request a new link.', 502);
    }
  };
}

if (globalThis.Deno) Deno.serve(createHandler(name => Deno.env.get(name)));
