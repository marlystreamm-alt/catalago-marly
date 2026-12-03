import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const adminInput = z.object({ code: z.string().min(4).max(200) });
const uuid = z.string().uuid();
const shopInput = adminInput.extend({ business: uuid });
const amount = z.number().int().min(0).max(100_000_000);
const method = z.enum(["cash", "transfer", "card"]);
export type PaymentMethod = z.infer<typeof method>;

export type PosSale = {
  id: string;
  method: PaymentMethod;
  total_cents: number;
  created_at: string;
  lines: { id: string; name: string; quantity: number; price_cents: number }[];
};

async function dbForAdmin(code: string, business?: string) {
  await (await import("@/lib/notify/notify.server")).requireAdminCode(code);
  const db = (await import("./operations.server")).opsDB();
  if (business) {
    const { financeToday } = await import("./finance");
    const result = await db.from("menu_businesses").select("id,active,access_suspended,slug,expires_on,features")
      .eq("id", business).maybeSingle();
    const shop = result.data;
    if (result.error || !shop?.active || shop.access_suspended || shop.slug === "ma2" || shop.features?.finance === false ||
        (shop.expires_on && shop.expires_on < financeToday())) {
      throw Error("Caja requiere una tienda vigente con Finanzas habilitadas.");
    }
  }
  return db;
}

export const posBusinesses = createServerFn({ method: "POST" })
  .validator((value: unknown) => adminInput.parse(value))
  .handler(async ({ data }): Promise<{ id: string; name: string }[]> => {
    const db = await dbForAdmin(data.code);
    const result = await db
      .from("menu_businesses")
      .select("id,name")
      .eq("active", true)
      .neq("slug", "ma2")
      .eq("access_suspended", false)
      .or("features->>finance.is.null,features->>finance.neq.false")
      .or(`expires_on.is.null,expires_on.gte.${(await import("./finance")).financeToday()}`)
      .order("name");
    if (result.error) throw Error("No se pudieron cargar los negocios.");
    return result.data ?? [];
  });

export const posFinanceAccounts = createServerFn({ method: "POST" })
  .validator((value: unknown) => shopInput.parse(value))
  .handler(async ({ data }): Promise<{ id: string; name: string }[]> => {
    const db = await dbForAdmin(data.code, data.business);
    const result = await db.from("martgor_shop_finance_accounts").select("id,name")
      .eq("business_id", data.business).order("name");
    if (result.error) throw Error("No se pudieron cargar las cuentas de la tienda.");
    return result.data ?? [];
  });

export const posLoad = createServerFn({ method: "POST" })
  .validator((value: unknown) => shopInput.parse(value))
  .handler(async ({ data }) => {
    const db = await dbForAdmin(data.code, data.business);
    const [register, products, shifts] = await Promise.all([
      db.from("ma2_pos_registers").select("*").eq("business_id", data.business).maybeSingle(),
      db
        .from("ma2_pos_products")
        .select("id,name,price_cents,stock")
        .eq("business_id", data.business)
        .order("name"),
      db
        .from("ma2_pos_shifts")
        .select("id,opened_at,opening_cents,closed_at,counted_cents")
        .eq("business_id", data.business)
        .order("opened_at", { ascending: false })
        .limit(20),
    ]);
    if (register.error || products.error || shifts.error) throw Error("No se pudo cargar Caja.");
    const shiftList = (shifts.data ?? []) as {
      id: string;
      opened_at: string;
      opening_cents: number;
      closed_at: string | null;
      counted_cents: number | null;
    }[];
    return {
      register: register.data as {
        cash_account_id: string;
        transfer_account_id: string | null;
        card_account_id: string | null;
      } | null,
      products: (products.data ?? []) as {
        id: string;
        name: string;
        price_cents: number;
        stock: number | null;
      }[],
      shifts: shiftList,
    };
  });

export const posShiftReport = createServerFn({ method: "POST" })
  .validator((value: unknown) => shopInput.extend({ shift: uuid }).parse(value))
  .handler(async ({ data }) => {
    const db = await dbForAdmin(data.code, data.business);
    const [totals, sales] = await Promise.all([
      db.rpc("ma2_pos_shift_totals", { p_business: data.business, p_shift: data.shift }),
      db
        .from("ma2_pos_sales")
        .select("id,method,total_cents,created_at,lines")
        .eq("business_id", data.business)
        .eq("shift_id", data.shift)
        .order("created_at", { ascending: false })
        .limit(30),
    ]);
    if (totals.error || sales.error) throw Error("No se pudo cargar el corte.");
    return {
      totals: (totals.data ?? []) as { method: PaymentMethod; total_cents: number }[],
      sales: (sales.data ?? []) as PosSale[],
    };
  });

