# MA² · Informe de validación del 23 de diciembre de 2026

**Decisión recomendada. Mantener cerrada la apertura general.** Esta revisión continúa en [fix/ma2-operacion-20261223](https://github.com/marlystreamm-alt/catalago-marly/tree/fix/ma2-operacion-20261223) desde 913c3996ff3e79f4d83bfc99a20118d70a186c10. Supabase, Drive y Netlify se consultaron solo en lectura. No se usaron credenciales de producción para las pruebas, no se enviaron avisos, no se contrató nada y no se publicó.

## 1. Respaldo y recuperación

El 23 de diciembre, hora de Monterrey, la bitácora de MA2-Connect sitúa el fallo de las tres capturas después de la consulta, en encrypt_and_upload. Cada primer POST de Netlify registró HTTP 499 a los 14.97 segundos. Las segundas invocaciones registraron 200 en 2.7 a 3.2 segundos. El control de duplicados puede devolver 200 sin volver a subir. Ningún recibo válido cerró el ciclo. El cierre fue a las 05:01. La notificación sí se envió al teléfono según Netlify. Alexa falló y la condición previa exigía éxito en ambos canales.

| Intento | Inicio del registro local | Estado de recuperación | Diferencia |
| --- | --- | --- | --- |
| Principal | 03:01:22.930 | 03:01:48.133 | 25.20 s |
| Reintento | 03:30:55.140 | 03:31:20.362 | 25.22 s |
| Alternativo | 04:01:26.040 | 04:01:52.433 | 26.39 s |

El 499 identifica el cierre de la conexión del llamador. Los registros posteriores demuestran que el proceso alcanzó a informar el fallo. No prueban que la función se detuviera a los 15 segundos. El código anterior agrupaba cifrado, red y rechazo del receptor en una misma etapa. Los registros disponibles no revelan la excepción interna exacta. No hay base para atribuirla a cuota, contraseña o caída de Google.

Drive mostró 92 archivos en la carpeta de respaldos. El último lote con cuatro partes y manifiesto visibles es del 17 de diciembre, prefijo 6351937. De la primera parte al manifiesto transcurrieron 30.38 segundos, sin contar la preparación previa. Otro lote del 17 tenía solo tres de cuatro partes. No aparecen archivos del 23. El último cierre diario marcado completo en la bitácora es del 15. La existencia del manifiesto del 17 no certifica su integridad. No se descargaron archivos de clientes.

La [documentación de Netlify](https://docs.netlify.com/build/functions/configuration/) indica 30 segundos para tareas programadas y 15 minutos para segundo plano. La operación secuencial ya puede exceder la primera ventana. Se preparó un envío opcional a segundo plano, con firma, vigencia de dos minutos, control de fase y registro de intento único. HTTP 202 solo confirma la cola. Se registran etapa, parte, duración y código HTTP sin URL, secretos ni contenido. La opción MA2_BACKGROUND_BACKUP queda apagada por defecto. No activarla sin confirmar límites del plan y costo de las invocaciones.

**Para cerrar el diagnóstico**, revisar las ejecuciones de Apps Script de 09:01, 09:31 y 10:01 UTC del 23, incluidos errores, duración y cuenta de destino. Contrastar con las trazas nuevas en una prueba autorizada. Comprobar el lote 6351937 con el verificador privado existente, sin restaurar sobre producción. Si no valida, conservarlo e intentar el anterior. Preservar los lotes completos antes de que opere la retención.

## 2. Compilación y evidencias reproducibles

| Control | Resultado |
| --- | --- |
| Fuente | Comparación de hashes Git de src, public, netlify y migraciones con el commit de partida antes de editar |
| npm ci --ignore-scripts --no-audit --no-fund | Dependencias del lock instaladas localmente |
| npm run build | Código 0. Vite 8.2.1, cliente 2300 módulos en 4.18 s, servidor SSR 428 en 4.65 s |
| node_modules/.bin/tsc --noEmit --pretty false | Código 0 tras corregir errores de tipos, navegación y limpieza de efectos |
| node --test --test-name-pattern='launch:' tests/launch-dispatch.test.mjs tests/customer-portal.test.mjs | 2 de 2 pruebas nuevas aprobadas |
| node --test tests/backup-transport.test.mjs tests/backup-multipart.test.mjs | 10 de 10 aprobadas tras instrumentar las transferencias |
| node scripts/verify-launch-isolated.mjs | Código 0. PostgreSQL PGlite 0.3.16 en memoria, 115 migraciones con precondiciones, integración de invitaciones, agenda y recuperación |
| git diff --cached --check | Sin errores de espacios |

También se compiló con Node 22.24.0, la rama mayor configurada en Netlify. Código 0, cliente en 4.02 s y servidor en 4.99 s. Se generó .netlify/v1/functions/server.mjs. Las pruebas locales y la primera compilación usaron Node 24.24.0. Vite avisa de paquetes del cliente mayores de 500 kB y resolución de rutas redundante. Las pruebas no incluyen Safari físico, el envío de correos o WhatsApp, el receptor real ni un Echo. No se repitió la batería completa anterior.

## 3. Esquema y seguridad

El primer intento desde una base vacía reveló dependencias históricas ausentes. El script prepara roles, extensiones, tablas mínimas de Storage, esquema ma2_private, columnas heredadas de stock, tablas de entregas protegidas y un producto ficticio para la migración piloto. Se ejecutaron los archivos SQL sin reescribirlos. El resultado valida esta base de prueba con precondiciones, no una instalación vacía autónoma ni una copia exacta de producción.

Migraciones que se deben comparar con el esquema real antes de autorizar el cambio:

- 20261214193000_ma2_public_catalog_projection.sql y 20261214233000_ma2_daily_operations.sql proceden del mantenimiento. Varias funciones ya existían. No aplicar de nuevo a ciegas.
- 20261219120000_ma2_customer_invitations.sql crea invitaciones con permisos del servidor.
- 20261223170000_private_planner.sql crea la agenda privada y su exportación con ambas rutas de respaldo.
- 20261223183000_planner_reminders.sql es nueva en esta revisión. Añade series, horarios, marca de aviso, índice y función de reserva de recordatorios.

Se comprobó la expiración en 24 horas, revocación, sustitución, consumo único, versión de contacto, correo ocupado sin perder el enlace, contacto archivado, conservación de saldo y compra anterior. El token viaja en el fragmento, se limpia del navegador y se almacena como resumen. El servidor valida la sesión y el contacto. Se probó el panel con dos clientes simulados y dos ámbitos comerciales, incluso enviando un identificador de cliente ajeno. Se añadió el filtro de tienda al consultar una compra para incidencias. El ensayo de interfaz de servidor usa un adaptador simulado y el de transacciones usa PostgreSQL local.

No se añade PIN. El enlace y el número de WhatsApp no demuestran control del correo. Enviar exclusivamente a un número verificado y revocar si hay duda. Antes del piloto, probar con dos cuentas controladas las sesiones reales, el acceso directo a entregas y la recuperación del correo. No comunicar que el buzón fue verificado.

## 4. Agenda y avisos

Se añadieron recurrencias diaria, semanal y mensual, con 2 a 52 fechas por serie. Se genera el lote completo en una inserción. El cierre de una actividad conserva las demás pendientes. Los meses cortos se ajustan sin perder el día original. Se probó 31 de enero, 29 de febrero y 31 de marzo de 2028, además de los cambios de año. El contenido se cifra. Se verificaron lectura, aviso de las 08:15, cierre individual, omisión de completadas y reserva única incluso al ejecutar dos veces el selector.

Los avisos usan el proceso de 15 minutos ya existente y la zona de Monterrey. MA2_PLANNER_REMINDERS=enabled requiere aprobación y revisar dispositivos activos. Los avisos agregados no contienen nombres ni títulos. Las tareas se reservan antes del envío para evitar duplicados. Una reserva no acredita recepción. Si todos los canales fallan, queda advertencia sin reintento automático del mismo aviso. Fuera de horario se difiere dentro del mismo día. No hay recuperación automática al día siguiente.

La recuperación aislada exportó dos rutas, cifró y descifró una muestra en tres partes, rechazó una parte faltante y una clave incorrecta y reconstruyó 60 tablas con 13 filas sintéticas en el esquema verification. Se comprobó la igualdad del contenido y el descifrado de una tarea recuperada. La prueba reconstruye datos sobre estructuras conocidas, no usuarios Auth, objetos de Storage, índices ni claves de producción.

## 5. Alexa

Los registros del día contenían ocho fallos de Echo y siete del canal de la app con HTTP 500 y ALEXA_TRIGGER_FAILED. [Voice Monkey](https://voicemonkey.io/apis/alexa-text-to-speech) lo describe como un fallo de Alexa aguas arriba. No prueba falta de saldo ni clave inválida. Su tarifa gratuita publicada contempla cinco altavoces y 200 solicitudes mensuales, una por altavoz. Un aviso diario a un altavoz consume hasta 31 por mes, sin contar otros avisos. El plan real y el saldo disponible de MA² no se comprobaron.

Comprobar la disponibilidad de la habilidad en la cuenta mexicana, vinculación de Amazon y Voice Monkey, dispositivo Speaker y rutinas del canal seleccionado. El botón y el resumen matutino son salidas. Preguntar a Alexa requiere una habilidad con endpoint autenticado y [vinculación de cuenta](https://developer.amazon.com/en-US/alexa/alexa-skills-kit/get-deeper/account-linking-api). Los [recordatorios nativos](https://developer.amazon.com/en-US/docs/alexa/smapi/alexa-reminders-api-reference.html) requieren consentimiento. No se habilitaron funciones de pago, no se generaron llamadas de voz y no se garantiza costo cero para una integración bidireccional.

## 6. Conciliación de vigencias

Consulta agregada de la tienda principal con fecha de corte 23 de diciembre de 2026, usando vencimientos anteriores al día de corte.

| Unidades distintas | Fecha fija vencida | Proveedor vencido |
| --- | --- | --- |
| 3 completas sin padre | Sí | No |
| 2 perfiles vinculados | Sí | Sí |
| 1 completa sin padre | No | Sí |

Son seis unidades en revisión. El primer recuento medía únicamente completas sin padre con fecha fija vencida. Los perfiles con ambos indicadores se cuentan una sola vez. La fecha de proveedor se hereda de la cuenta madre si el perfil no tiene una propia. No se liberó ni modificó ninguna unidad.

## 7. Publicación y reversión

1. Antes de autorizar, registrar ID del despliegue estable, SHA de producción y configuración de funciones sin copiar secretos. Confirmar una copia recuperable y preservar su manifiesto, claves y versión del esquema. Comparar las migraciones contra las funciones, permisos y columnas existentes. Si hay divergencias, detener la publicación.
2. Ensayar en entorno aislado con Node 22, dos clientes de prueba, Safari de iPhone, permisos, avisos y una compra de prueba por cliente. Confirmar que las funciones de segundo plano son compatibles con el plan y no ocasionan gasto. Si no se confirma, mantenerlas apagadas.
3. Con autorización de esquema, ejecutar solamente las migraciones ausentes revisadas en el orden indicado. Conservar las tablas y funciones anteriores. Validar permisos y ambas rutas de exportación. Registrar el resultado de cada paso.
4. Con autorización independiente para publicar, preparar y revisar la comparación completa contra producción. Desplegar una versión identificable con avisos y segundo plano apagados. No habilitar invitaciones antes de la migración. Comprobar el ingreso administrativo y el aislamiento entre clientes antes de aceptar compras.
5. Habilitar MA2_PLANNER=enabled solo después de comprobar la inclusión de su tabla en la copia. Activar cada canal por separado, únicamente tras verificar permisos y cuota. Probar una ejecución sintética autorizada, recuperar su manifiesto y contrastar cantidades. Observar el ciclo nocturno hasta el cierre. Abrir primero a un cliente controlado.
6. Ante historial cruzado, cobro repetido, pérdida de acceso, fallo de recuperación o avisos duplicados, pausar nuevas operaciones, desactivar los canales afectados y registrar hora e identificadores sin datos privados. Restaurar en Netlify el despliegue estable previamente registrado. Confirmar que no sigue ejecutándose un trabajo en segundo plano antes de reintentar.
7. Conservar todas las tablas y movimientos. No ejecutar DROP, borrar ventas ni restaurar una base antigua sobre ventas nuevas. Si se revierte a código sin agenda, preservar una exportación separada de la agenda porque el alcance antiguo no la incluye. Cualquier corrección de datos necesita conciliación y autorización específica. Revalidar accesos, saldos, pedidos y siguiente respaldo antes de reabrir.

## 8. Archivos de esta revisión

- netlify/functions/ma2-copy-background.mjs
- netlify/functions/martgor-backup-alternate.mjs
- netlify/functions/martgor-backup-retry.mjs
- netlify/functions/martgor-daily-backup.mjs
- netlify/functions/order-reminders.mjs
- scripts/verify-launch-isolated.mjs
- src/components/workspace/agenda.tsx
- src/components/workspace/insights-panels.tsx
- src/components/workspace/seller-workspace.tsx
- src/integrations/supabase/types.ts
- src/lib/backups/background.server.mjs
- src/lib/backups/backup-multipart.server.mjs
- src/lib/backups/backup-transport.server.mjs
- src/lib/customer/customer.functions.ts
- src/lib/customer/identity-client.ts
- src/lib/customer/order-management.functions.ts
- src/lib/notify/notify.server.ts
- src/lib/planner/agenda.functions.ts
- src/lib/planner/period.ts
- src/routes/$slug.tsx
- src/routes/acceso.tsx
- supabase/migrations/20261223183000_planner_reminders.sql
- tests/customer-portal.test.mjs
- tests/launch-dispatch.test.mjs
- docs/operacion/validacion-y-reversion-20261223.md
