import {createClient} from 'npm:@supabase/supabase-js@2.95.0';
const project='https://fccvnotgsmxirhztveai.supabase.co';
const origin='https://bibiabdulkareem.github.io';
Deno.serve(async req=>{
 const h={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'content-type, authorization, apikey','Vary':'Origin','Cache-Control':'no-store','Content-Type':'application/json'};
 const reply=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:h});
 if(Deno.env.get('SUPABASE_URL')!==project||req.headers.get('origin')!==origin)return reply({ok:false,error:'test_origin_required'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h});
 if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('application/json'))return reply({ok:false},405);
 try{
  if(Number(req.headers.get('content-length')||0)>18000)return reply({ok:false},413);
  const raw=await req.text();if(raw.length>18000)return reply({ok:false},413);
  let p;try{p=JSON.parse(raw)}catch{return reply({ok:false},400)}
  if(!p||typeof p!=='object'||Array.isArray(p)||p.test_consent!==true||!/^000000[0-9]{2}$/.test(String(p.phone))||p.civil_id!=='000000000000'||!/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(String(p.request_id)))return reply({ok:false,error:'synthetic_test_data_required'},400);
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');if(!key)return reply({ok:false},503);
  const db=createClient(project,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await db.rpc('paw_test_pet_form_submit',{p});
  if(error)return reply({ok:false,error:error.code==='23505'?'request_conflict':error.code==='54000'?'test_limit':'invalid_or_unavailable'},error.code==='23505'?409:error.code==='54000'?429:error.code==='22023'||error.code==='22P02'||error.code==='22008'?400:503);
  return reply(data);
 }catch{return reply({ok:false,error:'unavailable'},503)}
});
