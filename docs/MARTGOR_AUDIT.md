# Auditoría integral de Martgor

Última actualización: 2026-12-03, hora de Monterrey  
Estado: altas de servicios separadas y Martgor Piloto publicada. Contratación pública en «Próximamente».

## Protocolo permanente de continuidad entre cuentas de ChatGPT Work

Este protocolo se aplica al iniciar y al cerrar cada sesión de desarrollo de Martgor.shop, desde cualquiera de las dos cuentas.

1. **Sincronizar antes de editar.** Consultar las referencias remotas de GitHub, actualizar el entorno de trabajo con la versión más reciente de la rama pertinente y leer la última versión remota de este archivo. Si el entorno tiene cambios locales o trabajo de otra sesión, conservarlos y usar una rama o un directorio de trabajo separado para revisar la versión remota.
2. **Revisar los avances compartidos.** Consultar commits recientes, ramas activas, PR abiertos y fusionados, verificaciones y despliegues disponibles de ambas cuentas. Comparar los commits de las ramas pendientes con `main` y revisar los archivos afectados antes de decidir qué queda por hacer. Usar la evidencia actual de GitHub, Netlify y esta bitácora. Los informes y conversaciones anteriores sirven como contexto histórico.
3. **Confirmar producción.** Consultar en Netlify el despliegue activo de `martgor.shop` y registrar su identificador y SHA. Comparar ese SHA con `main` y con los avances anotados aquí. Si hay diferencias, verificar si corresponden a documentación, código pendiente de publicar, un despliegue fallido o una versión activa distinta. Resolver la discrepancia antes de editar o publicar.
4. **Continuar solo los pendientes reales.** Dar por completadas las mejoras de cualquiera de las cuentas cuando se confirme su estado. Reutilizar las evidencias de pruebas existentes y repetirlas solo con un motivo concreto, como cambios en el código, una regresión o falta de evidencia para el entorno actual. Diferenciar trabajo en rama, cambios integrados, cambios publicados y resultados verificados.
5. **Preservar el trabajo concurrente.** Conservar los cambios, commits y ramas de ambas cuentas. Evitar restauraciones, sobrescrituras y reescrituras de historial como forma de sincronización. Volver a comprobar la punta remota y los archivos afectados antes de integrar o publicar. Si aparece un avance nuevo, incorporarlo conservando el historial y adaptar el trabajo pendiente a esa versión.
6. **Guardar el punto de reanudación.** Actualizar este archivo en GitHub con los commits, ramas o PR, el despliegue real, las pruebas, los bloqueos y el próximo paso concreto. Mantener la continuidad incluso si un pendiente queda bloqueado y avanzar con los demás trabajos autorizados. Usar los recursos existentes, sin contratar servicios, comprar créditos ni generar gastos adicionales.

## Continuidad entre cuentas de Work

### Separación de servicios y piloto comercial

- **Producción actual:** `f6dd0d2054b5a2bf906382f69d9537a4bb9ebcfb`, PR #105, GitHub Actions #237 y Netlify `6b113858c1bd90f0a7544735`. Supabase registró `20261203093714 private_shop_provisioning`. Las operaciones de alta y renovación son exclusivas del servidor y se confirmó el bloqueo de perfiles de otra tienda.
- Se creó **Martgor Piloto** en `/tienda/martgor-piloto-comercial`. Supabase confirmó cero secciones opcionales, productos, unidades de inventario, clientes, compras, documentos, cuentas financieras y renovaciones. El importe contratado es cero. Se autorizaron para revisión el inventario, entregas protegidas, clientes y compras, solicitudes y reportes de clientes, abonos manuales, finanzas, documentos, personalización y colaboradores. Catálogo, menú y directorio requieren autorización cuando se vayan a revisar. La piloto anterior no se modificó.
- El navegador mostró el portal propio de Martgor Piloto y su formulario de acceso del comprador. El portal de contratación sigue en «Próximamente». Dos sesiones ficticias del servidor verificaron suspensión independiente, contraseña inicial y cierre de sesión. Falta la revisión autenticada completa en iPhone. La propietaria aún no tiene credenciales emitidas. En Tiendas contratadas y servicios → Martgor Piloto → Acceso de propietario puede generar una clave temporal y establecer su contraseña en `/acceso`.


- Arquitectura anterior: `menu_businesses` era simultáneamente el registro de contratación, titular y contenedor de `menu_spaces`. `menusSaveBusiness` inicializaba un catálogo y producto de ejemplo en todas las altas. La antigua piloto `martgor-piloto` tiene 54 productos heredados y conserva sus datos, enlaces, permisos y contratación. La aprobación de solicitudes de planes antiguas y el aprovisionamiento de una tienda comercial nueva se mantienen identificados por separado. «Quiero mi propia tienda» conserva «Próximamente».
- Alta explícita de tienda, catálogo, menú o directorio desde Tiendas contratadas y servicios. Las tiendas comerciales nuevas reciben un identificador y un registro vacío, permisos denegados por defecto, apariencia sin marca heredada y acceso al mismo menú visual de MA². Los tres servicios independientes inicializan únicamente su propia sección. Los registros anteriores conservan su tipo sin reclasificación. En un negocio nuevo las secciones de catálogo, menú y directorio requieren autorización separada.
- Se reutilizan los módulos que ya resuelven el ámbito de la sesión en el servidor: inventario, entregas protegidas, vigencias, clientes y compras web, solicitudes, reportes de clientes, abonos manuales, finanzas y cortes, Bóveda de documentos, apariencia y colaboradores. El propietario puede conceder un subconjunto de sus permisos a colaboradores; Finanzas y la administración de colaboradores quedan reservadas al dueño. Controles de autorización adicionales para las rutas de catálogo, inventario, abonos y reportes. La baja o vencimiento impide abrir operaciones y documentos de la tienda. La renovación, su pago confirmado y la reactivación de contratación se registran en una transacción separada de las finanzas de la tienda.
- La sesión de propietario y colaborador identifica su tienda en el registro de sesión y no es sesión de la superadministradora. La clave temporal de propietario para tiendas nuevas dura 24 horas y exige cambio antes de ingresar. Las sesiones anteriores del panel de propietario se cierran una vez al pasar al nuevo formato. Las relaciones de secciones, categorías y perfiles se comprueban en la base. Las restricciones nuevas no reescriben enlaces históricos.
- Las pruebas nuevas comprobaron permisos iniciales, delegación limitada y dos negocios ficticios en PostgreSQL aislado, además de diferenciar los tres servicios independientes, rechazar referencias cruzadas y verificar el registro de renovación en el contrato correspondiente. Las pruebas autenticadas completas de cada módulo y la revisión desde un iPhone real no se declaran completadas.
- **Pendientes de paridad y separación:** Soporte avanzado de inventario, reposiciones/garantías automatizadas, proveedores y saldo a favor, Cyberdoc, recargas automáticas, precios de revendedor por tienda, métodos de pago e integraciones, avisos por tienda y restauración integral por negocio. Estos flujos conservan su implementación actual para MA² y quedan pendientes de adaptar, no se exponen a tiendas nuevas a través de controles ficticios. Los respaldos globales existentes incluyen los negocios y sus tablas principales; la restauración individual del conjunto completo todavía requiere validación. La ruta histórica de solicitudes y licencias permanece intacta y debe integrarse antes de abrir la contratación pública.

### Reposiciones, garantías y saldo de proveedores

- **Publicación anterior:** `68fd6e953ac4924ce07f660a6365912192f2977d`, PR #104, GitHub Actions #233, Netlify `6b11321616257e35b545437f`. La vista previa pasó. El dominio y la URL del despliegue sirvieron la misma versión y «Próximamente». Supabase registró `20261203091032 support_provider_workflows` y confirmó que el listado de candidatos y los movimientos de proveedor requieren acceso de servidor.
- La inspección comprobó respuesta HTTP 200 en portada, Cuenta, Mi catálogo, Acceso, Plataforma y Contratar. El chequeo de TypeScript quedó limpio en las fichas y funciones modificadas. Persisten errores de tipos en módulos preexistentes ajenos a este lote, entre ellos compras, stock y tiendas.


- Se conserva el recorrido publicado en #103. Reemplazar permite asignar una unidad disponible de Stock o preparar una entrega protegida con credenciales nuevas. Stock exige la misma variante, modalidad y duración, y cobertura de la vigencia original. La unidad se asigna una sola vez, sin venta nueva y con el caso original bloqueado. La entrega de reemplazo se comparte desde Soporte; no se reescribe el pedido histórico.
- Proveedores conserva su saldo previo y reúne garantías, condiciones, abonos y consumos confirmados en la ficha existente. Los movimientos requieren importe y referencia, quedan en historial cifrado y no impactan saldos de clientes, Caja ni Finanzas. El caso de garantía solo puede acreditar un abono. El consumo se registra manualmente al confirmarlo.
- El borrador de WhatsApp se genera con los datos de la cuenta reportada y siempre queda disponible para revisión. El formato compartido recuperado de Monky y Román usa P./C., falla y correo; los días, fecha inicial y reglas pueden configurarse por proveedor. La contraseña requiere habilitación individual, y Copiar ficha la excluye. No se recuperó el texto literal de Yasmin ni condiciones individuales completas; su plantilla está editable, con un formato general de partida. Los plazos particulares solo se muestran cuando hay regla registrada y fecha original.
- Inspección dirigida de flujos administrativos: separación de pedidos, trámites y asignaciones ya publicada en #102. Celular, Echo y app Alexa aparecen habilitados en producción y aún no registran envíos posteriores a #102 en la última consulta. Se corrigieron las etiquetas de retirada fuera de Clientes y los datos de contacto que recibe la lista unificada de pedidos. La revisión visual autenticada de iPhone queda con la administradora. No se enviaron mensajes, modificaron clientes reales ni repitieron pruebas de activación por correo.
- Pruebas nuevas: formato, privacidad del borrador, garantía y cálculo en centavos. En PostgreSQL aislado se verificaron selección, rechazo de una unidad obsoleta, asignación de reposición, conservación de la venta, deduplicación del abono y registro del consumo. La migración y la publicación quedaron verificadas por separado.

### Panel, Clientes y Soporte de inventario

- **Publicación anterior:** `ffe2f473e8f99d1e7ace599513587e4396594066`, PR #103 y Netlify `6b112e56df0c8bbd214518d1`. El dominio y el enlace del despliegue sirvieron la misma versión. La contratación pública siguió en «Próximamente». Supabase registró `20261203085432 compact_customer_and_support` y confirmó el bloqueo de stock activo y las operaciones de Soporte limitadas al servidor.
- La comprobación posterior a la publicación fue de la página pública y de los permisos de la base. El recorrido visual autenticado en celular y la primera evidencia cargada desde un equipo autorizado quedan pendientes. Las pruebas de datos se hicieron en una base aislada.

- Inicio conserva un indicador compacto del respaldo. Distingue estados pendientes de un fallo confirmado. Bóveda de documentos y Métodos quedan como opciones independientes del menú lateral.
- Clientes tiene cuatro secciones separadas. Abonos opera sobre la ficha, incluso sin acceso web. Configuración cambia el método de acreditación sin tocar el libro de saldo. Los avisos bancarios de clientes en modo manual quedan para revisión. El método automático conserva la regla de coincidencia exacta.
- Se puede reportar una cuenta desde Stock, Entregas, Vigencias, Historial del cliente y la ficha de Proveedor. Soporte guarda una copia cifrada de los datos e historial originales. Bloquea la venta y liberación mientras esté abierto, separa las decisiones de cliente y de proveedor y admite evidencia interna cifrada de hasta 3 MB por archivo. Una reposición genera una entrega protegida. Cerrar por falta de servicio reutiliza la regla de Vencidas y conserva el importe y vigencia originales. El saldo confirmado por un proveedor se anota en el caso; no se acredita como movimiento financiero automáticamente.
- Validación local con datos ficticios: compilación, siete pruebas de navegación, historial y alcance, más la prueba SQL de reintentos, bloqueo, entrega protegida, resolución y acreditación manual y automática. El SQL se ejecutó en PostgreSQL aislado con el esquema necesario para estos recorridos. No modifica clientes, ventas ni saldos reales. GitHub Actions #230 y la vista previa de Netlify pasaron.
- Continúan en la bitácora los pendientes ajenos a este lote. Activación por correo permanece validada por la administradora.

