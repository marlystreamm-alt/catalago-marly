/**
 * Copia texto con fallback para Safari/iOS y navegadores donde Clipboard API
 * no está disponible o es bloqueada por permisos.
 */
export async function copyText(source: string | (() => Promise<string>)): Promise<void> {
  const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
  let text: string;
  if (typeof source === "function") {
    const pending = Promise.resolve().then(source);
    if (clipboard?.write && typeof ClipboardItem !== "undefined") {
      // WebKit requires the write to start during the click, before the server responds.
      const blob = pending.then(value => new Blob([value], { type: "text/plain" }));
      void blob.catch(() => {});
      try {
        await clipboard.write([new ClipboardItem({ "text/plain": blob })]);
        return;
      } catch {
        // Retrieve the original error if loading the text failed.
      }
    }
    text = await pending;
  } else {
    text = source;
  }
  if (clipboard?.writeText) {
    try {
      await clipboard.writeText(text);
      return;
    } catch {
      // Continúa con el fallback DOM.
    }
  }

  if (typeof document === "undefined") {
    throw new Error("No se puede copiar en este entorno");
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";
  textarea.style.left = "-9999px";
  textarea.style.top = "0";
  const focused = document.activeElement;
  (focused?.closest('[role="dialog"]') ?? document.body).appendChild(textarea);
  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    if (!document.execCommand?.("copy")) throw new Error("No se pudo copiar automáticamente");
  } finally {
    textarea.remove();
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
  }
}