export const posEnable = createServerFn({ method: "POST" })
  .validator((value: unknown) =>
    shopInput.extend({ cash: uuid, transfer: uuid.nullable(), card: uuid.nullable() }).parse(value),
  )
  .handler(async ({ data }) => {
    const db = await dbForAdmin(data.code, data.business);
    const result = await db.from("ma2_pos_registers").insert({
      business_id: data.business,
      cash_account_id: data.cash,
      transfer_account_id: data.transfer,
      card_account_id: data.card,
    });
    if (result.error && result.error.code !== "23505") throw Error("No se pudo activar Caja.");
  });

export const posSaveProduct = createServerFn({ method: "POST" })
  .validator((value: unknown) =>
    shopInput
      .extend({
        id: uuid,
        name: z.string().trim().min(1).max(100),
        price: amount.min(1),
        stock: z.number().int().min(0).max(1_000_000).nullable(),
      })
      .parse(value),
  )
  .handler(async ({ data }) => {
    const db = await dbForAdmin(data.code, data.business);
    const result = await db.from("ma2_pos_products").insert({
      id: data.id,
      business_id: data.business,
      name: data.name,
      price_cents: data.price,
      stock: data.stock,
    });
    if (result.error && result.error.code !== "23505")
      throw Error("No se pudo guardar el producto.");
  });

export const posRestock = createServerFn({ method: "POST" })
  .validator((value: unknown) =>
    shopInput
      .extend({
        id: uuid,
        stock: z.number().int().min(0).max(1_000_000),
        previous: z.number().int().min(0).max(1_000_000),
      })
      .parse(value),
  )
  .handler(async ({ data }) => {
    const db = await dbForAdmin(data.code, data.business);
    const result = await db
      .from("ma2_pos_products")
      .update({ stock: data.stock })
      .eq("id", data.id)
      .eq("business_id", data.business)
      .eq("stock", data.previous)
      .select("id")
      .maybeSingle();
    if (result.error || !result.data)
      throw Error("Las existencias cambiaron. Actualiza Caja antes de ajustarlas.");
  });

export const posOpen = createServerFn({ method: "POST" })
  .validator((value: unknown) => shopInput.extend({ opening: amount }).parse(value))
  .handler(async ({ data }) => {
    const db = await dbForAdmin(data.code, data.business);
    const result = await db
      .from("ma2_pos_shifts")
      .insert({ business_id: data.business, opening_cents: data.opening });
    if (result.error && result.error.code !== "23505") throw Error("No se pudo abrir el turno.");
  });

export const posClose = createServerFn({ method: "POST" })
  .validator((value: unknown) => shopInput.extend({ shift: uuid, counted: amount }).parse(value))
  .handler(async ({ data }) => {
    const db = await dbForAdmin(data.code, data.business);
    const result = await db
      .from("ma2_pos_shifts")
      .update({ closed_at: new Date().toISOString(), counted_cents: data.counted })
      .eq("id", data.shift)
      .eq("business_id", data.business)
      .is("closed_at", null);
    if (result.error) throw Error("No se pudo cerrar el turno.");
  });

export const posCheckout = createServerFn({ method: "POST" })
  .validator((value: unknown) =>
    shopInput
      .extend({
        shift: uuid,
        request: uuid,
        method,
        cart: z
          .array(
            z.object({
              id: uuid,
              quantity: z.number().int().min(1).max(999),
              price_cents: amount.min(1),
            }),
          )
          .min(1)
          .max(100),
      })
      .parse(value),
  )
  .handler(async ({ data }): Promise<PosSale> => {
    const db = await dbForAdmin(data.code, data.business);
    const result = await db.rpc("ma2_pos_checkout", {
      p_business: data.business,
      p_shift: data.shift,
      p_request: data.request,
      p_method: data.method,
      p_cart: data.cart,
    });
    if (result.error || !result.data)
      throw Error(
        result.error?.code === "P0001"
          ? result.error.message
          : "No se pudo confirmar la venta. Intenta de nuevo.",
      );
    return result.data as PosSale;
  });
