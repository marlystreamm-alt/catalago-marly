-- Source: definition of the 20261229063314 pair validator (read-only comparison 29/12).
-- No real row IDs or credentials. Use only with the synthetic PostgreSQL fixture.
CREATE OR REPLACE FUNCTION ma2_pares_261226.validar()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE p ma2_pares_261226.pares%ROWTYPE; a public.stock_items%ROWTYPE; b public.stock_items%ROWTYPE;
BEGIN
 SELECT * INTO STRICT p FROM ma2_pares_261226.pares WHERE OLD.id IN (disney,vix) FOR UPDATE;
 IF p.pedido IS NOT NULL THEN RETURN NULL; END IF;
 SELECT * INTO STRICT a FROM public.stock_items WHERE id=p.disney;
 SELECT * INTO STRICT b FROM public.stock_items WHERE id=p.vix;
 IF (a.business_id IS NOT NULL OR b.business_id IS NOT NULL OR a.parent_stock_id IS NOT NULL OR b.parent_stock_id IS NOT NULL
 OR a.platform IS DISTINCT FROM 'Disney Anual' OR b.platform IS DISTINCT FROM 'ViX Premium Anual'
 OR a.cost IS DISTINCT FROM 35 OR b.cost IS DISTINCT FROM 25 OR a.stock_kind IS DISTINCT FROM 'complete' OR b.stock_kind IS DISTINCT FROM 'complete'
 OR a.account_type='split_parent' OR b.account_type='split_parent'
 OR a.duration_months IS DISTINCT FROM 12 OR b.duration_months IS DISTINCT FROM 12
 OR a.starts_on_sale IS NOT TRUE OR b.starts_on_sale IS NOT TRUE) THEN RAISE EXCEPTION 'Pareja % protegida',p.numero; END IF;
 IF a.status='available' AND b.status='available' AND nullif(trim(a.related_order_id),'') IS NULL AND nullif(trim(b.related_order_id),'') IS NULL
 AND a.delivered_on IS NULL AND b.delivered_on IS NULL AND a.protected_delivery_id IS NULL AND b.protected_delivery_id IS NULL
 AND coalesce(a.client_name,'')='' AND coalesce(b.client_name,'')='' AND coalesce(a.client_whatsapp,'')='' AND coalesce(b.client_whatsapp,'')='' THEN RETURN NULL; END IF;
 IF (a.status='assigned' AND b.status='assigned' AND a.related_order_id=b.related_order_id AND nullif(trim(a.related_order_id),'') IS NOT NULL
 AND a.client_name=b.client_name AND a.client_whatsapp=b.client_whatsapp AND a.delivered_on=b.delivered_on
 AND a.protected_delivery_id IS NOT DISTINCT FROM b.protected_delivery_id
 AND EXISTS(SELECT FROM public.ma2_ops_records r WHERE r.id::text=a.related_order_id AND r.module='requests' AND r.status='completed')) IS NOT TRUE
 THEN RAISE EXCEPTION 'Usa Entregar combo con ambos accesos de la pareja %',p.numero; END IF;
 UPDATE ma2_pares_261226.pares SET pedido=a.related_order_id WHERE numero=p.numero;
 RETURN NULL;
END $function$;
