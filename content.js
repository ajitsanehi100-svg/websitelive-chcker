(() => {
  "use strict";
  const SITE_ORIGIN="https://websitelive.aisecureclouds.com";
  const FORWARDED_COMMANDS=new Set(["SET_TAB_DURATION","START_TEST","STOP_TEST","CLOUD_PAIR","CLOUD_CONFIG","CLOUD_STATUS","CLOUD_DISCONNECT","GET_STATE","SET_ITEMS","ADD_ITEMS","CLEAR_RESULTS"]);
  function announceReady(){window.postMessage({source:"ZTSA_EXTENSION",type:"READY",version:chrome.runtime.getManifest().version},SITE_ORIGIN);}
  window.addEventListener("message",event=>{
    if(event.source!==window||event.origin!==SITE_ORIGIN)return;
    const data=event.data||{};
    if(data.source!=="ZTSA_WEBSITE")return;
    if(data.type==="OPEN_AUDITOR"){
      chrome.runtime.sendMessage({type:"OPEN_DASHBOARD"},()=>window.postMessage({source:"ZTSA_EXTENSION",type:"OPEN_RESULT",ok:!chrome.runtime.lastError},SITE_ORIGIN));
      return;
    }
    if(!FORWARDED_COMMANDS.has(data.type))return;
    const message={...data};
    delete message.source;
    chrome.runtime.sendMessage(message,response=>{
      const runtimeError=chrome.runtime.lastError;
      const ok=!runtimeError&&(data.type==="CLOUD_STATUS"?!!response:!!response?.ok);
      const result={
        source:"ZTSA_EXTENSION",
        type:"COMMAND_RESULT",
        requestId:data.requestId,
        ok,
        error:runtimeError?.message||response?.error||"",
        ...(["CLOUD_STATUS","CLOUD_CONFIG"].includes(data.type)?{cloudConnected:!!response?.connected}:{}),
        ...(response&&Number.isFinite(response.total)?{total:response.total}:{}),
        ...(response?.jobId?{jobId:response.jobId}:{}),
        ...(response?.stopped?{stopped:true}:{})
      };
      window.postMessage(result,SITE_ORIGIN);
    });
  });
  announceReady();
  window.addEventListener("DOMContentLoaded",announceReady,{once:true});
})();