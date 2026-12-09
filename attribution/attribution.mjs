// Standalone attribution logic for the PawApp CRM TEST integration.
// Does not access any database, network, credentials, or live customer records.
const aliases = new Map(Object.entries({instagram:'instagram','إنستغرام':'instagram','انستقرام':'instagram','إنستقرام':'instagram','انستغرام':'instagram',facebook:'facebook','فيسبوك':'facebook',snapchat:'snapchat','سنابشات':'snapchat',tiktok:'tiktok','تيكتوك':'tiktok',youtube:'youtube','يوتيوب':'youtube',google:'google',googleads:'google',whatsapp:'whatsapp',whatsappquick:'whatsapp','واتساب':'whatsapp','واتسآب':'whatsapp',phonecall:'phone','استشارههاتفيه':'phone','استشارةهاتفية':'phone',referral:'referral','توصية':'referral',existingcustomer:'existing'}));
const channels=new Set([...aliases.values(),'unknown','website','app','other']);
const campaigns=new Set(['concierge','pet_id','other']);
export function legacyChannel(value){return aliases.get(String(value??'').normalize('NFKC').trim().toLowerCase().replace(/[\s_-]+/g,''))??'unknown';}
export function validateManual(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||!channels.has(input.channel))throw Error('Invalid channel');
 if(input.campaignType!=null&&!campaigns.has(input.campaignType))throw Error('Invalid campaign');
 if(input.paidAdVerified!=null&&input.paidAdVerified!==false)throw Error('Paid attribution must be verified by provider');
 if(input.evidence!=null&&input.evidence!=='manual_recorded')throw Error('Invalid manual evidence');
 return {channel:input.channel,campaignType:input.campaignType??null,evidence:'manual_recorded',paidAdVerified:false};
}
export function resolveAttribution(row){
 if(row?.marketingAttribution!=null)return validateManual(row.marketingAttribution);
 const channel=legacyChannel(row?.source);
 return {channel,campaignType:null,evidence:channel==='unknown'?'unknown':'legacy_recorded',paidAdVerified:false};
}
export function normalizePhone(value){
 let p=String(value??'').normalize('NFKC').replace(/[\u0660-\u0669]/g,d=>String(d.charCodeAt(0)-0x0660)).replace(/[\u06f0-\u06f9]/g,d=>String(d.charCodeAt(0)-0x06f0));
 if(!/^[+0-9\s().-]+$/.test(p))return '';
 p=p.replace(/[\s().-]/g,'').replace(/^\+/,'').replace(/^00/,'');
 if(/^\d{8}$/.test(p))p='965'+p;
 return /^\d{9,15}$/.test(p)?p:'';
}
export function summarize(rows){
 if(!Array.isArray(rows))throw Error('Expected rows');
 const ids=new Set(), phones=new Set(), cg=new Map(), pg=new Map();
 let bookings=0, bookingsWithoutValidPhone=0;
 function add(groups,key,phone){if(!groups.has(key))groups.set(key,{bookings:0,phones:new Set()});const g=groups.get(key);g.bookings++;if(phone)g.phones.add(phone);}
 for(const row of rows){const id=String(row?.id??'');if(!id||ids.has(id))throw Error('Missing or duplicate booking ID');ids.add(id);if(row.workflow_status==='cancelled')continue;
 const a=resolveAttribution(row),phone=normalizePhone(row.client_phone);bookings++;if(phone)phones.add(phone);else bookingsWithoutValidPhone++;
 add(cg,a.channel,phone);add(pg,a.campaignType??'unknown',phone);}
 const output=g=>Object.fromEntries([...g].map(([k,v])=>[k,{bookings:v.bookings,distinctKnownPhones:v.phones.size}]));
 return {bookings,distinctKnownPhones:phones.size,bookingsWithoutValidPhone,verifiedPaidAdBookings:0,channels:output(cg),campaigns:output(pg)};
}
