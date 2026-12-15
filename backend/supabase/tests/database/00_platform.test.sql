begin;
-- Aislamiento: las pruebas corren sobre una base que puede estar sembrada. Todo se revierte con el rollback.
truncate app.sites, app.hospital_memberships, app.hospitals, app.user_accounts, app.rate_limit_events cascade;
alter table app.configuration disable trigger configuration_guard;
update app.configuration set final_demo_at = null;
alter table app.configuration enable trigger configuration_guard;

select plan(34);

-- Usuarios sintéticos de Auth (la fila de app.user_accounts se inserta como propietario).
insert into auth.users (id, instance_id, aud, role, email)
values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pgtap-superadmin@example.test'),
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pgtap-donante@example.test'),
  ('00000000-0000-4000-8000-0000000000a3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pgtap-sinrol@example.test'),
  ('00000000-0000-4000-8000-0000000000a4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pgtap-tecnica@example.test');
insert into app.user_accounts (user_id, role, display_name) values
  ('00000000-0000-4000-8000-0000000000a1', 'superadmin', 'Superadministración'),
  ('00000000-0000-4000-8000-0000000000a2', 'donante', 'Donante sintético'),
  ('00000000-0000-4000-8000-0000000000a4', 'api_technical', null);

-- Privilegios y propiedad -----------------------------------------------------
select ok(not has_schema_privilege('anon', 'app', 'USAGE'), 'anon no tiene USAGE en app');
select ok(not has_schema_privilege('public', 'app', 'USAGE'), 'PUBLIC no tiene USAGE en app');
select ok(has_schema_privilege('authenticated', 'app', 'USAGE'), 'authenticated tiene USAGE en app (solo con tablas bajo RLS)');
select ok(not has_table_privilege('authenticated', 'app.audit_events', 'UPDATE'), 'authenticated no actualiza audit_events');
select ok(not has_table_privilege('authenticated', 'app.audit_events', 'DELETE'), 'authenticated no borra audit_events');
select ok(not has_table_privilege('authenticated', 'app.rate_limit_events', 'SELECT'), 'authenticated no lee rate_limit_events');
select ok(not has_table_privilege('authenticated', 'app.schema_version', 'SELECT'), 'authenticated no lee schema_version');
-- Excepciones documentadas (ADR-003 reglas 4 y 6, ADR-006): en Supabase `postgres` no puede conceder USAGE sobre el
-- esquema auth a app_privileged, así que app.user_email, app.user_id_by_email, api.worker_revoke_sessions, api.worker_delete_inert_user y, desde P-12 (b2), app.delete_stale_assisted_account, app.purge_inert_auth_users y app.delete_mfa_factors, y desde H-16 app.own_email (cada una hace
-- una sola cosa sobre auth y tiene EXECUTE restringido) son propiedad de postgres.
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('api', 'app') and p.prosecdef and pg_get_userbyid(p.proowner) = 'postgres'),
  array['delete_mfa_factors', 'delete_stale_assisted_account', 'own_email', 'purge_inert_auth_users', 'user_email', 'user_id_by_email', 'worker_delete_inert_user', 'worker_revoke_sessions'], 'las únicas DEFINER propiedad de postgres son las ocho que acceden a auth');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'api' and p.prosecdef
     and (p.proconfig is null or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))),
  0, 'toda función DEFINER fija search_path');
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'app' and c.relkind = 'r' and not (c.relrowsecurity and c.relforcerowsecurity)),
  0, 'todas las tablas de app tienen RLS habilitado y forzado');
select ok(not has_function_privilege('anon', 'api.consume_rate_limit(text,text,int,interval)', 'EXECUTE'),
  'anon ya no ejecuta consume_rate_limit (M1: solo la sesión técnica de la API)');
select ok(not has_function_privilege('anon', 'api.record_public_idempotency(text,text,text,text)', 'EXECUTE'),
  'anon ya no ejecuta record_public_idempotency (L3)');

-- Invariantes ------------------------------------------------------------------
insert into app.audit_events (actor_kind, event, result) values ('sistema', 'prueba.inicial', 'ok');
select throws_ok($$update app.audit_events set event = 'otro'$$, 'P0001', 'audit_events es append-only',
  'audit_events rechaza UPDATE aunque lo pida el propietario');
