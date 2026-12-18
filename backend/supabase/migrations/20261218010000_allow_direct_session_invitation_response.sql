create or replace function api.change_own_invitation_response(p_key text, p_hash text, p_invitation_id uuid, p_response text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_fail text;
  v_found app.invitations;
  v_inv app.invitations;
  v_need app.needs;
  v_claim jsonb;
  v_is_initial boolean;
  v_cascade boolean;
  v_reopen boolean;
  v_recorded timestamptz;
  v_reply jsonb;
  v_uid uuid := app.jwt_sub();
begin
  v_fail := app.d_require('{donante}', false, false);
  if v_fail is not null then return jsonb_build_object('kind', v_fail); end if;
  if p_key is null or char_length(p_key) not between 16 and 255 or p_invitation_id is null or p_response is null
     or p_response not in ('confirmada', 'rechazada')
     or p_hash is distinct from app.fingerprint(jsonb_build_array(
          jsonb_build_array('invitationId', p_invitation_id::text), jsonb_build_array('response', p_response))) then
    return jsonb_build_object('kind', 'invalid');
  end if;

  select * into v_found from app.invitations where invitation_id = p_invitation_id and donor_id = v_uid;
  if not found then return jsonb_build_object('kind', 'not_found'); end if;

  select * into v_need from app.needs where need_id = v_found.need_id for update;
  select * into v_inv from app.invitations where invitation_id = v_found.invitation_id for update;
  if v_inv.donor_id is distinct from v_uid then return jsonb_build_object('kind', 'not_found'); end if;

  v_claim := app.peek_idempotency('user:' || v_uid::text, 'changeOwnInvitationResponse', p_key, p_hash);
  if v_claim is not null then return v_claim; end if;

  if app.need_status(v_need) not in ('activa', 'meta_alcanzada') or v_inv.validity <> 'activa'
     or (p_response = 'confirmada' and (
       not exists (select 1 from app.donor_profiles p where p.donor_id = v_uid and p.status = 'activo')
       or exists (select 1 from app.correction_requests r where r.donor_id = v_uid and r.type = 'eliminacion' and r.status = 'en_ejecucion')
     )) then
    return jsonb_build_object('kind', 'conflict');
  end if;

  if v_inv.response = p_response then
    return jsonb_build_object('kind', 'ok', 'response', v_inv.response, 'recordedAt', app.iso(v_inv.response_recorded_at),
      'needStatus', app.need_status(v_need));
  end if;
  if p_response = 'confirmada' and v_need.status = 'meta_alcanzada' then return jsonb_build_object('kind', 'conflict'); end if;

  v_is_initial := v_inv.response = 'sin_respuesta';
  v_cascade := p_response = 'confirmada'
    and (select count(*) from app.invitations i where i.need_id = v_need.need_id and i.response = 'confirmada') + 1 >= v_need.target_confirmations;
  if v_cascade then
    perform 1 from app.invitations i where i.need_id = v_need.need_id and i.validity = 'activa' and i.response = 'sin_respuesta'
      order by i.invitation_id for update;
  end if;
  if v_cascade or v_is_initial then
    perform 1 from app.email_outbox o
    where o.status = 'pendiente'
      and ((v_is_initial and o.outbox_id = v_inv.current_outbox_id)
        or (v_cascade and o.outbox_id in (
          select i.current_outbox_id from app.invitations i
          where i.need_id = v_need.need_id and i.validity = 'activa' and i.response = 'sin_respuesta')))
    order by o.outbox_id for update;
  end if;

  v_claim := app.claim_idempotency('user:' || v_uid::text, 'changeOwnInvitationResponse', p_key, p_hash);
  if v_claim is not null then return v_claim; end if;

  v_recorded := now();
  update app.invitations
     set response = p_response,
         response_recorded_at = v_recorded,
         token_consumed_at = coalesce(token_consumed_at, v_recorded)
   where invitation_id = v_inv.invitation_id;

  if v_is_initial and v_inv.current_outbox_id is not null then
    update app.email_outbox
       set status = 'cancelado', sealed_payload = null, finalized_at = v_recorded, lease_until = null
     where outbox_id = v_inv.current_outbox_id and status = 'pendiente';
  end if;

  insert into app.invitation_response_history (invitation_id, donor_id, response, channel)
  values (v_inv.invitation_id, v_uid, p_response, 'sesion');
  perform app.d_audit(case when v_is_initial then 'invitacion.respondida' else 'invitacion.respuesta_cambiada' end,
    'invitation', v_inv.invitation_id, 'usuario');

  if v_cascade then
    update app.needs set status = 'meta_alcanzada', updated_at = now(), version = version + 1
    where need_id = v_need.need_id returning * into v_need;
    update app.email_outbox o set status = 'cancelado', sealed_payload = null, finalized_at = now(), lease_until = null
    where o.status = 'pendiente' and o.outbox_id in (
      select i.current_outbox_id from app.invitations i where i.need_id = v_need.need_id and i.validity = 'activa' and i.response = 'sin_respuesta');
    update app.invitations set validity = 'invalidada' where need_id = v_need.need_id and validity = 'activa' and response = 'sin_respuesta';
  end if;

  v_reopen := p_response = 'rechazada' and v_need.status = 'meta_alcanzada'
    and (select count(*) from app.invitations i where i.need_id = v_need.need_id and i.response = 'confirmada') < v_need.target_confirmations;
  if v_reopen then
    update app.needs set status = 'activa', updated_at = now(), version = version + 1
    where need_id = v_need.need_id returning * into v_need;
  end if;

  v_reply := jsonb_build_object('kind', 'ok', 'response', p_response, 'recordedAt', app.iso(v_recorded), 'needStatus', app.need_status(v_need));
  perform app.complete_idempotency('user:' || v_uid::text, 'changeOwnInvitationResponse', p_key, v_reply);
  return v_reply;
end;
$$;

insert into app.schema_version (version) values ('20261218010000');
