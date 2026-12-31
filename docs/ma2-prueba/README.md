# Candidata de correcciones administrativas — NO PUBLICAR

Base: GitHub main b5bd8e5a8cd5731f9a32ae137c7e5ffcdd4329aa. Candidata basada en los archivos reales, fuera de main y sin cambios en Supabase. Usa los controles administrativos existentes. El SQL es deliberadamente un borrador fuera de supabase/migrations; no ejecutarlo en producción.

## Alcance
- Unificación inicial: fichas principales con teléfonos distintos, mismo tipo de venta, sin saldo/movimientos de cartera, pedidos web, invitaciones, activación, cuentas web, referencias externas del origen ni accesos de menú. Cambia referencias explícitas y de soporte, documentos cifrados, stock e historial, y archiva origen al final de una transacción. Los documentos conservan tokens y estado; no se envían mensajes.
- Reversión inicial: entrega manual individual, sin paquete/perfil de familia, sin pedido externo o soporte abierto, vigencia del proveedor activa. Una confirmación declara que se recuperó el acceso del antiguo cliente; no equivale a recuperar automáticamente el acceso desde el proveedor. Revoca documento, conserva venta y pago, guarda historial e inventario disponible. No elimina ni reembolsa pagos.
- Las restricciones son deliberadas para no liberar cuentas inseguras ni mover saldos o portales.

## Verificación de esta entrega
- 9 pruebas de integración simulada del código TypeScript de servidor ejecutadas con Node 24; 9 aprobadas (opsDB, cifrado y documentos simulados).
- 8 previas del modelo independiente; no sustituyen pruebas de PostgreSQL.
- Sintaxis JS tras eliminar tipos validada para los tres archivos TS correspondientes.
- NO se ha ejecutado el SQL, la compilación Node 22, pruebas de navegación real en iPhone, ni pruebas del flujo contra una base de ensayo. El entorno no tiene Postgres/Supabase CLI ni dependencias del proyecto; la conexión git a github.com falló por certificado. El ZIP de continuidad anterior tiene artefactos compilados, no la fuente completa. Supabase MA2-Connect no tiene ramas de prueba.

## Bloqueos antes de publicar
1. Aplicar el parche a un checkout de la misma base y revisar diferencias si main avanzó. Validar política de Netlify para evitar despliegues automáticos.
2. Ejecutar compilación Node 22 y suite existente, más las pruebas dirigidas.
3. En PostgreSQL aislado con esquema real y datos ficticios, convertir el SQL a migración de Supabase CLI, validar roles, atomicidad, reversión por error y concurrencia. Las pruebas deben cubrir los seis documentos cifrados, solicitudes, reportes, stock y la conservación de movimientos financieros, además de bloqueo de documentos compartidos y credenciales no recuperadas. Comprobar que no quede un enlace/credencial autorizado en ninguna otra vista. Probar límites de paquete, pedido web y Cyberdoc; esta versión los bloquea.
4. Ensayo móvil con datos ficticios; verificar que no se habilita el botón para ventas históricas, que cancelar conserva todo y que una doble acción devuelve un error limpio sin duplicar.
5. Comprobar la base de producción y los seis documentos de la ficha duplicada en lectura, sin imprimir credenciales.
6. Autorización explícita final antes de cualquier migración o despliegue. No alterar otros proyectos de Supabase, no consumir créditos sin permiso, no tocar producción hasta validar.

## Retorno
No hay cambios que deshacer en producción. El SQL es borrador; preparar migración de retorno y pruebas antes de publicar.

## Ensayo de CI
La rama de ensayo ejecuta Node 22 y un PostgreSQL 17 temporal con tablas y registros sintéticos. No usa credenciales reales ni publica. Esta prueba SQL comprueba la lógica transaccional, pero no sustituye la validación de restricciones y disparadores del esquema productivo completo.
