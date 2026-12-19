import {accountPresetDates} from './google-account-calendar.mjs';
const scopes=Object.freeze({googleAds:['https://www.googleapis.com/auth/adwords'],youtube:['https://www.googleapis.com/auth/youtube.readonly','https://www.googleapis.com/auth/yt-analytics.readonly']});
export function scopeFor(platform){if(!Object.hasOwn(scopes,platform))throw Error('Invalid platform');return [...scopes[platform]];}
const base64url=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export async function authorizationUrl(cfg,platform,state,verifier){
 if(!/^[A-Za-z0-9_-]{43,128}$/.test(verifier)||!/^[a-f0-9]{64}$/.test(state))throw Error('Invalid OAuth state');
 const challenge=base64url(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
 const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
 url.search=new URLSearchParams({client_id:cfg.clientId,redirect_uri:cfg.redirectUri,response_type:'code',scope:scopeFor(platform).join(' '),access_type:'offline',prompt:'consent',state,code_challenge:challenge,code_challenge_method:'S256'});
 return url.href;
}
async function tokenRequest(cfg,platform,body,fetcher,priorRefresh){
 const required=scopeFor(platform);
 const response=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...body,client_id:cfg.clientId,client_secret:cfg.clientSecret}),redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('Google token HTTP '+response.status);
 const t=await response.json().catch(()=>null);
 if(!t||typeof t.access_token!=='string'||!t.access_token||!Number.isFinite(t.expires_in)||t.expires_in<=0||t.expires_in>86400||t.token_type&&t.token_type.toLowerCase()!=='bearer')throw Error('Invalid token response');
 const granted=typeof t.scope==='string'?t.scope.split(/\s+/):priorRefresh?required:[];
 if(!required.every(x=>granted.includes(x)))throw Error('Missing required scopes');
 const refreshToken=t.refresh_token||priorRefresh;
 if(typeof refreshToken!=='string'||!refreshToken)throw Error('Missing refresh token');
 return {accessToken:t.access_token,refreshToken,expiresIn:t.expires_in,scopes:granted};
}
export function exchangeCode(cfg,platform,code,verifier,fetcher=fetch){
 if(typeof code!=='string'||!code||code.length>4096||!/^[A-Za-z0-9_-]{43,128}$/.test(verifier))throw Error('Invalid authorization code');
 return tokenRequest(cfg,platform,{grant_type:'authorization_code',code,redirect_uri:cfg.redirectUri,code_verifier:verifier},fetcher);
}
export function refreshAccess(cfg,platform,refreshToken,fetcher=fetch){
 if(typeof refreshToken!=='string'||!refreshToken)throw Error('Missing refresh token');
 return tokenRequest(cfg,platform,{grant_type:'refresh_token',refresh_token:refreshToken},fetcher,refreshToken);
}

