<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Cyberdoc delivery association and completion use server-only transactional RPCs keyed by the order UUID; row locks keep stock, audit and notification effects atomic under retries and concurrent manual completion.
- Document generation is committed before automatic completion; failed completion returns the saved delivery and supports retry without generating another document.

- Vigencias, Stock, Entregas, Clientes e Historial deben respetar la misma decisión de la operadora. **Renovó** conserva la asignación y actualiza la vigencia. **Liberar** requiere confirmar acceso y vigencia activa del proveedor, archiva la venta y devuelve la unidad al inventario. **Sin suscripción** la envía a Vencidas y cierra el acceso correspondiente. En MA², Renovó puede vincular un ingreso existente con referencia. Liberar y Sin suscripción no generan movimientos. Las decisiones conservan los importes de la venta original y no vuelven a vincular un pedido anterior a una unidad reutilizada. Reutilizar las transacciones de stock para implementar estas decisiones.

## Política permanente de MA²

Primero optimizar, después aprovechar los recursos existentes y únicamente cuando sea realmente necesario, invertir. Esta política se aplica durante toda la vida del negocio, aunque crezcan las ventas, los ingresos o el número de clientes.

- Antes de diseñar, cambiar, automatizar o contratar, comprobar la necesidad, el consumo y las prestaciones disponibles. Preferir soluciones gratuitas o ya contratadas y reutilizar funciones existentes. Diseñar para ampliar capacidad por etapas sin reconstruir ni anticipar compras.
- Aplicar a Supabase, Netlify, GitHub y Actions, Google Drive, Apps Script, IA y ChatGPT Work, correo, imágenes, Alexa, notificaciones, dominios, alojamiento, respaldos, automatizaciones y todo servicio o integración actual o futura. Evitar transferencias, consultas, almacenamiento, ejecuciones y procesos duplicados o sin beneficio medible.
- Conservar seguridad, privacidad, historial, integridad de datos e inventario, experiencia y velocidad, ventas, pagos, garantías, estabilidad y recuperación de respaldos cifrados de 21 días. Evitar que una reducción de costos deteriore la operación o el crecimiento.
- Comparar alternativas antes de recomendar pagos. Documentar necesidad, costo mensual y anual, beneficios, riesgos de no contratar e impacto sobre el margen. Distinguir ahorro observado de proyecciones. Nunca contratar, generar gastos o aumentar presupuestos sin autorización expresa de Marla. Mantener los presupuestos de GitHub en cero.
- Trabajar en rama independiente. Reutilizar evidencia válida, ejecutar solo pruebas afectadas, agrupar cambios, compilaciones, publicaciones e informe final. No desplegar por documentación. Pedir autorización antes de modificar producción, publicar, aplicar migraciones productivas o eliminar información. Conservar los pilotos en pausa.
- Usar la supervisión matutina existente para riesgos de cuotas, bloqueos, vencimientos y cobros. Mantener fuentes y fechas verificables. Agrupar lecturas, distinguir datos faltantes de valores cero y evitar tareas o avisos duplicados. Seguir la [guía de operación](docs/operacion/publicacion-progresiva-20261223.md).
