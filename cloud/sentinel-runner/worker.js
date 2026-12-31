const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
async function api(env,path,payload){
  const response=await fetch(new URL(path,env.CONTROL_PLANE_URL),{method:"POST",headers:{"Content-Type":"application/json","X-SENTINEL-RUNNER-SECRET":env.SENTINEL_RUNNER_SHARED_SECRET,"X-SENTINEL-RUNNER-ID":env.RUNNER_ID},body:JSON.stringify(payload||{})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error("Control plane "+path+" returned "+response.status);
  return data;
}
async function dispatch(env){
  if(env.RUNNER_ENABLED!=="true")return {skipped:true,reason:"Runner disabled"};
  if(!env.CONTROL_PLANE_URL||!env.SENTINEL_RUNNER_SHARED_SECRET||!env.RUNNER_ID||!env.EXECUTOR_URL||!env.EXECUTOR_SHARED_SECRET)
    throw new Error("Runner configuration incomplete; no job was claimed");
  const claimed=await api(env,"/api/sentinel/runner/claim",{});
  if(!claimed.item)return {idle:true};
  const job=claimed.item,claimToken=claimed.claim_token;
  let heartbeatTimer=null,heartbeatFailed=false;
  const heartbeat=async()=>{
    try{await api(env,"/api/sentinel/runner/heartbeat",{job_id:job.id,claim_token:claimToken});}
    catch{heartbeatFailed=true;}
  };
  heartbeatTimer=setInterval(heartbeat,20000);
  try{
    const response=await fetch(env.EXECUTOR_URL,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+env.EXECUTOR_SHARED_SECRET},body:JSON.stringify({job:{id:job.id,organization_id:job.organization_id,scope_id:job.scope_id,target:job.target,profile:job.profile,authorization_ref:job.authorization_ref,ruleset_version:job.ruleset_version,budget_json:job.budget_json},runner_id:env.RUNNER_ID})});
    const payload=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error("Isolated executor returned "+response.status);
    if(heartbeatFailed)throw new Error("Runner lease heartbeat failed; result discarded");
    await api(env,"/api/sentinel/runner/result",{job_id:job.id,claim_token:claimToken,status:"completed",result:payload});
    return {completed:true,job_id:job.id};
  }catch(error){
    try{await api(env,"/api/sentinel/runner/result",{job_id:job.id,claim_token:claimToken,status:"failed",result:{error:String(error.message||"Executor failure").slice(0,500)}});}catch{}
    return {failed:true,job_id:job.id};
  }finally{if(heartbeatTimer!==null)clearInterval(heartbeatTimer);}
}
export default {
  async scheduled(_event,env,ctx){ctx.waitUntil(dispatch(env));},
  async fetch(request,env){
    const url=new URL(request.url);
    if(request.method==="GET"&&url.pathname==="/health")return json({ok:true,service:"aisecure-sentinel-runner",enabled:env.RUNNER_ENABLED==="true",executor_configured:!!env.EXECUTOR_URL});
    if(request.method==="POST"&&url.pathname==="/internal/dispatch"){
      const supplied=request.headers.get("Authorization")||"";
      if(!env.RUNNER_CONTROL_SECRET||supplied!=="Bearer "+env.RUNNER_CONTROL_SECRET)return json({error:"Unauthorized"},401);
      try{return json(await dispatch(env));}catch(error){return json({error:String(error.message||"Runner error")},503);}
    }
    return json({error:"Not found"},404);
  }
};