function validateDates(from,to){
 const good=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
 if(!good(from)||!good(to)||from>to||(Date.parse(to)-Date.parse(from))/86400000>366)throw Error('Invalid dates');
}
async function reportRequest(fetcher,url,accessToken,body,extraHeaders={}){
 if(typeof accessToken!=='string'||!accessToken)throw Error('Missing access token');
 const response=await fetcher(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+accessToken,...(body?{'Content-Type':'application/json'}:{}),...extraHeaders},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('Google report HTTP '+response.status);
 const data=await response.json().catch(()=>null);
 if(!data||typeof data!=='object'||data.error)throw Error('Invalid report response');
 return data;
}
function numeric(v){if(v===null||v===''||v===undefined||!Number.isFinite(Number(v))||Number(v)<0)throw Error('Invalid metric');return Number(v);}
export async function readGoogleAds({customerId,accessToken,loginCustomerId,from,to,period=null,includeCampaigns=false,fetcher=fetch,clock=()=>new Date()}){
 if(period!=='maximum')validateDates(from,to);
 else if(from!=null||to!=null)throw Error('Ambiguous lifetime dates');
 if(typeof customerId!=='string'||!/^\d{10}$/.test(customerId))throw Error('Invalid customer ID');
 if(loginCustomerId&&!/^\d{10}$/.test(loginCustomerId))throw Error('Invalid manager customer ID');
 const url='https://googleads.googleapis.com/v26/customers/'+customerId+'/googleAds:search';
 const extraHeaders=loginCustomerId?{'login-customer-id':loginCustomerId}:{};
 const search=(query,pageToken)=>reportRequest(fetcher,url,accessToken,{query,...(pageToken?{pageToken}:{})},extraHeaders);
 const finitePreset=period==='last_30d'||period==='last_90d';
 const identity=await search('SELECT customer.id, customer.currency_code, customer.test_account'+(finitePreset?', customer.time_zone':'')+' FROM customer');
 const c=identity.results?.[0]?.customer;
 if(identity.results?.length!==1||String(c?.id)!==customerId)throw Error('Customer identity mismatch');
 if(c.testAccount!==false&&c.testAccount!==undefined)throw Error('Production account required');
 if(!/^[A-Z]{3}$/.test(c.currencyCode||''))throw Error('Invalid currency');
 if(finitePreset){
   ({from,to}=accountPresetDates(period,c.timeZone,clock()));
   validateDates(from,to);
 }
 const where=period==='maximum'?'':" WHERE segments.date BETWEEN '"+from+"' AND '"+to+"'";
 const data=await search('SELECT metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM customer'+where);
 if(data.nextPageToken)throw Error('Unexpected paginated total');
 if(data.results!==undefined&&!Array.isArray(data.results))throw Error('Invalid report rows');
 const rows=data.results||[];
 if(rows.length>1)throw Error('Unexpected total rows');
 const m=rows[0]?.metrics;
 if(rows.length&&!m)throw Error('Missing metrics');
 const result={currency:c.currencyCode,spend:m?numeric(m.costMicros??0)/1000000:0,impressions:m?numeric(m.impressions??0):0,clicks:m?numeric(m.clicks??0):0,providerConversions:m?numeric(m.conversions??0):0,from,to,empty:!rows.length,...(period?{period}:{}),...(finitePreset?{accountTimezone:c.timeZone}:{})};
 if(includeCampaigns){
  result.campaignStatus='unavailable';
  try{
   const d=await search('SELECT campaign.id, campaign.name, campaign.advertising_channel_type, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM campaign'+where+' ORDER BY campaign.id');
   if(d.results!==undefined&&!Array.isArray(d.results))throw Error('Invalid campaigns');
   const rows=d.results||[],seen=new Set(),campaigns=[];
   if(rows.length>10000)throw Error('Unexpected page size');
   for(const row of rows){
    const id=String(row.campaign?.id??''),v=row.metrics;
    if(!/^\d{1,32}$/.test(id)||seen.has(id)||!v)throw Error('Invalid campaign row');
    seen.add(id);
    const spend=numeric(v.costMicros??0)/1000000,impressions=numeric(v.impressions??0),clicks=numeric(v.clicks??0);
    if(!Number.isSafeInteger(impressions)||!Number.isSafeInteger(clicks))throw Error('Invalid counts');
    if(campaigns.length<200)campaigns.push({id,name:typeof row.campaign.name==='string'?row.campaign.name.slice(0,200):id,channelType:typeof row.campaign.advertisingChannelType==='string'?row.campaign.advertisingChannelType:null,currency:c.currencyCode,spend,impressions,clicks,providerConversions:numeric(v.conversions??0),from,to});
   }
   result.campaigns=campaigns;result.campaignsHasMore=!!d.nextPageToken||rows.length>200;result.campaignStatus=result.campaignsHasMore?'partial':'verified';
  }catch{/* Keep verified account totals if campaign details fail. */}
 }
 return result;
}
export async function readYouTube({channelId,accessToken,from,to,fetcher=fetch}){
 validateDates(from,to);
 if(typeof channelId!=='string'||!/^UC[A-Za-z0-9_-]{22}$/.test(channelId))throw Error('Invalid channel ID');
 const identity=await reportRequest(fetcher,'https://www.googleapis.com/youtube/v3/channels?part=id&mine=true&maxResults=50',accessToken);
 if(identity.items?.length!==1||identity.items[0]?.id!==channelId||identity.nextPageToken)throw Error('Channel identity mismatch');
 const metrics=['views','estimatedMinutesWatched','subscribersGained','subscribersLost'];
 const params=new URLSearchParams({ids:'channel=='+channelId,startDate:from,endDate:to,metrics:metrics.join(',')});
 const data=await reportRequest(fetcher,'https://youtubeanalytics.googleapis.com/v2/reports?'+params,accessToken);
 const headers=data.columnHeaders?.map(x=>x.name);
 if(!Array.isArray(headers)||!metrics.every(x=>headers.includes(x))||new Set(headers).size!==headers.length)throw Error('Invalid metric headers');
 const rows=data.rows??[];
 if(!Array.isArray(rows)||rows.length>1||rows.some(row=>!Array.isArray(row)||row.length!==headers.length))throw Error('Unexpected report rows');
 const get=key=>rows.length?numeric(rows[0][headers.indexOf(key)]):0;
 return {views:get('views'),watchMinutes:get('estimatedMinutesWatched'),subscribersGained:get('subscribersGained'),subscribersLost:get('subscribersLost'),subscribersNet:get('subscribersGained')-get('subscribersLost'),from,to,empty:!rows.length};
}
