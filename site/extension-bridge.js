(() => {
  "use strict";
  const status=document.getElementById("extensionStatus");
  const openButton=document.getElementById("openAuditor");
  const commandStatus=document.getElementById("extensionCommandStatus");
  let connected=false,cloudPaired=false,nextId=1;
  const pending=new Map();
  function setState(ok,version){
    connected=ok;
    if(status) status.textContent=ok?"🟢 Chrome extension connected"+(version?" · v"+version:""):"⚪ Chrome extension not detected — install it in Chrome to connect.";
    const header=document.getElementById("headerExtensionState");if(header)header.textContent=ok?"Chrome extension connected"+(version?" · v"+version:""):"Chrome extension not detected";
    const ready=document.getElementById("browserReadyState");if(ready)ready.textContent=ok?"● Ready · Chrome agent connected":"● Install Chrome extension to enable testing";
    if(openButton){openButton.disabled=true;openButton.textContent=ok?"Background agent active":"Extension not detected";}
    const duration=document.getElementById("tabDuration"); if(duration) duration.disabled=false;
    const specific=document.getElementById("testSpecific"); if(specific) specific.disabled=!ok;
    const quick=document.getElementById("overviewStart"); if(quick) quick.disabled=!ok;
    if(commandStatus) commandStatus.textContent=ok?"Chrome extension connected. Browser tests run locally through the extension.":"Install and reload the Chrome extension to enable live browser testing.";
  }
  window.addEventListener("message",event=>{
    if(event.source!==window||event.origin!==location.origin)return;
    const data=event.data||{};
    if(data.source==="ZTSA_EXTENSION"&&data.type==="READY"){setState(true,data.version);window.dispatchEvent(new CustomEvent("ZTSA_EXTENSION_READY"));const duration=document.getElementById("tabDuration");if(duration)command("SET_TAB_DURATION",{seconds:Number(duration.value)}).catch(()=>{});command("CLOUD_STATUS").then(r=>{cloudPaired=!!r.cloudConnected;if(commandStatus)commandStatus.textContent=cloudPaired?"Chrome extension connected to Cloudflare. Live browser testing is ready.":"Extension detected. Connecting automatically to Cloudflare…";}).catch(e=>{cloudPaired=false;if(commandStatus)commandStatus.textContent=e.message;});}
    if(data.source==="ZTSA_EXTENSION"&&data.type==="COMMAND_RESULT"){if(data.cloudConnected)cloudPaired=true;const resolve=pending.get(data.requestId);if(resolve){pending.delete(data.requestId);resolve(data);}}
    if(data.source==="ZTSA_EXTENSION"&&data.type==="OPEN_RESULT"&&!data.ok&&status)status.textContent="Extension connection lost. Reload this page and try again.";
  });
  function command(type,payload={}){
    if(!connected)return Promise.reject(new Error("Chrome extension is not connected."));
    const requestId=String(nextId++);
    const timeoutMs=type==="CLOUD_CONFIG"||type==="CLOUD_PAIR"?45000:type==="START_TEST"?45000:type==="STOP_TEST"?20000:15000;
    return new Promise((resolve,reject)=>{
      pending.set(requestId,result=>result.ok?resolve(result):reject(new Error(result.error||"Extension command failed.")));
      window.postMessage({source:"ZTSA_WEBSITE",type,requestId,...payload},location.origin);
      setTimeout(()=>{if(pending.has(requestId)){pending.delete(requestId);reject(new Error("Extension did not respond within "+(timeoutMs/1000)+" seconds. Reload the website and check that the extension is enabled."));}},timeoutMs);
    });
  }
  window.ZTSAExtension={isConnected:()=>connected,isCloudPaired:()=>cloudPaired,isReadyForAudit:()=>connected&&cloudPaired,setTabDuration:seconds=>command("SET_TAB_DURATION",{seconds:Number(seconds)}),startTest:items=>command("START_TEST",{items}),stopTest:()=>command("STOP_TEST"),clearResults:()=>command("CLEAR_RESULTS"),getCloudStatus:()=>command("CLOUD_STATUS"),configure:(apiBase,agentToken,agentId)=>command("CLOUD_CONFIG",{apiBase,agentToken,agentId}),pair:(apiBase,code)=>command("CLOUD_PAIR",{apiBase,code}),openAuditor:()=>command("OPEN_AUDITOR")};
  setTimeout(()=>{if(!connected)setState(false);},1200);

})();