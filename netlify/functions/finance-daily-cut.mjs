import { scheduledJobsAllowed } from "../../src/integrations/supabase/environment.server.ts";
import {opsDB} from "../../src/lib/workspace/operations.server.ts";
export default async (_request, context) => {
  if (!scheduledJobsAllowed(context?.deploy?.context)) return Response.json({ok:true,disabled:true});
  const result=await opsDB().rpc("ma2_finance_generate_daily_cuts");
  if(result.error)return Response.json({ok:false,error:"No se pudo generar el corte diario"},{status:500});
  return Response.json({ok:true,generated:result.data});
};
// The database checks Monterrey time and prevents duplicate cuts, including retries.
export const config={schedule:"*/15 6-7 * * *"};
