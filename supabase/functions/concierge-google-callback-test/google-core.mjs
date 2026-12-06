const scopes=Object.freeze({googleAds:['https://www.googleapis.com/auth/adwords'],youtube:['https://www.googleapis.com/auth/youtube.readonly','https://www.googleapis.com/auth/yt-analytics.readonly']});
export function scopeFor(platform){if(!Object.hasOwn(scopes,platform))throw Error('Invalid platform');return [...scopes[platform]];}
const base64url=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export async function authorizationUrl(cfg,platform,state,verifier){
 if(!/^[A-Za-z0-9_-]{43,128}$/.test(verifier)||!/^[a-f0-9]{64}$/.test(state))throw Error('Invalid OAuth state');
 const challenge=base64url(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
 const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
 url.search=new URLSearchParams({client_id:cfg.clientId,redirect_uri:cfg.redirectUri,response_type:'code',scope:scopeFor(platform).join(' '),access_type:'offline',prompt:'consent',state,code_challenge:challenge,code_challenge_method:'S256'});
 return url.href;
}
async function tokenRequest(cfg,platform,body,fetcher,priorRefresh){
 const required=scopeFor(platform);
 const response=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...body,client_id:cfg.clientId,client_secret:cfg.clientSecret}),redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('Google token HTTP '+response.status);
 const t=await response.json().catch(()=>null);
 if(!t||typeof t.access_token!=='string'||!t.access_token||!Number.isFinite(t.expires_in)||t.expires_in<=0||t.expires_in>86400||t.token_type&&t.token_type.toLowerCase()!=='bearer')throw Error('Invalid token response');
 const granted=typeof t.scope==='string'?t.scope.split(/\s+/):priorRefresh?required:[];
 if(!required.every(x=>granted.includes(x)))throw Error('Missing required scopes');
 const refreshToken=t.refresh_token||priorRefresh;
 if(typeof refreshToken!=='string'||!refreshToken)throw Error('Missing refresh token');
 return {accessToken:t.access_token,refreshToken,expiresIn:t.expires_in,scopes:granted};
}
export function exchangeCode(cfg,platform,code,verifier,fetcher=fetch){
 if(typeof code!=='string'||!code||code.length>4096||!/^[A-Za-z0-9_-]{43,128}$/.test(verifier))throw Error('Invalid authorization code');
 return tokenRequest(cfg,platform,{grant_type:'authorization_code',code,redirect_uri:cfg.redirectUri,code_verifier:verifier},fetcher);
}
export function refreshAccess(cfg,platform,refreshToken,fetcher=fetch){
 if(typeof refreshToken!=='string'||!refreshToken)throw Error('Missing refresh token');
 return tokenRequest(cfg,platform,{grant_type:'refresh_token',refresh_token:refreshToken},fetcher,refreshToken);
}
