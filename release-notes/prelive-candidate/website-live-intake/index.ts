import jpeg from 'npm:jpeg-js@0.4.4'
import {createClient} from 'npm:@supabase/supabase-js@2.121.0'
// Candidate only; do not deploy or enable until release approval and recovery are verified.
const project='https://faireklbtnbcvvgiyyxd.supabase.co'
const allowed=['https://pawapp.net','https://www.pawapp.net']
const preview=Deno.env.get('WEBSITE_LIVE_PUBLIC_ORIGIN')
if(preview){
 const u=new URL(preview)
 if(u.origin!==preview||u.protocol!=='https:'||u.username||u.password||/qa|test|localhost/i.test(u.hostname)||u.hostname.endsWith('.supabase.co'))throw Error('Invalid production origin')
 allowed.push(u.origin)
}
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||''
 if(Deno.env.get('WEBSITE_LIVE_INTAKE_ENABLED')!=='true'||!allowed.includes(origin)||Deno.env.get('SUPABASE_URL')!==project)return new Response(null,{status:403})
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type','Cache-Control':'no-store','Vary':'Origin'}
 const reply=(status:number,data:unknown)=>Response.json(data,{status,headers})
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers})
 if(req.method!=='POST'||!req.headers.get('content-type')?.startsWith('multipart/form-data'))return reply(415,{saved:false})
 const size=Number(req.headers.get('content-length'))
 if(!size||size>10616832)return reply(413,{saved:false})
 let stage='form'
 try{
  const form=await req.formData()
  const raw=form.get('request'),file=form.get('attachment')
  if(typeof raw!=='string'||raw.length>12000||[...form.keys()].length!==(file===null?1:2))throw Error()
  const payload=JSON.parse(raw)
  if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(payload.key))throw Error()
  let bytes:Uint8Array|null=null,photo:string|null=null
  if(file!==null){
   if(!(file instanceof File)||file.type!=='image/jpeg'||file.size<32||file.size>10485760)throw Error()
   const buf=await file.arrayBuffer()
   photo=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buf)),v=>v.toString(16).padStart(2,'0')).join('')
   bytes=new Uint8Array(buf)
  }
  const db=createClient(project,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}})
  const invoke=async(finalize:boolean)=>{
   const {data,error}=await db.rpc('paw_live_website_v2',{payload,photo,finalize})
   if(error){console.error(stage,error.code);throw Error()}
   return data
  }
  stage='reserve'
  const check=await invoke(false)
  if(check?.saved)return reply(200,check)
  if(!check?.reserved)throw Error()
  if(bytes){
   stage='image'
   const image=jpeg.decode(bytes,{useTArray:true,maxResolutionInMP:3,maxMemoryUsageInMB:64,tolerantDecoding:false})
   const clean=jpeg.encode(image,87).data
   const path='website-live/'+payload.key+'/'+photo+'.jpg'
   stage='storage'
   const {error}=await db.storage.from('test-case-attachments').upload(path,new Uint8Array(clean),{contentType:'image/jpeg',upsert:false})
   if(error&&String(error.statusCode)!=='409'&&!/already exists/i.test(error.message))throw Error()
  }
  stage='save'
  return reply(200,await invoke(true))
 }catch{return reply(stage==='storage'||stage==='save'?503:422,{saved:false,stage})}
})