select throws_ok($$delete from app.audit_events$$, 'P0001', 'audit_events es append-only', 'audit_events rechaza DELETE');
select lives_ok($$update app.configuration set final_demo_at = '2027-01-01T00:00:00Z'$$, 'final_demo_at se fija una vez');
select throws_ok($$update app.configuration set final_demo_at = '2028-01-01T00:00:00Z'$$, 'P0001',
  'final_demo_at es inmutable una vez fijado', 'final_demo_at no se puede cambiar');

-- Rate limit (sesión técnica de la API) ------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a4","role":"authenticated","aal":"aal1"}', true);
select is(
  (select count(*)::int from generate_series(1, 10) g
   where (api.consume_rate_limit('login:ip', repeat('a', 64), 10, interval '15 minutes') ->> 'allowed')::boolean),
  10, 'los 10 primeros intentos pasan');
select is((api.consume_rate_limit('login:ip', repeat('a', 64), 10, interval '15 minutes') ->> 'allowed')::boolean, false,
  'el intento 11 queda bloqueado');
select ok((api.consume_rate_limit('login:ip', repeat('a', 64), 10, interval '15 minutes') ->> 'retryAfterSeconds')::int >= 1,
  'el bloqueo informa Retry-After');
select is((api.consume_rate_limit('login:ip', repeat('b', 64), 10, interval '15 minutes') ->> 'allowed')::boolean, true,
  'otro sujeto tiene su propio contador');

-- M1: nadie más que la API consume cuotas, ni siquiera el techo global O1.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select api.consume_rate_limit('authquota:login', repeat('0', 64), 1000, interval '1 day')$$, '42501', null,
  'un donante autenticado no puede consumir authquota:login');
reset role;
select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from app.rate_limit_events where bucket = 'authquota:login'), 0,
  'el intento del donante no dejó eventos en authquota:login');

-- anon ----------------------------------------------------------------------------
create temp table expected_version as select max(version) as version from app.schema_version;
grant select on expected_version to anon;
set local role anon;
select throws_ok($$select api.consume_rate_limit('authquota:login', repeat('0', 64), 1000, interval '1 day')$$, '42501', null,
  'anon no puede llenar el techo global de login con la anon key');
select throws_ok($$select * from app.user_accounts$$, '42501', null, 'anon no lee tablas de app directamente');
select is(api.readiness(), (select version from expected_version), 'readiness devuelve la última versión de migración');

-- authenticated: superadmin AAL2 con step-up reciente ----------------------------------
set local role authenticated;
select set_config('request.jwt.claims', format(
  '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal2","amr":[{"method":"totp","timestamp":%s}]}',
  extract(epoch from now())::bigint), true);

select is(app.require('{superadmin}', true, true), null, 'superadmin con AAL2 y step-up reciente cumple todo');
select is(app.require('{admin_hospitalario}', true, false), 'forbidden', 'rol ajeno → forbidden');
select is((select count(*)::int from app.user_accounts), 1, 'cada usuario solo ve su propia cuenta');

select set_config('request.jwt.claims', format(
  '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal2","amr":[{"method":"totp","timestamp":%s}]}',
  extract(epoch from now())::bigint - 400), true);
select is(app.require('{superadmin}', true, true), 'step_up_required', 'step-up de hace más de 300 s → step_up_required');

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated","aal":"aal1","amr":[{"method":"password","timestamp":1}]}', true);
select is(app.require('{superadmin}', true, false), 'mfa_required', 'aal1 → mfa_required');

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000a3","role":"authenticated","aal":"aal2"}', true);
select is(app.require('{superadmin}', false, false), 'forbidden', 'usuario sin cuenta de aplicación → forbidden');

-- idempotencia (como donante) --------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000a2","role":"authenticated","aal":"aal1"}', true);
select is(app.claim_idempotency('user:00000000-0000-4000-8000-0000000000a2', 'op', 'clave-de-16-chars-', repeat('a', 64)), null,
  'primera reclamación → null (reclamada)');
select app.complete_idempotency('user:00000000-0000-4000-8000-0000000000a2', 'op', 'clave-de-16-chars-', '{"kind":"created"}');
select is(app.claim_idempotency('user:00000000-0000-4000-8000-0000000000a2', 'op', 'clave-de-16-chars-', repeat('a', 64)),
  '{"kind":"replayed","response":{"kind":"created"}}'::jsonb, 'mismo payload → replayed con la respuesta original');
select is(app.claim_idempotency('user:00000000-0000-4000-8000-0000000000a2', 'op', 'clave-de-16-chars-', repeat('b', 64)),
  '{"kind":"payload_conflict"}'::jsonb, 'otro payload → payload_conflict');

select * from finish();
rollback;
