import { useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getSavedCode } from "@/lib/notify/client";
import { financeListAccounts } from "@/lib/workspace/finance.functions";
import { money as formatPesos } from "@/lib/workspace/model";
import {
  posBusinesses,
  posCheckout,
  posClose,
  posEnable,
  posLoad,
  posOpen,
  posRestock,
  posSaveProduct,
  posShiftReport,
  type PaymentMethod,
  type PosSale,
} from "@/lib/workspace/pos.functions";

const paymentLabels: Record<PaymentMethod, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  card: "Tarjeta",
};
const selectClass = "min-h-10 rounded-md border bg-background px-3";
const dayTime = new Intl.DateTimeFormat("es-MX", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Monterrey",
});

const money = (cents: number) => formatPesos(cents / 100);
const pesos = (value: FormDataEntryValue | null) => Math.round(Number(value) * 100);

function printReceipt(business: string, sale: PosSale) {
  const ticket = window.open("", "_blank", "popup,width=420,height=600");
  if (!ticket) throw Error("Permite ventanas emergentes para imprimir el ticket.");
  ticket.opener = null;
  ticket.document.title = "Ticket " + sale.id.slice(0, 8);
  const page = ticket.document.createElement("pre");
  page.style.whiteSpace = "pre-wrap";
  page.textContent = [
    business,
    dayTime.format(new Date(sale.created_at)),
    "Folio " + sale.id,
    "",
    ...sale.lines.map(
      (line) => line.quantity + " × " + line.name + " · " + money(line.price_cents * line.quantity),
    ),
    "",
    "Total " + money(sale.total_cents),
    paymentLabels[sale.method],
  ].join("\n");
  ticket.document.body.append(page);
  ticket.print();
}

export function PosPanel() {
  const [business, setBusiness] = useState("");
  const businesses = useQuery({
    queryKey: ["pos-businesses"],
    queryFn: () => posBusinesses({ data: { code: getSavedCode() } }),
  });
  const options = businesses.data ?? [];
  const selected = options.find((option) => option.id === business) ?? options[0];

  return (
    <div className="space-y-4">
      <label className="grid max-w-sm gap-1 text-sm font-medium">
        Negocio
        <select
          className={selectClass}
          value={selected?.id ?? ""}
          onChange={(event) => setBusiness(event.target.value)}
        >
          {!selected && <option value="">Selecciona un negocio</option>}
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
      </label>
      {businesses.isPending && <p>Cargando negocios…</p>}
      {businesses.isError && <p role="alert">No se pudieron cargar los negocios.</p>}
      {businesses.isSuccess && !selected && <p>Registra un negocio para activar su caja.</p>}
      {selected && (
        <BusinessRegister key={selected.id} business={selected.id} name={selected.name} />
      )}
    </div>
  );
}

