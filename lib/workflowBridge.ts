import {authConfig,type Identity} from './localAuth';
import {LOCAL_ENGINE_URL} from './campusConfig';
export async function workflowCall(actor:Identity,action:string,payload:Record<string,unknown>={}){
 const base=(process.env.ALGORITHM_ENGINE_URL||LOCAL_ENGINE_URL).replace(/\/+$/,'');
 const res=await fetch(base+'/workflow/action',{method:'POST',headers:{'Content-Type':'application/json','X-Review-Key':process.env.CAMPUS_GATEWAY_SECRET || authConfig().secret},body:JSON.stringify({actor,action,payload}),cache:'no-store',signal:AbortSignal.timeout(20000)});
 const data=await res.json();if(!res.ok)throw new Error(data.detail||'Workflow backend failed');return data;
}
