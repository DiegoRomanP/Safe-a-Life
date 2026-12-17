-- Permite cancelar un borrador vencido (Slice 6a) y excluye borradores de worker_expire_needs; mismo propietario (app_privileged), DEFINER, search_path y concesiones que 20261022050000.

create or replace function api.transition_own_need(p_key text, p_hash text, p_id uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_fail text;
  v_hospital uuid;
  v_claim jsonb;
  v_need app.needs;
  v_visible text;
  v_reply jsonb;
begin
  v_fail := app.d_require('{admin_hospitalario}', true, false);
  if v_fail is not null then return jsonb_build_object('kind', v_fail); end if;
  v_hospital := app.d_admin_hospital_id();
  if v_hospital is null then return jsonb_build_object('kind', 'forbidden'); end if;
  if p_key is null or char_length(p_key) not between 16 and 255
     or p_status is null or p_status not in ('activa', 'cerrada', 'cancelada')
     or p_hash is distinct from app.fingerprint(jsonb_build_array(
          jsonb_build_array('needId', p_id::text), jsonb_build_array('status', p_status))) then
    return jsonb_build_object('kind', 'invalid');
  end if;

  select * into v_need from app.needs where need_id = p_id and hospital_id = v_hospital for update;
  if not found then return jsonb_build_object('kind', 'not_found'); end if;

  v_claim := app.peek_idempotency('user:' || app.jwt_sub()::text, 'transitionOwnHospitalNeed', p_key, p_hash);
  if v_claim is not null then return v_claim; end if;

  v_visible := app.need_status(v_need);
  if (v_visible in ('cerrada', 'cancelada', 'vencida')
      and not (v_need.status = 'borrador' and v_visible = 'vencida' and p_status = 'cancelada'))
     or not ((v_need.status = 'borrador' and p_status in ('activa', 'cancelada'))
          or (v_need.status in ('activa', 'meta_alcanzada') and p_status in ('cerrada', 'cancelada'))) then
    return jsonb_build_object('kind', 'conflict');
  end if;
  if p_status = 'activa' and not exists (
       select 1 from app.sites s
       where s.site_id = v_need.site_id and s.hospital_id = v_hospital and s.is_active and s.is_approved) then
    return jsonb_build_object('kind', 'conflict');
  end if;

  if p_status in ('cerrada', 'cancelada') then perform app.lock_need_invitations(p_id); end if;

  v_claim := app.claim_idempotency('user:' || app.jwt_sub()::text, 'transitionOwnHospitalNeed', p_key, p_hash);
  if v_claim is not null then return v_claim; end if;

  update app.needs set status = p_status, updated_at = now(), version = version + 1
  where need_id = p_id
  returning * into v_need;
  if not found then raise exception 'need_update_lost'; end if;
  if p_status in ('cerrada', 'cancelada') then perform app.invalidate_need_invitations(p_id, 'invalidada', 'cancelado'); end if;
  perform app.d_audit('necesidad.transicion', 'need', p_id, 'usuario');

  v_reply := jsonb_build_object('kind', 'ok', 'need', app.need_json(v_need));
  perform app.complete_idempotency('user:' || app.jwt_sub()::text, 'transitionOwnHospitalNeed', p_key, v_reply);
  return v_reply;
end;
$$;

create or replace function api.worker_expire_needs(p_limit int default 20) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_need app.needs;
  v_needs int := 0;
  v_invitations int := 0;
begin
  if app.jwt_sub() is null then return jsonb_build_object('kind', 'unauthenticated'); end if;
  if not app.is_worker() then return jsonb_build_object('kind', 'forbidden'); end if;
  if p_limit is null or p_limit not between 1 and 100 then return jsonb_build_object('kind', 'invalid'); end if;

  for v_need in
    select * from app.needs
    where status in ('activa', 'meta_alcanzada') and expires_at <= now()
    order by need_id for update skip locked limit p_limit
  loop
    perform app.lock_need_invitations(v_need.need_id);
    update app.needs set status = 'vencida', updated_at = now(), version = version + 1 where need_id = v_need.need_id;
    v_invitations := v_invitations + app.invalidate_need_invitations(v_need.need_id, 'vencida', 'vencido');
    v_needs := v_needs + 1;
  end loop;
  return jsonb_build_object('kind', 'ok', 'needs', v_needs, 'invitations', v_invitations);
end;
$$;

alter function api.transition_own_need(text, text, uuid, text) owner to app_privileged;
alter function api.worker_expire_needs(int) owner to app_privileged;

insert into app.schema_version (version) values ('20261216010000');
