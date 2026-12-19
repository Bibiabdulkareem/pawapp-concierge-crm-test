// QA-only: exact campaign link tags. A URL tag is NOT verified paid attribution.
import {parseCampaignTracking} from './campaign-link.mjs';
const TEST_BOOKING='https://bibiabdulkareem.github.io/pawapp-concierge-crm-test/booking/';
const sourcePlatform=Object.freeze({instagram:'metaAds',facebook:'metaAds',snapchat:'snapchat',tiktok:'tiktok',google:'googleAds',youtube:'googleAds'});
const identifier=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x)?x:null;
export function parseExactCampaign(value){
  const basic=parseCampaignTracking(value);
  if(!basic||!Object.hasOwn(sourcePlatform,basic.channel))return null;
  const platform=sourcePlatform[basic.channel],id=identifier(value.utm_id),account=identifier(value.paw_account);
  if(!id||!account||value.paw_platform!==platform||value.utm_medium!=='paid')return null;
  return {channel:basic.channel,campaign_type:basic.campaign_type,platform,account_key:account,campaign_id:id,evidence:'tracked_link',paid_ad_verified:false};
}
export function exactCampaignFromSearch(search){
  if(typeof search!=='string'||search.length>8192)return null;
  const q=new URLSearchParams(search),keys=['utm_source','utm_campaign','utm_id','utm_medium','paw_platform','paw_account'];
  if(keys.some(k=>q.getAll(k).length!==1))return null;
  return parseExactCampaign(Object.fromEntries(keys.map(k=>[k,q.get(k)])));
}
// Safe payload for the existing booking form: preserve legacy tracking when exact tags are absent.
export function exactTrackingPayload(search){
  const v=exactCampaignFromSearch(search);
  if(!v)return null;
  return {utm_source:v.channel,utm_campaign:v.campaign_type,utm_id:v.campaign_id,utm_medium:'paid',paw_platform:v.platform,paw_account:v.account_key};
}
export function buildTestCampaignLink({source,campaignType,platform,accountKey,campaignId}={}){
  const q={utm_source:source,utm_campaign:campaignType,utm_id:campaignId,utm_medium:'paid',paw_platform:platform,paw_account:accountKey};
  if(!parseExactCampaign(q))throw Error('Invalid campaign identifiers');
  const u=new URL(TEST_BOOKING);
  for(const [k,v] of Object.entries(q))u.searchParams.set(k,v);
  return u.href;
}
// Only use after the separate server transaction has been installed and tested.
// Invalid/missing exact tags retain the existing intake path. Never retry a failed
// tracked booking via a second insert: the first request may have committed.
export async function saveExactCampaignBooking(client,row,raw,legacySave){
  const tracking=parseExactCampaign(raw);
  if(!tracking)return legacySave(client,row,raw);
  const {data,error}=await client.rpc('test_create_campaign_id_booking',{
    p_booking:row,p_channel:tracking.channel,p_campaign:tracking.campaign_type,
    p_platform:tracking.platform,p_account_key:tracking.account_key,p_campaign_id:tracking.campaign_id
  });
  if(error||!Number.isSafeInteger(data)||data<1)throw Error('exact_campaign_booking_failed');
  return {id:data,tracking:'tracked_link',paidAdVerified:false};
}