### Verificación operativa del 3 de diciembre

- Netlify mostró solicitudes HTTP 499 para el respaldo y una falla en la fase de lectura de la base. Supabase registró dos fallas y posteriormente confirmó el respaldo cifrado a las 03:02:44 de Monterrey. En la carpeta privada de Drive aparecen un manifiesto y las tres partes cifradas del mismo lote. Solo se consultaron los metadatos. La restauración completa sigue sin verificarse.
- A las 00:30 se generaron cuatro reportes provisionales (diarios del 1 y 2 de diciembre, semanal al 29 y mensual al 30 de noviembre). El corte automático de Caja del 2 de diciembre sigue pendiente de confirmar.
- El programador devolvió HTTP 200 y el lector bancario registró su revisión a las 03:10 sin error. No se encontraron nuevos avisos bancarios ni movimientos nuevos con vínculo bancario. El registro disponible no fecha los cambios de vínculo en movimientos ya existentes.
- Hubo cero tiendas elegibles en cada umbral de 5, 2 y 1 días y cero avisos de vencimiento creados. La revisión no forzó ejecuciones ni envíos.

### Punto de reanudación

- **Publicación anterior:** `5e785141909c00ed6120d06e92bd5a1f18a5c677`, Netlify `6b1126809f7bb2a602e50da4`, PR #102, GitHub Actions #228 y vista previa correctas. El dominio sirve la misma versión y mantiene «Próximamente» para nuevas contrataciones. Las pruebas cubrieron la clasificación de encargos, el rechazo de reserva para un trámite, los reintentos de entrega, la reutilización de suscripciones push y los destinos Alexa separados. Los dispositivos y rutinas existentes no se modificaron desde producción. No se enviaron correos ni alertas de prueba. La primera recepción real de los nuevos avisos y la restauración completa de PostgreSQL siguen pendientes de observarse.

- **Activación:** validada por la administradora. No reabrir pruebas ni crear usuarios de prueba salvo un cambio que afecte el flujo.
- **Separación de Pedidos:** Agregar distingue solicitud de trámite, entrega manual de un producto fuera del inventario y asignación a cliente externo desde Stock. El filtro permite separar los tipos. Los trámites se entregan sin reservar un perfil o cuenta. La lista y el servidor rechazan vincular inventario a los encargos, conservando las operaciones históricas.
- **Avisos:** se conserva Web Push a dispositivos autorizados y se añade el aviso directo de fallo de respaldo y un recordatorio de stock a las 08:00 de Monterrey dentro del horario de avisos. Incluye el conteo de plataformas bajo el mínimo configurado y queda limitado a un envío programado al día. Las preferencias del Echo y de la app Alexa son independientes por evento y respetan el horario y la cuota existente. Las nuevas rutinas de Alexa permanecen desactivadas por defecto. El escalamiento de pedidos sin atender usa el celular y el destino Alexa elegido, sin duplicar un recordatorio ya procesado en el mismo ciclo. Se conservaron las suscripciones a push con la misma llave y se excluyeron las bajas confirmadas del aviso de revisión de stock.
- **Respaldo:** se confirmó que el modo de producción es real y que la clave sigue configurada como secreto. El proceso programado de las 03:00 y su revisión posterior siguen vigentes. El manifiesto y las partes ya se localizaron en Drive. La comprobación de una restauración real continúa pendiente de disponer de un PostgreSQL aislado con esquema compatible y acceso autorizado a la clave de la copia. No usar producción como destino de restauración.


- **Regla permanente de vigencias:** Renovó mantiene la asignación y sincroniza la vigencia con la entrega vinculada. Liberar requiere verificar acceso y fecha futura, conserva la venta con su vínculo y devuelve la unidad a Disponibles. Sin suscripción cierra la entrega y pasa la cuenta a Vencidas aunque exista una fecha futura del proveedor. Los importes, fechas de venta y saldos se conservan. Las acciones en Stock y Vigencias usan las mismas transacciones. Los pedidos antiguos no se asocian a una venta nueva solo por compartir la unidad. La prueba dirigida incluye cambios de estado, historial, rechazo de reintentos y separación de tiendas.

- **Producción activa:** `7cef9f2043b29c8c56188e6a8751afe5ffe033ba`, Netlify `6b1120ed2459b2be06e0a718`, PR #101, GitHub Actions #223 y vista previa correctas. El dominio sirve la misma versión que el despliegue de Netlify. Supabase registró la migración `20261203075722 unify_stock_renewal_outcomes`. Las operaciones de renovación y liberación están limitadas al servidor. Las transiciones y el historial se validaron con datos ficticios en PostgreSQL aislado. No se cambiaron cuentas, ventas ni saldos reales para comprobar la publicación. Se conservan las plantillas compartidas del PR #100, la contratación en «Próximamente» y el ajuste del selector. Falta confirmar el selector en Safari de iPhone real.
- **Esperar datos de la usuaria:** contraseña confirmada de Universal+ de David, vigencia de Max Platino, referencias bancarias del lote del 2 de diciembre. Mantener los registros existentes y separar la conciliación de las entregas ya confirmadas.
- **Restauración:** la conexión de Drive ya lista un manifiesto y tres partes cifradas del 2 de diciembre. Falta confirmar el alcance y recuperar los archivos con la clave en un entorno autorizado. Después, cargar la copia con el esquema y restricciones de PostgreSQL aislado. Todavía no se comprobó la restauración real ni se abrió contenido protegido histórico.
- **Esperar condición operativa:** observar el primer aviso de vencimiento de una tienda elegible. La última revisión confirmó actividad del programador y cero tiendas elegibles.
- **Plantillas compartidas:** el diálogo de avisos guarda cada plantilla cifrada por tienda. La cuenta principal recupera las plantillas de navegador como alternativa cuando aún no existe una versión compartida para ese tipo. Guardar desde ese dispositivo convierte la plantilla elegida en configuración de la tienda. Los propietarios de otras tiendas acceden desde las acciones del inventario asignado. El código reutiliza el diálogo y el registro respaldado de configuración. Las pruebas aisladas comprobaron lectura en una segunda sesión del mismo ámbito, separación entre dos tiendas y MA², y rechazo de acceso de equipo a la configuración.
- **Ejecuciones del 3 de diciembre:** cuatro cortes se registraron a las 00:30 de Monterrey (dos diarios, uno semanal y uno mensual). El lector de correos bancarios registró una revisión a las 01:40 sin error. No hubo nuevos avisos bancarios en la ventana consultada, por lo que no se observó una conciliación nueva. No había tiendas elegibles a 5, 2 o 1 días. Se programó una revisión única a las 03:15 de Monterrey, después de la tarea programada de respaldo.


