import {createHandler} from './route.mjs';
import {authorizeSession,createQuota,inferRoute,loadSettings} from './provider.mjs';
// Disabled until secure provider configuration, processing approval and an approved
// external usage-limit policy are present. Local quota is only defense in depth.
const settings=loadSettings(k=>Deno.env.get(k));
settings.enabled=settings.enabled&&Deno.env.get('DR_PAW_EXTERNAL_USAGE_LIMIT_APPROVED')==='true';
const quota=createQuota();
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuwait',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
Deno.serve(createHandler({
 settings,today,
 authorize:async token=>{
  const identity=await authorizeSession({url:settings.url,anonKey:settings.anonKey,token});
  return identity&&quota(identity.userId)?identity.role:null;
 },
 infer:args=>inferRoute({...args,settings})
}));
