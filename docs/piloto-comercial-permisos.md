# MARTGOR — piloto privado y licencias comerciales

## Requisitos de aceptación
- Contratación pública cerrada; no publicar precios ni cobrar suscripciones durante el piloto. Mantener las compras normales de MA².
- Alta de negocio piloto exclusivamente por administrador general, sin registrar ingresos ficticios. Vigencia de 60 minutos desde el primer acceso, comprobada en servidor; no reiniciable por recarga o cierre de sesión. Conservar datos al vencer.
- Reutilizar licencias, permisos y auditoría existentes; preservar accesos de negocios actuales.
- Catálogo de módulos con estados oculto, disponible y habilitado; asignación por paquete y excepciones por negocio. Precio comercial sin definir hasta autorización explícita.
- Permisos independientes por pestaña y operación: catálogo (ver, crear, editar, eliminar, publicar), inventario (ver, agregar, editar, eliminar, asignar, revelar credenciales, exportar), ventas (ver, registrar, cancelar), clientes (ver, crear, editar, exportar), monedero (ver, recargar, ajustar), finanzas (ver, registrar, exportar), garantías (ver, resolver), caja (activar, abrir, cobrar, cancelar, cerrar, consultar cortes), colaboradores (crear, editar, revocar), estadísticas (ver, exportar), apariencia (editar), avisos (crear, publicar), configuración (ver, editar).
- Validar autorización y pertenencia al negocio en cada operación del servidor, no solo en navegación. Colaboradores no pueden superar permisos del negocio. Caja opcional y deshabilitada por defecto para nuevas licencias.
- Registrar cambios de permisos, licencias y módulos con actor, fecha, valores anterior y nuevo. No borrar información al desactivar.
- Pruebas: acceso autorizado y denegado, aislamiento entre negocios, vencimiento piloto, reactivación administrativa, ausencia de cobro y contratación pública, regresión de clientes existentes, respaldo y restauración.
- Agrupar cambios y validar antes de publicar; no desplegar automáticamente esta rama. REF PRO fuera de alcance.

Estado: especificación de implementación; no implica que los requisitos estén implementados o verificados.
