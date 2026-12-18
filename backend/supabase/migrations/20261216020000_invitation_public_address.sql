-- Slice 7a: expone la dirección pública de la sede (`publicAddress`) en `api.get_invitation_action_preview`,
-- en `app.invitation_item` (`list_own_invitations` / `get_own_invitation`) y en `display` de `api.worker_claim_due_outbox`.
-- Conforme a la decisión D1 aprobada por el usuario y `solution-architect`, esta migración supera (supersedes) la
-- matriz mínima de dos campos documentada en `20261022070000_invitation_claim_display.sql`, ampliando `display` de
-- `kind = 'invitacion'` a tres campos públicos (`hospitalName`, `sitePublicName`, `publicAddress`) y manteniendo
-- excluidas `coordinates` (`latitude`, `longitude`). Sin grants ni políticas RLS nuevas.

create or replace function api.get_invitation_action_preview(p_token_hash text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_inv app.invitations;
  v_need app.needs;
  v_hospital text;
  v_site text;
  v_address text;
begin
  if app.jwt_sub() is null then return jsonb_build_object('kind', 'unauthenticated'); end if;
  if not app.is_api_technical() then return jsonb_build_object('kind', 'forbidden'); end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return jsonb_build_object('kind', 'invalid'); end if;
  select * into v_inv from app.invitations where confirm_token_hash = p_token_hash or reject_token_hash = p_token_hash;
  if not found then return jsonb_build_object('kind', 'not_found'); end if;
  select * into v_need from app.needs where need_id = v_inv.need_id;
  if v_inv.token_consumed_at is not null or v_inv.response <> 'sin_respuesta' or v_inv.validity <> 'activa'
     or app.need_status(v_need) <> 'activa'
     or v_inv.donor_id is null or not exists (select 1 from app.donor_profiles p where p.donor_id = v_inv.donor_id and p.status = 'activo')
     or exists (select 1 from app.correction_requests r where r.donor_id = v_inv.donor_id and r.type = 'eliminacion' and r.status = 'en_ejecucion') then
    return jsonb_build_object('kind', 'gone');
  end if;
  select h.public_name, s.public_name, s.public_address into v_hospital, v_site, v_address
  from app.hospitals h join app.sites s on s.site_id = v_need.site_id where h.hospital_id = v_need.hospital_id;
  return jsonb_build_object('kind', 'ok', 'hospitalName', v_hospital, 'publicSiteName', v_site, 'publicAddress', v_address,
    'intendedAction', case when v_inv.confirm_token_hash = p_token_hash then 'confirmar' else 'rechazar' end,
    'expiresAt', app.iso(v_need.expires_at));
end;
$$;

create or replace function app.invitation_item(p_inv app.invitations, p_need app.needs) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'invitationId', p_inv.invitation_id,
    'hospitalName', h.public_name,
    'publicSiteName', s.public_name,
    'publicAddress', s.public_address,
    'requiredBloodType', p_need.required_blood_type,
    'urgency', p_need.urgency,
    'instructions', coalesce(nullif(s.public_instructions, ''), app.neutral_invitation_instructions()),
    'expiresAt', app.iso(p_need.expires_at),
    'validity', case when p_inv.validity = 'activa' and now() >= p_need.expires_at then 'vencida' else p_inv.validity end,
    'delivery', p_inv.delivery,
    'response', p_inv.response)
  from app.hospitals h
  join app.sites s on s.site_id = p_need.site_id
  where h.hospital_id = p_need.hospital_id
$$;

create or replace function api.worker_claim_due_outbox(p_limit int default 10) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_items jsonb;
begin
  if app.jwt_sub() is null then return jsonb_build_object('kind', 'unauthenticated'); end if;
  if not app.is_worker() then return jsonb_build_object('kind', 'forbidden'); end if;
  if p_limit is null or p_limit not between 1 and 50 then return jsonb_build_object('kind', 'invalid'); end if;

  update app.email_outbox
  set status = 'fallido', sealed_payload = null, lease_until = null, finalized_at = now(),
      delivery_state = app.advance_delivery(delivery_state, 'fallida')
  where status = 'en_curso' and lease_until <= now() and attempt_count >= 6;

  with due as (
    select o.outbox_id from app.email_outbox o
    where ((o.status = 'pendiente' and o.next_attempt_at <= now()) or (o.status = 'en_curso' and o.lease_until <= now()))
      and o.not_after > now() and o.attempt_count < 6
    order by o.next_attempt_at, o.outbox_id
    limit p_limit
    for update skip locked
  ), claimed as (
    update app.email_outbox o
    set status = 'en_curso', lease_until = now() + interval '120 seconds', attempt_count = o.attempt_count + 1
    from due where o.outbox_id = due.outbox_id
    returning o.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'outboxId', c.outbox_id, 'kind', c.kind, 'sealedPayload', c.sealed_payload, 'attemptNo', c.attempt_count,
           'idempotencyKey', c.idempotency_key, 'notAfter', app.iso(c.not_after),
           'recipient', app.user_email(c.recipient_user_id)
         ) || case when c.kind = 'invitacion' then
           coalesce((select jsonb_build_object('display', jsonb_build_object(
                      'hospitalName', h.public_name, 'sitePublicName', s.public_name, 'publicAddress', s.public_address))
                     from app.invitations i
                     join app.needs n on n.need_id = i.need_id
                     join app.hospitals h on h.hospital_id = n.hospital_id
                     join app.sites s on s.site_id = n.site_id
                     where i.current_outbox_id = c.outbox_id), '{}'::jsonb)
         else '{}'::jsonb end
         order by c.next_attempt_at, c.outbox_id), '[]'::jsonb)
    into v_items
  from claimed c;

  return jsonb_build_object('kind', 'ok', 'items', v_items);
end;
$$;

insert into app.schema_version (version) values ('20261216020000');
