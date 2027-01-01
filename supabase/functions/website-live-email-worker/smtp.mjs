const SENDER='no-reply@pawapp.net';
const encoder=new TextEncoder();
function b64(s){return btoa(Array.from(encoder.encode(s),b=>String.fromCharCode(b)).join(''))}
export function authorizedProbe(header,key){
 if(typeof key!=='string'||!key||typeof header!=='string')return false;
 const expected='Bearer '+key;if(header.length!==expected.length)return false;
 let d=0;for(let i=0;i<expected.length;i++)d|=expected.charCodeAt(i)^header.charCodeAt(i);return d===0;
}
export function makeNotice({test,reference,requestedAt}){
 if(!/^[A-Z0-9-]{1,60}$/.test(reference))throw Error('invalid_reference');
 const dt=new Date(requestedAt);if(!Number.isFinite(dt.valueOf()))throw Error('invalid_date');
 const when=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuwait',dateStyle:'medium',timeStyle:'short'}).format(dt);
 const subject=(test?'[TEST] ':'')+'PawApp - New website request';
 const url=test?'https://bibiabdulkareem.github.io/pawapp-concierge-crm-test/':'https://bibiabdulkareem.github.io/pawapp-concierge-crm-test/live/';
 return {subject,body:(test?'TEST ONLY - Synthetic notification, no customer request.\n\n':'')+'طلب جديد من موقع PawApp\nNew website request\nReference / رقم الطلب: '+reference+'\nKuwait time / توقيت الكويت: '+when+'\n\nOpen Concierge / افتح الكونسيرج:\n'+url+'\n\nPlease sign in to view authorized request details.'};
}
async function smtpSession(conn,password,to,notice,health=false){
 if(!health&&(typeof to!=='string'||to.length>254||!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/.test(to)))throw Error('invalid_recipient');
 if(typeof password!=='string'||!password||password.length>128||/[\x00-\x1f\x7f]/.test(password))throw Error('invalid_password');
 if(!health&&(!notice||typeof notice.subject!=='string'||! /^[\x20-\x7e]{1,120}$/.test(notice.subject)||typeof notice.body!=='string'||notice.body.length>4000))throw Error('invalid_notice');
 let pending='';const decoder=new TextDecoder();
 async function readLine(){
  for(let i=0;i<80;i++){
   const j=pending.indexOf('\r\n');if(j>=0){const line=pending.slice(0,j);pending=pending.slice(j+2);return line}
   const bytes=new Uint8Array(4096),n=await conn.read(bytes);if(!n)throw Error('smtp_closed');
   pending+=decoder.decode(bytes.subarray(0,n),{stream:true});if(pending.length>32768)throw Error('smtp_reply_limit');
  }throw Error('smtp_reply_limit');
 }
 async function expect(stage,allowed){
  let code;
  for(let i=0;i<80;i++){const m=/^(\d{3})([ -])/.exec(await readLine());if(!m)throw Error('smtp_invalid_reply');if(code&&code!==m[1])throw Error('smtp_invalid_reply');code=m[1];if(m[2]===' '){if(!allowed.includes(Number(code)))throw Error('smtp_'+stage+'_'+code);return;}}
  throw Error('smtp_reply_limit');
 }
 async function write(s){const bytes=encoder.encode(s);let i=0;while(i<bytes.length){const n=await conn.write(bytes.subarray(i));if(!n||n>bytes.length-i)throw Error('smtp_write_failed');i+=n}}
 async function cmd(s,stage,codes){await write(s+'\r\n');await expect(stage,codes)}
 await expect('greeting',[220]);
 await cmd('EHLO pawapp.net','ehlo',[250]);
 await cmd('AUTH PLAIN '+b64('\0'+SENDER+'\0'+password),'auth',[235]);
 if(health){try{await write('QUIT\r\n')}catch{};return 'authenticated';}
 await cmd('MAIL FROM:<'+SENDER+'>','from',[250]);
 await cmd('RCPT TO:<'+to+'>','rcpt',[250,251]);
 await cmd('DATA','data',[354]);
 const body=b64(notice.body).match(/.{1,76}/g).join('\r\n');
 await write(['From: PawApp <'+SENDER+'>','To: <'+to+'>','Subject: '+notice.subject,'MIME-Version: 1.0','Date: '+new Date().toUTCString(),'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',body,'.',''].join('\r\n'));
 await expect('accept',[250]);
 try{await write('QUIT\r\n')}catch{}
 return 'accepted';
}

export function authorizedTestToken(provided,configured){
 if(typeof configured!=='string'||configured.length<32||configured.length>128||!/^[!-~]+$/.test(configured)||typeof provided!=='string'||provided.length!==configured.length)return false;
 let diff=0;for(let i=0;i<configured.length;i++)diff|=provided.charCodeAt(i)^configured.charCodeAt(i);return diff===0;
}

export function authorizedDashboardKey(provided,configured){
 if(typeof provided!=='string'||!provided.startsWith('sb_secret_')||provided.length>512||typeof configured!=='string')return false;
 let keys;try{keys=JSON.parse(configured)}catch{return false}
 if(!keys||Array.isArray(keys)||typeof keys!=='object'||!Object.hasOwn(keys,'default'))return false;
 const key=keys.default;if(typeof key!=='string'||!key.startsWith('sb_secret_')||key.length<24||key.length!==provided.length)return false;
 let diff=0;for(let i=0;i<key.length;i++)diff|=key.charCodeAt(i)^provided.charCodeAt(i);return diff===0;
}

export const sendNotice=(conn,password,to,notice)=>smtpSession(conn,password,to,notice,false);
export const authenticateOnly=(conn,password)=>smtpSession(conn,password,null,null,true);
