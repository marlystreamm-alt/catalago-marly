import { encryptPayload, decryptPayload } from "../deliveries/deliveries.server.ts";
import { customerHash, customerSalt } from "./password.server.ts";

export const proofCookie = "__Host-ma2-invite";
export const proofOptions = { path: "/", httpOnly: true, secure: true, sameSite: "lax", maxAge: 900 } as const;

export async function sealInvitation(requestId: string, email: string, password: string) {
  const salt = customerSalt();
  const hash = await customerHash(password, salt);
  return encryptPayload({ purpose: "ma2-invite-v1", requestId, email, salt, hash, until: Date.now() + proofOptions.maxAge * 1000 });
}

export async function readInvitation(value: string, requestId: string, email: string) {
  if (!value) return null;
  const record = await decryptPayload<{
    purpose: string; requestId: string; email: string; until: number; hash: string; salt: string;
  }>(value).catch(() => null);
  if (!record || record.purpose !== "ma2-invite-v1" || record.requestId !== requestId ||
      record.email !== email || !(record.until > Date.now())) return null;
  return { hash: record.hash, salt: record.salt };
}
