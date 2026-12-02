# Auditoría integral de Martgor

Última actualización: 2026-12-02  
Estado: revisión inicial de solo lectura; sin cambios en producción ni datos.

## Continuidad

- Proyecto: repositorio `marlystreamm-alt/catalago-marly`; sitio `martgor.shop`.
- Producción observada: deploy `6b0fe4328ae047f8dbf55b97`.
- Base activa observada: Supabase `MA2-Connect` (`dqynxsayqpwhjtfuonyd`).
- Rama de trabajo relacionada: `fix/delivery-copy-customer-credentials-only` (PR #75, pendiente).
- Punto exacto para retomar: verificar/habilitar una copia real recuperable en un entorno aislado; después continuar la auditoría funcional módulo por módulo. No fusionar ni publicar cambios funcionales hasta completar las pruebas controladas.
- Decisiones vigentes: no crear ventas, cargos ni movimientos ficticios en datos reales; conservar ventas e historiales; no borrar registros sin analizar sus relaciones; pedir autorización antes de cambios de esquema, finanzas o acciones de impacto.

## Resumen verificado

- La base activa reporta 51 tablas públicas, 80 migraciones aplicadas y 253 filas en `stock_items`, 163 en `orders`, 997 en `stock_history` y 122 en `ma2_finance_moves`. Son conteos, no se inspeccionaron datos personales ni credenciales.
- En la base activa, las migraciones llegan a `20261202032229 ma2_publish_order_document`.
- Las revisiones automatizadas de Supabase reportan los chequeos de seguridad, rendimiento y salud como completos. Esto no equivale a probar todos los flujos de la aplicación.
- La configuración de Netlify apunta al proyecto Supabase activo. El archivo `.env` rastreado en el repositorio público apunta a otro ref (`qyotcdnnuezjkcjfijmm), que no aparece en la lista de proyectos accesibles. Solo contiene variables publicables; no se detectó una service-role key ahí. Es configuración local obsoleta o desalineada y debe confirmarse antes de editarla.
- El archivo `.env` es un riesgo de mantenimiento y confusión de entornos aunque la clave ahí sea publicable. La app publicada usa la configuración de Netlify, no se debe asumir que el archivo es la fuente de producción.

## Hallazgos por prioridad

### P0 — Integridad y recuperación

1. **No hay evidencia de una copia real recuperable.** El código de respaldo exige `MA2_BACKUP_MODE=live` o `synthetic`; esa variable no está configurada en Netlify. La carpeta de Drive configurada no mostró archivos. Los tests existentes prueban cifrado y recuperación con datos sintéticos, no una restauración del respaldo real de Martgor.
2. **El alcance del snapshot no incluye todas las tablas.** El snapshot abarca 44 de las 51 tablas. Faltan `ma2_customer_identity_uses` (registro de uso de identidad), además de `push_subscriptions`, `menu_backups`, `admin_sessions`, `app_backups`, `ma2_customer_sessions` y `ma2_customer_limits`. Algunas parecen datos temporales o copias recursivas; la omisión de `ma2_customer_identity_uses` requiere decidir si forma parte del respaldo/auditoría. No se cambiaron ni borraron datos.
3. **La recuperación en una base aislada aún no se probó.** El código contiene validación de hashes, partes y descifrado; el test cubre round-trip sintético. Falta recuperar una copia real en un destino desechable sin tocar producción.

### P1 — Seguridad

1. **Protección de contraseñas filtradas desactivada en Supabase Auth.** Supabase recomienda activar la comprobación contra contraseñas comprometidas. Esto afecta altas y cambios de contraseña débiles; no se cambió la configuración.
2. **RLS sin políticas en tablas de backend.** Supabase informa 23 hallazgos de “RLS enabled, no policy” (el listado muestra hasta 20 tablas). Las tablas listadas incluyen clientes, sesiones, stock y finanzas. Puede ser correcto si solo acceden funciones de servidor con service role, pero debe revisarse endpoint por endpoint para confirmar que ninguna operación de cliente depende de acceso directo. No se añadieron políticas porque podría exponer datos o romper flujos.
3. **El repositorio es público y contiene `.env` desalineado.** El archivo observado solo contiene valores publicables, no una clave de servicio. Aun así, conviene retirarlo del seguimiento y dejar un `.env.example` sin valores reales, después de comprobar el flujo local y CI.
4. **Credenciales sensibles almacenadas cifradas en stock.** El esquema usa `password_cipher` y `panel_password_cipher`; no se leyeron valores. Falta completar revisión de claves, permisos de descifrado, logs y respuestas de API.

### P2 — Datos y consistencia

**Conteos agregados de solo lectura (sin exponer identificadores ni datos de clientes):**

- 26 grupos candidatos de filas de perfiles con el mismo servicio, cuenta padre, usuario y nombre de perfil (101 filas adicionales sobre una por grupo; 11 grupos mezclan estados). Todos corresponden a perfiles ligados a una cuenta padre; podrían ser duplicados reales o una representación repetida del mismo acceso. Requieren revisar historial y asignaciones. No se corrigieron.
- Las 58 referencias de stock que no apuntan a `orders.id` sí quedan vinculadas al ampliar la búsqueda: 20 coinciden con `cyberdocs_orders.cyberdocs_order_id`, 4 con `cyberdocs_orders.id` y 34 con `ma2_ops_records.id`. El primer conteo era parcial; la comprobación ampliada no detectó referencias huérfanas entre esos registros.
- 0 perfiles con padre inexistente, 0 grupos con `ma2_finance_moves.source_key` repetido y 0 clientes con más de una cuenta por `client_id`.
- Hay índices únicos de base para `ma2_finance_moves.source_key`, `ma2_recharge_events.source_key`, transferencias acreditadas y referencias de recarga pendientes. Son barreras positivas contra algunos duplicados financieros; falta revisar los flujos que generan cada clave y confirmar idempotencia bajo reintentos.


1. **Relaciones de stock parcialmente explícitas.** Existen claves foráneas para `parent_stock_id`, asignaciones de pedidos de Cyberdocs, reposiciones y algunos vínculos de cliente a stock. Otros vínculos operativos se guardan como texto/JSON (`related_order_id`, `orders.items`) o no tienen constraint; requieren revisar cada ruta de creación, renovación, liberación y reposición antes de proponer migraciones.
2. **Entregas y vigencias.** PR #75 reúne la vista y conserva acciones sobre la asignación existente; CI (tests y build) pasó y el preview está listo. No se completó aún un recorrido autenticado de extremo a extremo. No fusionar mientras esa prueba siga pendiente.
3. **Finanzas y liberación.** Las migraciones existentes registran la venta liberada en `ma2_released_stock_sales` y el evento en `stock_history`; la liberación debe seguir sin modificar movimientos ni cortes. Aún falta una prueba integral con fixture aislado y sin movimientos reales.

### P3 — Experiencia y compatibilidad

Queda pendiente inspeccionar visualmente, en escritorio y móvil, los flujos de administrador, cliente, revendedor, cliente externo y propietario de tienda; formularios, navegación, accesibilidad, exportaciones, mensajes, errores de consola, enlaces y rendimiento. No se declara auditado lo que aún no se verificó.

## Cambios realizados durante esta revisión

- Ninguna modificación a producción, esquema, inventario, finanzas, clientes ni credenciales.
- Se consultaron metadatos, migraciones, estructura de tablas y revisiones de Supabase; no se leyeron filas de clientes ni contraseñas.
- Se revisó por código el diseño del respaldo y las pruebas sintéticas existentes.
- Este documento registra el estado y el punto de continuación.

## Evidencia de pruebas disponible

- PR #75: GitHub Actions validó tests y build; preview Netlify quedó `READY`. La navegación autenticada de administrador no se probó porque requería sesión, y no se usaron credenciales de producción.
- Respaldo: tests unitarios existentes cubren cifrado, integridad por hashes, compresión/partes y round-trip sintético. No hay evidencia de una copia real ni de restauración aislada.
- Datos reales: no se ejecutaron ventas, cobros, recargas, liberaciones, renovaciones, cancelaciones ni cambios de clientes.

## Siguiente secuencia de trabajo

1. Acordar y ejecutar la primera copia real cifrada, confirmar el recibo/archivo y probar su recuperación en destino aislado.
2. Confirmar cobertura de tablas y añadir al respaldo las tablas de auditoría/control que se decida conservar, con sus pruebas; no respaldar tokens de sesión.
3. Revisar autorización/RLS y secretos de server-side por ruta y función, priorizando clientes, stock, finanzas y sesiones.
4. Inspeccionar e instrumentar pruebas controladas para ventas, renovaciones, liberar cuenta completa/perfil, reposiciones, pedidos manuales y recargas con fixtures aislados.
5. Auditar duplicados y vínculos solo con conteos/consultas seguras; entregar candidatos con relaciones antes de corregir cualquier registro.
6. Completar revisión visual/UX por dispositivo y rol; agrupar correcciones compatibles en un solo PR y deploy.
7. Actualizar este archivo con evidencias y resultados; publicar solo después de validar el conjunto.

## Pendientes de autorización o acceso

- Habilitar el proceso `live` para crear copias automáticas cifradas en la carpeta de respaldo configurada y validarlas. La variable de modo está ausente; no se activó durante esta revisión.
- Cambiar la configuración de Supabase Auth para contraseñas filtradas.
- Modificar alcance o esquema del respaldo, políticas RLS o relaciones financieras.
- Para probar vistas internas se requiere una sesión administrativa autorizada; no se solicitaron ni utilizaron contraseñas.
