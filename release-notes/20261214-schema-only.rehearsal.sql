-- REVIEW / REHEARSAL ONLY; NEVER APPLY TO LIVE AS-IS.
-- Exact metadata-derived definitions for 14 missing application tables.
-- No TEST rows, OAuth state, provider credentials or fixtures.
-- Run only on an isolated database with existing LIVE-compatible schema and helper RPCs.
-- ROLLBACK is intentional; this is not a production migration.
BEGIN;
SET LOCAL search_path = public, pg_catalog;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE public."test_case_link_attribution" (
  "case_id" bigint NOT NULL,
  "channel" text NOT NULL,
  "campaign_type" text NOT NULL,
  "recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_case_link_attribution_campaign_type_check" CHECK (campaign_type = ANY (ARRAY['concierge'::text, 'pet_id'::text, 'other'::text])),
  CONSTRAINT "test_case_link_attribution_case_id_fkey" FOREIGN KEY (case_id) REFERENCES test_cases(id) ON DELETE CASCADE,
  CONSTRAINT "test_case_link_attribution_channel_check" CHECK (channel = ANY (ARRAY['instagram'::text, 'facebook'::text, 'snapchat'::text, 'tiktok'::text, 'youtube'::text, 'google'::text, 'whatsapp'::text, 'website'::text, 'app'::text])),
  CONSTRAINT "test_case_link_attribution_pkey" PRIMARY KEY (case_id)
);
ALTER TABLE public."test_case_link_attribution" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_case_link_attribution" FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT ON TABLE public."test_case_link_attribution" TO "service_role";

CREATE TABLE public."test_case_marketing_attribution" (
  "case_id" bigint NOT NULL,
  "channel" text NOT NULL,
  "campaign_type" text,
  "revision" integer NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_by" uuid NOT NULL,
  CONSTRAINT "test_case_marketing_attribution_campaign_type_check" CHECK (campaign_type = ANY (ARRAY['concierge'::text, 'pet_id'::text, 'other'::text])),
  CONSTRAINT "test_case_marketing_attribution_case_id_fkey" FOREIGN KEY (case_id) REFERENCES test_cases(id) ON DELETE CASCADE,
  CONSTRAINT "test_case_marketing_attribution_channel_check" CHECK (channel = ANY (ARRAY['instagram'::text, 'facebook'::text, 'snapchat'::text, 'tiktok'::text, 'youtube'::text, 'google'::text, 'whatsapp'::text, 'phone'::text, 'referral'::text, 'existing'::text, 'website'::text, 'app'::text, 'other'::text, 'unknown'::text])),
  CONSTRAINT "test_case_marketing_attribution_pkey" PRIMARY KEY (case_id),
  CONSTRAINT "test_case_marketing_attribution_revision_check" CHECK (revision > 0)
);
ALTER TABLE public."test_case_marketing_attribution" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_case_marketing_attribution" FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public."test_employee_monthly_targets" (
  "employee_id" uuid NOT NULL,
  "month" date NOT NULL,
  "amount" numeric(12,3) NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_employee_monthly_targets_amount_check" CHECK (amount >= 0::numeric AND amount <= 999999999.999),
  CONSTRAINT "test_employee_monthly_targets_employee_id_fkey" FOREIGN KEY (employee_id) REFERENCES test_employees(id) ON DELETE CASCADE,
  CONSTRAINT "test_employee_monthly_targets_month_check" CHECK (EXTRACT(day FROM month) = 1::numeric),
  CONSTRAINT "test_employee_monthly_targets_pkey" PRIMARY KEY (employee_id, month)
);
ALTER TABLE public."test_employee_monthly_targets" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_employee_monthly_targets" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_employee_monthly_targets" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_employee_monthly_targets" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "test_employee_targets_insert" ON public."test_employee_monthly_targets" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = 'admin'::text)));
CREATE POLICY "test_employee_targets_select" ON public."test_employee_monthly_targets" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = 'admin'::text)));
CREATE POLICY "test_employee_targets_update" ON public."test_employee_monthly_targets" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = 'admin'::text))) WITH CHECK (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = 'admin'::text)));
GRANT INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public."test_employee_monthly_targets" TO "service_role";
GRANT INSERT, SELECT, UPDATE ON TABLE public."test_employee_monthly_targets" TO "authenticated";

