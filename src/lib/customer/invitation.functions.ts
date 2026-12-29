import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { validInvite } from "./invitation";

const management = z.object({
  code: z.string().min(4).max(200),
  clientId: z.string().uuid(),
  version: z.number().int().positive(),
  action: z.enum(["status", "issue", "revoke", "approve"]),
  receipt: z.string().trim().max(400).optional(),
});
export type InvitationAction = z.infer<typeof management>;

export const manageCustomerInvitation = createServerFn({ method: "POST" })
  .validator((v: unknown) => management.parse(v))
  .handler(async ({ data }) => (await import("./invitation.server")).manageInvitation(data));

const activation = z.object({
  token: z.string().refine(validInvite),
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),
  password: z.string().min(10).max(128).refine(v => /[a-záéíóúñ]/i.test(v) && /[0-9]/.test(v)),
});
export type ActivationForm = z.infer<typeof activation>;
export const activateCustomerInvitation = createServerFn({ method: "POST" })
  .validator((v: unknown) => activation.parse(v))
  .handler(async ({ data }) => (await import("./invitation.server")).redeemInvitation(data));
