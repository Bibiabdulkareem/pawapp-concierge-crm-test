import assert from 'node:assert/strict';
import {createHandler} from '../release-notes/edge-functions/concierge-google-callback-live/index.mjs';
const queries=[];
const env=k=>({SUPABASE_URL:'https://faireklbtnbcvvgiyyxd.supabase.co',PAWAPP_LIVE_GOOGLE_ENABLED:'true',PAWAPP_LIVE_GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',PAWAPP_LIVE_GOOGLE_CLIENT_SECRET:'fixture-secret',PAWAPP_LIVE_GOOGLE_ADS_ENABLED:'true',PAWAPP_LIVE_GOOGLE_ADS_CUSTOMER_ID:'1234567890'}[k]);
const store={admin:async auth=>auth==='Bearer fixture-admin'?'admin-id':null,getConnection:async()=>({refreshToken:'fixture-refresh'})};
let campaignFailure=false;
const fetcher=async(url,o)=>{
 if(url==='https://oauth2.googleapis.com/token')return Response.json({access_token:'fixture-access',expires_in:3600,scope:'https://www.googleapis.com/auth/adwords'});
 if(!url.includes('/googleAds:search'))throw Error('Unexpected fetch');
 const {query}=JSON.parse(o.body);queries.push(query);
 if(query.includes('customer.currency_code'))return Response.json({results:[{customer:{id:'1234567890',currencyCode:'KWD',testAccount:false}}]});
 if(query.includes('FROM campaign')){
  if(campaignFailure)return Response.json({error:'fixture failure'},{status:503});
  return Response.json({results:[{campaign:{id:'101',name:'Fixture campaign',advertisingChannelType:'SEARCH'},metrics:{costMicros:'4125000',impressions:'1000',clicks:'10',conversions:2.5}}],nextPageToken:'fixture-next'});
 }
 return Response.json({results:[{metrics:{costMicros:'4125000',impressions:'1000',clicks:'10',conversions:2.5}}]});
};
const handler=createHandler(env,{store,fetcher});
const post=(body,auth='Bearer fixture-admin')=>handler(new Request('https://fixture.invalid/',{method:'POST',headers:{Authorization:auth,'Content-Type':'application/json'},body:JSON.stringify({platform:'googleAds',action:'report',...body})}));
assert.equal((await post({period:'maximum'},'Bearer employee')).status,403);
assert.equal((await post({period:'bogus'})).status,400);
assert.equal((await post({period:'maximum',from:'2026-12-01'})).status,400);
assert.equal(queries.length,0);
let result=await (await post({period:'maximum',includeCampaigns:true})).json();
assert.equal(result.status,'connected');assert.equal(result.period,'maximum');assert.equal(result.spend,4.125);assert.equal(result.campaigns[0].name,'Fixture campaign');assert.equal(result.campaignStatus,'partial');assert.equal(result.campaigns[0].providerConversions,2.5);
assert.ok(!queries.some(q=>q.includes('segments.date')));
queries.length=0;
result=await (await post({period:'last_30d',from:'2026-11-17',to:'2026-12-16',includeCampaigns:true})).json();
assert.equal(result.period,'last_30d');assert.equal(result.campaigns[0].currency,'KWD');
assert.ok(queries.some(q=>q.includes('FROM campaign WHERE segments.date BETWEEN')));
campaignFailure=true;
result=await (await post({period:'maximum',includeCampaigns:true})).json();
assert.equal(result.status,'connected');assert.equal(result.spend,4.125);assert.equal(result.campaignStatus,'unavailable');assert.ok(!('campaigns' in result));
console.log('PASS Google campaign handler: periods, currency, partial list, isolated failure, authorization');
