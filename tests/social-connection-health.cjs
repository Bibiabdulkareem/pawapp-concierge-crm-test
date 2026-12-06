const assert=require('node:assert/strict');
const {connectionState:s,needsAttention}=require('../social-platforms.js');
const cases=[
['instagram',{status:'authorization_expired',diagnostic:{apiSubcode:463}},false,false,true,'expired'],
['facebook',{status:'authorization_expired',diagnostic:{apiSubcode:467}},false,false,true,'authorization_invalid'],
['metaAds',{status:'connected'},false,false,true,'connected'],
['snapchat',{status:'unavailable',phase:'refresh'},false,false,true,'refresh_failed'],
['snapchat',{status:'connected'},false,false,true,'connected'],
['whatsapp',{status:'available',received:3,lastEventAt:'2026-12-06T10:24:05Z'},false,false,true,'webhook_received'],
['whatsapp',{status:'available',received:0},false,false,true,'metrics_available'],
['tiktok',{status:'authorized'},false,false,true,'authorized_unverified'],
['tiktok',{status:'ready'},false,false,true,'pending_authorization'],
['tiktok',{status:'credentials_required'},false,false,true,'credentials_required'],
['tiktok',undefined,false,false,true,'unavailable'],
['tiktok',undefined,false,false,false,'not_checked'],
['googleAds',undefined,false,true,true,'pending_setup'],
['youtube',undefined,false,false,true,'pending_setup'],
['youtube',{status:'pending_authorization'},false,false,true,'pending_authorization'],
['googleAds',{status:'configuration_required'},false,false,true,'credentials_required'],
['youtube',{status:'authorized'},false,false,true,'authorized_unverified'],
['googleAds',{status:'connected'},false,true,true,'connected'],
['youtube',{status:'unavailable'},false,false,true,'unavailable'],
['instagram',{status:'connected'},false,true,true,'unavailable'],
['instagram',undefined,true,false,false,'checking'],
['facebook',undefined,false,false,false,'not_checked'],
['snapchat',{status:'authorization_required'},false,false,true,'pending_authorization']];
for(const [k,p,f,e,c,want] of cases)assert.equal(s(k,p,f,e,c),want,k+' '+want);
assert.equal(needsAttention('expired'),true);assert.equal(needsAttention('webhook_received'),false);assert.equal(needsAttention('connected'),false);
console.log('PASS: 23 connection classification cases and 3 alert checks; no provider requests.');
