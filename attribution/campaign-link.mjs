const channels = new Set(['instagram','facebook','snapchat','tiktok','youtube','google','whatsapp','website','app']);
const campaigns = new Set(['concierge','pet_id','other']);
function canonical(value) {
  if (typeof value !== 'string' || value.length > 40 || !/^[a-zA-Z0-9_-]+$/.test(value)) return '';
  return value.toLowerCase().replace(/-/g,'_');
}
export function parseCampaignTracking(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const channel = canonical(value.utm_source), campaign = canonical(value.utm_campaign);
  if (!channels.has(channel) || !campaigns.has(campaign)) return null;
  return { channel, campaign_type: campaign, evidence: 'tracked_link' };
}
export function campaignFromSearch(search) {
  if (typeof search !== 'string' || search.length > 8192) return null;
  const p = new URLSearchParams(search);
  if (p.getAll('utm_source').length !== 1 || p.getAll('utm_campaign').length !== 1) return null;
  const raw = { utm_source:p.get('utm_source'), utm_campaign:p.get('utm_campaign') };
  const result = parseCampaignTracking(raw);
  return result ? {utm_source:result.channel,utm_campaign:result.campaign_type} : null;
}
