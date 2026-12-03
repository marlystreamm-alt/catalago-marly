import type { InstructionMethod } from "./types";

type Row = { id: string; detail: string | null; created_at: string };
type Fields = Omit<InstructionMethod, "id" | "createdAt" | "updatedAt">;
const MAIN_CHANNEL = "instruction_method";
const COLUMNS = "id,detail,created_at";

export async function methodsScope(auth: { code: string } | { ownerToken: string }) {
  if ("ownerToken" in auth) {
    const { requireOwnerCtx } = await import("@/lib/menus/menus.server");
    const { business } = await requireOwnerCtx(auth.ownerToken);
    if (business.serviceKind !== "store" || !business.features.instruction_methods) {
      throw new Error("Métodos no está autorizado para esta tienda.");
    }
    return { channel: `${MAIN_CHANNEL}:${business.id}`, encrypted: true };
  }
  const { requireAdminCode } = await import("@/lib/notify/notify.server");
  await requireAdminCode(auth.code);
  return { channel: MAIN_CHANNEL, encrypted: false };
}

type Scope = Awaited<ReturnType<typeof methodsScope>>;

async function parse(row: Row, scope: Scope): Promise<InstructionMethod | null> {
  try {
    const detail = row.detail ?? "";
    const data = scope.encrypted
      ? await (await import("@/lib/deliveries/deliveries.server")).decryptPayload<Partial<InstructionMethod>>(detail)
      : JSON.parse(detail) as Partial<InstructionMethod>;
    if (!data.name) return null;
    return {
      id: row.id,
      name: String(data.name),
      instruction: String(data.instruction ?? ""),
      notes: String(data.notes ?? ""),
      link: String(data.link ?? ""),
      image: String(data.image ?? ""),
      active: data.active !== false,
      sortOrder: Number(data.sortOrder ?? 0),
      createdAt: String(data.createdAt ?? row.created_at),
      updatedAt: String(data.updatedAt ?? data.createdAt ?? row.created_at),
    };
  } catch (error) {
    if (scope.encrypted) throw error;
    return null;
  }
}

export async function listMethods(scope: Scope) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("notification_log").select(COLUMNS).eq("channel", scope.channel)
    .order("created_at", { ascending: true }).limit(500);
  if (error) throw new Error(error.message);
  return (await Promise.all((data ?? []).map(row => parse(row, scope))))
    .filter((method): method is InstructionMethod => method !== null)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "es"));
}

export async function saveMethod(scope: Scope, fields: Fields, id?: string): Promise<InstructionMethod> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const table = supabaseAdmin.from("notification_log");
  const now = new Date().toISOString();
  let createdAt = now;
  if (id) {
    const current = await table.select(COLUMNS).eq("id", id).eq("channel", scope.channel).maybeSingle();
    if (current.error || !current.data) throw new Error("Método no encontrado");
    const original = await parse(current.data, scope);
    if (!original) throw new Error("Método no encontrado");
    createdAt = original.createdAt;
  }
  const method = { ...fields, createdAt, updatedAt: now };
  const detail = scope.encrypted
    ? await (await import("@/lib/deliveries/deliveries.server")).encryptPayload(method)
    : JSON.stringify(method);
  const values = { attempt: method.sortOrder, status: method.active ? "active" : "hidden", detail };
  const query = id
    ? table.update(values).eq("id", id).eq("channel", scope.channel)
    : table.insert({ ...values, channel: scope.channel, kind: "method" });
  const { data, error } = await query.select("id,created_at").maybeSingle();
  if (error || !data) throw new Error("No se pudo guardar el método.");
  return { ...method, id: data.id, createdAt: id ? createdAt : data.created_at };
}

export async function deleteMethod(scope: Scope, id: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("notification_log").delete()
    .eq("id", id).eq("channel", scope.channel).select("id").maybeSingle();
  if (error || !data) throw new Error("No se pudo eliminar el método.");
}
