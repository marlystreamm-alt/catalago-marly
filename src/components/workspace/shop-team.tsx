import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ownerTeamLoad, ownerTeamSave } from "@/lib/menus/owner.functions";
import { EDIT_FEATURES, FEATURE_LABELS, effectiveCollaboratorFeatures, type Features } from "@/lib/menus/types";
import { copyText } from "@/lib/browser/clipboard";

type Member = Awaited<ReturnType<typeof ownerTeamLoad>>[number];

export function ShopTeam({token,features}:{token:string;features:Features}) {
  const [members,setMembers]=useState<Member[]>([]);
  const [selected,setSelected]=useState<Member|null>(null);
  const [issued,setIssued]=useState<{username:string;password:string}|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const delegable = effectiveCollaboratorFeatures(features, features);
  const permitted = EDIT_FEATURES.filter(key => delegable[key]);
  const refresh=async()=>setMembers(await ownerTeamLoad({data:{token}}));
  useEffect(()=>{
    void ownerTeamLoad({data:{token}}).then(setMembers).catch(e=>setError(e instanceof Error?e.message:"No se pudo cargar el equipo."));
  },[token]);
  return <section className="seller-card space-y-3">
    <h2 className="font-semibold">Colaboradores</h2>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <label className="seller-field">Selecciona un colaborador
      <select value={selected?.id||""} className="buyer-select" onChange={e=>{setSelected(members.find(v=>v.id===e.target.value)||null);setIssued(null);}}>
        <option value="">Nuevo colaborador</option>
        {members.filter(v=>v.username).map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
      </select>
    </label>
    <form key={selected?.id||"new"} className="space-y-2" onSubmit={async e=>{
      e.preventDefault();
      if(busy)return;
      const form=e.currentTarget,values=new FormData(form);
      setBusy(true);setError("");setIssued(null);
      try{
        const result=await ownerTeamSave({data:{token,id:selected?.id,name:String(values.get("name")||""),
          username:String(values.get("username")||""),suspended:values.has("suspended"),
          features:Object.fromEntries(permitted.map(key=>[key,values.has(key)])),
        }});
        if(result.password)setIssued(result);
        if(!selected)form.reset();
        await refresh();
        toast.success("Colaborador guardado");
      }catch(e){setError(e instanceof Error?e.message:"No se pudo guardar.");}
      finally{setBusy(false);}
    }}>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="seller-field">Nombre<Input name="name" minLength={2} maxLength={60} required defaultValue={selected?.name}/></label>
        <label className="seller-field">Usuario<Input name="username" required pattern="[a-z0-9][a-z0-9._-]{2,29}" defaultValue={selected?.username||""}/></label>
      </div>
      <fieldset className="grid gap-1 sm:grid-cols-2 text-sm">
        <legend className="mb-1 font-medium">Permisos del colaborador</legend>
        {permitted.map(key=><label key={key} className="flex items-center gap-2">
          <input type="checkbox" name={key} defaultChecked={selected?.delegated_features?.[key]===true}/>{FEATURE_LABELS[key]}
        </label>)}
      </fieldset>
      {selected&&<label className="flex gap-2 text-sm"><input type="checkbox" name="suspended" defaultChecked={selected.suspended}/>Suspender acceso</label>}
      <Button size="sm" disabled={busy}>Guardar colaborador</Button>
    </form>
    {issued&&<div className="rounded-lg border p-2 text-sm">
      <p>Entrega estas credenciales solo al colaborador. Se le pedirá una contraseña nueva.</p>
      <code className="block break-all">{issued.username} · {issued.password}</code>
      <Button size="sm" variant="outline" onClick={()=>void copyText(`${location.origin}/acceso\nUsuario: ${issued.username}\nClave temporal: ${issued.password}`)}>Copiar credenciales</Button>
      <Button size="sm" variant="ghost" onClick={()=>setIssued(null)}>Ocultar</Button>
    </div>}
  </section>;
}
