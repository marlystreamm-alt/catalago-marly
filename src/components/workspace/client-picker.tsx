import { useEffect, useId, useRef, useState } from "react";
import { UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getSavedCode } from "@/lib/notify/client";
import { opsQuickClient } from "@/lib/workspace/operations.functions";
import { phoneNumber, validWhatsApp, type OpsRecord } from "@/lib/workspace/model";

export type ClientChoice = {
  id: string;
  name: string;
  whatsapp: string;
  email?: string;
  clientReference?: string;
  priceTier?: "retail" | "reseller";
};

export function opsClient(record: OpsRecord): ClientChoice {
  return { id: record.id, name: record.title, whatsapp: record.data.whatsapp || "",
    email: record.data.email, clientReference: record.clientReference, priceTier: record.priceTier };
}

const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

export function ClientPicker({ clients, value, onChange, disabled, onQuickOpen, label = "Buscar o seleccionar cliente" }: {
  clients: ClientChoice[];
  value: string;
  onChange: (client: ClientChoice | null) => void;
  disabled?: boolean;
  onQuickOpen?: (open: boolean) => void;
  label?: string;
}) {
  const id = useId();
  const [added, setAdded] = useState<ClientChoice[]>([]);
  const picker = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [lastSelected, setLastSelected] = useState<ClientChoice | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const options = [...new Map([...added, ...clients].map(client => [client.id, client])).values()];
  const selected = options.find(client => client.id === value) ?? (lastSelected?.id === value ? lastSelected : null);
  const text = normalize(query || "");
  const digits = /^[+()\d\s-]+$/.test(text) ? text.replace(/\D/g, "") : "";
  const filtered = options.filter(client => !text ||
    normalize(client.name + " " + (client.clientReference || "")).includes(text) ||
    Boolean(digits && phoneNumber(client.whatsapp).includes(digits))).slice(0, 40);
  const open = searchOpen && !addOpen && !disabled;

  function closeSearch() {
    setSearchOpen(false);
    setQuery(null);
    setHighlight(0);
  }

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent) {
      // Safari can blur the input before it dispatches the click on a result.
      if (event.target instanceof Node && !picker.current?.contains(event.target)) closeSearch();
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    return () => document.removeEventListener("pointerdown", dismissOutside, true);
  }, [open]);

  function choose(client: ClientChoice | null) {
    setLastSelected(client);
    closeSearch();
    onChange(client);
    search.current?.blur();
  }

  async function save() {
    if (saving || disabled) return;
    setError("");
    if (!validWhatsApp(phone)) { setError("Escribe un WhatsApp válido con lada."); return; }
    const normalizedPhone = phoneNumber(phone);
    if (options.some(client => phoneNumber(client.whatsapp) === normalizedPhone)) {
      setError("Este WhatsApp ya está registrado. Busca y selecciona la ficha existente.");
      return;
    }
    setSaving(true);
    try {
      const result = await opsQuickClient({ data: { code: getSavedCode(), name, whatsapp: normalizedPhone } });
      const client = opsClient(result);
      setAdded(previous => [...previous, client]);
      choose(client);
      setName("");
      setPhone("");
      setAddOpen(false);
      onQuickOpen?.(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar el cliente.");
    } finally {
      setSaving(false);
    }
  }

  return <div ref={picker} className="ma2-client-picker grid min-w-0 gap-2">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
      <div className="relative min-w-0">
        <Input ref={search} role="combobox" aria-label={label} aria-autocomplete="list" aria-controls={id}
          aria-expanded={open} aria-activedescendant={open && filtered[highlight] ? id + "-" + highlight : undefined}
          className="ma2-client-picker-input pr-8" autoComplete="off" disabled={disabled || saving}
          placeholder={label} value={query ?? selected?.name ?? (value ? "Cliente vinculado" : "")}
          onFocus={() => { setSearchOpen(true); setHighlight(0); if (selected) search.current?.select(); }}
          onClick={() => setSearchOpen(true)}
          onChange={event => { setSearchOpen(true); setQuery(event.target.value); setHighlight(0); }}
          onKeyDown={event => {
            if (event.key === "Escape" || event.key === "Tab") { closeSearch(); return; }
            if (!open || !filtered.length) return;
            if (event.key === "Enter") { event.preventDefault(); choose(filtered[highlight]); }
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const next = (highlight + (event.key === "ArrowDown" ? 1 : -1) + filtered.length) % filtered.length;
              setHighlight(next);
              document.getElementById(id + "-" + next)?.scrollIntoView({ block: "nearest" });
            }
          }} />
        {value && <Button type="button" variant="ghost" size="icon" aria-label="Quitar cliente" disabled={disabled || saving}
          className="absolute right-0 top-0 size-10" onClick={() => choose(null)}><X /></Button>}
        {open && <div id={id} role="listbox" aria-label="Coincidencias" className="absolute z-20 mt-1 max-h-52 w-full overflow-auto rounded-xl border bg-card p-1 shadow-md">
          {filtered.map((client, index) => <button type="button" key={client.id} id={id + "-" + index}
            role="option" aria-selected={index === highlight} tabIndex={-1}
            onClick={() => choose(client)} className="block w-full break-words rounded-lg px-2 py-1.5 text-left text-sm aria-selected:bg-secondary">
            <span className="block font-medium">{client.name}</span>
            <span className="text-xs text-muted-foreground">{[client.whatsapp, client.clientReference].filter(Boolean).join(" · ")}</span>
          </button>)}
          {!filtered.length && <p role="status" className="px-2 py-1 text-sm">Sin coincidencias</p>}
        </div>}
      </div>
      <Button type="button" variant="secondary" disabled={disabled || saving} aria-expanded={addOpen}
        className="h-10 gap-1 whitespace-normal px-2.5 text-xs leading-tight" onClick={() => {
          closeSearch(); setAddOpen(!addOpen); onQuickOpen?.(!addOpen); setError("");
        }}><UserPlus className="size-4" />Agregar cliente</Button>
    </div>
    {selected?.whatsapp && <p aria-label="WhatsApp del cliente seleccionado" className="min-w-0 break-words text-xs text-muted-foreground">{selected.whatsapp}</p>}
    {addOpen && <div className="ma2-client-quick-add grid grid-cols-2 gap-2 rounded-xl p-2">
      <Input aria-label="Nombre" placeholder="Nombre" value={name} maxLength={160} disabled={disabled || saving}
        onChange={event => setName(event.target.value)} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />
      <Input aria-label="WhatsApp" placeholder="WhatsApp" type="tel" value={phone} maxLength={25} disabled={disabled || saving}
        onChange={event => setPhone(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); if (name.trim()) void save(); } }} />
      <Button className="col-span-2" type="button" disabled={disabled || saving || !name.trim() || !phone.trim()} onClick={() => void save()}>
        {saving ? "Guardando…" : "Guardar cliente"}
      </Button>
      {error && <p role="alert" className="col-span-2 text-xs text-destructive">{error}</p>}
    </div>}
  </div>;
}
