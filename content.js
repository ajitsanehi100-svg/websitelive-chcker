(() => {
  "use strict";
  const SITE_ORIGIN="https://websitelive.aisecureclouds.com";
  function announceReady(){window.postMessage({source:"ZTSA_EXTENSION",type:"READY",version:chrome.runtime.getManifest().version},SITE_ORIGIN);}
  window.addEventListener("message",event=>{
    if(event.source!==window||event.origin!==SITE_ORIGIN)return;
    const data=event.data||{};if(data.source!=="ZTSA_WEBSITE")return;
    if(data.type==="OPEN_AUDITOR"){chrome.runtime.sendMessage({type:"OPEN_DASHBOARD"},()=>window.postMessage({source:"ZTSA_EXTENSION",type:"OPEN_RESULT",ok:!chrome.runtime.lastError},SITE_ORIGIN));return;}
    if(data.type==="SET_TAB_DURATION"){chrome.runtime.sendMessage({type:"SET_TAB_DURATION",seconds:data.seconds},response=>window.postMessage({source:"ZTSA_EXTENSION",type:"COMMAND_RESULT",requestId:data.requestId,ok:!chrome.runtime.lastError&&!!response?.ok,error:chrome.runtime.lastError?.message||response?.error||""},SITE_ORIGIN));return;}
    if(data.type==="CLOUD_PAIR"){chrome.runtime.sendMessage({type:"CLOUD_PAIR",apiBase:data.apiBase,code:data.code},response=>window.postMessage({source:"ZTSA_EXTENSION",type:"COMMAND_RESULT",requestId:data.requestId,ok:!chrome.runtime.lastError&&!!response?.ok,error:chrome.runtime.lastError?.message||response?.error||"",cloudConnected:!!response?.ok},SITE_ORIGIN));return;}
    if(data.type==="CLOUD_STATUS"){chrome.runtime.sendMessage({type:"CLOUD_STATUS"},response=>window.postMessage({source:"ZTSA_EXTENSION",type:"COMMAND_RESULT",requestId:data.requestId,ok:!chrome.runtime.lastError,cloudConnected:!!response?.connected,error:chrome.runtime.lastError?.message||""},SITE_ORIGIN));return;}
    if(data.type==="START_TEST"){chrome.runtime.sendMessage({type:"START_TEST",items:Array.isArray(data.items)?data.items:[]},response=>window.postMessage({source:"ZTSA_EXTENSION",type:"COMMAND_RESULT",requestId:data.requestId,ok:!chrome.runtime.lastError&&!!response?.ok,error:chrome.runtime.lastError?.message||response?.error||"",total:response?.total||0,jobId:response?.jobId||""},SITE_ORIGIN));}
  });
  announceReady();window.addEventListener("DOMContentLoaded",announceReady,{once:true});
})();