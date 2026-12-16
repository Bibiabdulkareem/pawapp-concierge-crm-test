const project = 'https://faireklbtnbcvvgiyyxd.supabase.co';
const callback = project + '/functions/v1/concierge-snap-callback-live';
const accountId = 'd7442769-a523-474e-a910-d5bf26008fdb';
const snapToken = 'https://accounts.snapchat.com/login/oauth2/access_token';
const accountUrl = 'https://adsapi.snapchat.com/v1/adaccounts/' + accountId;
const statePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const headers = {
  'Content-Type': 'text/plain; charset=utf-8',
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

export function createHandler(env, request = fetch) {
  const reply = (message, status = 200) => new Response(message, { status, headers });
  const send = async (url, options) => {
    const result = await request(url, { ...options, signal: AbortSignal.timeout(8000), redirect: 'error' });
    if (!result.ok) throw new Error('Request failed');
    return result;
  };

  return async (req) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return reply('Method not allowed.', 405);
    const url = new URL(req.url);
    const clientId = env('PAWAPP_LIVE_SNAP_CLIENT_ID');
    const secret = env('PAWAPP_LIVE_SNAP_CLIENT_SECRET');
    const key = env('SUPABASE_SERVICE_ROLE_KEY');
    const ready = env('SUPABASE_URL') === project && env('PAWAPP_LIVE_SNAP_CALLBACK_ENABLED') === 'true' && Boolean(clientId && secret && key);
    if (req.method === 'HEAD' || !url.search) {
      return reply(req.method === 'HEAD' ? null : 'PawApp Concierge LIVE — Snapchat authorization callback.');
    }
    if (!ready) return reply('Snapchat LIVE authorization is awaiting configuration.', 503);

    const state = url.searchParams.get('state');
    const code = url.searchParams.get('code');
    if (!statePattern.test(state ?? '') || !code || code.length > 2048 || url.searchParams.has('error')) {
      return reply('Snapchat LIVE authorization was declined or invalid.', 400);
    }

    const dbHeaders = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
    try {
      const stateQuery = new URLSearchParams({
        nonce: 'eq.' + state, expires_at: 'gt.' + new Date().toISOString(), select: 'nonce',
      });
      const consumed = await send(project + '/rest/v1/test_snap_oauth_states?' + stateQuery, {
        method: 'DELETE', headers: { ...dbHeaders, Prefer: 'return=representation' },
      });
      if ((await consumed.json()).length !== 1) {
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

      await send(project + '/rest/v1/rpc/test_store_snap_connection', {
        method: 'POST', headers: dbHeaders,
        body: JSON.stringify({ credentials: JSON.stringify({
          access_token: token.access_token,
          refresh_token: token.refresh_token,
          expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString(),
        }) }),
      });
      return reply('تم ربط حساب إعلانات PawApp على LIVE. / PawApp Snapchat Ads connected on LIVE.');
    } catch {
      return reply('Could not complete Snapchat LIVE authorization. Please request a new link.', 502);
    }
  };
}

if (globalThis.Deno) Deno.serve(createHandler(name => Deno.env.get(name)));
