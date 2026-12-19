// PROPOSAL ONLY. Not deployed. Requires validated TEST transaction and current server review.
import { createClient } from 'npm:@supabase/supabase-js@2.95.0'
import { saveBooking } from './booking-tracking.mjs'
import { saveExactCampaignBooking } from './campaign-id-qa.mjs'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function clean(v: unknown, max = 500) {
  return typeof v === 'string' ? v.trim().slice(0, max) : ''
}
function boolOrNull(v: unknown) {
  return typeof v === 'boolean' ? v : null
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'method_not_allowed' }), {
      status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }

  try {
    const body = await req.json()
    const client_name = clean(body.client_name, 120)
    const client_phone = clean(body.client_phone, 40)
    const requested_service = clean(body.requested_service, 100)
    const location = clean(body.location, 250)
    const pet_type = clean(body.pet_type, 40)
    const reason = clean(body.reason, 1200)
    const preferred_date = clean(body.preferred_date, 10)

    if (!client_name || !client_phone || !requested_service || !location || !pet_type || !reason || !/^\d{4}-\d{2}-\d{2}$/.test(preferred_date)) {
      return new Response(JSON.stringify({ error: 'missing_required_fields' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const row = {
      service_date: preferred_date,
      client_name,
      client_phone,
      service_name: requested_service,
      fee_type: 'percent',
      fee_value: 0,
      total_amount: 0,
      pawapp_amount: 0,
      provider_amount: 0,
      client_paid: false,
      client_payment_plan: 'later',
      notes: clean(body.notes, 1200) || null,
      source: 'booking_form_test',
      workflow_status: 'new_request',
      requested_service,
      location,
      pet_type,
      breed: clean(body.breed, 100) || null,
      pet_age: clean(body.pet_age, 80) || null,
      pet_friendly: boolOrNull(body.pet_friendly),
      reason,
      vaccinated: boolOrNull(body.vaccinated),
      microchipped: boolOrNull(body.microchipped),
      has_pet_id: boolOrNull(body.has_pet_id),
      preferred_date,
      emergency: body.emergency === true,
      request_language: clean(body.request_language, 5) || 'ar',
      intake_received_at: new Date().toISOString()
    }

    const data = await saveExactCampaignBooking(supabase, row, body.tracking, saveBooking)

    return new Response(JSON.stringify({ ok: true, case_id: data.id }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  } catch (error) {
    console.error('TEST booking save failed')
    return new Response(JSON.stringify({ error: 'server_error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})