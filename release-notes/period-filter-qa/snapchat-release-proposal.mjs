import {periodQuery,sumCampaignMetric,calendarCoverage,finiteTotals} from './period-coverage.mjs';
const project = 'https://faireklbtnbcvvgiyyxd.supabase.co';
const accountId = 'd7442769-a523-474e-a910-d5bf26008fdb';
const accountUrl = 'https://adsapi.snapchat.com/v1/adaccounts/' + accountId;
const tokenUrl = 'https://accounts.snapchat.com/login/oauth2/access_token';
const redirectUri = project + '/functions/v1/concierge-snap-callback-live';
const succeeded = value => typeof value === 'string' && value.toLowerCase() === 'success';
const numeric = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
let refreshing;

async function requestJson(url, options) {
  const reply = await fetch(url, { ...options, signal: AbortSignal.timeout(12000), redirect: 'error' });
  if (!reply.ok) {
    const error = new Error('Request failed');
    error.httpStatus = reply.status;
    throw error;
  }
  if (reply.status === 204) return null;
  return await reply.json();
}
function serverHeaders() {
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (Deno.env.get('SUPABASE_URL') !== project || !key) throw new Error('LIVE configuration missing');
  return { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
}
async function rpc(name, body) {
  return requestJson(project + '/rest/v1/rpc/' + name, {
    method: 'POST', headers: serverHeaders(), body: JSON.stringify(body),
  });
}
async function readCredentials() {
  const credentials = await rpc('test_read_snap_credentials', {});
  if (credentials === null) return null;
  if (typeof credentials?.access_token !== 'string' || !credentials.access_token ||
      typeof credentials?.refresh_token !== 'string' || !credentials.refresh_token ||
      !Number.isFinite(Date.parse(credentials.expires_at))) throw new Error('Invalid saved credentials');
  return credentials;
}
function refreshError(status){const e=new Error(status);e.refreshStatus=status;return e;}
function validCredentials(c){
 return typeof c?.access_token==='string'&&!!c.access_token&&typeof c?.refresh_token==='string'&&!!c.refresh_token&&Number.isFinite(Date.parse(c.expires_at));
}
async function refreshCredentials(previous){
 if(refreshing)return refreshing;
 refreshing=(async()=>{
 const clientId=Deno.env.get('PAWAPP_LIVE_SNAP_CLIENT_ID'),clientSecret=Deno.env.get('PAWAPP_LIVE_SNAP_CLIENT_SECRET');
 if(!clientId||!clientSecret)throw refreshError('refresh_disabled');
 const leaseId=crypto.randomUUID();
 const claim=await rpc('pawapp_snap_refresh_acquire',{p_lease_id:leaseId,p_expected_expiry:previous.expires_at});
 if(claim?.status==='busy')throw refreshError('refreshing');
 if(claim?.status==='missing')throw refreshError('authorization_required');
 if(claim?.status==='fresh'&&validCredentials(claim.credentials))return claim.credentials;
 if(claim?.status!=='acquired'||!validCredentials(claim.credentials))throw refreshError('refresh_failed');
 const latest=claim.credentials;let finished=false;
 try{
 const reply=await fetch(tokenUrl,{method:'POST',body:new URLSearchParams({grant_type:'refresh_token',client_id:clientId,client_secret:clientSecret,refresh_token:latest.refresh_token,redirect_uri:redirectUri}),signal:AbortSignal.timeout(12000),redirect:'error'});
 const token=await reply.json().catch(()=>null);
 if(!reply.ok)throw refreshError(token?.error==='invalid_grant'?'refresh_rejected':'refresh_failed');
 if(typeof token?.access_token!=='string'||!token.access_token||!Number.isFinite(token.expires_in)||token.expires_in<=0)throw refreshError('refresh_failed');
 const credentials={access_token:token.access_token,refresh_token:typeof token.refresh_token==='string'&&token.refresh_token?token.refresh_token:latest.refresh_token,expires_at:new Date(Date.now()+token.expires_in*1000).toISOString()};
 const saved=await rpc('pawapp_snap_refresh_finish',{p_lease_id:leaseId,p_credentials:JSON.stringify(credentials)});
 finished=true;
 if(saved==='stored')return credentials;
 const updated=await readCredentials();
 if(validCredentials(updated)&&updated.access_token!==latest.access_token&&Date.parse(updated.expires_at)>Date.now()+60000)return updated;
 throw refreshError('refresh_failed');
 }catch(error){
 const updated=await readCredentials().catch(()=>null);
 if(validCredentials(updated)&&updated.access_token!==latest.access_token&&Date.parse(updated.expires_at)>Date.now()+60000)return updated;
 throw error;
 }finally{if(!finished)await rpc('pawapp_snap_refresh_finish',{p_lease_id:leaseId,p_credentials:null}).catch(()=>{});}
 })();
 try{return await refreshing;}finally{refreshing=undefined;}
}

async function getReport(credentials, period) {
  const read = async url => {
    const result = await requestJson(url, { headers: { Authorization: 'Bearer ' + credentials.access_token } });
    if (!succeeded(result?.request_status)) throw new Error('Snap API request unsuccessful');
    return result;
  };
  const accountData = await read(accountUrl);
  const account = accountData.adaccounts?.find(row => succeeded(row.sub_request_status) && row.adaccount?.id === accountId)?.adaccount;
  if (!account || typeof account.currency !== 'string' || !/^[A-Z]{3}$/.test(account.currency)) throw new Error('Account currency unavailable');
  if (period !== 'maximum' && typeof account.timezone !== 'string') throw new Error('Account timezone unavailable');
  const query = periodQuery(period, account.timezone);
  const summaryQuery=new URLSearchParams(query);
  summaryQuery.delete('breakdown');summaryQuery.delete('limit');
  const [campaignData, statsData, summaryData] = await Promise.all([
    read(accountUrl + '/campaigns?limit=200'),
    read(accountUrl + '/stats?' + query),
    period==='maximum'?Promise.resolve(null):read(accountUrl+'/stats?'+summaryQuery).catch(()=>null),
  ]);
  if (!Array.isArray(campaignData.campaigns) || !Array.isArray(statsData.total_stats)) throw new Error('Invalid report shape');
  const names = new Map(campaignData.campaigns.filter(row => succeeded(row.sub_request_status) && typeof row.campaign?.id === 'string').map(row => [row.campaign.id, row.campaign.name]));
  const total = statsData.total_stats.find(row => succeeded(row.sub_request_status) && row.total_stat?.id === accountId)?.total_stat;
  if (!total) throw new Error('Account stats unavailable');
  const stats = total.breakdown_stats?.campaign;
  if (!Array.isArray(stats)) throw new Error('Campaign breakdown unavailable');
  const campaigns = stats.map(row => {
    if (typeof row.id !== 'string' || !row.stats || (row.sub_request_status && !succeeded(row.sub_request_status))) throw new Error('Invalid campaign statistics');
    const spend = numeric(row.stats.spend);
    return {
      id: row.id, name: names.get(row.id) || row.id,
      currency: account.currency, spend: spend === null ? null : spend / 1000000,
      impressions: count(row.stats.impressions), swipes: count(row.stats.swipes),
      videoViews: count(row.stats.video_views),
    };
  });
  const hasMore = Boolean(statsData.paging?.next_link || total.paging?.next_link);
  if(period==='maximum'){
  const sum = field => !hasMore && campaigns.every(row => row[field] !== null) ? campaigns.reduce((sum, row) => sum + row[field], 0) : null;
  return {
    status: 'connected', period, currency: account.currency, campaigns, hasMore,
    spend: sum('spend'), impressions: sum('impressions'), swipes: sum('swipes'), videoViews: sum('videoViews'),
    from: total.start_time || query.get('start_time'), to: total.end_time || query.get('end_time'),
    updatedAt: new Date().toISOString(),
  };
  }
  const summaryRows=Array.isArray(summaryData?.total_stats)&&!summaryData?.paging?.next_link
    ?summaryData.total_stats.filter(row=>succeeded(row.sub_request_status)&&row.total_stat?.id===accountId):[];
  const summary=summaryRows.length===1?summaryRows[0].total_stat:null;
  const result=finiteTotals(query,account.timezone,summary,campaigns,hasMore,total);
  const independent=result.accountSummaryVerified&&result.metrics.spend!==null&&result.metrics.impressions!==null;
  const campaignCoverage=calendarCoverage(period,account.timezone,query,total);
  const visibleCampaigns=campaignCoverage.from?campaigns:[];
  const partial=hasMore||!campaignCoverage.from||(!visibleCampaigns.length&&Object.values(result.metrics).some(v=>typeof v==='number'&&v>0));
  return {status:'connected',period,currency:account.currency,campaigns:visibleCampaigns,
    hasMore:hasMore&&!independent,campaignsHasMore:hasMore,
    campaignStatus:partial?'partial':visibleCampaigns.length?'available':'empty',
    ...result.metrics,...result.coverage,coverageVerified:!!result.coverage.from,
    accountSummaryVerified:result.accountSummaryVerified,updatedAt:new Date().toISOString()};
}

export async function snapchatMetrics(period) {
  let phase = 'credentials';
  try {
    let credentials = await readCredentials();
    if (!credentials) return { status: 'authorization_required' };
    if (Date.parse(credentials.expires_at) <= Date.now() + 60000) {
      if(Deno.env.get('PAWAPP_LIVE_SNAP_REFRESH_ENABLED')!=='true')return {status:'refresh_disabled'};
      phase = 'refresh';
      credentials = await refreshCredentials(credentials);
    }
    phase = 'report';
    let report;
    try {
      report = await getReport(credentials, period);
    } catch (error) {
      if (error.httpStatus !== 401) throw error;
      if(Deno.env.get('PAWAPP_LIVE_SNAP_REFRESH_ENABLED')!=='true')return {status:'refresh_disabled'};
      phase = 'refresh';
      credentials = await refreshCredentials(credentials);
      phase = 'report';
      report = await getReport(credentials, period);
    }
    console.info('Snapchat LIVE metrics: success', JSON.stringify({ campaigns: report.campaigns.length, period, hasMore: report.hasMore }));
    return report;
  } catch (error) {
    console.warn('Snapchat LIVE metrics: unavailable', JSON.stringify({ phase, httpStatus: Number.isInteger(error?.httpStatus) ? error.httpStatus : null }));
    return { status: error?.refreshStatus || 'unavailable', phase };
  }
}