function BusinessRegister({ business, name }: { business: string; name: string }) {
  const queryClient = useQueryClient();
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [reportId, setReportId] = useState("");
  const [receipt, setReceipt] = useState<PosSale | null>(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const key = ["pos", business];
  const requestData = () => ({ code: getSavedCode(), business });
  const registerQuery = useQuery({
    queryKey: key,
    queryFn: () => posLoad({ data: requestData() }),
  });
  const { register, products = [], shifts = [] } = registerQuery.data ?? {};
  const accounts = useQuery({
    queryKey: ["pos-finance-accounts"],
    queryFn: () => financeListAccounts({ data: { code: getSavedCode() } }),
    enabled: register === null,
  });
  const shift = shifts.find((item) => !item.closed_at);
  const reportShift = shifts.find((item) => item.id === reportId) ?? shift ?? shifts[0];
  const report = useQuery({
    queryKey: [...key, "report", reportShift?.id],
    queryFn: () => posShiftReport({ data: { ...requestData(), shift: reportShift!.id } }),
    enabled: Boolean(reportShift),
  });
  const cart = products
    .filter((product) => quantities[product.id] > 0)
    .map((product) => ({
      id: product.id,
      quantity: quantities[product.id],
      price_cents: product.price_cents,
    }));
  const total = cart.reduce((sum, line) => sum + line.quantity * line.price_cents, 0);
  const paid = (method: PaymentMethod) =>
    Number(report.data?.totals.find((row) => row.method === method)?.total_cents ?? 0);
  const expected = (reportShift?.opening_cents ?? 0) + paid("cash");

  function submit(action: (fields: FormData) => Promise<void>, reset = false) {
    return async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (submitting.current) return;
      submitting.current = true;
      const form = event.currentTarget;
      const fields = new FormData(form);
      setBusy(true);
      setError("");
      try {
        await action(fields);
        if (reset) form.reset();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "No se pudo completar la operación.");
      } finally {
        await queryClient.invalidateQueries({ queryKey: key });
        submitting.current = false;
        setBusy(false);
      }
    };
  }

  function showTicket(sale: PosSale) {
    try {
      printReceipt(name, sale);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo imprimir el ticket.");
    }
  }

  if (registerQuery.isPending) return <p>Cargando caja…</p>;
  if (registerQuery.isError && !registerQuery.data)
    return (
      <Button variant="outline" onClick={() => void registerQuery.refetch()}>
        Reintentar cargar Caja
      </Button>
    );

  const accountOptions = accounts.data?.map((account) => (
    <option key={account.id} value={account.id}>
      {account.name}
    </option>
  ));

  return (
    <div className="space-y-4">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!register ? (
        <form
          className="seller-card space-y-3"
          onSubmit={submit(async (fields) => {
            await posEnable({
              data: {
                ...requestData(),
                cash: String(fields.get("cash")),
                transfer: String(fields.get("transfer") || "") || null,
                card: String(fields.get("card") || "") || null,
              },
            });
          })}
        >
          <h2 className="font-semibold">Activar Caja</h2>
          {accounts.isError && <p role="alert">No se pudieron cargar las cuentas de Finanzas.</p>}
          {accounts.isSuccess && !accounts.data.length && (
            <p>Crea una cuenta en Finanzas para registrar los cobros.</p>
          )}
          <div className="grid gap-2 sm:grid-cols-3">
            {Object.entries(paymentLabels).map(([method, label]) => (
              <label key={method} className="grid gap-1 text-sm">
                Cuenta para {label.toLowerCase()}
                <select className={selectClass} name={method} required={method === "cash"}>
                  <option value="">{method === "cash" ? "Seleccionar" : "Sin habilitar"}</option>
                  {accountOptions}
                </select>
              </label>
            ))}
          </div>
          <Button disabled={busy || !accounts.data?.length}>Activar Caja</Button>
        </form>
      ) : (
        <>
          {!shift ? (
            <form
              className="seller-card space-y-3"
              onSubmit={submit(async (fields) => {
                await posOpen({
                  data: { ...requestData(), opening: pesos(fields.get("opening")) },
                });
                setReportId("");
              })}
            >
              <h2 className="font-semibold">Abrir turno</h2>
              <label className="grid max-w-xs gap-1 text-sm">
                Efectivo inicial
                <Input
                  name="opening"
                  type="number"
                  min="0"
                  max="1000000"
                  step="0.01"
                  defaultValue="0"
                  required
                />
              </label>
              <Button disabled={busy}>Abrir turno</Button>
            </form>
          ) : (
            <form
              className="seller-card space-y-3"
              onSubmit={submit(async (fields) => {
                const method = String(fields.get("method")) as PaymentMethod;
                const storageKey =
                  "martgor-pos:" + JSON.stringify([business, shift.id, method, cart]);
                const request = sessionStorage.getItem(storageKey) ?? crypto.randomUUID();
                sessionStorage.setItem(storageKey, request);
                const sale = await posCheckout({
                  data: { ...requestData(), shift: shift.id, request, method, cart },
                });
                sessionStorage.removeItem(storageKey);
                setReceipt(sale);
                setQuantities({});
                setReportId(shift.id);
              })}
            >
              <h2 className="font-semibold">Venta de mostrador</h2>
              {!products.length && (
                <p className="text-sm">Agrega un producto o servicio para cobrar.</p>
              )}
              {products.map((product) => (
                <label
                  key={product.id}
                  className="flex items-center justify-between gap-2 border-b py-2 text-sm"
                >
                  <span>
                    {product.name} · {money(product.price_cents)}
                    {product.stock !== null && (
                      <small className="block text-muted-foreground">
                        {product.stock} disponibles
                      </small>
                    )}
                  </span>
                  <Input
                    className="w-20"
                    type="number"
                    min="0"
                    step="1"
                    max={Math.min(product.stock ?? 999, 999)}
                    aria-label={"Cantidad de " + product.name}
                    value={quantities[product.id] || ""}
                    onChange={(event) =>
                      setQuantities((previous) => ({
                        ...previous,
                        [product.id]: Number(event.target.value),
                      }))
                    }
                  />
                </label>
              ))}
              <div className="flex flex-wrap items-end gap-3">
                <label className="grid gap-1 text-sm">
                  Forma de pago
                  <select name="method" className={selectClass}>
                    <option value="cash">Efectivo</option>
                    {register.transfer_account_id && (
                      <option value="transfer">Transferencia</option>
                    )}
                    {register.card_account_id && <option value="card">Tarjeta</option>}
                  </select>
                </label>
                <Button disabled={busy || !cart.length}>Registrar cobro de {money(total)}</Button>
              </div>
            </form>
          )}
          {receipt && (
            <div
              className="seller-card flex flex-wrap items-center justify-between gap-2"
              role="status"
            >
              <span>Venta registrada · {money(receipt.total_cents)}</span>
              <Button variant="outline" onClick={() => showTicket(receipt)}>
                Imprimir ticket
              </Button>
            </div>
          )}
          <details className="seller-card">
            <summary className="cursor-pointer font-semibold">Productos y existencias</summary>
            <form
              className="mt-3 space-y-2"
              onSubmit={submit(async (fields) => {
                const stock = fields.get("stock");
                await posSaveProduct({
                  data: {
                    ...requestData(),
                    id: crypto.randomUUID(),
                    name: String(fields.get("name")),
                    price: pesos(fields.get("price")),
                    stock: stock === "" ? null : Number(stock),
                  },
                });
              }, true)}
            >
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="grid gap-1 text-sm">
                  Producto o servicio
                  <Input name="name" maxLength={100} required />
                </label>
                <label className="grid gap-1 text-sm">
                  Precio en pesos
                  <Input name="price" type="number" min="0.01" max="1000000" step="0.01" required />
                </label>
                <label className="grid gap-1 text-sm">
                  Existencias
                  <Input
                    name="stock"
                    type="number"
                    min="0"
                    max="1000000"
                    step="1"
                    placeholder="Vacío si es servicio"
                  />
                </label>
              </div>
              <Button disabled={busy}>Agregar</Button>
            </form>
            {products
              .filter((product) => product.stock !== null)
              .map((product) => (
                <form
                  className="mt-2 flex flex-wrap items-end gap-2"
                  key={product.id + ":" + product.stock}
                  onSubmit={submit(async (fields) => {
                    await posRestock({
                      data: {
                        ...requestData(),
                        id: product.id,
                        stock: Number(fields.get("stock")),
                        previous: product.stock!,
                      },
                    });
                  })}
                >
                  <label className="grid gap-1 text-sm">
                    {product.name}
                    <Input
                      name="stock"
                      type="number"
                      min="0"
                      max="1000000"
                      step="1"
                      defaultValue={product.stock!}
                      required
                    />
                  </label>
                  <Button variant="outline" disabled={busy}>
                    Actualizar existencias
                  </Button>
                </form>
              ))}
          </details>
          {reportShift && (
            <section className="seller-card space-y-3">
              <h2 className="font-semibold">Corte de caja</h2>
              <label className="grid max-w-sm gap-1 text-sm">
                Turno
                <select
                  className={selectClass}
                  value={reportShift.id}
                  onChange={(event) => setReportId(event.target.value)}
                >
                  {shifts.map((item) => (
                    <option key={item.id} value={item.id}>
                      {dayTime.format(new Date(item.opened_at))} ·{" "}
                      {item.closed_at ? "Cerrado" : "Abierto"}
                    </option>
                  ))}
                </select>
              </label>
              {report.isPending && <p>Cargando corte…</p>}
              {report.isError && <p role="alert">No se pudo cargar el corte.</p>}
              {report.data && (
                <>
                  <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                    {Object.entries(paymentLabels).map(([method, label]) => (
                      <div key={method}>
                        <dt>{label}</dt>
                        <dd className="font-semibold">{money(paid(method as PaymentMethod))}</dd>
                      </div>
                    ))}
                    <div>
                      <dt>Efectivo esperado</dt>
                      <dd className="font-semibold">{money(expected)}</dd>
                    </div>
                    {reportShift.counted_cents !== null && (
                      <>
                        <div>
                          <dt>Efectivo contado</dt>
                          <dd>{money(reportShift.counted_cents)}</dd>
                        </div>
                        <div>
                          <dt>Diferencia</dt>
                          <dd>{money(reportShift.counted_cents - expected)}</dd>
                        </div>
                      </>
                    )}
                  </dl>
                  {!reportShift.closed_at && (
                    <form
                      className="flex flex-wrap items-end gap-2"
                      onSubmit={submit(async (fields) => {
                        await posClose({
                          data: {
                            ...requestData(),
                            shift: reportShift.id,
                            counted: pesos(fields.get("counted")),
                          },
                        });
                        setQuantities({});
                      })}
                    >
                      <label className="grid gap-1 text-sm">
                        Efectivo contado
                        <Input
                          name="counted"
                          type="number"
                          min="0"
                          max="1000000"
                          step="0.01"
                          required
                        />
                      </label>
                      <Button variant="outline" disabled={busy}>
                        Cerrar turno
                      </Button>
                    </form>
                  )}
                  {report.data.sales.length > 0 && (
                    <details>
                      <summary className="cursor-pointer text-sm font-medium">
                        Tickets recientes
                      </summary>
                      {report.data.sales.map((sale) => (
                        <div
                          key={sale.id}
                          className="flex flex-wrap items-center justify-between gap-2 border-b py-2 text-sm"
                        >
                          <span>
                            {dayTime.format(new Date(sale.created_at))} · {money(sale.total_cents)}
                          </span>
                          <Button variant="outline" size="sm" onClick={() => showTicket(sale)}>
                            Imprimir ticket
                          </Button>
                        </div>
                      ))}
                    </details>
                  )}
                </>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
