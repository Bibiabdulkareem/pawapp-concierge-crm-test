import { createHash, timingSafeEqual } from "node:crypto";

const LIVE_PROJECT_URL = "https://faireklbtnbcvvgiyyxd.supabase.co";
const encoder = new TextEncoder();
const MAX_BODY_BYTES = 512 * 1024;

function equalStrings(left, right) {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  return a.byteLength === b.byteLength && timingSafeEqual(a, b);
}

async function readBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

async function hasValidSignature(body, signature, secret) {
  const hex = /^sha256=([0-9a-f]{64})$/i.exec(signature ?? "")?.[1];
  if (!hex) return false;
  const bytes = Uint8Array.from(hex.match(/../g), (pair) => Number.parseInt(pair, 16));
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"],
  );
  return crypto.subtle.verify("HMAC", key, bytes, body);
}

function collectEvents(payload, accountId, phoneId) {
  const referrals = new Map();
  const metrics = new Map();
  const messages = new Map();
  const validMessageId = id => typeof id === "string" && /^wamid\.[A-Za-z0-9_+/=-]{1,249}$/.test(id);
  function addMetric(id, type) {
    const hash = createHash("sha256").update(id).digest("hex");
    metrics.set(hash + ":" + type, { message_hash: hash, event_type: type });
  }

  if (payload?.object !== "whatsapp_business_account" || !Array.isArray(payload.entry)) {
    return { referrals: [], metrics: [], messages: [] };
  }
  for (const entry of payload.entry) {
    if (entry?.id !== accountId || !Array.isArray(entry.changes)) continue;
    for (const change of entry.changes) {
      const value = change?.value;
      if (change?.field !== "messages" || value?.metadata?.phone_number_id !== phoneId) continue;
      for (const message of Array.isArray(value.messages) ? value.messages : []) {
        if (!validMessageId(message?.id)) continue;
        addMetric(message.id, "received");
        // Only signed, account- and phone-matched incoming messages reach here.
        const sender = typeof message.from === "string" && /^[0-9]{8,15}$/.test(message.from)
          ? (message.from.length === 8 ? "965" + message.from : message.from) : null;
        if (sender && !messages.has(message.id)) {
          const contact = (Array.isArray(value.contacts) ? value.contacts : [])
            .find(c => c?.wa_id === message.from);
          const type = typeof message.type === "string" && /^[a-z_]{1,32}$/.test(message.type)
            ? message.type : "unknown";
          const messageText = type === "text" && typeof message.text?.body === "string"
            ? message.text.body.slice(0, 4096) : null;
          const seconds = typeof message.timestamp === "string" && /^[0-9]{1,12}$/.test(message.timestamp)
            ? Number(message.timestamp) : NaN;
          const time = Number.isFinite(seconds) && seconds >= 946684800 && seconds <= Date.now()/1000 + 86400
            ? new Date(seconds * 1000).toISOString() : new Date().toISOString();
          messages.set(message.id, {
            message_id: message.id,
            phone: sender,
            contact_name: typeof contact?.profile?.name === "string" ? contact.profile.name.slice(0, 160) : null,
            message_type: type,
            message_text: messageText,
            received_at: time,
          });
        }
        const source = message?.referral;
        if (source?.source_type !== "ad" || typeof source.source_id !== "string" ||
            !/^[0-9]{1,32}$/.test(source.source_id)) continue;
        referrals.set(message.id, {
          message_id: message.id,
          ad_id: source.source_id,
        });
      }
      for (const status of Array.isArray(value.statuses) ? value.statuses : []) {
        if (!validMessageId(status?.id)) continue;
        const type = status.status === "read" ? "delivered" : status.status;
        if (type === "sent" || type === "delivered" || type === "failed") addMetric(status.id, type);
      }
    }
  }
  return { referrals: [...referrals.values()], metrics: [...metrics.values()], messages: [...messages.values()] };
}

export function createHandler(env, requestFetch = fetch) {
  return async (request) => {
    if (env("SUPABASE_URL") !== LIVE_PROJECT_URL || env("PAWAPP_LIVE_META_WEBHOOK_ENABLED") !== "true") return new Response(null, { status: 503 });
    if (request.method === "GET") {
      const verifyToken = env("PAWAPP_LIVE_META_VERIFY_TOKEN");
      if (!verifyToken) return new Response(null, { status: 503 });
      const query = new URL(request.url).searchParams;
      const token = query.get("hub.verify_token");
      const challenge = query.get("hub.challenge");
      if (query.get("hub.mode") !== "subscribe" || !token || !challenge ||
          !equalStrings(token, verifyToken)) return new Response(null, { status: 403 });
      return new Response(challenge, { headers: { "Content-Type": "text/plain" } });
    }
    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
    }
    const appSecret = env("PAWAPP_LIVE_META_APP_SECRET");
    const accountId = env("PAWAPP_LIVE_META_WHATSAPP_ACCOUNT_ID");
    const phoneId = env("PAWAPP_LIVE_META_PHONE_NUMBER_ID");
    const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY");
    if (!appSecret || !accountId || !phoneId || !serviceKey) {
      return new Response(null, { status: 503 });
    }
    const signature = request.headers.get("x-hub-signature-256");
    if (!signature) return new Response(null, { status: 403 });
    const body = await readBody(request);
    if (!body) return new Response(null, { status: 413 });
    if (!(await hasValidSignature(body, signature, appSecret))) {
      return new Response(null, { status: 403 });
    }
    let payload;
    try {
      payload = JSON.parse(new TextDecoder().decode(body));
    } catch {
      return new Response(null, { status: 400 });
    }
    const { referrals, metrics, messages } = collectEvents(payload, accountId, phoneId);
    for (const [path, rows] of [
      ["test_whatsapp_events?on_conflict=message_id", messages],
      ["test_meta_whatsapp_referrals?on_conflict=message_id", referrals],
      ["test_meta_whatsapp_metric_events?on_conflict=message_hash,event_type", metrics],
    ]) {
      if (!rows.length) continue;
      try {
        const result = await requestFetch(
          LIVE_PROJECT_URL + "/rest/v1/" + path,
          {
            method: "POST",
            headers: {
              apikey: serviceKey,
              Authorization: "Bearer " + serviceKey,
              "Content-Type": "application/json",
              Prefer: "resolution=ignore-duplicates,return=minimal",
            },
            body: JSON.stringify(rows),
            signal: AbortSignal.timeout(5000),
          },
        );
        if (!result.ok) return new Response(null, { status: 503 });
      } catch {
        return new Response(null, { status: 503 });
      }
    }
    return new Response(null, { status: 200 });
  };
}

if (globalThis.Deno) Deno.serve(createHandler((name) => Deno.env.get(name)));
