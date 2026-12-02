import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getSavedCode } from "@/lib/notify/client";
import { webRequestAttachments } from "@/lib/customer/order-management.functions";
import type { RequestAttachment } from "@/lib/customer/product-requirements";

export function RequestAttachments({ id }: { id: string }) {
  const [files, setFiles] = useState<RequestAttachment[] | null>(null);
  const [busy, setBusy] = useState(false);
  return files ? (
    files.length ? <ul className="space-y-1">
      {files.map((file, index) => <li key={index}><a className="underline" href={file.dataUrl} download={file.name}>{file.name}</a></li>)}
    </ul> : <p className="text-xs text-muted-foreground">Este pedido no tiene adjuntos.</p>
  ) : <Button type="button" variant="outline" size="sm" disabled={busy} onClick={async () => {
    setBusy(true);
    try { setFiles(await webRequestAttachments({ data: { id, code: getSavedCode() } })); }
    catch { toast.error("No se pudieron consultar los archivos."); }
    finally { setBusy(false); }
  }}>Ver adjuntos del cliente</Button>;
}
