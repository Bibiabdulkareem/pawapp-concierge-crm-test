\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database()<>'paw_release_fixture' THEN RAISE EXCEPTION 'Fixture only'; END IF;
 IF to_regprocedure('public.paw_live_public_site()') IS NULL THEN RAISE EXCEPTION 'RED: production public feed contract missing'; END IF;
 IF (SELECT fixture_protected FROM public.test_cases WHERE id=900001)<>'untouched' THEN RAISE EXCEPTION 'Existing case altered'; END IF;
 IF public.paw_live_public_site()<>'[]'::jsonb THEN RAISE EXCEPTION 'Unexpected initial content; do not import TEST data'; END IF;
 IF EXISTS(SELECT FROM paw_web.inbox) OR EXISTS(SELECT FROM paw_web.audit) OR EXISTS(SELECT FROM paw_web.metrics) THEN RAISE EXCEPTION 'New private tables not empty'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='paw_web' AND c.relkind='r' AND NOT c.relrowsecurity) THEN RAISE EXCEPTION 'Private RLS missing'; END IF;
END $$;
INSERT INTO paw_web.items(id,kind,draft,visible) VALUES
('draft-only','event','{"nameEn":"private draft"}',NULL),
('event-a','event','{"nameEn":"Edited draft"}','{"nameEn":"Public event","photo":"data:image/jpeg;base64,/9j/fixture","private":"DO_NOT_EXPOSE","rank":"1"}'),
('event-b','event','{}','{"nameEn":"Another event","rank":"2"}'),
('future-event','event','{}',jsonb_build_object('nameEn','Not started','start',(now()+interval '1 day')::text)),
('expired-event','event','{}',jsonb_build_object('nameEn','Expired','end',(now()-interval '1 day')::text)),
('clinic-a','clinic','{}','{"nameEn":"Public clinic","phone":"12345678","photo":"data:image/jpeg;base64,/9j/clinic","private":"DO_NOT_EXPOSE"}'),
('guide-a','guide','{}','{"nameEn":"Guide"}'),
('lost-no-consent','lost','{}','{"nameAr":"Missing pet Arabic","nameEn":"Missing pet","case":"900001"}'),
('settings','settings','{}','{"nameEn":"Settings","phone":"99999999","whatsapp":"99999999","private":"DO_NOT_EXPOSE"}');
SET ROLE anon;
DO $$ DECLARE j jsonb; e jsonb; c jsonb; BEGIN
 j:=public.paw_live_public_site();
 IF jsonb_array_length(j)<>5 THEN RAISE EXCEPTION 'Wrong visible item count: %',jsonb_array_length(j); END IF;
 IF j::text ~ 'DO_NOT_EXPOSE|Edited draft|private draft|Not started|Expired|Missing pet|99999999' THEN RAISE EXCEPTION 'Private/unpublished data exposed'; END IF;
 e:=public.paw_live_public_events('list','');
 IF jsonb_array_length(e)<>3 OR EXISTS(SELECT FROM jsonb_array_elements(e) x WHERE x->>'kind'='event' AND (x?'photo' OR x?'gallery')) THEN RAISE EXCEPTION 'Event list media not deferred'; END IF;
 IF NOT EXISTS(SELECT FROM jsonb_array_elements(e) x WHERE x->>'id'='event-a' AND x->>'hasPhoto'='true') THEN RAISE EXCEPTION 'Cover indicator missing'; END IF;
 e:=public.paw_live_public_events('covers','');
 IF jsonb_array_length(e)<>1 OR e->0->>'id'<>'event-a' OR NOT(e->0?'photo') THEN RAISE EXCEPTION 'Cover projection invalid'; END IF;
 e:=public.paw_live_public_events('detail','event-a');
 IF EXISTS(SELECT FROM jsonb_array_elements(e) x WHERE x->>'kind'='event' AND x->>'id'<>'event-a') OR NOT EXISTS(SELECT FROM jsonb_array_elements(e) x WHERE x->>'id'='event-a') THEN RAISE EXCEPTION 'Selected event detail invalid'; END IF;
 IF public.paw_live_public_events('invalid','')<>'[]'::jsonb THEN RAISE EXCEPTION 'Invalid mode accepted'; END IF;
 c:=public.paw_live_public_clinic_directory(false);
 IF EXISTS(SELECT FROM jsonb_array_elements(c) x WHERE x->>'kind'='clinic' AND x?'photo') THEN RAISE EXCEPTION 'Clinic initial media not deferred'; END IF;
 c:=public.paw_live_public_clinic_directory(true);
 IF jsonb_array_length(c)<>1 OR c->0->>'id'<>'clinic-a' THEN RAISE EXCEPTION 'Clinic photo projection invalid'; END IF;
 BEGIN PERFORM * FROM paw_web.items; RAISE EXCEPTION 'Anonymous private read permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM * FROM public.test_cases; RAISE EXCEPTION 'Anonymous case read permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS anonymous published-only projection, split events/clinics and denied private/case reads';
END $$;
RESET ROLE;
SET ROLE authenticated;
DO $$ BEGIN
 IF jsonb_array_length(public.paw_live_public_site())<>5 THEN RAISE EXCEPTION 'Authenticated public feed differs'; END IF;
 BEGIN PERFORM * FROM paw_web.inbox; RAISE EXCEPTION 'Authenticated private intake read permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE paw_web.items SET visible=NULL; RAISE EXCEPTION 'Authenticated direct update permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS authenticated public feed and denied direct private access';
END $$;
RESET ROLE;
INSERT INTO paw_web.inbox(case_id,service,consent) VALUES(900001,'lost-and-found',true);
SET ROLE anon;
DO $$ DECLARE x jsonb; BEGIN
 SELECT v INTO x FROM jsonb_array_elements(public.paw_live_public_site()) v WHERE v->>'id'='lost-no-consent';
 IF x IS NULL OR x?'case' OR x::text LIKE '%900001%' THEN RAISE EXCEPTION 'Consent projection missing or private case exposed'; END IF;
 RAISE NOTICE 'PASS consent-gated lost-pet publication and private case exclusion';
END $$;
RESET ROLE;
UPDATE paw_web.inbox SET consent=false WHERE case_id=900001;
SET ROLE anon;
DO $$ BEGIN
 IF EXISTS(SELECT FROM jsonb_array_elements(public.paw_live_public_site()) x WHERE x->>'kind'='lost') THEN RAISE EXCEPTION 'Revoked consent still public'; END IF;
 RAISE NOTICE 'PASS consent revocation';
END $$;
RESET ROLE;
DO $$ BEGIN IF (SELECT fixture_protected FROM public.test_cases WHERE id=900001)<>'untouched' THEN RAISE EXCEPTION 'Existing case changed'; END IF; RAISE NOTICE 'PASS protected case unchanged'; END $$;
