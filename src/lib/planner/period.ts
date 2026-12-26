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

export type Frequency="once"|"daily"|"weekly"|"monthly";
export function datesFor(day:string,freq:Frequency,count:number){
  bounds(day,"day");
  if(!Number.isInteger(count)||count<1||count>52) throw Error("Elige entre 1 y 52 fechas");
  return Array.from({length:freq==="once"?1:count},(_,i)=>{
    const d=new Date(day+"T12:00:00Z");
    if(freq==="monthly"){
      const target=d.getUTCDate();
      d.setUTCMonth(d.getUTCMonth()+i+1,0);
      d.setUTCDate(Math.min(target,d.getUTCDate()));
    }else d.setUTCDate(d.getUTCDate()+i*(freq==="weekly"?7:1));
    return d.toISOString().slice(0,10);
  });
}
