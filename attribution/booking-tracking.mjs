import {parseCampaignTracking} from './campaign-link.mjs';

// Only the existing booking handler calls this, with its sanitized row.
// A tracked RPC failure is not retried through the legacy insert path.
export async function saveBooking(supabase,row,trackingInput){
  const tracking=parseCampaignTracking(trackingInput);
  if(tracking){
    const {data,error}=await supabase.rpc('test_create_linked_booking',{
      p_booking:row,p_channel:tracking.channel,p_campaign:tracking.campaign_type
    });
    if(error||!Number.isSafeInteger(data)||data<1)throw Error('tracked_booking_failed');
    return {id:data,tracking:'tracked_link'};
  }
  const {data,error}=await supabase.from('test_cases').insert(row).select('id').single();
  if(error||!Number.isSafeInteger(data?.id)||data.id<1)throw Error('booking_failed');
  return {id:data.id,tracking:null};
}
