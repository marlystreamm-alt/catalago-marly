/** Sesión del dueño en el navegador (solo guarda el token firmado por el servidor). */
const KEY = "ma2-owner-token";
const ownerSessionKey = (shopSlug?: string) => shopSlug ? `${KEY}:${shopSlug}` : KEY;

export function saveOwnerToken(token: string, shopSlug?: string) {
  try {
    localStorage.setItem(ownerSessionKey(shopSlug), token);
  } catch {
    /* almacenamiento no disponible */
  }
}

export function getOwnerToken(shopSlug?: string) {
  try {
    return localStorage.getItem(ownerSessionKey(shopSlug)) ?? "";
  } catch {
    return "";
  }
}

export function clearOwnerToken(shopSlug?: string) {
  try {
    localStorage.removeItem(ownerSessionKey(shopSlug));
  } catch {
    /* almacenamiento no disponible */
  }
}
