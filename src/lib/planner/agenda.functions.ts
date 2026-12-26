import {createServerFn} from "@tanstack/react-start";
import {z} from "zod";
import {bounds,spokenCount,datesFor} from "./period";
const task=z.object({title:z.string().trim().min(1).max(140),area:z.enum(["Personal","Familiar","Comercial"])});
const input=z.object({
  code:z.string().min(4).max(200),day:z.string().regex(/^\d{4}-\d\d-\d\d$/),
  period:z.enum(["day","week","month"]),
  action:z.discriminatedUnion("kind",[
    z.object({kind:z.literal("list")}),
    z.object({kind:z.literal("speak")}),
    z.object({kind:z.literal("add"),task,id:z.string().uuid(),
      frequency:z.enum(["once","daily","weekly","monthly"]),count:z.number().int().min(1).max(52),
      reminder:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable()}),
    z.object({kind:z.literal("set"),id:z.string().uuid(),done:z.boolean()})
  ])
});
export type AgendaAction=z.infer<typeof input>["action"];
export type AgendaRow=z.infer<typeof task>&{id:string;due:string;done:boolean;reminder:string|null;series:boolean};
export const agenda=createServerFn({method:"POST"}).validator((v:unknown)=>input.parse(v))
.handler(async({data})=>{
  const n=await import("@/lib/notify/notify.server");
  const admin=await n.requireAdminCode(data.code);
  if(admin.mustChangePassword) throw Error("Actualiza tu contraseña para continuar");
  if(process.env.MA2_PLANNER!=="enabled") throw Error("Agenda pendiente de activación");
  const db=(await import("@/lib/workspace/operations.server")).opsDB();
  const {encryptPayload,decryptPayload}=await import("@/lib/deliveries/deliveries.server");
  const {start,end}=bounds(data.day,data.period),a=data.action;
  if(a.kind==="add"){
    const dates=datesFor(data.day,a.frequency,a.count);
    const batch=await Promise.all(dates.map(async(due,i)=>({
      id:i===0?a.id:crypto.randomUUID(),due,series_id:dates.length>1?a.id:null,
      reminder:a.reminder,payload_cipher:await encryptPayload(a.task)
    })));
    const r=await db.from("ma2_planner").insert(batch);
    if(r.error) throw Error("No se pudo registrar la tarea");
  }
  if(a.kind==="set"){
    const r=await db.from("ma2_planner").update({done:a.done}).eq("id",a.id)
      .gte("due",start).lt("due",end).select("id").single();
    if(r.error) throw Error("Actualiza la agenda");
  }
  const r=await db.from("ma2_planner").select("id,due,done,payload_cipher,reminder,series_id",{count:"exact"})
    .gte("due",start).lt("due",end).order("due").order("id").limit(500);
  if(r.error||r.count!==r.data.length) throw Error("Consulta un periodo más corto o vuelve a intentar");
  const rows:AgendaRow[]=await Promise.all(r.data.map(async (row:any)=>({
    id:String(row.id),due:String(row.due),done:Boolean(row.done),reminder:row.reminder?String(row.reminder).slice(0,5):null,series:Boolean(row.series_id),
    ...task.parse(await decryptPayload<Record<string,string>>(row.payload_cipher))
  })));
  if(a.kind==="speak"){
    if(process.env.MA2_ALEXA!=="enabled")throw Error("Alexa desactivada");
    if(process.env.MA2_PLANNER_ALEXA!=="enabled") throw Error("Alexa pendiente de activación");
    await (await import("@/lib/customer/customer.server")).customerThrottle("planner-voice","main",3);
    const result=await n.notifyAlexaEvent("morning_stock","Agenda del periodo seleccionado. "+spokenCount(rows.filter(t=>!t.done).length));
    if(!result.ok||result.skipped) throw Error("Revisa el horario y el canal de Alexa");
  }
  return rows;
});
