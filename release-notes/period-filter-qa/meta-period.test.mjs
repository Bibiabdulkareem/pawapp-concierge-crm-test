import assert from 'node:assert/strict';
import {finiteMetaReport} from './meta-finite-report.mjs';
const b={account_currency:'USD',spend:'12.50',impressions:'100',clicks:'5',date_start:'2026-11-19',date_stop:'2026-12-18'};
let mode='failure',calls=[];
const read=async path=>{
 const q=new URL('https://fixture.invalid/'+path).searchParams;calls.push(q);
 const d={...b,...(q.get('date_preset')==='last_90d'?{date_start:'2026-09-20'}:{})};
 if(q.get('level')==='campaign'){
  if(mode==='failure')throw Error('fixture campaign error');
  if(mode==='zero'||mode==='empty')return {data:[]};
  const r={...d,campaign_id:'1',campaign_name:'Fixture'};
  return {data:mode==='duplicate'?[r,r]:mode==='mismatch'?[{...r,date_stop:'2026-12-17'}]:[r],...(mode==='partial'?{paging:{next:'fixture'}}:{})};
 }
 if(q.has('breakdowns'))return {data:[{...d,publisher_platform:'instagram'}]};
 if(['missing','empty','duplicate'].includes(mode))throw Error('fixture account error');
 return {data:[mode==='zero'?{...d,spend:'0',impressions:'0',clicks:'0'}:mode==='bad'?{...d,date_stop:null}:d]};
};
const run=p=>finiteMetaReport(read,'act_123456789',p);
let r=await run('last_30d');assert.equal(r.summary.spend,12.5);assert.equal(r.campaignStatus,'unavailable');assert.equal(calls.length,3);
mode='partial';r=await run('last_90d');assert.equal(r.summary.from,'2026-09-20');assert.equal(r.hasMore,false);assert.equal(r.campaignsHasMore,true);
for(mode of ['missing','empty','duplicate','bad']){r=await run('last_30d');assert.equal(r.summary,null);}
mode='zero';r=await run('last_30d');assert.equal(r.summary.spend,0);
mode='mismatch';r=await run('last_30d');assert.equal(r.campaignStatus,'unavailable');assert.equal(r.summary.spend,12.5);
await assert.rejects(run('maximum'));
console.log('PASS independent Meta totals, partial campaigns, unknown vs zero and date mismatch; synthetic reads only');
