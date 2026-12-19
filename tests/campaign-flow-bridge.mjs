// Offline adapter: same production routing helper, disposable local database only.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {saveExactCampaignBooking} from '../attribution/campaign-id-qa.mjs';
import {saveBooking} from '../attribution/booking-tracking.mjs';
if(process.env.PGHOST!=='127.0.0.1'||process.env.PGDATABASE!=='campaign_fixture')throw Error('Fixture database required');
const input=JSON.parse(readFileSync(0,'utf8'));
const query=(sql,vars={})=>execFileSync('psql',['-X','-qAt','-v','ON_ERROR_STOP=1',...Object.entries(vars).flatMap(([k,v])=>['-v',k+'='+v])],{input:sql,encoding:'utf8'}).trim();
const client={
 async rpc(name,args){
  const v={booking:JSON.stringify(args.p_booking),channel:args.p_channel,campaign:args.p_campaign};
  const exact=name==='test_create_campaign_id_booking';
  if(exact)Object.assign(v,{platform:args.p_platform,account:args.p_account_key,campaignid:args.p_campaign_id});
  else if(name!=='test_create_linked_booking')throw Error('unexpected RPC');
  const sql=exact?"SELECT public.test_create_campaign_id_booking(:'booking'::jsonb,:'channel',:'campaign',:'platform',:'account',:'campaignid');":"SELECT public.test_create_linked_booking(:'booking'::jsonb,:'channel',:'campaign');";
  return {data:Number(query('SET ROLE service_role;\n'+sql,v)),error:null};
 },
 from(name){
  if(name!=='test_cases')throw Error('unexpected table');
  return {insert(row){return {select(){return {single:async()=>{
   const id=Number(query("SET ROLE service_role;\nINSERT INTO public.test_cases(service_date,client_name,client_phone,source,workflow_status,total_amount,pawapp_amount,provider_amount,client_paid) VALUES (:'day'::date,:'name',:'phone','booking_form_test','new_request',0,0,0,false) RETURNING id;",{day:row.preferred_date,name:row.client_name,phone:row.client_phone}));
   return {data:{id},error:null};
  }}}}}};
 }
};
if(input.action==='report'){
 const r=query("SET ROLE authenticated;\nSELECT set_config('qa.actor',:'actor',false);\nSELECT public.test_campaign_id_outcomes_qa(:'from'::date,:'to'::date);",{actor:input.actor,from:input.from,to:input.to});
 console.log(r.split('\n').at(-1));
}else{
 const payload=input.payload;
 const r=await saveExactCampaignBooking(client,payload,payload.tracking,saveBooking);
 console.log(JSON.stringify({ok:true,case_id:r.id}));
}
