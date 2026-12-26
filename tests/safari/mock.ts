import {bounds,datesFor} from "../../src/lib/planner/period";
export const getSavedCode=()=>"local";
const rows:any[]=[];
export async function agenda({data}:{data:any}){
 const {action:a,day,period}=data;
 if(a.kind==="add")datesFor(day,a.frequency,a.count).forEach((due,i)=>rows.push({
   ...a.task,id:a.id+i,due,series:a.frequency!=="once",done:false,reminder:a.reminder
 }));
 if(a.kind==="set")rows.find(r=>r.id===a.id).done=a.done;
 const {start,end}=bounds(day,period);
 return rows.filter(r=>r.due>=start&&r.due<end).sort((a,b)=>a.due.localeCompare(b.due));
}
