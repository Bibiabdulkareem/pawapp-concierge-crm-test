function zonedParts(timezone, value){
 const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 const p=Object.fromEntries(fmt.formatToParts(value).map(x=>[x.type,x.value]));
 return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);
}
function localMidnight(day,timezone){
 const target=day.getTime();let actual=target;
 for(let i=0;i<4;i++){
  const delta=target-zonedParts(timezone,new Date(actual));
  if(delta===0)return new Date(actual).toISOString();
  actual+=delta;
 }
 throw Error('Account midnight unavailable');
}
export function periodQuery(period,timezone,now=new Date()){
 const query=new URLSearchParams({granularity:'TOTAL',breakdown:'campaign',fields:'spend,impressions,swipes,video_views',limit:'200',test:'false',omit_empty:'false'});
 if(period!=='maximum'){
  if(!['last_30d','last_90d'].includes(period)||typeof timezone!=='string'||!timezone)throw Error('Account calendar unavailable');
  const local=new Date(zonedParts(timezone,now));
  const end=new Date(Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()));
  const start=new Date(end.getTime()-(period==='last_30d'?30:90)*86400000);
  query.set('start_time',localMidnight(start,timezone));
  query.set('end_time',localMidnight(end,timezone));
 }
 return query;
}
export function sumCampaignMetric(campaigns,hasMore,field,accountSpend=null){
 if(hasMore)return null;
 if(!campaigns.length)return field==='spend'&&typeof accountSpend==='number'&&Number.isFinite(accountSpend)&&accountSpend>=0?accountSpend:null;
 return campaigns.every(r=>typeof r[field]==='number'&&Number.isFinite(r[field])&&r[field]>=0)?campaigns.reduce((s,r)=>s+r[field],0):null;
}
export function calendarCoverage(period,timezone,query,total){
 if(period==='maximum')return {from:total?.start_time||null,to:total?.end_time||null};
 const start=query.get('start_time'),end=query.get('end_time');
 if(!start||!end||!total)return {from:null,to:null};
 for(const [actual,expected] of [[total.start_time,start],[total.end_time,end]]){
  if(typeof actual!=='string'||!/(?:Z|[+-]\d\d:\d\d)$/.test(actual)||Date.parse(actual)!==Date.parse(expected))return {from:null,to:null};
 }
 const from=new Date(zonedParts(timezone,new Date(start))).toISOString().slice(0,10);
 const to=new Date(zonedParts(timezone,new Date(end))-86400000).toISOString().slice(0,10);
 return {from,to};
}
export function finiteTotals(query,timezone,account,campaigns,hasMore,breakdown){
 const a=calendarCoverage('finite',timezone,query,account);
 const b=calendarCoverage('finite',timezone,query,breakdown);
 const validAccount=!!a.from&&!!account?.stats&&!account.paging?.next_link;
 const validBreakdown=!!b.from&&!hasMore&&campaigns.length>0;
 const fields={spend:'spend',impressions:'impressions',swipes:'swipes',videoViews:'video_views'};
 const metrics={};
 for(const [key,source] of Object.entries(fields)){
  const v=validAccount?account.stats[source]:null;
  const verified=typeof v==='number'&&Number.isFinite(v)&&v>=0&&(key==='spend'||Number.isSafeInteger(v));
  metrics[key]=verified?(key==='spend'?v/1000000:v):validBreakdown?sumCampaignMetric(campaigns,false,key):null;
 }
 return {metrics,coverage:validAccount?a:validBreakdown?b:{from:null,to:null},accountSummaryVerified:validAccount};
}
