-- MA² / Cyberdoc: auditoría SOLO LECTURA de vínculos entre pedidos y stock.
-- Ejecutar manualmente en entorno autorizado; no actualiza ni crea registros.
-- Los vínculos por nombre, plataforma o fecha NO son prueba suficiente para asignar una cuenta.
WITH completed AS (
  SELECT id, stock_item_id, protected_delivery_id, notification_order_id
  FROM public.cyberdocs_orders WHERE status = 'completed'
), links AS (
 SELECT o.id,
   (o.stock_item_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.stock_items s WHERE s.id=o.stock_item_id)) AS direct_stock_found,
   (o.protected_delivery_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.stock_items s WHERE s.protected_delivery_id=o.protected_delivery_id)) AS delivery_stock_found,
   EXISTS(SELECT 1 FROM public.stock_items s WHERE s.related_order_id IN (o.id::text, o.notification_order_id::text, o.protected_delivery_id::text)) AS stock_reverse_found,
   (o.stock_item_id IS NOT NULL) AS has_stock_id,
   (o.protected_delivery_id IS NOT NULL) AS has_delivery_id
 FROM completed o
)
SELECT
 count(*) AS completed_orders,
 count(*) FILTER (WHERE direct_stock_found) AS direct_stock_matches,
 count(*) FILTER (WHERE delivery_stock_found) AS delivery_matches,
 count(*) FILTER (WHERE stock_reverse_found) AS reverse_matches,
 count(*) FILTER (WHERE direct_stock_found OR delivery_stock_found OR stock_reverse_found) AS any_verified_stock_reference,
 count(*) FILTER (WHERE NOT (direct_stock_found OR delivery_stock_found OR stock_reverse_found)) AS without_verified_stock_reference,
 count(*) FILTER (WHERE has_stock_id AND NOT direct_stock_found) AS broken_direct_stock_references,
 count(*) FILTER (WHERE has_delivery_id AND NOT delivery_stock_found) AS delivery_ids_without_stock_match
FROM links;

-- Listado para revisión individual: solo identificadores y estados, sin datos de clientes.
WITH links AS (
 SELECT o.id, o.status, o.stock_item_id, o.protected_delivery_id, o.notification_order_id,
   (o.stock_item_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.stock_items s WHERE s.id=o.stock_item_id)) AS direct_found,
   (o.protected_delivery_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.stock_items s WHERE s.protected_delivery_id=o.protected_delivery_id)) AS delivery_found,
   EXISTS(SELECT 1 FROM public.stock_items s WHERE s.related_order_id IN (o.id::text, o.notification_order_id::text, o.protected_delivery_id::text)) AS reverse_found
 FROM public.cyberdocs_orders o WHERE o.status='completed'
)
SELECT id, stock_item_id, protected_delivery_id, notification_order_id,
 CASE WHEN direct_found THEN 'stock_directo'
      WHEN delivery_found THEN 'entrega_vinculada'
      WHEN reverse_found THEN 'referencia_inversa'
      ELSE 'revision_manual' END AS tipo_vinculo
FROM links
ORDER BY tipo_vinculo, id;