CREATE TABLE public."test_google_connections" (
  "platform" text NOT NULL,
  "secret_id" uuid NOT NULL,
  "connected_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_google_connections_pkey" PRIMARY KEY (platform),
  CONSTRAINT "test_google_connections_platform_check" CHECK (platform = ANY (ARRAY['googleAds'::text, 'youtube'::text])),
  CONSTRAINT "test_google_connections_secret_id_key" UNIQUE (secret_id)
);
ALTER TABLE public."test_google_connections" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_google_connections" FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public."test_google_oauth_states" (
  "state_hash" text NOT NULL,
  "verifier" text NOT NULL,
  "admin_user_id" uuid NOT NULL,
  "admin_session_id" uuid NOT NULL,
  "platform" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  CONSTRAINT "test_google_oauth_states_pkey" PRIMARY KEY (state_hash),
  CONSTRAINT "test_google_oauth_states_platform_check" CHECK (platform = ANY (ARRAY['googleAds'::text, 'youtube'::text])),
  CONSTRAINT "test_google_oauth_states_state_hash_check" CHECK (state_hash ~ '^[a-f0-9]{64}$'::text),
  CONSTRAINT "test_google_oauth_states_verifier_check" CHECK (verifier ~ '^[A-Za-z0-9_-]{43,128}$'::text)
);
ALTER TABLE public."test_google_oauth_states" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_google_oauth_states" FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public."test_meta_whatsapp_metric_events" (
  "message_hash" text NOT NULL,
  "event_type" text NOT NULL,
  "recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_meta_whatsapp_metric_events_event_type_check" CHECK (event_type = ANY (ARRAY['received'::text, 'sent'::text, 'delivered'::text, 'failed'::text])),
  CONSTRAINT "test_meta_whatsapp_metric_events_message_hash_check" CHECK (message_hash ~ '^[0-9a-f]{64}$'::text),
  CONSTRAINT "test_meta_whatsapp_metric_events_pkey" PRIMARY KEY (message_hash, event_type)
);
ALTER TABLE public."test_meta_whatsapp_metric_events" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_meta_whatsapp_metric_events" FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public."test_meta_whatsapp_metric_events" TO "service_role";

CREATE TABLE public."test_meta_whatsapp_referrals" (
  "message_id" text NOT NULL,
  "ad_id" text NOT NULL,
  "received_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_meta_whatsapp_referrals_ad_id_check" CHECK (ad_id ~ '^[0-9]{1,32}$'::text),
  CONSTRAINT "test_meta_whatsapp_referrals_message_id_check" CHECK (message_id ~ '^wamid\\.[A-Za-z0-9_+/=-]{1,249}$'::text),
  CONSTRAINT "test_meta_whatsapp_referrals_pkey" PRIMARY KEY (message_id)
);
ALTER TABLE public."test_meta_whatsapp_referrals" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_meta_whatsapp_referrals" FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public."test_meta_whatsapp_referrals" TO "service_role";

CREATE TABLE public."test_monthly_targets" (
  "month" date NOT NULL,
  "amount" numeric(12,3) NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_monthly_targets_amount_check" CHECK (amount > 0::numeric AND amount <= 999999999.999),
  CONSTRAINT "test_monthly_targets_month_check" CHECK (EXTRACT(day FROM month) = 1::numeric),
  CONSTRAINT "test_monthly_targets_pkey" PRIMARY KEY (month)
);
ALTER TABLE public."test_monthly_targets" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_monthly_targets" FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY "paw_marketing_raw_data_denied" ON public."test_monthly_targets" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager))) WITH CHECK ((NOT ( SELECT is_test_marketing_manager() AS is_test_marketing_manager)));
CREATE POLICY "test_active_staff_admin_mfa" ON public."test_monthly_targets" AS RESTRICTIVE FOR ALL TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM test_employee_access a
  WHERE ((a.auth_user_id = ( SELECT auth.uid() AS uid)) AND a.is_active AND (((a.role = ANY (ARRAY['operations'::text, 'accountant'::text, 'read_only'::text])) AND ( SELECT paw_test_email_stepup_status() AS paw_test_email_stepup_status)) OR ((a.role = 'admin'::text) AND ( SELECT is_test_admin() AS is_test_admin)))))));
CREATE POLICY "test_monthly_targets_insert" ON public."test_monthly_targets" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = 'admin'::text)));
CREATE POLICY "test_monthly_targets_read" ON public."test_monthly_targets" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = ANY (ARRAY['admin'::text, 'operations'::text, 'accountant'::text, 'read_only'::text]))));
CREATE POLICY "test_monthly_targets_update" ON public."test_monthly_targets" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = 'admin'::text))) WITH CHECK (((( SELECT auth.uid() AS uid) IS NOT NULL) AND (( SELECT test_finance_role(false) AS test_finance_role) = 'admin'::text)));
GRANT INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public."test_monthly_targets" TO "service_role";
GRANT INSERT, SELECT, UPDATE ON TABLE public."test_monthly_targets" TO "authenticated";

