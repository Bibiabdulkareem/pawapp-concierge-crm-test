import {createHandler} from './route.mjs';
import {authorizeSession,createQuota,inferRoute,loadSettings} from './provider.mjs';
// User-provisioned Groq LIVE integration. Local quota is defense in depth, not a global cap.
const settings=loadSettings(k=>Deno.env.get(k));
// Only the dedicated Groq LIVE provider may run here. No paid fallback.
settings.enabled=settings.enabled&&settings.provider==='groq';
const quota=createQuota({perMinute:4,perDay:60});
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
Deno.serve(createHandler({
 settings,today,
 authorize:async token=>{
  const identity=await authorizeSession({url:settings.url,anonKey:settings.anonKey,token});
  return identity&&quota(identity.userId)?identity.role:null;
 },
 infer:args=>inferRoute({...args,settings})
}));
