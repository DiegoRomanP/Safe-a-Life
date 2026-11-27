-- H-16 (aprobado por el usuario 2026-11-27, opción 1): el perfil del donante lee el correo de auth.users, no del JWT.
-- `authenticated` no puede leer auth.users ni ejecutar `app.user_email(uuid)` (devolvería el correo de cualquiera), así que
-- se añade un helper DEFINER mínimo: sin argumentos, solo el correo de `auth.uid()`. Las dos RPC siguen siendo INVOKER.
-- Cuerpos iguales a 20261013060000_donor_records.sql salvo el correo de la respuesta.

create function app.own_email() returns text
language sql stable security definer set search_path = '' as $$
  select u.email::text from auth.users u where u.id = auth.uid()
$$;
alter function app.own_email() owner to postgres;
revoke all on function app.own_email() from public, anon, authenticated, service_role;
grant execute on function app.own_email() to authenticated;

create or replace function api.get_own_donor_profile() returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_fail text;
  v_profile app.donor_profiles;
begin
  v_fail := app.require('{donante}', false, false);
  if v_fail is not null then return jsonb_build_object('kind', v_fail); end if;
  select * into v_profile from app.donor_profiles where donor_id = auth.uid();
  -- Sin perfil activo todavía no hay nada que mostrar.
  if not found or v_profile.status <> 'activo' then return jsonb_build_object('kind', 'not_found'); end if;
  return jsonb_build_object('kind', 'ok', 'profile', app.profile_json(v_profile, app.own_email()));
end;
$$;

create or replace function api.complete_own_onboarding(
  p_key text, p_hash text, p_name text, p_blood_type text, p_available boolean, p_latitude numeric, p_longitude numeric, p_polygon_version text
) returns jsonb language plpgsql set search_path = '' as $$
declare
  v_fail text;
  v_claim jsonb;
  v_profile app.donor_profiles;
  v_reply jsonb;
begin
  v_fail := app.require('{donante}', false, false);
  if v_fail is not null then return jsonb_build_object('kind', v_fail); end if;
  if p_key is null or char_length(p_key) not between 16 and 256
     or p_name is null or char_length(p_name) not between 1 and 120 or btrim(p_name) = ''
     or p_blood_type is null or p_blood_type not in ('O_NEG', 'O_POS', 'A_NEG', 'A_POS', 'B_NEG', 'B_POS', 'AB_NEG', 'AB_POS')
     or p_available is null or p_latitude is null or p_latitude not between -90 and 90 or p_longitude is null or p_longitude not between -180 and 180
     or p_polygon_version is distinct from 'DEMO_ONLY-1' or p_latitude <> round(p_latitude, 3) or p_longitude <> round(p_longitude, 3)
     or not app.in_lima_demo_1(p_latitude, p_longitude)
     or p_hash is distinct from app.fingerprint(jsonb_build_array(
          jsonb_build_array('name', p_name), jsonb_build_array('declaredBloodType', p_blood_type), jsonb_build_array('isAvailable', p_available),
          jsonb_build_array('latitude', p_latitude), jsonb_build_array('longitude', p_longitude))) then
    return jsonb_build_object('kind', 'invalid');
  end if;

  select * into v_profile from app.donor_profiles where donor_id = auth.uid() for update;
  if not found then return jsonb_build_object('kind', 'not_found'); end if;
  v_claim := app.peek_idempotency('user:' || auth.uid()::text, 'completeDonorOnboarding', p_key, p_hash);
  if v_claim is not null then return v_claim; end if;
  -- Ya activo, o sin correo verificado: no se completa el onboarding.
  if v_profile.status <> 'incompleto' or v_profile.password_setup_required then return jsonb_build_object('kind', 'conflict'); end if;

  v_claim := app.claim_idempotency('user:' || auth.uid()::text, 'completeDonorOnboarding', p_key, p_hash);
  if v_claim is not null then return v_claim; end if;

  update app.donor_profiles
  set name = p_name, declared_blood_type = p_blood_type, is_available = p_available,
      latitude = p_latitude, longitude = p_longitude, location_polygon_version = p_polygon_version,
      status = 'activo', updated_at = now()
  where donor_id = auth.uid()
  returning * into v_profile;
  if not found then raise exception 'profile_update_lost'; end if;
  perform app.write_audit('donante.perfil_completado', 'user', auth.uid(), 'ok', null);

  v_reply := jsonb_build_object('kind', 'ok', 'profile', app.profile_json(v_profile, app.own_email()));
  perform app.complete_idempotency('user:' || auth.uid()::text, 'completeDonorOnboarding', p_key, v_reply);
  return v_reply;
end;
$$;


insert into app.schema_version (version) values ('20261127010000');
