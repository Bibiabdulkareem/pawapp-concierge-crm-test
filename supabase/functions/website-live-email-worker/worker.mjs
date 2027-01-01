// Delivery state machine: no blind resend when SMTP acceptance is uncertain.
export function classifyFailure(error){
 const m=error instanceof Error?error.message:'';
 if(m==='smtp_connect_failed')return 'retry';
 if(['invalid_recipient','invalid_password','invalid_notice','invalid_reference','invalid_date'].includes(m))return 'failed';
 const code=/^smtp_(?:greeting|ehlo|auth|from|rcpt|data|accept)_(\d{3})$/.exec(m);
 if(code){if(code[1][0]==='4')return 'retry';if(code[1][0]==='5')return 'failed';}
 return 'uncertain';
}
export async function processOne({claim,deliver,ack}){
 const job=await claim();if(job===null)return 'idle';
 let outcome;
 try{const result=await deliver(job);outcome=result==='accepted'?'accepted':result==='cancelled'?'cancelled':'uncertain';}catch(e){outcome=classifyFailure(e);}
 try{if(await ack(job,outcome)!==true)return 'ack_unconfirmed';}catch{return 'ack_unconfirmed';}
 return outcome;
}
