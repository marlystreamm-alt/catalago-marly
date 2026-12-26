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
