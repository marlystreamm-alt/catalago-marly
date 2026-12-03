import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const customerCreditMode = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z
      .object({
        code: z.string().min(4),
        clientId: z.string().uuid(),
        mode: z.enum(["manual", "automatic"]),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { requireAdminCode } = await import("@/lib/notify/notify.server");
    await requireAdminCode(data.code);
    const { opsDB, readRecord } = await import("@/lib/workspace/operations.server");
    const client = await readRecord(data.clientId);
    if (client.module !== "clients" || (client.data.shopId && client.data.shopId !== "main"))
      throw new Error("Cliente no disponible.");
    const result = await opsDB()
      .from("ma2_ops_records")
      .update({
        credit_mode: data.mode,
        version: client.version + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", client.id)
      .eq("module", "clients")
      .eq("version", client.version)
      .is("archived_at", null)
      .select("id")
      .maybeSingle();
    if (result.error || !result.data)
      throw new Error("No se pudo guardar el método de acreditación.");
    return { ok: true as const };
  });
