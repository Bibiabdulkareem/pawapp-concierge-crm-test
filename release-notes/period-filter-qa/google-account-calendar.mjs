// The Ads account calendar, not the browser/server calendar, defines a preset.
export function accountPresetDates(period,timeZone,now){
 if(!['last_30d','last_90d'].includes(period)||typeof timeZone!=='string'||!timeZone||!(now instanceof Date)||!Number.isFinite(now.getTime()))throw Error('Account calendar unavailable');
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const p=type=>Number(parts.find(x=>x.type===type)?.value);
 const midnight=Date.UTC(p('year'),p('month')-1,p('day'));
 const day=n=>new Date(midnight-n*86400000).toISOString().slice(0,10);
 return {from:day(period==='last_30d'?30:90),to:day(1)};
}
