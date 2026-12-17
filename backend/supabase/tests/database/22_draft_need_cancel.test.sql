begin;
-- Slice 6a: permite cancelar un borrador vencido incluso tras el barrido de worker_expire_needs y mantiene las demás transiciones vencidas o terminales bloqueadas.
truncate app.invitation_retry_grants, app.invitation_response_history, app.invitations, app.invitation_batches, app.email_outbox,
  app.needs, app.sites, app.idempotency_records, app.session_barriers, app.admitted_sessions, app.donor_profiles,
  app.hospital_memberships, app.hospitals, app.user_accounts cascade;

select plan(30);

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-4000-8000-0000000022a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pgtap-s6a-admin-a@example.test'),
  ('00000000-0000-4000-8000-0000000022a2', '00000000-0000-4000-8000-000000000000', 'authenticated', 'authenticated', 'pgtap-s6a-admin-b@example.test'),
  ('00000000-0000-4000-8000-0000000022d1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pgtap-s6a-donante@example.test'),
  ('00000000-0000-4000-8000-0000000022f1', '00000000-0000-4000-8000-000000000000', 'authenticated', 'authenticated', 'pgtap-s6a-worker@example.test');
insert into app.user_accounts (user_id, role, display_name) values
  ('00000000-0000-4000-8000-0000000022a1', 'admin_hospitalario', null),
  ('00000000-0000-4000-8000-0000000022a2', 'admin_hospitalario', null),
  ('00000000-0000-4000-8000-0000000022d1', 'donante', 'Donante Sintético'),
  ('00000000-0000-4000-8000-0000000022f1', 'worker', null);
insert into app.hospitals (hospital_id, public_name, legal_name, is_authorized) values
  ('10000000-0000-4000-8000-000000002201', 'Hospital S6a A', 'Hospital S6a A S.A.', true),
  ('10000000-0000-4000-8000-000000002202', 'Hospital S6a B', 'Hospital S6a B S.A.', true);
insert into app.hospital_memberships (membership_id, user_id, hospital_id, status, email_hint) values
  ('30000000-0000-4000-8000-000000002201', '00000000-0000-4000-8000-0000000022a1', '10000000-0000-4000-8000-000000002201', 'activa', 'a***@example.test'),
  ('30000000-0000-4000-8000-000000002202', '00000000-0000-4000-8000-0000000022a2', '10000000-0000-4000-8000-000000002202', 'activa', 'b***@example.test');
insert into app.sites (site_id, hospital_id, public_name, public_address, latitude, longitude, is_active, is_approved) values
  ('22222222-2222-4222-8222-222222222201', '10000000-0000-4000-8000-000000002201', 'Sede S6a Activa', 'Cercado de Lima', -12.046374, -77.042793, true, true),
  ('22222222-2222-4222-8222-222222222202', '10000000-0000-4000-8000-000000002201', 'Sede S6a Inactiva', 'Cercado de Lima', -12.050000, -77.040000, false, true);

insert into app.needs (need_id, hospital_id, site_id, created_by, component, required_blood_type, target_confirmations, radius_km, urgency, status, created_at, expires_at) values
  ('40000000-0000-4000-8000-000000002201', '10000000-0000-4000-8000-000000002201', '22222222-2222-4222-8222-222222222201', '00000000-0000-4000-8000-0000000022a1', 'RBC', 'O_POS', 2, 10, 'Normal', 'borrador', now() - interval '2 days', now() - interval '1 hour'),
  ('40000000-0000-4000-8000-000000002202', '10000000-0000-4000-8000-000000002201', '22222222-2222-4222-8222-222222222202', '00000000-0000-4000-8000-0000000022a1', 'RBC', 'O_POS', 2, 10, 'Normal', 'borrador', now() - interval '2 days', now() - interval '1 hour'),
  ('40000000-0000-4000-8000-000000002203', '10000000-0000-4000-8000-000000002201', '22222222-2222-4222-8222-222222222201', '00000000-0000-4000-8000-0000000022a1', 'RBC', 'O_POS', 2, 10, 'Normal', 'activa', now() - interval '2 days', now() - interval '1 hour'),
  ('40000000-0000-4000-8000-000000002204', '10000000-0000-4000-8000-000000002201', '22222222-2222-4222-8222-222222222201', '00000000-0000-4000-8000-0000000022a1', 'RBC', 'O_POS', 2, 10, 'Normal', 'meta_alcanzada', now() - interval '2 days', now() - interval '1 hour'),
  ('40000000-0000-4000-8000-000000002205', '10000000-0000-4000-8000-000000002201', '22222222-2222-4222-8222-222222222201', '00000000-0000-4000-8000-0000000022a1', 'RBC', 'O_POS', 2, 10, 'Normal', 'cerrada', now() - interval '2 days', now() + interval '2 days'),
  ('40000000-0000-4000-8000-000000002206', '10000000-0000-4000-8000-000000002201', '22222222-2222-4222-8222-222222222201', '00000000-0000-4000-8000-0000000022a1', 'RBC', 'O_POS', 2, 10, 'Normal', 'cancelada', now() - interval '2 days', now() + interval '2 days'),
  ('40000000-0000-4000-8000-000000002207', '10000000-0000-4000-8000-000000002201', '22222222-2222-4222-8222-222222222201', '00000000-0000-4000-8000-0000000022a1', 'RBC', 'O_POS', 2, 10, 'Normal', 'vencida', now() - interval '2 days', now() - interval '1 hour'),
  ('40000000-0000-4000-8000-000000002208', '10000000-0000-4000-8000-000000002201', '22222222-2222-4222-8222-222222222201', '00000000-0000-4000-8000-0000000022a1', 'RBC', 'O_POS', 2, 10, 'Normal', 'borrador', now() - interval '2 days', now() - interval '1 hour');

