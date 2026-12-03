import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { InstructionMethod } from "./types";

const adminAccess = z.object({ code: z.string().min(4) });
const shopAccess = z.object({ ownerToken: z.string().min(10).max(500) });
const auth = z.union([shopAccess, adminAccess]);
const payload = z.object({
  name: z.string().trim().min(1).max(160),
  instruction: z.string().max(20000).default(""),
  notes: z.string().max(5000).default(""),
  link: z.string().max(3000).default(""),
  image: z.string().max(4_000_000).default(""),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(100000).default(0),
});
const saveInput = z.object({ id: z.string().uuid().optional(), method: payload });
const deleteInput = z.object({ id: z.string().uuid() });

export const methodsList = createServerFn({ method: "POST" })
  .validator((v: unknown) => auth.parse(v))
  .handler(async ({ data }): Promise<InstructionMethod[]> => {
    const s = await import("./methods.server");
    return s.listMethods(await s.methodsScope(data));
  });

export const methodsSave = createServerFn({ method: "POST" })
  .validator((v: unknown) => auth.and(saveInput).parse(v))
  .handler(async ({ data }): Promise<InstructionMethod> => {
    const s = await import("./methods.server");
    return s.saveMethod(await s.methodsScope(data), data.method, data.id);
  });

export const methodsDelete = createServerFn({ method: "POST" })
  .validator((v: unknown) => auth.and(deleteInput).parse(v))
  .handler(async ({ data }) => {
    const s = await import("./methods.server");
    await s.deleteMethod(await s.methodsScope(data), data.id);
    return { ok: true };
  });
