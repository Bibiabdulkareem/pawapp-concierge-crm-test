import assert from 'node:assert/strict';
import {buildTestCampaignLink,exactCampaignFromSearch,parseExactCampaign,saveExactCampaignBooking} from '../attribution/campaign-id-qa.mjs';
import {campaignFromSearch} from '../attribution/campaign-link.mjs';
const cases=[['instagram','metaAds'],['facebook','metaAds'],['snapchat','snapchat'],['tiktok','tiktok'],['google','googleAds'],['youtube','googleAds']];
for(const [source,platform] of cases){
 const url=new URL(buildTestCampaignLink({source,platform,campaignType:'concierge',accountKey:'fixture-account',campaignId:'12345678901234567890'}));
 assert.equal(url.pathname,'/pawapp-concierge-crm-test/booking/');assert(!url.pathname.includes('/live/'));
 const v=exactCampaignFromSearch(url.search);
 assert.equal(v.platform,platform);assert.equal(v.campaign_id,'12345678901234567890');assert.equal(v.paid_ad_verified,false);assert.equal(v.evidence,'tracked_link');
 assert.equal(exactCampaignFromSearch(url.search+'&utm_id=another'),null);
 assert.deepEqual(campaignFromSearch(url.search),{utm_source:source,utm_campaign:'concierge'});
}
const tags={utm_source:'instagram',utm_campaign:'concierge',utm_id:'a123',utm_medium:'paid',paw_platform:'metaAds',paw_account:'fixture-account'};
for(const bad of [{...tags,utm_id:'a@b.com'},{...tags,paw_platform:'googleAds'},{...tags,paw_account:''},{...tags,utm_medium:'organic'},{...tags,utm_id:'x'.repeat(101)}])assert.equal(parseExactCampaign(bad),null);
let calls=[],legacy=0;
const row={fixture:true};
const client={rpc:async(name,body)=>{calls.push([name,body]);return {data:123,error:null}}};
const fallback=async()=>{legacy++;return {id:9}};
assert.deepEqual(await saveExactCampaignBooking(client,row,tags,fallback),{id:123,tracking:'tracked_link',paidAdVerified:false});
assert.deepEqual(calls[0],['test_create_campaign_id_booking',{p_booking:row,p_channel:'instagram',p_campaign:'concierge',p_platform:'metaAds',p_account_key:'fixture-account',p_campaign_id:'a123'}]);
assert.equal(legacy,0);
assert.equal((await saveExactCampaignBooking(client,row,{},fallback)).id,9);
await assert.rejects(saveExactCampaignBooking({rpc:async()=>({error:{code:'network'}})},row,tags,fallback),/exact_campaign_booking_failed/);
assert.equal(legacy,1);
console.log('PASS six sources, exact campaign/account IDs, backwards-compatible tags, TEST-only links, no duplicate fallback, no verified paid claims');