create function pg_temp.login(p_uid text, p_aal text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated","aal":"%s","amr":[{"method":"password","timestamp":1}]}', p_uid, p_aal), true);
end $$;
create function pg_temp.ht(p_id uuid, p_status text) returns text language sql as $$
  select app.fingerprint(jsonb_build_array(jsonb_build_array('needId', p_id::text), jsonb_build_array('status', p_status)))
$$;
grant execute on function pg_temp.login(text, text), pg_temp.ht(uuid, text) to authenticated;

select ok((select prosecdef and pg_get_userbyid(proowner) = 'app_privileged' and proconfig @> array['search_path=""']
  from pg_proc where oid = 'api.transition_own_need(text,text,uuid,text)'::regprocedure),
  'transition_own_need conserva DEFINER, dueño app_privileged y search_path=""');
select ok(not has_function_privilege('anon', 'api.transition_own_need(text,text,uuid,text)', 'execute')
  and not has_function_privilege('public', 'api.transition_own_need(text,text,uuid,text)', 'execute'),
  'ni anon ni public ejecutan transition_own_need');
select ok((select prosecdef and pg_get_userbyid(proowner) = 'app_privileged' and proconfig @> array['search_path=""']
  from pg_proc where oid = 'api.worker_expire_needs(int)'::regprocedure),
  'worker_expire_needs conserva DEFINER, dueño app_privileged y search_path=""');
select ok(not has_function_privilege('anon', 'api.worker_expire_needs(int)', 'execute')
  and not has_function_privilege('public', 'api.worker_expire_needs(int)', 'execute'),
  'ni anon ni public ejecutan worker_expire_needs');

set local role authenticated;
select pg_temp.login('00000000-0000-4000-8000-0000000022a1', 'aal2');

select is(api.get_own_need('40000000-0000-4000-8000-000000002201') #>> '{need,status}', 'vencida',
  'el borrador con el plazo vencido se proyecta como vencida antes de cancelarse');
select is(api.transition_own_need('clave-s6a-neg-00001', pg_temp.ht('40000000-0000-4000-8000-000000002201', 'activa'),
  '40000000-0000-4000-8000-000000002201', 'activa') ->> 'kind', 'conflict', 'borrador vencido → activa sigue bloqueado');
select is(api.transition_own_need('clave-s6a-neg-00002', pg_temp.ht('40000000-0000-4000-8000-000000002201', 'cerrada'),
  '40000000-0000-4000-8000-000000002201', 'cerrada') ->> 'kind', 'conflict', 'borrador vencido → cerrada sigue bloqueado');
select is(api.transition_own_need('clave-s6a-neg-00003', pg_temp.ht('40000000-0000-4000-8000-000000002203', 'activa'),
  '40000000-0000-4000-8000-000000002203', 'activa') ->> 'kind', 'conflict', 'activa vencida → activa sigue bloqueado');
select is(api.transition_own_need('clave-s6a-neg-00004', pg_temp.ht('40000000-0000-4000-8000-000000002203', 'cancelada'),
  '40000000-0000-4000-8000-000000002203', 'cancelada') ->> 'kind', 'conflict', 'activa vencida → cancelada sigue bloqueado');
select is(api.transition_own_need('clave-s6a-neg-00005', pg_temp.ht('40000000-0000-4000-8000-000000002203', 'cerrada'),
  '40000000-0000-4000-8000-000000002203', 'cerrada') ->> 'kind', 'conflict', 'activa vencida → cerrada sigue bloqueado');
select is(api.transition_own_need('clave-s6a-neg-00006', pg_temp.ht('40000000-0000-4000-8000-000000002204', 'cancelada'),
  '40000000-0000-4000-8000-000000002204', 'cancelada') ->> 'kind', 'conflict', 'meta_alcanzada vencida → cancelada sigue bloqueado');
select is(api.transition_own_need('clave-s6a-neg-00007', pg_temp.ht('40000000-0000-4000-8000-000000002205', 'cancelada'),
  '40000000-0000-4000-8000-000000002205', 'cancelada') ->> 'kind', 'conflict', 'cerrada sigue siendo terminal');
select is(api.transition_own_need('clave-s6a-neg-00008', pg_temp.ht('40000000-0000-4000-8000-000000002206', 'activa'),
  '40000000-0000-4000-8000-000000002206', 'activa') ->> 'kind', 'conflict', 'cancelada sigue siendo terminal');
select is(api.transition_own_need('clave-s6a-neg-00009', pg_temp.ht('40000000-0000-4000-8000-000000002207', 'cancelada'),
  '40000000-0000-4000-8000-000000002207', 'cancelada') ->> 'kind', 'conflict', 'vencida almacenada sigue siendo terminal');

select pg_temp.login('00000000-0000-4000-8000-0000000022a2', 'aal2');
select is(api.transition_own_need('clave-s6a-auth-0001', pg_temp.ht('40000000-0000-4000-8000-000000002201', 'cancelada'),
  '40000000-0000-4000-8000-000000002201', 'cancelada') ->> 'kind', 'not_found', 'otro hospital no cancela un borrador vencido ajeno');
select pg_temp.login('00000000-0000-4000-8000-0000000022d1', 'aal1');
select is(api.transition_own_need('clave-s6a-auth-0002', pg_temp.ht('40000000-0000-4000-8000-000000002201', 'cancelada'),
  '40000000-0000-4000-8000-000000002201', 'cancelada') ->> 'kind', 'forbidden', 'un donante no cancela borradores vencidos');
select pg_temp.login('00000000-0000-4000-8000-0000000022a1', 'aal1');
select is(api.transition_own_need('clave-s6a-auth-0003', pg_temp.ht('40000000-0000-4000-8000-000000002201', 'cancelada'),
  '40000000-0000-4000-8000-000000002201', 'cancelada') ->> 'kind', 'mfa_required', 'cancelar un borrador vencido exige AAL2');

select pg_temp.login('00000000-0000-4000-8000-0000000022a1', 'aal2');
create temp table cancelled_n1 as select api.transition_own_need('clave-s6a-cancel-001',
  pg_temp.ht('40000000-0000-4000-8000-000000002201', 'cancelada'),
  '40000000-0000-4000-8000-000000002201', 'cancelada') as r;
grant select on cancelled_n1 to authenticated;
select is((select r ->> 'kind' from cancelled_n1), 'ok', 'borrador vencido → cancelada permitido');
select is((select r #>> '{need,status}' from cancelled_n1), 'cancelada', 'la respuesta devuelve el estado cancelada');
select is((select status || ':' || version from app.needs where need_id = '40000000-0000-4000-8000-000000002201'), 'cancelada:1',
  'persiste cancelada e incrementa version');
select is(api.transition_own_need('clave-s6a-cancel-001', pg_temp.ht('40000000-0000-4000-8000-000000002201', 'cancelada'),
  '40000000-0000-4000-8000-000000002201', 'cancelada'),
  jsonb_build_object('kind', 'replayed', 'response', (select r from cancelled_n1)), 'el replay tras cancelar devuelve el resultado original');
select is(api.transition_own_need('clave-s6a-cancel-002', pg_temp.ht('40000000-0000-4000-8000-000000002201', 'cerrada'),
  '40000000-0000-4000-8000-000000002201', 'cerrada') ->> 'kind', 'conflict', 'tras cancelarse queda terminal');
select is(api.transition_own_need('clave-s6a-cancel-003', pg_temp.ht('40000000-0000-4000-8000-000000002202', 'cancelada'),
  '40000000-0000-4000-8000-000000002202', 'cancelada') ->> 'kind', 'ok', 'borrador vencido con sede inactiva también se cancela');

select pg_temp.login('00000000-0000-4000-8000-0000000022f1');
select is(api.worker_expire_needs() ->> 'needs', '2',
  'worker_expire_needs solo vence activa y meta_alcanzada, no el borrador vencido');

select pg_temp.login('00000000-0000-4000-8000-0000000022a1', 'aal2');
select is((select status from app.needs where need_id = '40000000-0000-4000-8000-000000002208'), 'borrador',
  'tras worker_expire_needs el borrador vencido conserva status borrador en app.needs');
select is((select array_agg(status order by need_id) from app.needs
  where need_id in ('40000000-0000-4000-8000-000000002203', '40000000-0000-4000-8000-000000002204')),
  array['vencida', 'vencida']::text[],
  'mientras activa y meta_alcanzada vencidas sí pasan a vencida en app.needs');
select is(api.get_own_need('40000000-0000-4000-8000-000000002208') #>> '{need,status}', 'vencida',
  'app.need_status sigue proyectando vencida para el borrador tras el barrido del worker');
select is(api.transition_own_need('clave-s6a-cancel-004', pg_temp.ht('40000000-0000-4000-8000-000000002208', 'cancelada'),
  '40000000-0000-4000-8000-000000002208', 'cancelada') ->> 'kind', 'ok',
  'tras worker_expire_needs el admin puede cancelar el borrador vencido');
select is((select status || ':' || version from app.needs where need_id = '40000000-0000-4000-8000-000000002208'), 'cancelada:1',
  'y persiste cancelada e incrementa version');

reset role;
select is((select count(*)::int from app.audit_events where event = 'necesidad.transicion'
  and resource_id in ('40000000-0000-4000-8000-000000002201', '40000000-0000-4000-8000-000000002202', '40000000-0000-4000-8000-000000002208')), 3,
  'cada cancelación de borrador vencido registra su evento de auditoría');

select * from finish();
rollback;
