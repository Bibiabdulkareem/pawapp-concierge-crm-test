const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const number=v=>v!==null&&v!==undefined&&/^\d+(?:\.\d+)?$/.test(String(v))&&Number.isFinite(Number(v))?Number(v):null;
const row=r=>({id:r?.campaign_id,name:r?.campaign_name,currency:r?.account_currency,spend:number(r?.spend),impressions:number(r?.impressions),clicks:number(r?.clicks),from:r?.date_start,to:r?.date_stop});
const valid=r=>r&&/^[A-Z]{3}$/.test(r.currency||'')&&day(r.from)&&day(r.to)&&r.from<=r.to&&r.spend!==null&&Number.isSafeInteger(r.impressions)&&Number.isSafeInteger(r.clicks);
const same=(a,b)=>a.currency===b.currency&&a.from===b.from&&a.to===b.to;
export async function finiteMetaReport(read,account,period){
 if(!['last_30d','last_90d'].includes(period))throw Error('Invalid period');
 const common={fields:'account_currency,spend,impressions,clicks,date_start,date_stop',date_preset:period};
 const c=new URLSearchParams({...common,level:'campaign',fields:'campaign_id,campaign_name,'+common.fields,limit:'100'});
 const a=new URLSearchParams({...common,level:'account'});
 const p=new URLSearchParams(a);p.set('breakdowns','publisher_platform');
 const results=await Promise.allSettled([c,a,p].map(q=>Promise.resolve().then(()=>read(account+'/insights?'+q))));
 if(results.every(r=>r.status==='rejected'))throw (results.find(r=>r.reason?.apiCode===190)||results[0]).reason;
 const get=i=>results[i].status==='fulfilled'?results[i].value:null;
 const cr=get(0),ar=get(1),pr=get(2);
 const cs=Array.isArray(cr?.data)?cr.data.map(row):null;
 const unique=!!cs&&cs.every(r=>typeof r.id==='string'&&/^\d+$/.test(r.id)&&valid(r))&&new Set(cs.map(r=>r.id)).size===cs.length;
 const total=Array.isArray(ar?.data)&&ar.data.length===1&&!ar.paging?.next?row(ar.data[0]):null;
 const summary=valid(total)?total:null;
 const more=!!cr?.paging?.next;
 const mismatch=summary&&cs?.some(r=>!same(r,summary));
 const campaignStatus=!unique||mismatch?'unavailable':more?'partial':cs.length?'verified':'empty';
 const ps=Array.isArray(pr?.data)&&!pr.paging?.next?pr.data.map(r=>({platform:r?.publisher_platform,...row(r)})):null;
 return {period,summary,placements:summary&&ps&&ps.every(r=>typeof r.platform==='string'&&valid(r)&&same(r,summary))?ps:null,campaigns:campaignStatus==='unavailable'?[]:cs,hasMore:!summary&&more,campaignsHasMore:more,campaignStatus};
}
