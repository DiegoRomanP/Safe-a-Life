-- H-16: tras confirmar un cambio de correo, la sesión sigue viva con el correo anterior en el claim `email` del JWT.
-- El perfil del donante debe salir de auth.users (fuente de verdad, decisión del usuario 2026-11-27); no se revocan sesiones.
-- Aquí solo `update_own_participation`: ya es DEFINER (dueño app_privileged, search_path fijo) y puede usar el helper
-- existente `app.user_email`, acotado al propio `v_uid`. `get_own_donor_profile` y `complete_own_onboarding` son INVOKER
-- (`authenticated` no ejecuta `app.user_email` ni lee auth.users) y quedan pendientes de una decisión de privilegios.
-- Mismo cuerpo que 20261022050000_invitation_cascades.sql salvo el correo de la respuesta.

create or replace function api.update_own_participation(
  p_key text, p_hash text, p_available boolean, p_latitude numeric, p_longitude numeric, p_polygon_version text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_fail text;
  v_uid uuid := app.jwt_sub();
  v_claim jsonb;
  v_profile app.donor_profiles;
  v_reply jsonb;
begin
  v_fail := app.d_require('{donante}', false, false);
  if v_fail is not null then return jsonb_build_object('kind', v_fail); end if;
  if p_key is null or char_length(p_key) not between 16 and 256
     or (p_available is null and p_latitude is null)
     or (p_latitude is null) <> (p_longitude is null) or (p_latitude is not null and p_polygon_version is null)
     or (p_latitude is not null and (p_polygon_version is distinct from 'DEMO_ONLY-1' or p_latitude <> round(p_latitude, 3)
                                      or p_longitude <> round(p_longitude, 3) or not app.in_lima_demo_1(p_latitude, p_longitude)))
     or p_hash is distinct from app.fingerprint(jsonb_build_array(
          jsonb_build_array('isAvailable', p_available), jsonb_build_array('latitude', p_latitude), jsonb_build_array('longitude', p_longitude))) then
    return jsonb_build_object('kind', 'invalid');
  end if;

  -- Orden del donante (D3): su perfil -> cuota (solo si se retira) -> sus invitaciones -> outbox. Nunca bloquea `needs`.
  select * into v_profile from app.donor_profiles where donor_id = v_uid for update;
  if not found then return jsonb_build_object('kind', 'not_found'); end if;
  v_claim := app.peek_idempotency('user:' || v_uid::text, 'updateOwnDonorParticipation', p_key, p_hash);
  if v_claim is not null then return v_claim; end if;
  if v_profile.status <> 'activo' then return jsonb_build_object('kind', 'conflict'); end if;

  if p_available is false then
    -- Mismo lock que el lote: un lote concurrente no deja invitaciones activas a quien acaba de retirarse (§2.4).
    perform pg_advisory_xact_lock(hashtextextended('invitation-quota', 0));
    perform app.lock_donor_invitations(v_uid);
  end if;

  v_claim := app.claim_idempotency('user:' || v_uid::text, 'updateOwnDonorParticipation', p_key, p_hash);
  if v_claim is not null then return v_claim; end if;

  update app.donor_profiles
  set is_available = coalesce(p_available, is_available),
      latitude = coalesce(p_latitude, latitude), longitude = coalesce(p_longitude, longitude),
      location_polygon_version = case when p_latitude is null then location_polygon_version else p_polygon_version end,
      updated_at = now()
  where donor_id = v_uid
  returning * into v_profile;
  if not found then raise exception 'profile_update_lost'; end if;
  if p_available is false then perform app.invalidate_donor_invitations(v_uid); end if;
  perform app.d_audit('donante.participacion_actualizada', 'user', v_uid, 'usuario');

  v_reply := jsonb_build_object('kind', 'ok', 'profile', app.profile_json(v_profile, app.user_email(v_uid)));
  perform app.complete_idempotency('user:' || v_uid::text, 'updateOwnDonorParticipation', p_key, v_reply);
  return v_reply;
end;
$$;

alter function api.update_own_participation(text, text, boolean, numeric, numeric, text) owner to app_privileged;

insert into app.schema_version (version) values ('20261127000000');
