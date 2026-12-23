export type Period = "day"|"week"|"month";
export function bounds(day:string,period:Period){
  const d=new Date(day+"T12:00:00Z");
  const iso=()=>d.toISOString().slice(0,10);
  if(!Number.isFinite(+d)||iso()!==day) throw Error("Fecha inválida");
  if(period==="week") d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
  if(period==="month") d.setUTCDate(1);
  const start=iso();
  if(period==="month") d.setUTCMonth(d.getUTCMonth()+1);
  else d.setUTCDate(d.getUTCDate()+(period==="week"?7:1));
  return {start,end:iso()};
}
export function spokenCount(n:number){
  return n===1?"Hay una tarea pendiente.":"Hay "+n+" tareas pendientes.";
}
