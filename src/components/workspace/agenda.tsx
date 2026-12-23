import {useState} from "react";
import {agenda,type AgendaAction,type AgendaRow} from "@/lib/planner/agenda.functions";
import type {Period} from "@/lib/planner/period";
import {deliveryDateKey} from "@/lib/stock/delivery-sort";
import {getSavedCode} from "@/lib/notify/client";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";

export function Agenda(){
  const [day,date]=useState(()=>deliveryDateKey(new Date().toISOString()).slice(0,10));
  const [period,view]=useState<Period>("day"),[rows,list]=useState<AgendaRow[]|null>(null);
  const [title,name]=useState(""),[area,group]=useState<AgendaRow["area"]>("Personal");
  const [busy,lock]=useState(false),[error,warn]=useState("");
  async function run(action:AgendaAction){
    lock(true);warn("");
    try{
      list(await agenda({data:{code:getSavedCode(),day,period,action}}));
      if(action.kind==="add")name("");
    }catch(e){warn(e instanceof Error?e.message:"No se pudo actualizar la agenda");}
    finally{lock(false);}
  }
  return <details className="seller-disclosure">
    <summary>Mi agenda</summary>
    <fieldset disabled={busy} className="seller-disclosure-body min-w-0 space-y-3">
      <Input aria-label="Fecha" type="date" value={day} onChange={e=>{date(e.target.value);list(null)}}/>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Periodo" value={period} onChange={e=>{view(e.target.value as Period);list(null)}}>
          <option value="day">Día</option><option value="week">Semana</option><option value="month">Mes</option>
        </select>
        <Button type="button" disabled={!day} onClick={()=>void run({kind:"list"})}>Consultar</Button>
      </div>
      <form className="flex flex-wrap gap-2" onSubmit={e=>{
        e.preventDefault();
        if(!busy&&day)void run({kind:"add",task:{title,area},id:crypto.randomUUID()});
      }}>
        <Input placeholder="Tarea para la fecha elegida" required maxLength={140} value={title} onChange={e=>name(e.target.value)}/>
        <select aria-label="Área" value={area} onChange={e=>group(e.target.value as AgendaRow["area"])}>
          <option>Personal</option><option>Familiar</option><option>Comercial</option>
        </select>
        <Button disabled={!day||!title.trim()}>Agregar</Button>
      </form>
      {error&&<p role="alert">{error}</p>}
      {rows?.length===0&&<p>Sin tareas en este periodo.</p>}
      {rows?.map(t=><label key={t.id} className="flex items-center gap-2 break-all">
        <input type="checkbox" checked={t.done} onChange={()=>void run({kind:"set",id:t.id,done:!t.done})}/>
        <span className={t.done?"line-through":""}>{t.due} · {t.area} · {t.title}</span>
      </label>)}
      {rows&&<Button type="button" variant="outline" onClick={()=>void run({kind:"speak"})}>Alexa · Escuchar total pendiente</Button>}
    </fieldset>
  </details>;
}
