begin;
-- H-16: tras confirmar un cambio de correo la sesión sigue viva con el correo anterior en el JWT; el perfil debe
-- devolver el de auth.users (fuente de verdad). Aislamiento: todo se revierte con el rollback.
truncate app.donor_profiles, app.user_accounts cascade;

select plan(3);

insert into auth.users (id, instance_id, aud, role, email, created_at) values
  ('00000000-0000-4000-8000-0000000021b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'correo-nuevo@example.test', now() - interval '1 day'),
  ('00000000-0000-4000-8000-0000000021b2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'incompleto-nuevo@example.test', now() - interval '1 day');
insert into app.user_accounts (user_id, role, display_name) values
  ('00000000-0000-4000-8000-0000000021b1', 'donante', null),
  ('00000000-0000-4000-8000-0000000021b2', 'donante', null);
insert into app.donor_profiles (donor_id, status, email_verified_at) values
  ('00000000-0000-4000-8000-0000000021b2', 'incompleto', now());
insert into app.donor_profiles (donor_id, name, declared_blood_type, is_available, latitude, longitude, location_polygon_version, status, email_verified_at) values
  ('00000000-0000-4000-8000-0000000021b1', 'Donante Cambio', 'O_POS', true, -12.046, -77.043, 'DEMO_ONLY-1', 'activo', now());

create function pg_temp.login(p_uid text, p_email text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_uid, 'role', 'authenticated', 'aal', 'aal1', 'email', p_email,
    'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', 1)))::text, true);
end $$;
grant execute on function pg_temp.login(text, text) to authenticated;
create function pg_temp.part_hash(p_available boolean, p_lat numeric, p_lon numeric) returns text language sql as $$
  select app.fingerprint(jsonb_build_array(jsonb_build_array('isAvailable', p_available), jsonb_build_array('latitude', p_lat), jsonb_build_array('longitude', p_lon)))
$$;
grant execute on function pg_temp.part_hash(boolean, numeric, numeric) to authenticated;
create function pg_temp.onboarding_hash(p_name text, p_blood text, p_available boolean, p_lat numeric, p_lon numeric) returns text language sql as $$
  select app.fingerprint(jsonb_build_array(jsonb_build_array('name', p_name), jsonb_build_array('declaredBloodType', p_blood),
    jsonb_build_array('isAvailable', p_available), jsonb_build_array('latitude', p_lat), jsonb_build_array('longitude', p_lon)))
$$;
grant execute on function pg_temp.onboarding_hash(text, text, boolean, numeric, numeric) to authenticated;

set local role authenticated;
-- El JWT sigue con el correo anterior; auth.users ya tiene el nuevo.
select pg_temp.login('00000000-0000-4000-8000-0000000021b1', 'correo-viejo@example.test');
select is(api.update_own_participation('clave-h16-partic-01', pg_temp.part_hash(false, null, null), false, null, null, null) -> 'profile' ->> 'email',
  'correo-nuevo@example.test', 'updateOwnDonorParticipation devuelve el correo de auth.users, no el del JWT');
-- Pendiente de decisión: estas dos RPC son INVOKER y `authenticated` no puede leer auth.users sin ampliar privilegios.
select * from todo('H-16: getOwnDonorProfile y completeDonorOnboarding aún leen el correo del JWT', 2);
select is(api.get_own_donor_profile() -> 'profile' ->> 'email', 'correo-nuevo@example.test', 'getOwnDonorProfile devuelve el correo de auth.users, no el del JWT');
select pg_temp.login('00000000-0000-4000-8000-0000000021b2', 'incompleto-viejo@example.test');
select is(api.complete_own_onboarding('clave-h16-onboard-01', pg_temp.onboarding_hash('Ana', 'A_POS', true, -12.05, -77.04), 'Ana', 'A_POS', true, -12.05, -77.04, 'DEMO_ONLY-1') -> 'profile' ->> 'email',
  'incompleto-nuevo@example.test', 'completeDonorOnboarding devuelve el correo de auth.users, no el del JWT');

select * from finish();
rollback;
