create function public.ma2_publish_order_document(
  p_id uuid, p_previous text, p_document text, p_version integer, p_request_payload text
) returns void language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  if p_version is not null then
    update public.ma2_ops_records
       set payload_cipher = p_request_payload, version = version + 1, updated_at = now()
     where id = p_id and module = 'requests' and archived_at is null
       and status <> 'cancelled' and version = p_version;
    if not found then raise exception 'El pedido cambió. Vuelve a abrir el documento.'; end if;
  end if;

  if p_previous is null then
    if p_version is null then raise exception 'Falta el pedido'; end if;
    insert into public.notification_log(id, channel, kind, status, attempt, detail)
    values (p_id, 'protected_delivery', 'delivery', 'active', 0, p_document);
  else
    update public.notification_log set detail = p_document, status = 'active'
     where id = p_id and channel = 'protected_delivery' and status <> 'revoked' and detail = p_previous;
    if not found then raise exception 'El documento cambió. Vuelve a abrirlo desde el pedido.'; end if;
  end if;
end;
$$;
revoke all on function public.ma2_publish_order_document(uuid,text,text,integer,text) from public, anon, authenticated;
grant execute on function public.ma2_publish_order_document(uuid,text,text,integer,text) to service_role;
