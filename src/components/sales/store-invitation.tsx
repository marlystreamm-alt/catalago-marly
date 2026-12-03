import { useEffect, useState } from "react";
import { salesGetPublicConfig } from "@/lib/sales/sales.functions";

export function StoreInvitation() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => { salesGetPublicConfig().then(c => setEnabled(c.enabled)).catch(() => setEnabled(false)); }, []);
  return <a href="/plataforma">Quiero mi propia tienda{!enabled && <> · Próximamente</>}</a>;
}
