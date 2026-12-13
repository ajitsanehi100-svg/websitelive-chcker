(() => {
  "use strict";
  const status=document.getElementById("extensionStatus");
  const openButton=document.getElementById("openAuditor");
  const commandStatus=document.getElementById("extensionCommandStatus");
  let connected=false,nextId=1;
  const pending=new Map();
  function setState(ok,version){
    connected=ok;
    if(status) status.textContent=ok?"🟢 Chrome extension connected"+(version?" · v"+version:""):"⚪ Chrome extension not detected — install it in Chrome to connect.";
    if(openButton) openButton.disabled=!ok;
    const duration=document.getElementById("tabDuration"); if(duration) duration.disabled=false;
    const specific=document.getElementById("testSpecific"); if(specific) specific.disabled=!ok;
    if(commandStatus) commandStatus.textContent=ok?"Chrome extension connected. Browser tests run locally through the extension.":"Install and reload the Chrome extension to enable live browser testing.";
  }
  window.addEventListener("message",event=>{
    if(event.source!==window||event.origin!==location.origin)return;
    const data=event.data||{};
    if(data.source==="ZTSA_EXTENSION"&&data.type==="READY"){setState(true,data.version);const duration=document.getElementById("tabDuration");if(duration)command("SET_TAB_DURATION",{seconds:Number(duration.value)}).then(()=>{if(commandStatus)commandStatus.textContent="Chrome extension connected. Live URL checks are ready.";}).catch(e=>{if(commandStatus)commandStatus.textContent=e.message;});}
    if(data.source==="ZTSA_EXTENSION"&&data.type==="COMMAND_RESULT"){const resolve=pending.get(data.requestId);if(resolve){pending.delete(data.requestId);resolve(data);}}
    if(data.source==="ZTSA_EXTENSION"&&data.type==="OPEN_RESULT"&&!data.ok&&status)status.textContent="Extension connection lost. Reload this page and try again.";
  });
  function command(type,payload={}){
    if(!connected)return Promise.reject(new Error("Chrome extension is not connected."));
    const requestId=String(nextId++);
    return new Promise((resolve,reject)=>{
      pending.set(requestId,result=>result.ok?resolve(result):reject(new Error(result.error||"Extension command failed.")));
      window.postMessage({source:"ZTSA_WEBSITE",type,requestId,...payload},location.origin);
      setTimeout(()=>{if(pending.has(requestId)){pending.delete(requestId);reject(new Error("Extension did not respond. Reload the page and try again."));}},3000);
    });
  }
  window.ZTSAExtension={isConnected:()=>connected,setTabDuration:seconds=>command("SET_TAB_DURATION",{seconds:Number(seconds)}),openAuditor:()=>command("OPEN_AUDITOR")};
  setTimeout(()=>{if(!connected)setState(false);},1200);
  if(openButton)openButton.addEventListener("click",()=>{if(connected)window.postMessage({source:"ZTSA_WEBSITE",type:"OPEN_AUDITOR"},location.origin);});
})();