- **Producción:** [Martgor en Netlify](https://app.netlify.com/projects/martgor), despliegue `6b1116c5400d8e4ca986b6a2`, estado `ready`, publicado a las 01:14 de Monterrey desde `b33a9b0c0e26789765a3df51092569ec80633eee`.
- **Supabase:** proyecto activo MA2-Connect. El listado devolvió 57 tablas públicas y 92 migraciones. Última migración registrada `20261203042933 shop_finance_permission`. Las consultas de esta revisión fueron de solo lectura.
- **Ya resuelto:** Max Platino fue agregado al inventario según confirmación de la usuaria. El PR #98 mantiene la contratación pública en «Próximamente» con el control administrativo existente apagado. Se comprobó ese texto en la respuesta pública de `/plataforma`; `/contratar` respondió HTTP 200 y resuelve la disponibilidad después de cargar su configuración. Entregas y Vigencias (#75 y #80), requisitos por producto, identificación de clientes, acceso administrado por correo (#96) y permiso financiero por tienda (#97) ya tienen avances publicados, detallados en el historial.
- **Esperando datos de la usuaria:** entrega de Universal+ y confirmación de vigencia de Max Platino. Mantener ambos pendientes y reutilizar el inventario existente de Max Platino.
- **Aviso de respaldo publicado:** [PR #99](https://github.com/marlystreamm-alt/catalago-marly/pull/99). Antes de fusionar, una sesión administrativa validada por el servidor local con Supabase simulado mostró el estado sin resultados y comprobó el ancho del aviso a 320, 390 y 1280 píxeles. Se verificó el SHA del despliegue de producción en Netlify. Pasaron 184 pruebas y la compilación.
- **Respaldo y restauración:** la programación sigue a las 03:00 de Monterrey (`0 9 * * *` UTC). En la ventana de 02:58 a 03:05 del 2 de diciembre, Netlify registró una respuesta 200 de la función. Aún no había filas de resultado en Supabase durante esta revisión, y la siguiente ejecución del 3 de diciembre todavía no vencía. El SQL instalado referencia 54 tablas públicas y el RPC de snapshot está disponible para el rol de servicio y bloqueado para el rol anónimo. La carpeta visible desde esta conexión de Drive no devolvió archivos. El HTTP 200 y la cobertura del SQL no son un recibo de una copia. Próximo paso: desde la sesión de la cuenta propietaria, cotejar el resultado programado, el manifiesto y las partes privadas del destino activo. Tras confirmar la versión de 54 tablas, usar la clave en su entorno seguro para validar integridad y cargar una copia en PostgreSQL aislado con esquema y restricciones, verificando conteos y relaciones. La restauración anterior de 48 tablas en SQLite sigue siendo evidencia parcial. No se crearon recursos, ni se ejecutó una restauración real ni se escribió en la base de producción en esta revisión.
- **Calculadora:** la adaptación del [PR #1](https://github.com/marlystreamm-alt/catalago-marly/pull/1) se publicó en `db6d113`. Está en Finanzas → Calculadora. Conserva la misma clave de almacenamiento local y carga su código al abrirse. Una sesión administrativa local con una cotización ficticia previa comprobó lectura, edición y persistencia. El PR original se cerró después de confirmar el despliegue de la adaptación.
- **Activación de clientes por correo:** confirmada y validada por la administradora el 3 de diciembre. Se conserva el funcionamiento confirmado y la rama del PR #44 como referencia. No se solicitaron enlaces, no se crearon usuarios ni se tocaron cuentas reales en esta revisión. Solo repetir la prueba si un cambio posterior afecta el flujo.
- **Selector de vigencia:** `db6d113` impone un ancho de pista flexible a la tarjeta y aplica apariencia controlada al input nativo en Safari iOS, conservando el selector de fecha y el diseño. En Chromium, una sesión administrativa local con una entrega ficticia confirmó selección editable y límites de la tarjeta a 320, 390 y 1280 píxeles. Falta probar el picker y su diseño en un iPhone real. Pasaron 184 pruebas y la compilación del lote.
- **Contratación y móvil:** en Chromium a 390 píxeles, ambas rutas públicas mostraron «Próximamente» y no renderizaron formularios. En una navegación de la portada se observaron 44 recursos JavaScript y un ancho de documento de 390 píxeles. Esta es una observación de estructura, no un puntaje Lighthouse comparable. La compilación aún advierte por el archivo de entrada de 544 kB sin comprimir. La Calculadora queda en un archivo separado de 11.4 kB que se carga al entrar a su sección. Revisar la carga inicial de la portada con una medición reproducible antes de cambiar módulos compartidos.
- **Caja y avisos de vencimiento:** publicados en `0b1391f`. La adaptación de Caja usa el libro separado de cada tienda, pasó el recorrido autenticado aislado de activación, apertura, cobro, ticket y cierre, y verificó cero ventas de Caja al publicar. Se cerró el PR #62 histórico. El programador existente crea avisos internos del propietario a cinco, dos y un días por vigencia. La prueba SQL aislada verificó los tres umbrales y los reintentos. Falta observar el primer resultado programado en producción para una tienda elegible.
- **Límites operativos:** conservar Cyberdoc y sus integraciones, proteger saldos e historiales, evitar registros duplicados y gastos adicionales. Probar con datos ficticios aislados. Registrar aquí commits, despliegues, pruebas, decisiones y el siguiente paso concreto al terminar cada sesión. Mantener secretos, credenciales y documentos privados fuera del repositorio.


### Avance posterior a f643fc4

- Al empezar, GitHub mostró `main` idéntico a `f643fc4` y Netlify seguía en el despliegue anterior. No se observaron avances posteriores en producción antes de esta sesión.
- **Publicado en `da620c8`:** Bóveda de documentos y Métodos tienen botones en Inicio. La prueba de navegador con una sesión administrativa validada localmente abrió los dos módulos desde esos botones a 390 píxeles. El catálogo difiere la carga de diálogos de administración, recargas y guía de cliente hasta que corresponden. En compilación local, el archivo de rutas bajó de 350.09 a 306.68 kB antes de comprimir. El archivo de entrada sigue cerca de 545 kB y falta una medición móvil comparable de tiempos reales.
- **Rama [work/martgor-activation-pos-expiry](https://github.com/marlystreamm-alt/catalago-marly/tree/work/martgor-activation-pos-expiry), commit `0c7c8e2b6f6606b9aef62a1b675266d03408da48`:** adaptación de #44 y #62, avisos y respaldo ampliado. No se fusionó ni se aplicaron migraciones de la rama en producción.
- **#44:** activación con enlace de correo de un solo uso, reutilización de la ficha y su tarifa, y uso del mismo identificador privado por teléfono que Pedidos para competir por una sola ficha nueva. Se conserva el acceso administrado con contraseña temporal. Si hay coincidencias ambiguas se solicita vinculación administrativa. La prueba de PostgreSQL aislado cubrió activación, reuso, rechazo de repetición, recuperación, Google y exclusión de Cyberdoc. Falta comprobar el envío y retorno del enlace con una dirección autorizada antes de sustituir el registro directo de la tienda principal.
- **#62:** Caja desde Finanzas en el panel general, con selección de tienda vigente y habilitada. Las cuentas de cobro y movimientos usan el libro de esa tienda, con claves compuestas por negocio. Venta, descuento de stock y asiento comparten transacción. La prueba aislada rechazó un producto y una cuenta de otro negocio, verificó que el reintento conserva un solo movimiento y comprobó que un asiento de Caja no se anula por separado del ticket. Falta el recorrido de navegador de apertura, cobro, impresión y cierre antes de publicar.
- **Avisos:** el programador existente registra un aviso en el panel del propietario por combinación de negocio, fecha de vencimiento y plazo de 5, 2 o 1 días. El aviso consulta solo la vigencia actual del propietario. La prueba SQL verificó los tres plazos y los reintentos. Este lote usa avisos internos y aún no está activo en producción.
- **Respaldo:** Drive volvió a listar vacía la única carpeta de nombre coincidente visible para esta conexión. Supabase tampoco mostró resultados de la nueva bitácora en esta ventana, antes de las 03:00 de Monterrey. La copia real de 54 tablas requiere el destino privado activo, manifiesto, partes y clave dentro de su entorno seguro. No se tomó el HTTP 200 como prueba.
- **Restauración aislada:** se restauró un respaldo cifrado sintético entre dos instancias locales de PostgreSQL en memoria. Se compararon las 59 tablas del alcance propuesto y se comprobó una clave foránea de Caja. Las tablas fuera del caso mantuvieron esquemas mínimos de prueba. La rama agrega su RPC de 59 tablas sin sustituir el RPC de 54 que usa producción. El verificador conserva compatibilidad con 48 y 54 tablas. Sigue pendiente la reconstrucción real desde Drive con el esquema completo.
- **Pruebas del lote:** 184 pruebas de Node, compilación y pruebas SQL de identidad y Caja/avisos. Mantener cerrada la contratación pública. No cambiar el selector de iPhone mientras se recibe la comprobación de la usuaria. Sin cambios de datos reales, saldos, configuración de producción ni gastos adicionales.

### Publicación de Caja y avisos, 3 de diciembre

- Sincronización con `3ed8d5b`, consulta del protocolo, comparación de ramas y PR y confirmación del despliegue previo. La rama conjunta permanecía sin integrar. Se publicó el subconjunto de Caja y avisos desde la versión vigente de `main`. Se conservó intacta la rama previa.
- Supabase aplicó `shop_pos`. El siguiente intento devolvió colisión en el identificador de migración asignado por minuto. Tras verificar que no se habían creado sus objetos, se aplicaron en conjunto avisos y alcance de respaldo bajo `shop_expiry_notices_and_backup_scope`. Quedaron instalados los RPC de 54 y 59 tablas. Se comprobó el alcance por metadatos y que el rol anónimo no puede ejecutar el cobro.
- La publicación de Caja y avisos pasó 184 pruebas de Node, compilación y el nuevo recorrido de navegador con una sesión administrativa y servicios locales simulados. Se conservaron la prueba SQL previa de transacciones, aislamiento y reintentos y la restauración sintética. Netlify confirmó la versión activa. No se abrieron cajas, registraron ventas ni alteraron saldos reales durante las pruebas.
- La carpeta privada `RESPALDOS MARTGOR` visible en la conexión de Drive se pudo listar y no devolvió manifiesto ni partes. Esto deja pendiente confirmar el documento real y no demuestra un fallo del programador. Preservar credenciales, configuración, clave y archivos existentes. Retomar desde la cuenta propietaria con acceso de lectura al manifiesto y las partes, y usar la clave solo en el entorno de verificación autorizado. No se crearon carpetas ni se modificaron respaldos existentes.

### Seguimiento de producción, acceso a respaldos y medición móvil

- GitHub `main` en `7f51978` y Netlify en `6b110b49b80fa4cbb5603038`. La diferencia era únicamente esta bitácora. El PR #44 y su rama independiente conservan la activación pendiente hasta recibir otro correo autorizado. Las mejoras publicadas quedan cerradas y se conserva la verificación anterior.
- La conexión de Google Drive de esta sesión usa `mmarlaarleth@gmail.com`. La carpeta homónima que ya puede listar no devolvió archivos. La propietaria de la carpeta activa debe compartir como **Lector**, con acceso general **Restringido**, la carpeta que contiene el manifiesto y las partes cifradas. Si ya hay acceso a esa carpeta, basta indicar su enlace exacto. La falta de archivos visibles no determina el resultado de la tarea programada. Las claves permanecen en su entorno actual.
- Consulta de solo lectura del 3 de diciembre en Monterrey: cero tiendas elegibles para un aviso a 5, 2 o 1 días y cero avisos registrados. Mantener la observación para un día con tienda elegible. En esta ventana no había resultado registrado de la siguiente ejecución de respaldo.
- Línea base de portada en producción, Chrome móvil emulado a 390 px, caché desactivada, tres contextos limpios, red simulada a 1.6 Mb/s con 100 ms de latencia y CPU 4×. Las tres navegaciones devolvieron HTTP 200, 36 recursos JS observados hasta la primera pintura y ancho de documento de 390 px. Mediana de primera pintura con contenido: 5.884 s. Mediana hasta el primer byte: 4.472 s. Estas mediciones incluyen el entorno de red de prueba. El próximo análisis debe medir servidor y red por separado antes de modificar de nuevo la carga de JavaScript.

### Validación puntual del lote del 2 de diciembre y publicación móvil

- Max Platino: una cuenta completa disponible con costo $25 y precio $70. Adquirida el 2 de diciembre, con indicador de contraseña cifrada, sin asignación ni caducidad. El valor de duración almacenado no se tomó como confirmación. Conservar el registro actual.
- Tres paquetes ViX anual + Disney anual: las seis cuentas no aparecieron por correo exacto en inventario, historial consultado ni pedidos revisados. Los teléfonos del primer y tercer cliente tienen Disney históricos con fechas distintas, que no corresponden a este lote. La entrega se reportó por la usuaria. Falta evidencia para registrar las cuentas y dejar sus entregas y vencimientos vinculados al 2 de diciembre de 2027.
- Universal+: tampoco apareció una cuenta o asignación coincidente en los registros consultados. Esperar la confirmación de la contraseña de esta cuenta. No realizar una nueva entrega ni abrir otra ficha por coincidencias parciales. No se recuperó una fuente accesible con las credenciales remitidas desde la otra cuenta.
- Finanzas: no se hallaron vínculos inequívocos al lote. El 2 de diciembre hay tres ingresos de $150, dos de $50, dos egresos de $60 y uno de $25. El importe por sí solo no permite conciliar. No se encontró un egreso individual de $28 en la ventana consultada. No se duplicaron ingresos, egresos, entregas ni clientes y no se descontaron saldos. Los totales esperados son $233 de inversión, $500 en ventas y $292 de ganancia bruta sobre $208 de costo vendido, con $25 en stock disponible.
- Producción `716c55a`: una solicitud inicial resuelve la configuración de tienda y la sesión del cliente. El alta mantiene sus reglas y permite revisar la contraseña sin repetirla. La consulta de compras exige el ámbito de la tienda. Pasaron 184 pruebas, compilación y navegador con datos ficticios a 390 px. Una sesión de la tienda A vio su compra en A y no pudo verla en B. No se habilitó la activación por correo. Al retomarla, adaptar la rama piloto a la nueva entrada del registro y conservar ambos avances.
- Las consultas de solo lectura a Supabase no encontraron cruces en los vínculos revisados de pedido e inventario, padre de stock, espacios de catálogo o cuentas de Finanzas. Los enlaces protegidos históricos contabilizados en su registro operativo fueron 102 activos y 105 revocados. Se leyeron solo estados y fechas agregadas. No se abrieron documentos ni se expusieron contenidos. Caja, avisos de vencimiento y los accesos directos publicados siguen fuera del alcance de este cambio.

### Confirmación de entregas del 2 de diciembre

- La usuaria confirmó la compra, venta y entrega del 2 de diciembre de 2026 de los tres paquetes Disney anual + ViX anual. Cada paquete corresponde a su cliente original, contiene dos cuentas completas, tiene costo total de $60, venta total de $150 y vence el 2 de diciembre de 2027. La confirmación deja resuelta la fecha y el estado comercial del lote. No se repitió la búsqueda de faltantes.
- La carga cifrada está pendiente de las seis contraseñas de servicio o del acceso autorizado al lugar donde están guardadas. Los correos identifican las cuentas. El flujo de combos comprueba que cada cuenta tenga una contraseña recuperable con el cifrado del servidor. Evitar crear placeholders, volver a enviar las entregas o imputar saldos. Al obtener los datos, registrar contra las fichas correspondientes, conservar las fechas históricas explícitas y verificar el agrupamiento y los totales por paquete en producción.
- La conciliación bancaria permanece separada y no condiciona el alta de inventario ni el registro histórico de entrega. Conservar Max Platino existente y mantener Universal+ pendiente de contraseña confirmada. No se hicieron escrituras operativas, cambios de aplicación ni despliegues en esta revisión.

### Carga verificada del lote Disney anual + ViX anual

- Carga completada en producción para las fichas existentes terminadas en 3687, 4907 y 8563. Supabase verificó una agrupación completada y dos cuentas completas cifradas por ficha. Para las seis cuentas se confirmó compra y entrega el 2 de diciembre de 2026 y vencimiento el 2 de diciembre de 2027.
- Cada grupo suma $60 de costo y $150 de venta. El registro distribuye los importes de cada grupo entre sus dos unidades para preservar los totales de inventario. En total: $180 de costo registrado, $450 de venta en inventario y $270 de margen bruto del lote. Los tres folios tienen cero cargos de saldo y cero movimientos financieros vinculados. La conciliación de cobros y pagos históricos continúa por separado. No se enviaron nuevamente las entregas.
- Producción `7e16284` incorpora en Inventario → Combos el registro de paquetes ya entregados. Reutiliza el cifrado y la asignación existentes, conserva las fechas históricas y confirma cada grupo en una sola transacción. La compilación y la prueba aislada cubrieron fechas, montos, reintento y duplicados. La carga real se verificó mediante indicadores y conteos. La bitácora y el código no contienen contraseñas ni correos de servicio de este lote.
- Max Platino conserva su registro. Universal+ espera confirmación de la contraseña. El siguiente pendiente de activación requiere el buzón autorizado. La verificación del respaldo real sigue esperando acceso de lectura a los archivos en Drive.

### Liberación de cuentas renovadas y revisión de pendientes

- Entregas y Vigencias permite liberar una cuenta completa que estaba vencida o dada de baja, después de confirmar acceso y fecha futura del proveedor. El flujo conserva la venta anterior y su vigencia en el historial, retira la asignación anterior y guarda la nueva vigencia del proveedor y de stock en la misma transacción. Las fechas vencidas se rechazan. Las cuentas sin suscripción se mantienen fuera del stock vendible. Los perfiles conservan su tratamiento individual y su vigencia compartida no se sobrescribe desde una liberación individual.
- Supabase aplicó `release_renewed_stock_unit`. Pasaron 25 pruebas dirigidas, la compilación y una regresión SQL aislada con una ViX anual ficticia. Se comprobaron rechazo de fecha de hoy, recuperación a stock con fecha futura, archivo único con importes y vigencia anterior, rechazo de reintento obsoleto y saldo sin cambios. No se liberaron cuentas reales porque sus renovaciones y nuevas fechas deben confirmarse por unidad.
- Avisos de vencimiento: Netlify registró cuatro respuestas HTTP 200 de `order-reminders` en la hora consultada. Supabase seguía en cero avisos y cero tiendas elegibles a 5, 2 o 1 días. Se confirma actividad del programador. Queda pendiente observar un aviso real para una tienda elegible.
- Móvil: tres mediciones posteriores a las optimizaciones, a 390 px con caché desactivada, red simulada a 1.6 Mb/s y 100 ms, CPU 4×. Mediana de primera pintura con contenido: 4.920 s frente a 5.884 s de la línea base. Mediana hasta el primer byte: 3.495 s frente a 4.472 s. Se observaron 36 recursos JavaScript hasta la primera pintura en cada ejecución. La variabilidad entre muestras impide atribuir todo el cambio al código.
- Documentos protegidos históricos: revisión agregada de integridad de referencias. Se resolvieron las 140 referencias de inventario y las 54 de Cyberdoc, con cero enlaces ausentes en ese alcance. Entre esas referencias, 78 y 27 apuntaban a registros revocados, respectivamente. No se abrieron documentos, consultaron contenidos ni se hicieron modificaciones.
- Pendientes que requieren datos o acceso: Universal+ de David espera contraseña confirmada, Max Platino conserva su registro y espera vigencia, conciliación del 2 de diciembre espera referencias bancarias y activación espera otro correo autorizado. La restauración real sigue esperando el manifiesto y las partes legibles en Drive para la conexión `mmarlaarleth@gmail.com`. La carpeta visible no listó archivos y todavía no había resultado en la bitácora de respaldo. Ninguno de estos hechos demuestra por sí solo un fallo del respaldo.
- Los tres paquetes ya entregados no se volvieron a cargar. Este cambio se limitó al flujo de liberación y no modificó los módulos de Cyberdoc ni la contratación pública.

## Historial de auditoría

Las siguientes entradas conservan el estado observado en cada etapa. Para retomar, usar la sección de continuidad anterior.

## Resumen verificado

- La base activa reporta 51 tablas públicas, 80 migraciones aplicadas y 253 filas en `stock_items`, 163 en `orders`, 997 en `stock_history` y 122 en `ma2_finance_moves`. Son conteos, no se inspeccionaron datos personales ni credenciales.
- En la base activa, las migraciones llegan a `20261202032229 ma2_publish_order_document`.
- Las revisiones automatizadas de Supabase reportan los chequeos de seguridad, rendimiento y salud como completos. Esto no equivale a probar todos los flujos de la aplicación.
- La configuración de Netlify apunta al proyecto Supabase activo. El archivo `.env` rastreado en el repositorio público apunta a otro ref (`qyotcdnnuezjkcjfijmm`), que no aparece en la lista de proyectos accesibles. Solo contiene variables publicables; no se detectó una service-role key ahí. Es configuración local obsoleta o desalineada y debe confirmarse antes de editarla.
- El archivo `.env` es un riesgo de mantenimiento y confusión de entornos aunque la clave ahí sea publicable. La app publicada usa la configuración de Netlify, no se debe asumir que el archivo es la fuente de producción.

## Hallazgos por prioridad

### P0 — Integridad y recuperación

1. **Primera copia real pendiente.** La migración y el modo `live` están activos en producción. Netlify invocó la función y la carpeta configurada de Drive permaneció vacía. El PR #77 publicó registros seguros. La función consultaba una variable de compilación para decidir si estaba en producción. Se corrigió para usar el contexto de ejecución y se agregaron registros seguros de la condición de salida.
2. **El respaldo cubre 48 de 51 tablas operativas.** Se incorporan `push_subscriptions`, `menu_backups`, `app_backups` y `ma2_customer_identity_uses`. Se excluyen intencionalmente las dos tablas de sesión y la ventana temporal de límites de acceso; no se respaldan tokens de sesión ni bloqueos de autenticación obsoletos.
3. **Recuperación local sintética validada; copia real pendiente.** Con PGlite local se aplicó la migración del snapshot, se verificaron las 48 tablas, se generó un paquete ficticio, se recuperó y se insertaron filas de prueba en una base aislada. Esto comprueba el SQL y el round-trip sintético; aún falta validar la recuperación de la primera copia real cifrada.

### P1 — Seguridad

1. **Protección de contraseñas filtradas desactivada en Supabase Auth.** Supabase recomienda activar la comprobación contra contraseñas comprometidas. Esto afecta altas y cambios de contraseña débiles; no se cambió la configuración.
2. **RLS sin políticas en tablas de backend.** Supabase informa 23 hallazgos de “RLS enabled, no policy” (el listado muestra hasta 20 tablas). Las tablas listadas incluyen clientes, sesiones, stock y finanzas. Puede ser correcto si solo acceden funciones de servidor con service role, pero debe revisarse endpoint por endpoint para confirmar que ninguna operación de cliente depende de acceso directo. No se añadieron políticas porque podría exponer datos o romper flujos.
3. **El repositorio es público y contiene `.env` desalineado.** El archivo observado solo contiene valores publicables, no una clave de servicio. Aun así, conviene retirarlo del seguimiento y dejar un `.env.example` sin valores reales, después de comprobar el flujo local y CI.
4. **Credenciales sensibles almacenadas cifradas en stock.** El esquema usa `password_cipher` y `panel_password_cipher`; no se leyeron valores. Falta completar revisión de claves, permisos de descifrado, logs y respuestas de API.

### P2 — Datos y consistencia

**Conteos agregados de solo lectura (sin exponer identificadores ni datos de clientes):**

- 26 grupos candidatos de perfiles comparten servicio, padre y usuario (101 filas adicionales sobre una por grupo; 11 grupos mezclan estados). Los 26 grupos carecen de nombre de perfil; cada grupo tiene entre 2 y 8 filas. Sin ese dato no se puede distinguir un perfil repetido de perfiles diferentes bajo el mismo acceso. Requieren revisar historial y asignaciones; no se corrigieron.
- Las 58 referencias de stock que no apuntan a `orders.id` sí quedan vinculadas al ampliar la búsqueda: 20 coinciden con `cyberdocs_orders.cyberdocs_order_id`, 4 con `cyberdocs_orders.id` y 34 con `ma2_ops_records.id`. El primer conteo era parcial; la comprobación ampliada no detectó referencias huérfanas entre esos registros.
- 0 perfiles con padre inexistente, 0 grupos con `ma2_finance_moves.source_key` repetido y 0 clientes con más de una cuenta por `client_id`.
- Hay índices únicos de base para `ma2_finance_moves.source_key`, `ma2_recharge_events.source_key`, transferencias acreditadas y referencias de recarga pendientes. Son barreras positivas contra algunos duplicados financieros; falta revisar los flujos que generan cada clave y confirmar idempotencia bajo reintentos.


1. **Relaciones de stock parcialmente explícitas.** Existen claves foráneas para `parent_stock_id`, asignaciones de pedidos de Cyberdocs, reposiciones y algunos vínculos de cliente a stock. Otros vínculos operativos se guardan como texto/JSON (`related_order_id`, `orders.items`) o no tienen constraint; requieren revisar cada ruta de creación, renovación, liberación y reposición antes de proponer migraciones.
2. **Entregas y vigencias.** PR #75 reúne la vista y conserva acciones sobre la asignación existente; CI (tests y build) pasó y el preview está listo. No se completó aún un recorrido autenticado de extremo a extremo. No fusionar mientras esa prueba siga pendiente.
3. **Finanzas y liberación.** Las migraciones existentes registran la venta liberada en `ma2_released_stock_sales` y el evento en `stock_history`; la liberación debe seguir sin modificar movimientos ni cortes. Aún falta una prueba integral con fixture aislado y sin movimientos reales.

### P3 — Experiencia y compatibilidad

Queda pendiente inspeccionar visualmente, en escritorio y móvil, los flujos de administrador, cliente, revendedor, cliente externo y propietario de tienda; formularios, navegación, accesibilidad, exportaciones, mensajes, errores de consola, enlaces y rendimiento. No se declara auditado lo que aún no se verificó.

## Cambios realizados durante esta revisión

- Ninguna modificación a producción, inventario, finanzas, clientes ni credenciales.
- En la rama `fix/ma2-backup-scope` se amplió el alcance del snapshot a 48 tablas, se agregó la migración idempotente y se agregaron pruebas que comparan el alcance del código con el SQL.
- Se agregó una prueba PGlite local de la función snapshot y recuperación con tres filas ficticias.
- No se creó una rama Supabase temporal; la solicitud fue rechazada antes de crear recursos y el listado confirmó que no existe. Costo generado: $0.
- Este documento registra el estado y el punto de continuación.

## Evidencia de pruebas disponible

- PR #75: GitHub Actions validó tests y build; preview Netlify quedó `READY`. La navegación autenticada de administrador no se probó porque requería sesión.
- Rama de respaldo: 168 tests unitarios y compilación local pasaron; lint dirigido a los dos archivos JS/MJS y `git diff --check` pasaron.
- Respaldo: tests cubren cifrado, integridad por hashes, compresión/partes y round-trip. PGlite local probó el SQL y la restauración de fixtures; no hay aún una copia real cifrada verificada.
- Datos reales: no se ejecutaron ventas, cobros, recargas, liberaciones, renovaciones, cancelaciones ni cambios de clientes.

## Siguiente secuencia de trabajo

1. Subir la rama de cobertura de respaldo, validar CI y desplegar únicamente esta mejora de respaldo.
2. Aplicar la migración en producción, habilitar `MA2_BACKUP_MODE=live` y obtener la primera copia programada; revisar su recibo y tamaño.
3. Completar la prueba local de recuperación con los datos de la copia real cifrada sin copiar datos al hilo ni a producción.
4. Revisar autorización/RLS y secretos de server-side por ruta y función, priorizando clientes, stock, finanzas y sesiones.
5. Probar PR #75 en fixtures aislados: Renovó, liberar completa/perfil, Sin suscripción, reventa e invariantes financieros.
6. Inspeccionar UI por dispositivo y rol; integrar y publicar PR #75 solo tras validar la copia real y los flujos.
7. Continuar auditoría de duplicados, catálogo bajo solicitud, ventas externas y finanzas; actualizar este archivo con cada evidencia.

## Pendientes de autorización o acceso

- Verificar la primera ejecución posterior a la corrección del contexto de Netlify. La activación de `MA2_BACKUP_MODE=live` ya se realizó.
- Verificar la recuperación de la primera copia real cifrada sin crear otra base con cargo.
- Cambiar la configuración de Supabase Auth para contraseñas filtradas.
- Modificar políticas RLS o relaciones financieras.
- Para la prueba visual autenticada de administración se requiere una sesión autorizada; no se solicitaron ni utilizaron contraseñas.

## Validación local adicional

- PGlite comprobó liberación de una cuenta completa y un perfil, conservación del perfil hermano, baja por falta de suscripción, bloqueo de la cuenta padre y conservación del histórico y del monto financiero. Las pruebas integrales autenticadas de renovación, reventa y navegación siguen pendientes.

## Diagnóstico de la copia real

- Tras corregir el contexto de Netlify, la ejecución 1a5f9c86 falló en snapshot. Los registros de Supabase confirmaron cancelación por tiempo límite. La RPC optimizada conserva las 48 tablas en una sola consulta y mantiene acceso para el rol de servicio. En producción devolvió 27.2 MB en 8.7 s, medidos sin extraer filas. Se configuró un límite de 18 s únicamente para la nueva RPC. Falta verificar el envío y la recuperación desde Drive.

- Despliegue `6b0ffe15469ee5d8c7712c6d`: ejecución `7e5760e1` pasó la consulta y llegó a cifrado y envío. Apps Script devolvió un recibo rechazado. La cuenta de Drive conectada recibe 404 al consultar metadatos de la carpeta configurada y no ve archivos cifrados verificables. No se cambió el destino ni sus permisos. Para continuar, revisar el despliegue de Apps Script como propietario, su registro de ejecución y acceso a la carpeta configurada. No tratar carpetas homónimas como equivalentes.
- PR #75: el conflicto con `main` está en `docs/MARTGOR_AUDIT.md`, que ya contiene las evidencias más recientes. Conservar esa versión al resolverlo. Pendientes: pruebas autenticadas de renovación, reventa y visualización móvil y de escritorio. La condición de publicación sigue pendiente hasta validar una restauración del respaldo real en aislamiento.

## Verificación del receptor de Google

- La cuenta que ejecuta Apps Script abre la carpeta configurada en modo de propietario. La implementación existente se actualizó a versión 3 conservando la URL y los permisos. Los diagnósticos solo guardan el último resultado de una solicitud autenticada. Una escritura válida se compara con el contenido que devuelve Drive antes de emitir un recibo exitoso.
- La prueba real autenticó la solicitud y abrió la carpeta. El registro confirmó que falló en `escribir_archivo`. Drive mostró la carpeta vacía y la cuenta propietaria con 160.94 GB usados de 15 GB. El respaldo requiere espacio disponible en esa cuenta o un destino privado autorizado con capacidad. No se borraron archivos ni se contrataron servicios. La programación de Netlify sigue a las 03:00 de Monterrey. Pendientes: confirmar una copia guardada, validar su recuperación aislada y completar las pruebas del PR #75 antes de publicar.

## Traslado del destino de respaldo

- La usuaria autorizó la cuenta Marly, con 10.61 GB libres reportados. Se preparó un proyecto privado de Apps Script bajo esa sesión y se seleccionó la carpeta privada `RESPALDOS MARTGOR` visible en la cuenta conectada. El receptor conserva el contrato de autenticación y cifrado, compara el archivo guardado con el contenido enviado y limita la carpeta a 512 MiB con bloqueo de escritura y sin borrado. Ese límite es provisional y evita acumular archivos indefinidamente mientras se prueba el ciclo completo.
- Pendiente inmediato: copiar la propiedad privada `MA2_BACKUP_AUTH_TOKEN` en el nuevo proyecto mediante la interfaz de Google, autorizar el acceso de Drive requerido y desplegar el receptor. Después cambiar la URL y la carpeta en Netlify, hacer un único despliegue, validar tamaño e integridad en Drive y probar restauración aislada. Con los tamaños medidos, fijar retención de 30 días con al menos dos generaciones completas verificadas antes de retirar respaldos anteriores. No tocar archivos personales ni usar purga permanente.

## Primera copia privada en Marly

- Receptor de Marly publicado y Netlify configurado con su URL, carpeta y token de producción nuevo. La carpeta tiene solo permiso de propietario. La implementación anterior fue archivada después de comprobar la copia nueva. No se eliminaron archivos.
- El despliegue `6b100b9e322ba9ea6a05e5fb` mantiene el horario de 03:00 de Monterrey. El 2 de diciembre a las 06:16 se verificó en Drive un manifiesto y tres partes privadas cifradas, con 19,053,984 bytes en total. Netlify verificó en memoria la reconstrucción antes de enviar. El receptor verifica por lectura idéntica cada archivo escrito y el manifiesto se escribe al final.
- El verificador `scripts/verify-drive-backup.mjs` recuperó 48 tablas ficticias y rechazó una clave incorrecta y una parte alterada. Para verificar la copia real desde Drive, coloca el manifiesto y las partes en un directorio privado y ejecuta el script con el manifiesto, suministrando la clave de cifrado desde el entorno seguro de recuperación. Emite solo el número de tablas y partes. La recuperación real aislada sigue pendiente porque el conector enmascara la clave. No transmitir la clave por chat. Mantener el límite de 512 MiB sin borrado hasta definir una retención que conserve al menos dos copias recuperables. Con el tamaño observado, 21 días consumirían aproximadamente 400 MB de archivos activos.

## Restauración de la primera copia real

- El 2 de diciembre a las 06:25 de Monterrey, Netlify ejecutó `fb4ad230` y restauró las tres partes cifradas y el manifiesto de Drive con la clave original de producción, sin extraerla ni cambiarla. Verificación AES-GCM, manifestación de partes y hashes correctos. El resultado restauró y comparó 32,808 registros de 48 tablas en una base SQLite en memoria. No se conectó a la base de producción. Esta prueba valida datos y contenido, no la reconstrucción de PostgreSQL a nivel de esquema ni restricciones.
- Se retiró el secreto temporal con enlaces privados de solo lectura y el verificador de un solo uso del repositorio. La compilación siguiente retira la función del despliegue activo. Se conserva el verificador sin conexión para recuperación futura.
- La copia permanece privada en Drive. Para retención, conservar el primer respaldo como referencia, conservar siempre las dos generaciones completas más recientes y aplicar 21 días a copias identificadas por lote de Martgor, únicamente con traslado a papelera recuperable. El límite de 512 MiB sigue vigente mientras se valida y activa la retención.

## Retención y validación de Entregas y Vigencias

- Retención instalada en el Apps Script de Marly como activador de tiempo separado de `doPost`, entre 05:00 y 06:00 de Monterrey. Solo evalúa archivos JSON con marca interna y nombre de lote autenticado, exige manifiesto y partes completas, conserva al menos los dos lotes completos más recientes y manda a papelera recuperable los demás lotes de más de 21 días. Los archivos personales, lotes incompletos, duplicados y la primera copia sin etiqueta quedan fuera. El límite de 512 MiB se conserva. Fixtures validaron la selección. La primera copia etiquetada generó tres partes y manifiesto privados; no había lotes elegibles para traslado.
- Netlify producción `6b100f7cf100e9e200bd5cbc` usa el etiquetado de lotes y sigue programado a las 03:00. El verificador temporal ya no está en el despliegue activo. No se cambió la clave original.
- PR #75 actualizado sin reescribir historial, commit `318d0e1a7c66ccee94da00713df2b7312f548fb0`. CI #165 y vista previa completaron. Pasaron siete pruebas dirigidas de UI y navegación y tres de renovación. Un entorno PGlite aislado probó liberar completa/perfil, conservar perfil hermano, bloquear la cuenta padre, marcar sin suscripción, reasignar ambos tipos a un cliente ficticio, rechazar al rol sin autorización, reintentar sin duplicar y conservar el histórico e importe. Queda pendiente la revisión visual del panel autenticado en vista previa en celular y escritorio. No se ejecutaron movimientos de prueba en producción. Siguiente paso: verificar esa vista autenticada y publicar el PR si coincide con lo solicitado.

## Publicación de Entregas y Vigencias

- Se comparó la vista previa con el despliegue activo antes de publicar. Coincidieron portada, estructura y controles del formulario principal. La pantalla de inicio de sesión de la ruta de recuperación también existía en producción. El diff del PR respecto del despliegue activo solo incluyó cuatro archivos de Entregas y Vigencias y tres pruebas, sin cambios en acceso, hojas de estilo, rutas, migraciones ni funciones de respaldo.
- En la sesión administrativa de vista previa, Inventario y Pedidos mostraron las mismas 250 fichas cerradas. Se verificaron expansión, edición, copia y opciones de orden. Se consolidó la vigencia en una sola insignia y se impidió heredar el WhatsApp del padre de un perfil o incluir el panel con una coincidencia ambigua de teléfono. La vista previa final mostró 48 fichas con conteo de días y ninguna con conteo repetido. No se activaron acciones que cambien datos reales.
- Pasaron CI #167, 10 pruebas dirigidas y comprobación de una ficha ficticia a 390 y 1280 píxeles en Chromium. Las pruebas de datos en PGlite ya cubrieron liberación, baja y reventa. PR #75 fusionado en `852af2d7e28d1528c3ce79dd439f21a5465c48c8` y publicado en Netlify `6b10127726ae140a185eaeb5`. Tras publicar, la portada y los controles de acceso de martgor.shop se verificaron de nuevo y coincidieron. Sigue activo el horario del respaldo diario de las 03:00.

## Auditoría adicional

- Los 26 grupos ambiguos de perfiles sin nombre contienen 128 filas. Los 26 tienen más de una unidad con historial, ocho tienen pedidos actuales distintos y seis tienen ventas archivadas. Ningún grupo de los analizados contiene varias unidades con el mismo único pedido asociado. El nombre vacío y el correo compartido no justifican consolidar o borrar ninguna fila. Para resolver los candidatos, cotejar las asignaciones vigentes con el nombre de perfil del proveedor antes de proponer cambios.
- Martgor usa su propio esquema para autenticar administradores y validar sesiones. La protección de contraseñas filtradas de Supabase Auth no sustituye revisar este flujo y está reservada a Pro o superior. No se habilitó ningún servicio de pago ni se modificó la autenticación.
- Los pedidos por encargo ya tienen un RPC distinto del flujo de stock, pero la vista administrativa sigue detectando parte de la modalidad leyendo la leyenda del mensaje. Pendiente definir una señal estructurada compatible con pedidos antiguos y verificar requisitos configurables para catálogo y ventas externas. El resto de los módulos y las conciliaciones financieras siguen pendientes de revisión por etapas.

## Separación de pedidos, inventario y ventas externas

- Los nuevos pedidos por encargo guardan su modalidad en la partida. Los existentes conservan compatibilidad con el identificador de catálogo de compras con saldo y con la leyenda histórica. La preparación del encargo se vincula al pedido existente sin reservar stock automáticamente. Los pedidos vinculados a stock mantienen la asignación por coincidencia segura.
- Inventario distingue «Registrar venta externa» de «Vincular a pedido». El historial usa los enlaces existentes de la venta para identificar su procedencia. Pedidos ofrece registrar la entrega dentro de la ficha elegida. Se retiró el acceso que abría silenciosamente el primer pedido pendiente.
- El inicio de sesión principal conserva la unificación de administrador y cliente por correo de `2a570aa`, el tema compartido de `20dfa07`, y la portada sin logotipo superpuesto de `54d94f9`. La ruta de recuperación tiene su propia pantalla. Este paquete no toca archivos de inicio de sesión.
- Conciliación de solo lectura. Cero grupos de movimientos vigentes con la misma cuenta, fecha, importe, tipo y referencia normalizada no vacía. Apareció un encargo entregado de importe positivo sin cargo enlazado. Es anterior a la migración que agregó el pago de encargos con saldo. Su canal de pago aún requiere evidencia de conciliación. No se registraron cargos ni ajustes.
- Continuidad. Cotejar ese encargo con la evidencia de pago histórico y comparar total de ventas externas contra sus movimientos por canal. Completar la revisión de requisitos configurables y disponibilidad del catálogo, y seguir con garantías, permisos por tienda, notificaciones y automatizaciones. Se conserva la validación anterior de respaldo.

### Publicación y hallazgos posteriores

- PR #78 aprobado por la validación de GitHub #170 y por Netlify. Ocho pruebas dirigidas y compilación local satisfactorias. Vista previa y producción mostraron la misma portada, campos de correo y contraseña y recuperación de acceso. Netlify publicó `bd5c39a220a78102e13a67525486d4e02ac44d79` en `6b1014d7fe29735b1b8aeea3` el 2 de diciembre a las 06:54 de Monterrey. Se volvió a verificar el formulario público tras publicar. El horario del respaldo permanece a las 03:00. No se realizaron compras de prueba en producción. Falta el recorrido autenticado de los tres flujos con registros ficticios aislados.
- Prioridad financiera. El filtro de conciliación por stock encontró 50 registros de venta directa por $2,364 MXN sin movimiento vigente con la clave de origen correspondiente. El importe requiere cotejo contra depósitos en otras referencias, efectivo y ventas vinculadas. No equivale a ingreso faltante. Finanzas consulta `stock_items` para proponer ventas directas, pero no consulta `ma2_released_stock_sales`. Hay siete ventas archivadas de importe positivo por $348 MXN sin un movimiento de venta directa por unidad y fecha ni pedido de tienda en esa unidad. El historial conserva las ventas. El archivo carece de vínculo al pedido de origen, así que incorporarlo sin conciliación podría duplicar ingresos o mezclar canales. Siguiente paso: cotejar por unidad y fecha más la evidencia de pago, diseñar el vínculo histórico e identidad del movimiento y obtener autorización antes de alterar reglas de contabilidad o datos.
- Protección de datos. Se verificó por metadatos que los accesos directos de los roles públicos a stock, pedidos, entregas protegidas y Cyberdocs quedan bloqueados por políticas de fila. Las tablas de cuentas, pedidos de clientes, cartera y movimientos financieros tampoco conceden lectura directa a esos roles. Falta comprobar permisos de extremo a extremo entre tiendas con dos sesiones ficticias aisladas.
- Catálogo. La tienda ya ofrece «Solicitar» para encargos sin stock. Los formularios de trámites todavía deducen requisitos del nombre del producto y el editor general de precios muestra el contador de inventario también para encargos. Pendiente configurar requisitos y plazo por producto en el flujo existente, manteniendo los formularios previos. La vista previa marcó 43/100 en rendimiento móvil de Lighthouse. Pendiente obtener una línea base comparable y medir portada y JavaScript antes de optimizar.

- Comprobaciones de Finanzas en solo lectura: cero grupos de recargas positivas repetidas por solicitud, cero cortes automáticos vigentes duplicados por cuenta y fecha y cero avisos bancarios agrupados con importes positivos contradictorios. Las pruebas SQL existentes de Finanzas y cortes diarios pasaron en PostgreSQL local en memoria con datos ficticios. Cubrieron fuente única, transferencias, bloqueo de lectura directa, totales y reintentos del corte.
- Hallazgo de trazabilidad. La prueba de anulación existente conserva la clave de origen en la referencia del fixture. El servidor en `src/lib/workspace/finance.functions.ts` borra `source_key` al anular y no conserva esa clave en otro campo. El registro anulado queda visible, pero el vínculo automático con su origen se pierde si faltaba una referencia independiente. Pendiente probar anulación y reconciliación con origen preservado y autorizar el cambio de proceso financiero antes de publicarlo.

## Validación de modalidades y credenciales de entrega

- PostgreSQL local en memoria con las funciones existentes probó tres operaciones ficticias. El encargo conservó el stock y se cobró una sola vez al reintentar. La entrega de inventario vinculó el documento al pedido, marcó el pedido atendido y toleró el reintento sin crear otro evento ni cobrar saldo. La venta externa conservó el saldo y persistió stock, documento e historial. Estas pruebas ejercen las transacciones de datos. Queda pendiente recorrer la interfaz autenticada con un entorno aislado completo.
- El control que limitaba el panel administrativo al copiar credenciales no se aplicaba al crear documentos de stock. Las nuevas entregas protegidas desde una venta externa o un pedido vinculado solo incorporan ese panel si se confirma un revendedor de la cuenta completa. Una coincidencia ambigua nunca habilita el panel. El documento y la copia de credenciales de tiendas contratadas conservan el acceso del servicio y las invitaciones de Microsoft. Pendiente evaluar documentos históricos antes de plantear una revocación o reemisión.
- Tarifas de encargos muestra su modalidad sin un contador de stock irrelevante. La tienda reutiliza el tema recuperado por la sesión y consulta inventario y saldo en paralelo. Configurar requisitos y plazo por producto sigue pendiente.
- Cotejo financiero de solo lectura por importe y fecha. Dos de las siete ventas archivadas tienen un candidato de ingreso, dos tienen varios y tres carecen de coincidencia exacta. El encargo histórico tampoco tiene coincidencia por importe y fecha de creación. Ninguna de estas coincidencias demuestra una conciliación: hace falta referencia independiente o evidencia del pago. No se ajustó ningún saldo ni corte.
- Historial de inicio de sesión. Además de la unificación y el tema del 25–26 de noviembre, el 27 de noviembre se separó la recuperación por correo en `946b2dc` y se agregó persistencia de sesión administrativa y temáticas en `e959dd0`. El commit del 2 de diciembre `47b750d`, cuyo título menciona «customer login», modificó la copia de credenciales de entrega, no el formulario de inicio. No hay cambios a acceso en este paquete.

### Publicación y continuidad

- PR #79 integrado tras la validación #172 y la compilación de vista previa de Netlify. Publicado en martgor.shop a las 07:05 de Monterrey del 2 de diciembre, commit `4d23cee7888a07d6a99a1baa274d58558fbf6a49`, despliegue `6b10178378d46e8af9322fa8`. Se comprobó la portada y el formulario público en vista previa y producción. Pasaron 11 pruebas dirigidas y la compilación local.
- El caso existente `customer-portal.integration.sql` pasó en PostgreSQL en memoria usando dos tiendas ficticias. Comprobó que un cliente no puede comprar stock de otra tienda, rechazo por saldo insuficiente y cuenta suspendida, cargo único y permisos privados. Diez pruebas adicionales de sesión y stock pasaron. Pendiente repetir el aislamiento en la interfaz autenticada con dos sesiones en un entorno de aplicación aislado.
- Se ajustó el filtro de ventas directas al alcance que usa Finanzas para Cyberdoc, que excluye solo los pedidos completados dentro del corte aplicable. La consulta ampliada arrojó 51 candidatos por $2,409 MXN. De ellos, 24 no tienen ingreso por fecha e importe exactos, 13 tienen un candidato y 14 tienen varios. Las coincidencias por importe y fecha no son identificadores de pago. No hubo asientos ni ajustes. Retomar con estados de cuenta o comprobantes y con el vínculo de venta archivada antes de modificar contabilidad.
- Próximo paquete seguro. Revisar requisitos y plazos por producto en el catálogo existente. Auditar cómo se crea automáticamente un cliente en `rememberOrderClient`: la coincidencia alternativa por nombre puede seleccionar un registro con un WhatsApp diferente; comprobar relaciones de revendedor, contacto y destinatario antes de modificar registros existentes. Auditar garantías, automatizaciones y rendimiento de portada. Para las entregas protegidas previas, inventariar mediante metadatos sin revelar credenciales antes de plantear cambios que afecten accesos compartidos. Las copias de respaldo verificadas se reutilizan.

## Corrección visual en curso, 2 de diciembre

- Rama local `wip/martgor-reference-card`, commits `fdde41d` y `76bc16d`, en `/workspace/scratch/7b4063a65306/martgor-recovered`. El primero incorpora la ficha compacta basada en la referencia. El segundo recupera la lógica de copia de credenciales existente y exige verificar la vigencia antes de liberar una unidad vendible. La compilación local pasó. La rama no está publicada.
- Antes de publicar, comparar la ficha completa con todos los controles de la versión activa. El primer diseño reemplazó la sección expandida y aún falta preservar sus funciones de edición de WhatsApp, documentos protegidos y perfiles, así como comprobar estados de cuenta vigente, vencida y con perfiles hermanos. Probar visualmente con una sesión autenticada en móvil y escritorio.
- Siguen pendientes la configuración y validación de requisitos por producto, adjuntos PDF e imágenes, observaciones y plazo de entrega, además de la modernización de tiendas contratadas. No se alteraron finanzas ni respaldos.

- Siguiente revisión visual. La ficha compacta ahora comparte el cuerpo funcional de producción. Conserva copia, edición de WhatsApp, documentos protegidos, perfiles, renovación y liberación. Pasaron las seis pruebas dirigidas de orden y operaciones. Pendiente validar la vista autenticada y verificar el despliegue.

- El sitio existente sigue vinculado al repositorio y publica main automáticamente. Las vistas previas están habilitadas y el PR #80 carecía de una ejecución en Netlify y GitHub. Esta actualización en la rama del PR solicita una nueva ejecución mediante el flujo normal de GitHub.

## Seguimiento del PR #80, 2 de diciembre

- El proyecto Netlify de martgor.shop sigue enlazado a `marlystreamm-alt/catalago-marly`, con producción en `main`, compilaciones activas y vistas previas para PR a producción. GitHub confirma que el PR usa una rama del mismo repositorio y no tiene conflictos. El último flujo registrado durante el diagnóstico fue MA2 validation #173 del merge de #79. La última producción registrada fue `6b10178378d46e8af9322fa8`.
- Se cerró y reabrió una vez el PR #80, con autorización para la reapertura. GitHub lo muestra abierto. Durante la comprobación posterior no aparecieron ejecuciones para `ef3889d` ni despliegue de vista previa. El 404 corresponde a la vista previa que no fue generada. La causa de la falta de evento sigue sin confirmarse. No se cambió la vinculación, los permisos ni la configuración de Netlify.
- La ficha compacta vuelve a mostrar el conteo de vigencia y conserva el origen y fecha al desplegarla. El panel expandido conserva las acciones existentes. Pasaron las 174 pruebas de GitHub ejecutadas localmente y la compilación de producción con variables ficticias. Está pendiente comprobar la ficha autenticada antes de fusionar.

## Requisitos por producto y estado del PR #80

- Rama independiente `feat/product-request-fields` basada en `f3f27dc`. Productos y precios admite requisitos obligatorios y opcionales, correo, CURP, RFC, NSS, observaciones, datos con nombre personalizado, PDF, imágenes y plazo. Los productos con configuración usan esos campos en el pedido por encargo. Los anteriores siguen usando sus reglas vigentes.
- Los adjuntos admiten hasta 1 MB cada uno, se cifran y se guardan con el pedido en la misma transacción. Se consultan en Pedidos o en la ficha vinculada con autorización administrativa. No se incorporan al mensaje de notificación. La migración queda pendiente de aplicación y la prueba visual autenticada aún está pendiente.
- Pruebas dirigidas de validación aprobadas. En PostgreSQL aislado con una función de compra simulada se comprobó que los adjuntos se guardan junto al pedido, los reintentos no duplican el asiento de prueba y se rechazan los requisitos obsoletos. Compilación local aprobada.
- El PR #80 conserva la ficha compacta y el commit revisado. En la consulta de GitHub no aparecieron verificaciones y Netlify no mostró un despliegue asociado. La URL de vista previa devolvió «Site not found». Verificar el lanzamiento de la vista previa, probar allí la sesión autenticada a dos anchos y publicar solo tras validar. La modernización de tiendas contratadas sigue a continuación. No se modificaron saldos ni respaldos.

- Compatibilidad de la migración verificada en PostgreSQL local con el esquema mínimo y las funciones reales de billetera, compra y detalle. Las filas previas conservan sus datos y las columnas nuevas quedan en NULL. El pedido legado funciona, el nuevo guarda su adjunto cifrado y el reintento conserva un único cargo por pedido. Se verificó el rechazo de una versión obsoleta de requisitos. Pendientes la prueba de configuración, compra y consulta de adjuntos desde sesiones autenticadas y la aplicación en producción.

## Configuración inicial de Canva y Acta de nacimiento Express

- Consulta de solo lectura del catálogo publicado identificó cuatro variantes de Canva por invitación y una de Acta de nacimiento Express. La migración inicializa solo sus requisitos vacíos. Canva solicita un correo electrónico. El acta solicita CURP y ofrece un solo campo opcional para PDF, JPEG, PNG o WebP. Los campos separados PDF e Imagen siguen disponibles para configuraciones anteriores.
- Pasaron diez pruebas dirigidas y la compilación. En PostgreSQL aislado se verificó que el pedido de Canva conserva el correo, el del acta conserva un adjunto cifrado de prueba y su reintento conserva un solo cargo, y las solicitudes no apartan stock. La compra de streaming asignó su unidad y guardó la entrega; el flujo de encargo legado siguió generando pedidos. El caso de dos tiendas ficticias también pasó. Queda pendiente la prueba autenticada en aplicación y la publicación. No se ejecutó la migración en producción.

## Pruebas autenticadas y publicación pendiente

- Requisitos aprobó las 178 pruebas de la rama y la compilación. Con la aplicación compilada y un PostgreSQL local con datos ficticios, el administrador inició sesión y guardó requisitos desde las funciones de Tarifas. El cliente inició sesión, vio el cambio, envió Canva con un correo y solicitó dos actas con el mismo campo para PDF o PNG. El administrador recuperó ambos adjuntos. Los reintentos produjeron un único cargo por solicitud. El inventario quedó disponible tras los encargos y se asignó al comprar streaming. Queda pendiente revisar el recorrido visual en vista previa y aplicar la migración en producción.
- PR #80 abierto en `f057deee`. Pasaron las 174 pruebas y la compilación local de los mismos archivos. Una sesión administrativa ficticia autenticó y leyó la entrega de prueba desde el servidor compilado. Queda pendiente comprobar la ficha en navegador. GitHub tiene Netlify instalado y Actions habilitado. Tras la reapertura y el cambio funcional, GitHub todavía no registra la ejecución y Netlify tampoco registra vista previa ni revisión pendiente. Producción continúa en el despliegue del PR #79. No se aplicaron migraciones, cambios de saldo ni configuraciones de despliegue en producción.

## Validación visual y reactivación del despliegue

- Netlify creó las vistas previas de los PR #80 y #81 sobre el mismo commit. GitHub Actions completó la validación #174. Con una sesión administrativa y datos ficticios, la ficha del PR #80 mostró vigencia, origen y fecha de entrega y mantuvo los controles a 390 y 1280 píxeles. PR #80 integrado en `06d1584`.
- La revisión visual autenticada con datos ficticios a 390 píxeles mostró un solo correo en Canva, CURP y un selector opcional PDF o imagen en el acta, y el botón Comprar para streaming disponible. Se conserva la evidencia de las 178 pruebas y la validación de compatibilidad de las migraciones.

- Tiendas contratadas, rama `feat/contracted-store-admin`. La administración usa encabezado propio de la tienda, reúne opciones de las secciones en un panel plegable y deja el enlace externo de imagen como alternativa al selector existente. Compilación aprobada. Pendiente comprobar la tienda piloto autenticada en móvil y escritorio.
- Publicación del PR #80. Netlify confirma que el sitio existente sigue enlazado a `marlystreamm-alt/catalago-marly`, con `main` y vistas previas habilitadas. GitHub permite Actions y el flujo pide lectura. El commit `ef3889d`, creado desde GitHub, actualiza el diagnóstico en la misma rama para volver a emitir el evento del PR. La publicación depende de una vista previa comprobable y la verificación autenticada.

## Tiendas contratadas: compras y configuración propia

- El panel de propietario consulta hasta 100 compras en línea de su propia tienda usando la sesión existente y el identificador de negocio resuelto en servidor. La consulta devuelve producto, importe y fecha, sin el contenido privado de la entrega. Permanecen disponibles los módulos existentes de catálogo, inventario y clientes según el plan.
- El portal de cliente usa un icono genérico para negocios sin logotipo y mantiene la marca de MA² en la tienda principal. Para nuevas tiendas, la columna de apariencia recibe una paleta neutra. Las filas existentes conservan su apariencia. La migración permanece en la rama de tiendas contratadas.
- Compilación y pruebas dirigidas satisfactorias. El caso SQL de dos negocios ficticios verificó registro, aislamiento de stock y compras, cargos únicos y activación de una tienda. En producción, `martgor-piloto` está suspendida, sin acceso de propietario configurado y sin portal de cliente activado. Quedan pendientes las pruebas autenticadas de propietario y comprador y el módulo financiero propio. Las finanzas de MA² tienen reglas y fuentes globales y eso requiere acotar sus consultas y escrituras al negocio antes de reutilizarlas.

### Prueba autenticada de la tienda piloto aislada

- La aplicación compilada validó una copia local de `martgor-piloto` con datos ficticios. El propietario inició sesión y vio su catálogo. El comprador inició sesión por separado, compró una unidad de streaming y pudo consultar su entrega. La compra apareció en el historial del propietario y una compra de otra tienda quedó fuera. También se verificó que la paleta de las nuevas tiendas fuera neutra y que la piloto conservara su apariencia.
- El alcance validado comprende catálogo, compra, entrega e historial. El módulo financiero por tienda, la revisión visual y la prueba en la piloto real siguen pendientes. La piloto de producción conserva su configuración y sus datos.

## Recuperación de publicación y prueba en la piloto real

- El PR #79 se abrió a las 07:03:17 de Monterrey. Netlify inició la vista previa cuatro segundos después sobre `6f96175`. GitHub terminó MA2 validation #172, el PR se fusionó y Netlify publicó `4d23cee`. El PR #80 tiene la misma rama base, repositorio, autor del último commit y flujo. Su SHA `f057deee` carece de ejecuciones y de un intento registrado de Netlify. El PR #81 vuelve a emitir la apertura con ese mismo SHA, sin commits adicionales ni otro sitio. La lista de Netlify sigue terminando en el PR #79 y su menú manual ofrece desplegar el proyecto, sin un selector de rama para la vista previa. La causa interna del bloqueo sigue sin confirmarse.
- Se reactivó solo `martgor-piloto` con el acceso de propietario de prueba y el portal de cliente. El propietario inició sesión contra martgor.shop y cargó 54 productos. Un cliente ficticio inició sesión, vio saldo cero e inventario vacío de la piloto. Se cerraron las sesiones de prueba y se retiraron el usuario y su ficha ficticios, con verificación de que no tenían compras ni movimientos. Se conservaron la vigencia del 2 de enero de 2027, el catálogo y los datos de contratación y pagos.
- El portal de cliente de la piloto mostraba un WhatsApp heredado aunque la tienda tiene su visibilidad desactivada. La corrección respeta esa configuración y oculta acciones de WhatsApp cuando el negocio no tiene un número visible y válido. La paleta neutra para altas nuevas queda pendiente de publicación, junto con Finanzas.

## Finanzas por tienda

- El panel del propietario permite registrar cuentas, ingresos, gastos, transferencias, anulaciones con historial, cortes y pendientes por cobrar o pagar. El servidor determina el negocio a partir de una sesión de propietario. Las llaves foráneas exigen que las cuentas pertenezcan a la misma tienda. Los registros se guardan en tablas nuevas y la migración no modifica saldos de cartera, finanzas centrales, contratación, pagos ni respaldos de MA².
- Se verificaron la nueva migración con dos tiendas ficticias, la compilación de producción y las operaciones con una sesión autenticada del dueño de una copia de la piloto. Las verificaciones cubrieron separación de cuentas, rechazo de transferencias ajenas, liquidación, anulación e idempotencia del corte y la transferencia. La revisión visual de esta rama y la publicación están pendientes, al igual que la aplicación de la migración de requisitos por producto. Se reutilizó la evidencia de las 174 y 178 pruebas previas.

## Publicación progresiva

- La ficha compacta del PR #80 quedó publicada en Netlify `6b109eaf0ee7c46c00496a33`. El dominio martgor.shop respondió con HTTP 200 después de publicar.
- El PR #82 aprobó GitHub Actions #177 y su vista previa. Se aplicaron las dos migraciones de requisitos. La comprobación de producción contó cuatro variantes de Canva con un solo correo y un Acta de nacimiento Express con CURP y adjunto opcional. El rol anónimo carece de permiso para ejecutar la compra configurada. El PR se integró en `f131f79`.
- Finanzas de tienda se revisó a 390 y 1280 píxeles con una sesión de propietario en la copia aislada de la piloto. Se confirmaron la vista de cuentas, el corte y el ajuste de tipos. La base de pruebas rechazó una transferencia a una cuenta ajena. El PR #83 conserva separados sus cambios y migraciones.


## Producción verificada el 2 de diciembre de 2026

- Recuperado el despliegue continuo desde `main` con el proyecto Netlify existente. El PR #80 se publicó primero en `06d1584` y el PR #82 en `f131f79`, despliegue `6b109f4b38b691c1ce4adba6`. Las dos migraciones de requisitos quedaron aplicadas y las cinco configuraciones se verificaron en la base de producción.
- El PR #83 aprobó GitHub Actions #179 y su vista previa. Aplicadas las migraciones de apariencia y Finanzas, se fusionó `67f3734` y Netlify confirmó como versión activa `6b109fe545ee0346c1993903`.
- En martgor.shop se autenticó un propietario de prueba de la piloto. Cargó 54 productos y el módulo de Finanzas con sus cuentas, movimientos, cortes y pendientes vacíos. El portal de cliente ocultó el WhatsApp de MA². La sesión se cerró. Las operaciones de caja, verificación de adjuntos y compras ficticias se probaron sobre datos aislados. No se hicieron compras ni movimientos financieros de prueba en producción.
- El diagnóstico confirmó que la demora inicial impidió observar las verificaciones de #80 y #81 durante la primera revisión. Posteriormente ambas vistas previas aparecieron sin cambiar la vinculación ni los permisos. La causa interna de esa demora no se confirmó.

## Inventario Netflix y accesos del panel

- La Netflix Completa registrada a las 12:20 de Monterrey el 2 de diciembre conservaba cinco perfiles derivados. La fecha del 1 de diciembre estaba tanto en la vigencia base como en la del proveedor. Con la confirmación de un mes, se corrigieron las cinco unidades y la cuenta original al 2 de enero de 2027 con historial. Los cinco perfiles quedaron disponibles. La cuenta principal permanece fuera de venta como unidad completa. La búsqueda de perfiles derivados en estado disponible con vigencia pasada encontró solo esta familia.
- El selector de estado del inventario compacto permite consultar Vencidas / bajas, y la búsqueda puede ampliarse a todo el inventario. La conversión ahora valida las fechas antes de guardar y en la misma transacción que crea los perfiles. Las divisiones nuevas marcan la cuenta principal como contenedor. Las tiendas contratadas también rechazan la entrega manual de una cuenta principal dividida.
- Entregas abre con las más recientes arriba y sin fecha al final, y permite invertir desde el filtro. Bóveda de documentos y Métodos pasan al menú principal reutilizando sus módulos.

## Publicación de inventario y panel

- El PR #84 pasó GitHub Actions #182 y la vista previa de Netlify. La migración de división de perfiles quedó aplicada. El compromiso de publicación fue `a91187b` en el despliegue de producción `6b10bdf5d3b9f0f97123f6f4`.
- La prueba de integración verificó el rechazo de la división de cuentas vencidas y el estado no vendible del contenedor. La revisión con una sesión de administrador y datos ficticios abrió los accesos directos y comprobó Entregas y Vigencias a 390 y 1280 píxeles.

## Automatización de cortes y conciliación

- El programador existente genera cortes diarios, semanales y mensuales en el horario elegido por cada negocio. El horario inicial es 00:30 de Monterrey. El borrador diario de MA² mantiene la ventana existente de revisión de pagos de medianoche. Se conservan los cortes manuales y ambos historiales se pueden descargar en CSV.
- Para MA², los avisos bancarios vinculados se concilian contra movimientos ya registrados cuando dirección, importe, fecha y referencia coinciden de manera única. Las coincidencias ambiguas y la falta de evidencia se revisan en el panel. Vincular un correo conserva el importe y saldo. La automatización no registra entradas ni salidas nuevas.
- Cada tienda contratada con cuentas financieras tiene su propio horario, libro de movimientos y cortes. Los avisos bancarios disponibles actualmente pertenecen a MA². En las tiendas contratadas, el estado definitivo se basa en el saldo comprobado de su propio corte manual. La automatización no usa el buzón de MA² para conciliar movimientos de otros negocios.
- La prueba SQL con datos ficticios verificó los tres periodos, el horario configurable, la idempotencia, la separación entre negocios, la vinculación de ingresos y egresos ya asentados, la detección de coincidencias ambiguas y el paso de provisional a definitivo al confirmar el saldo. Una sesión de propietario en la copia aislada de la piloto guardó un nuevo horario y vio solamente su historial. El navegador mostró el corte provisional y sus controles.

## Comprobación de producción de los PR #84 y #85

- Los dos despliegues usaron el proyecto Netlify existente. El dominio personalizado respondió con HTTP 200 y sirvió el mismo conjunto de recursos que cada despliegue de producción comprobado.
- En el inventario real, dos perfiles de la Netflix recuperada ya figuraban entregados. Los otros tres continuaban disponibles con vigencia al 2 de enero de 2027.
- El PR #85 aprobó GitHub Actions #184 y su vista previa. La migración se aplicó antes de integrar `15dfae5`. Netlify publicó el despliegue `6b10bec8db7de98de944b900`. El acceso autenticado de la piloto confirmó el horario inicial de 00:30 y su historial independiente. La piloto carece de cuentas financieras configuradas. El catálogo siguió mostrando 54 productos y el portal de cliente siguió respetando su configuración de WhatsApp.
- Una ejecución inicial de la función de cortes en producción generó un corte diario, uno semanal y uno mensual para MA². Los tres quedaron provisionales. La programación recurrente usa la función existente de Netlify. En la prueba local también se conservó el comportamiento del borrador diario previo.

## Ficha de Entregas y Vigencias

- La ficha compacta abre cerrada. La cabecera reúne plataforma y tipo, cliente, fecha de vencimiento, precio a la derecha y contador. Al abrirla, Editar lleva al editor existente de su origen y Credenciales conserva el acceso a los documentos protegidos. La ficha de inventario muestra el selector de vigencia separado de Renovó, Liberar y Sin suscripción.
- WhatsApp aparece con un número registrado y válido. Abre un borrador editable para próximo vencimiento, servicio vencido, renovación o mensaje personalizado. La persona revisa el texto y decide si lo envía en WhatsApp.
- Se verificó la ficha con una sesión autenticada y un caso ficticio. El navegador comprobó el encabezado, el estado cerrado, los controles visibles y sin solapamientos a 320, 390 y 1280 píxeles, la apertura del editor y del formulario de renovación y los cuatro borradores. No se enviaron mensajes de prueba ni se alteró producción.

## Ajustes de la ficha en móvil

- El selector de vigencia se limita al ancho interior de la tarjeta. El botón de contacto usa el icono de WhatsApp y mantiene el diálogo de mensajes.
- La ficha quita del texto mostrado los sufijos genéricos de tipo ya incluidos en nombres antiguos y muestra el tipo real del inventario. La normalización se aplica únicamente a la presentación y conserva los registros.

## Integridad de clientes y movimientos anulados

- La identificación automática de clientes utiliza el WhatsApp normalizado y el ámbito de MA². Un nombre coincidente con otro número ya no selecciona un cliente distinto. Cuando varios clientes comparten el mismo número se pide seleccionar el correcto. Las altas concurrentes con el mismo número conservan la identidad estable existente. Las pruebas usan datos ficticios y no modifican clientes previos.
- Una migración añade una referencia histórica del origen al anular un movimiento. Se conserva en la misma transacción y queda visible en Finanzas y su exportación. El identificador activo sigue disponible para corregir una conciliación. Una prueba aislada comprueba origen, repetición idempotente y saldo. Las anulaciones antiguas sin origen no se reconstruyen sin evidencia.
- Cyberdoc requiere una decisión separada antes de cambiar su interfaz, accesos o configuración. Pedidos usa componentes compartidos con entregas de otros orígenes, y Finanzas conserva cortes y depósitos relacionados. La conexión de Telegram puede admitir otros bots. Consultar la propuesta desglosada antes de cualquier retirada.

## Alerta de respaldo automático

- La tarea diaria registra en el historial existente el resultado de su ejecución, con etapa y código generales si falla. El panel principal mostrará una alerta cuando el último intento haya fallado, cuando no pueda consultar el estado o cuando el último éxito registrado tenga más de 36 horas.
- El estado empezará a registrarse con la siguiente ejecución programada. La alerta se consulta en el panel de administración. El registro no guarda claves, credenciales ni contenido de las copias y no crea servicios adicionales.

## Cobertura financiera de los respaldos

- La revisión posterior a Finanzas detectó que las seis tablas agregadas para tiendas y cortes automáticos no se habían incorporado a la copia. El snapshot se amplía de 48 a 54 tablas, incluyendo cuentas, movimientos, cortes y deudas de tiendas, horario y reportes automáticos. El contenido existente y el cifrado se conservan.
- En PostgreSQL aislado se creó una fila ficticia en cada una de las 54 tablas, se ejecutó el SQL de snapshot, se cifró y recuperó el resultado completo. Se comprobaron además copias ficticias con los 48 nombres anteriores y se rechazó una copia incompleta. La restauración completa de una copia real con esquema y restricciones de PostgreSQL aún está pendiente.

## Seguimiento de seguridad y alcance de Cyberdoc

- La trazabilidad de las nuevas anulaciones y la identificación por teléfono se publicaron en PR #88, después de pruebas aisladas y GitHub Actions #191. Las anulaciones antiguas sin origen guardado siguen requiriendo evidencia. La validación de duplicidad por teléfono también alcanza las rutas de pedidos que utilizan el identificador compartido.
- La alerta de resultado de respaldo en el panel se publicó en PR #89, con GitHub Actions #193. El resultado de la siguiente ejecución programada será la primera confirmación real de este registro. Una ejecución que nunca llegue a registrar resultado no se puede confirmar por este mecanismo hasta que exista un resultado previo.
- El alcance de respaldo de 54 tablas se publicó en PR #90, con GitHub Actions #195. La función de producción devolvió un conteo de 54 tablas. Falta verificar el siguiente archivo programado en Drive y recuperar una copia real con el esquema y restricciones de PostgreSQL.
- Dos propietarios autenticados en una copia aislada de dos tiendas consultaron sus propias cuentas y reportes. La segunda sesión no pudo crear un corte en una cuenta de la primera. La prueba incluyó el navegador de la piloto y datos ficticios. Las pruebas previas de compra entre tiendas siguen registradas en esta bitácora.
- Cyberdoc está sujeto a revisión explícita de la usuaria. En Pedidos > Ajustes, los controles de Telegram registran la conexión y permiten autorizar otros bots, por lo que ocultarlos o desactivarlos podría afectar otras integraciones. Alexa y las plantillas de mensajes comparten esta sección y pueden servir a otras funciones. El respaldo o ruta alternativa de pedidos también requiere revisar su uso antes de un cambio. Los pedidos históricos, documentos protegidos y acciones de entrega usan componentes compartidos con pedidos web. Finanzas mantiene cálculo y referencias de cortes y depósitos históricos. Ninguno de estos elementos queda identificado como innecesario solo por terminar la contratación de Cyberdoc.
- La revisión de metadatos encontró 102 documentos protegidos activos y 105 revocados al momento de la consulta. No se revisó el contenido cifrado y no se determina cuántos incluyen credenciales administrativas. Ningún enlace fue modificado.

## Resumen del día

- El panel principal reutiliza el resumen de stock y la lista de reportes existentes. Muestra las entregas de inventario del día con su importe registrado, pedidos pendientes, renovaciones e incidencias abiertas. El conteo de incidencias dirige al módulo existente de reportes y se actualiza al cargar el panel.

## Claridad antes de solicitar

- La tarjeta y el formulario identifican los servicios por encargo e informan el plazo disponible antes de confirmar el pago. Los campos configurados se agrupan bajo Datos necesarios. Las ventas de inventario continúan mostrando entrega inmediata.

## Publicación y pendientes de la revisión progresiva

- El resumen diario del panel se publicó en PR #91 con GitHub Actions #197. Una sesión administrativa ficticia comprobó los controles y el ajuste de la tarjeta a 320, 390 y 1280 píxeles. El importe mostrado corresponde a entregas registradas en inventario y no pretende sustituir la conciliación de ingresos.
- La indicación de servicio por encargo y datos necesarios se publicó en PR #92 con GitHub Actions #199. Una sesión ficticia de comprador verificó Canva, Acta de nacimiento y streaming disponible antes de confirmar.
- Los avisos de vencimiento de contratación incluyen una advertencia en la sesión de propietario cuando restan siete días o menos. La revisión de código realizada no confirma el envío independiente de recordatorios a los cinco, dos y un días; debe comprobarse antes de declararlos operativos.
- Siguen pendientes la restauración completa de la copia real en PostgreSQL con esquema y restricciones, la revisión del contenido cifrado de documentos históricos mediante un método que preserve las credenciales, la consolidación de evidencias financieras, plantillas persistentes, activación de clientes y revisión completa de módulos por giro. La primera ejecución programada del nuevo estado de respaldo todavía no se ha observado.

## Plantillas de avisos

- El diálogo de WhatsApp de Entregas y Vigencias permite editar y guardar una plantilla para cada tipo de aviso. Admite las variables cliente, servicio y vencimiento y prepara un mensaje revisable antes de abrir WhatsApp. Las plantillas se guardan únicamente en el navegador del dispositivo donde se editaron; no se cambian las plantillas compartidas con Cyberdoc.

## Pendientes financieros en un solo lugar

- Finanzas conserva la lista de avisos bancarios y agrega una sección plegable con ventas y compras de inventario sin un vínculo financiero activo. Cada candidato muestra plataforma, fecha, categoría e importe y permite abrir la lista de movimientos. Desde ahí también se puede consultar cortes.
- Estos candidatos requieren cotejar el pago por separado. No se crean, concilian ni ajustan movimientos automáticamente por mostrar el registro. Las ventas históricas liberadas sin identidad suficiente siguen fuera hasta contar con evidencia.

## Identidad en el historial de clientes

- La revisión posterior detectó que la vista agrupaba clientes solo por nombre y podía mostrar juntos sus saldos e historial. Cada ficha conserva ahora sus propios registros y cartera. Los pedidos asociados por identificador siguen vinculados; las asociaciones sin identificador requieren teléfono único o teléfono y nombre que identifiquen una sola ficha. Los casos ambiguos permanecen sin asignación automática para revisar.
- Con datos ficticios se comprobaron dos personas de igual nombre y distintos teléfonos, dos contactos que comparten teléfono, pedidos sin teléfono y cuentas independientes. No se modificaron registros ni saldos existentes.

## Publicaciones de avisos y seguridad de clientes

- PR #93 publicó plantillas editables para los avisos de WhatsApp, con GitHub Actions #201 y revisión autenticada con datos ficticios. Cada plantilla se guarda en el dispositivo donde se edita; no se envió ningún mensaje de prueba.
- PR #94 publicó los candidatos de inventario en Conciliación, con GitHub Actions #203. Una sesión administrativa ficticia abrió la sección y su acceso a movimientos. Los candidatos no se convierten automáticamente en pagos.
- PR #95 publicó la separación de fichas e historiales de clientes, con GitHub Actions #205. Un pedido que solo coincidía por nombre o cuyo teléfono es ambiguo permanece en Pedidos y deja de asociarse automáticamente a una ficha. La comprobación usó datos ficticios y no modificó carteras ni clientes de producción.

## Acceso con correo del cliente

- Desde la ficha de un cliente activo sin cuenta, el administrador puede crear acceso con su correo y una contraseña temporal. La cuenta queda vinculada al identificador existente, conservando su historial y saldo. Se rechaza un correo reservado o ya registrado y permanece disponible la generación de un identificador administrado para quien no tenga correo.
- En una aplicación aislada, una sesión administrativa creó un acceso ficticio, el cliente inició sesión con la contraseña temporal, el saldo de prueba permaneció en su ficha y se rechazaron el correo duplicado y una sesión administrativa no autorizada. El navegador mostró ambas opciones. El sistema presenta las credenciales al administrador para entregarlas al titular; esta función no envía un correo automáticamente ni verifica la propiedad del buzón.

## Publicación del acceso con correo

- PR #96 pasó GitHub Actions #207 y su vista previa. El acceso administrado con correo del cliente se publicó en el despliegue de producción de Netlify `6b10eea51004e93466fbeaa0`. La prueba autenticada y de navegador se realizó con datos ficticios en un entorno aislado.
- Esta opción crea el acceso sobre la ficha existente y requiere que la administradora entregue al cliente la contraseña temporal. El registro autónomo del cliente mantiene sus campos actuales y aún está pendiente una revisión de verificación de correo y vinculación segura para simplificarlo.

## Módulo financiero por tienda

- Finanzas se agrega a los permisos configurables de cada tienda. Las tiendas existentes sin el indicador conservan el acceso anterior. Las tiendas nuevas lo reciben desactivado hasta que se habilite en sus módulos. Desactivarlo conserva sus cuentas, movimientos, cortes y ajustes.
- El panel de propietario, las funciones de servidor y los cortes programados respetan el permiso. Una prueba autenticada de dos propietarios confirmó el rechazo con el módulo desactivado, la ausencia del panel y la recuperación de las mismas cuentas al reactivarlo. Una prueba SQL confirmó que se omiten sus cortes y se conserva el comportamiento de las tiendas anteriores.

## Publicación del permiso financiero

- PR #97 pasó GitHub Actions #209 y su vista previa; se publicó en Netlify `6b10f039e250ba83062e43ce`. Después de publicar, una prueba autenticada de la tienda piloto comprobó acceso del propietario, catálogo, finanzas propias y configuración de cortes.
- El aviso de vencimiento se muestra en el panel del propietario cuando restan siete días o menos. No se ha confirmado un envío independiente a cinco, dos y un días.

## Contratación pública en espera

- La configuración existente de ventas estaba desactivada. Se mantiene ese control administrativo; mientras esté apagado, la página pública y la ruta de contratación solo muestran Próximamente y la API pública no entrega planes ni instrucciones de pago. Las tiendas existentes y su administración no se modifican.