CREATE TABLE public."test_pawapp_pet_id_links" (
  "pet_id" uuid NOT NULL,
  "external_pet_id" text NOT NULL,
  "owner_phone" text NOT NULL,
  "linked_by" uuid NOT NULL,
  "linked_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_pawapp_pet_id_links_external_pet_id_check" CHECK (length(external_pet_id) >= 1 AND length(external_pet_id) <= 50),
  CONSTRAINT "test_pawapp_pet_id_links_external_pet_id_key" UNIQUE (external_pet_id),
  CONSTRAINT "test_pawapp_pet_id_links_owner_phone_check" CHECK (owner_phone ~ '^\+[1-9][0-9]{8,14}$'::text),
  CONSTRAINT "test_pawapp_pet_id_links_pet_id_fkey" FOREIGN KEY (pet_id) REFERENCES test_pet_registry(id) ON DELETE CASCADE,
  CONSTRAINT "test_pawapp_pet_id_links_pkey" PRIMARY KEY (pet_id)
);
ALTER TABLE public."test_pawapp_pet_id_links" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_pawapp_pet_id_links" FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT, SELECT ON TABLE public."test_pawapp_pet_id_links" TO "service_role";

CREATE TABLE public."test_snap_connection" (
  "singleton" boolean DEFAULT true NOT NULL,
  "secret_id" uuid NOT NULL,
  "connected_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_snap_connection_pkey" PRIMARY KEY (singleton),
  CONSTRAINT "test_snap_connection_singleton_check" CHECK (singleton)
);
ALTER TABLE public."test_snap_connection" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_snap_connection" FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public."test_snap_connection" TO "service_role";

CREATE TABLE public."test_snap_oauth_states" (
  "nonce" uuid DEFAULT gen_random_uuid() NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  CONSTRAINT "test_snap_oauth_states_pkey" PRIMARY KEY (nonce)
);
ALTER TABLE public."test_snap_oauth_states" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_snap_oauth_states" FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, DELETE ON TABLE public."test_snap_oauth_states" TO "service_role";

CREATE TABLE public."test_tiktok_connection" (
  "singleton" boolean DEFAULT true NOT NULL,
  "secret_id" uuid NOT NULL,
  "advertiser_ids" text[] NOT NULL,
  "connected_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "test_tiktok_connection_advertiser_ids_check" CHECK (cardinality(advertiser_ids) > 0),
  CONSTRAINT "test_tiktok_connection_pkey" PRIMARY KEY (singleton),
  CONSTRAINT "test_tiktok_connection_singleton_check" CHECK (singleton)
);
ALTER TABLE public."test_tiktok_connection" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_tiktok_connection" FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public."test_tiktok_connection" TO "service_role";
GRANT SELECT ("advertiser_ids") ON TABLE public."test_tiktok_connection" TO "service_role";
GRANT SELECT ("connected_at") ON TABLE public."test_tiktok_connection" TO "service_role";

CREATE TABLE public."test_tiktok_invites" (
  "nonce" uuid DEFAULT gen_random_uuid() NOT NULL,
  "advertiser_id" text NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  CONSTRAINT "test_tiktok_invites_advertiser_id_check" CHECK (advertiser_id ~ '^[0-9]{5,32}$'::text),
  CONSTRAINT "test_tiktok_invites_pkey" PRIMARY KEY (nonce)
);
ALTER TABLE public."test_tiktok_invites" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_tiktok_invites" FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, DELETE ON TABLE public."test_tiktok_invites" TO "service_role";

CREATE TABLE public."test_tiktok_oauth_states" (
  "admin_id" uuid NOT NULL,
  "nonce" uuid NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "session_id" uuid,
  CONSTRAINT "test_tiktok_oauth_states_admin_id_fkey" FOREIGN KEY (admin_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT "test_tiktok_oauth_states_nonce_key" UNIQUE (nonce),
  CONSTRAINT "test_tiktok_oauth_states_pkey" PRIMARY KEY (admin_id)
);
ALTER TABLE public."test_tiktok_oauth_states" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."test_tiktok_oauth_states" FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT, SELECT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLE public."test_tiktok_oauth_states" TO "service_role";

-- No durable writes during a rehearsal.
ROLLBACK;
