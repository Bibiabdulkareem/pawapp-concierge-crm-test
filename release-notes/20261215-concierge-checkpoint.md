# PawApp Concierge — 15 December 2026 checkpoint

## Completed, no repeat
- LIVE release 8c5a6a7e044b85488c74a5b3c1a08694f028e015. QA ffeecb142491b102f146299f8c51edba693ae985, run 49420127555 success. Report XLSX/PDF download and print released; user supplied actual iPhone downloads and accepted. Before/after case, payment and settlement fingerprints matched.
- TikTok support 4585089 identified Mumbai outbound restriction; user sent reply asking Seoul permission at 15:06. Screenshot confirms submitted. Do not resend, close, or create duplicate.
- Portal screenshot 15:23 confirms existing TEST redirect retained and LIVE advertiser callback added: https://faireklbtnbcvvgiyyxd.supabase.co/functions/v1/concierge-tiktok-callback-live. Reporting scope approved; no account-holder redirect changes.
- LIVE DB Seoul, TEST Sydney; LIVE TikTok tables empty at inspection, RLS enabled and authenticated direct access denied. LIVE callback not deployed.

## Draft only; not active
- Separate QA branch qa/tiktok-live-readonly-20261215. Gated callback uses explicit Seoul regional invocation, runtime region and observed IP guard, existing single-use LIVE state and Vault RPC, verified admin/session, configured advertiser, v1.3 single exchange then single read-only basic report for closed day (spend/impressions/clicks). No campaign write, publication, spend, automatic sync, TEST token reuse or customer/finance/forms changes. Conversion metric and dashboard synchronization are deferred until verified report contract and further approval.
- Offline gate tests included; full callback/session/replay integration and actual runtime preflight remain pending. AWS checkip observation does not guarantee IP seen by TikTok. Confirm expected egress and region with support; separate approval required for deploying even disabled diagnostic, credentials/configuration and exactly one LIVE authorization. No new paid server. Do not retry automatically.

## Next ordered tasks
1. Review remaining system-only changes for LIVE; no whole-branch merge or TEST data.
2. Test every external/internal form (booking, pet information, etc), routing and incomplete submissions; isolate synthetic tests and protect actual LIVE records.
3. Operations end-to-end: new/returning client, pet, service, booking, search, follow-ups, calendar, partial payments and attachments; role/MFA and employee access; no real messages or payment transactions without scope approval.
4. Verify social integrations individually: TikTok, Meta/IG/FB, WhatsApp, Snap, YouTube, Google Ads; app store/GA4/downloads and CRM attribution. Actual read evidence before connected claim.
5. First daily marketing report: spend, impressions, clicks, platform conversions, downloads, paid customers, acquisition cost, revenue/commission; unknown vs zero; avoid double counting.
6. Mark completed items after evidence; no financial calculations, settlements or source data modifications. All LIVE changes require scoped approval.

## Verified update — 15 December 2026, 16:04 Kuwait
- VERIFIED: first offline gate suite succeeded on commit 5dae3a7c3830aa2aa64ebc9fcddeb47345fe1af9, Actions run 49545704488, job 152546319601. Syntax, wrong environment, disabled callback, unauthorized worker, region/IP mismatch, report parsing and empty/error distinction passed. No real network/provider access.
- BLOCKED: no new support reply confirming Seoul found in PawApp email search. No LIVE activation.
- PENDING: complete mocked callback/session/replay suite (previous attempt to save extended test was interrupted; branch inspection confirmed it was not saved); actual regional runtime/IP preflight and provider report remain unverified. After isolated tests, move to remaining forms and operations checks while support confirmation is outstanding.
