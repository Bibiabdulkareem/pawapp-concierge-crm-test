const projectUrl = 'https://faireklbtnbcvvgiyyxd.supabase.co';
const redirectUri = projectUrl + '/functions/v1/concierge-tiktok-callback-live';
const appId = '7712760245782839303';
const origin = 'https://bibiabdulkareem.github.io';
const dashboard = origin + '/pawapp-concierge-crm-test/live/';
const tokenUrl = 'https://business-api.tiktok.com/open_api/v2.0/oauth2/access_token/';
const directTokenUrl = 'https://business-api.tiktok.com/open_api/v1.3/oauth2/access_token/';
const statePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const headers = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
  'Vary': 'Origin',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function callbackResult(status, direct = false, stage = '') {
  if (direct) {
    const messages = {
      wrong_advertiser_account: 'اختاري حساب إعلانات Paw App فقط. / Select only the Paw App ad account.',
      state_expired_or_used: 'رابط التفويض انتهى أو استُخدم. / This authorization link expired or was already used.',
      provider_response: 'TikTok رفض طلب إكمال التفويض. / TikTok rejected the token request.',
      no_advertiser_accounts: 'TikTok ما رجّع حساب إعلانات مفوّض. / TikTok returned no authorized ad account.',
    };
    const message = status === 'authorized'
      ? 'تم تفويض حساب إعلانات Paw App على LIVE. تقدرين تسكرين هالصفحة. / Paw App ad account authorized on LIVE. You can close this page.'
      : messages[stage] || 'تعذّر إكمال التفويض. / Authorization could not be completed.';
    return new Response(message, { status: status === 'authorized' ? 200 : 400,
      headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  return new Response(null, { status: 303, headers: { ...headers, Location: dashboard + '?tiktok=' + status + '#admin' } });
}

// Diagnostic metadata only: never persist raw provider bodies, URLs, credentials or cookies.
export function providerDiagnostic(response, result, direct, region, sensitive = []) {
  const safeId = value => typeof value === 'string' &&
    /^[A-Za-z0-9][A-Za-z0-9_-]{5,95}$/.test(value) &&
    !sensitive.some(secret => typeof secret === 'string' && secret && value.includes(secret))
      ? value : null;
  const safeHeaders = {};
  for (const name of ['x-tt-logid','x-tt-request-id','x-request-id','cf-ray']) {
    const value = safeId(response.headers.get(name));
    if (value) safeHeaders[name] = value;
  }
  const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (['application/json','text/html','text/plain','application/problem+json'].includes(contentType)) safeHeaders['content-type'] = contentType;
  return {
    endpoint: direct ? 'v1.3' : 'v2.0',
    region: typeof region === 'string' && /^[a-z]{2}(?:-[a-z]+){1,3}-[0-9]$/.test(region) ? region : null,
    requestId: safeId(result?.request_id) || safeId(result?.log_id) || safeHeaders['x-tt-logid'] || safeHeaders['x-request-id'] || null,
    headers: safeHeaders,
    bodyType: result !== null ? 'json' : contentType === 'text/html' ? 'html' : 'unparsed',
  };
}

export function createHandler(env, requestFetch = fetch) {
  async function read(url, options = {}) {
    const response = await requestFetch(url, { ...options, signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('Upstream request failed');
    return response.status === 204 || options.headers?.Prefer?.includes('return=minimal') ? null : await response.json();
  }

  async function identifyAdmin(authorization) {
    const userHeaders = { authorization, apikey: env('SUPABASE_ANON_KEY') };
    const user = await read(projectUrl + '/auth/v1/user', { headers: userHeaders });
    if (typeof user.id !== 'string' || !await isActiveAdmin(user.id, userHeaders)) return null;
    // Only authenticated, MFA-verified admins may start or inspect OAuth.
    // External callbacks continue to use the existing single-use state validation.
    const verified = await read(projectUrl + '/rest/v1/rpc/is_test_admin', {
      method: 'POST', headers: { ...userHeaders, 'Content-Type': 'application/json' }, body: '{}',
    });
    return verified === true ? user.id : null;
  }

  async function isActiveAdmin(userId, requestHeaders) {
    const query = new URLSearchParams({
      select: 'id', auth_user_id: 'eq.' + userId, role: 'eq.admin', is_active: 'eq.true', limit: '1',
    });
    const rows = await read(projectUrl + '/rest/v1/test_employee_access?' + query, { headers: requestHeaders });
    return Array.isArray(rows) && rows.length === 1;
  }

  function fail(stage, details = {}, direct = false) {
    console.warn(JSON.stringify({ event: 'tiktok_oauth_failure', stage, ...details }));
    return callbackResult('failed', direct, stage);
  }

  return async function handle(request) {
    if (env('SUPABASE_URL') !== projectUrl || env('PAWAPP_LIVE_TIKTOK_ENABLED') !== 'true') return json({ status: 'unavailable' }, 503);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const url = new URL(request.url);
    if ((request.method === 'HEAD' || request.method === 'GET') && !url.search) {
      return new Response(request.method === 'HEAD' ? null : 'PawApp Concierge LIVE - TikTok advertiser redirect endpoint.', {
        headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    const key = env('SUPABASE_SERVICE_ROLE_KEY');
    if (!key) return json({ status: 'unavailable' }, 503);
    const serviceHeaders = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
    const states = projectUrl + '/rest/v1/test_tiktok_oauth_states';
    const secret = env('PAWAPP_LIVE_TIKTOK_APP_SECRET');

    if (request.method === 'POST') {
      if (!request.headers.get('Authorization')?.startsWith('Bearer ')) return json({ status: 'unauthorized' }, 401);
      let adminId;
      try {
        adminId = await identifyAdmin(request.headers.get('Authorization'));
      } catch {
        return json({ status: 'unauthorized' }, 401);
      }
      if (!adminId) return json({ status: 'forbidden' }, 403);

      try {
        const input = await request.json().catch(() => null);
        if (input?.action === 'status') {
          const rows = await read(projectUrl + '/rest/v1/test_tiktok_connection?select=advertiser_ids,connected_at&limit=1', { headers: serviceHeaders });
          if (rows[0]) return json({ status: 'authorized', advertiserCount: rows[0].advertiser_ids.length });
          return json({ status: secret ? 'ready' : 'credentials_required' });
        }
        if (input?.action !== 'start') return json({ status: 'invalid_action' }, 400);
        if (!secret) return json({ status: 'credentials_required' });

        const nonce = crypto.randomUUID();
        const expires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        await read(states + '?on_conflict=admin_id', {
          method: 'POST',
          headers: { ...serviceHeaders, Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({ admin_id: adminId, nonce, expires_at: expires }),
        });

        const authUrl = new URL('https://business-api.tiktok.com/portal/auth');
        authUrl.search = new URLSearchParams({ app_id: appId, state: nonce, redirect_uri: redirectUri });
        return json({ status: 'ready', url: authUrl.href });
      } catch {
        return json({ status: 'unavailable' }, 503);
      }
    }

    if (request.method !== 'GET') return json({ status: 'method_not_allowed' }, 405);
    const state = url.searchParams.get('state') || '';
    const direct = state.startsWith('invite.');
    const nonce = direct ? state.slice('invite.'.length) : state;
    const authCode = url.searchParams.get('auth_code');
    const reject = (stage, details) => fail(stage, details, direct);
    if (!secret || !statePattern.test(nonce)) return reject('configuration_or_state');

    let stage = 'state_lookup';

    try {
      const query = new URLSearchParams({
        nonce: 'eq.' + nonce, expires_at: 'gt.' + new Date().toISOString(),
        select: direct ? 'advertiser_id' : 'admin_id',
      });
      const stateUrl = direct ? projectUrl + '/rest/v1/test_tiktok_invites' : states;
      const rows = await read(stateUrl + '?' + query, {
        method: 'DELETE', headers: { ...serviceHeaders, Prefer: 'return=representation' },
      });
      if (rows.length !== 1) return reject('state_expired_or_used');
      if (!authCode || authCode.length > 2048) return reject('missing_or_invalid_code');
      if (!direct) {
        stage = 'admin_check';
        if (!await isActiveAdmin(rows[0].admin_id, serviceHeaders)) return reject('admin_check');
      }

      stage = 'token_exchange';
      const response = await requestFetch(direct ? directTokenUrl : tokenUrl, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        redirect: 'error', signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ app_id: appId, secret, auth_code: authCode, return_advertiser_ids: true }),
      });
      const result = await response.json().catch(() => null);
      const code = Number.isSafeInteger(result?.code) ? result.code : null;
      const subcode = /^[A-Z][A-Z0-9_]{0,79}$/.test(result?.subcode || '') ? result.subcode : null;
      if (!response.ok || code !== 0) {
        return reject('provider_response', {
          httpStatus: response.status, code, subcode: subcode && ![secret,authCode,key].some(v=>v&&subcode.includes(v)) ? subcode : null,
          diagnostic: providerDiagnostic(response, result, direct, env('SB_REGION'), [secret, authCode, key, nonce]),
        });
      }
      const token = result?.data?.access_token;
      const ids = result?.data?.advertiser_ids;
      if (typeof token !== 'string' || !token) return reject('missing_access_token');
      if (!Array.isArray(ids) || !ids.length) return reject('no_advertiser_accounts');
      if (!ids.every(id => typeof id === 'string' && /^\d{5,32}$/.test(id))) {
        return reject('unexpected_advertiser_ids');
      }

      const uniqueIds = [...new Set(ids)];
      if (direct && (uniqueIds.length !== 1 || uniqueIds[0] !== rows[0].advertiser_id)) {
        return reject('wrong_advertiser_account');
      }

      stage = 'store_connection';
      await read(projectUrl + '/rest/v1/rpc/test_store_tiktok_connection', {
        method: 'POST',
        headers: { ...serviceHeaders, Prefer: 'return=minimal' },
        body: JSON.stringify({ token, advertisers: uniqueIds }),
      });
      return callbackResult('authorized', direct);
    } catch {
      return reject(stage);
    }
  };
}

if (globalThis.Deno) Deno.serve(createHandler(name => Deno.env.get(name)));
