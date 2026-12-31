
let queue = [];
let running = false;
let runGeneration = 0;
let activeTabId = null;
let activeItem = null;
let activeInspectAttempts = 0;
let inspectTimer = null;
let resultSavedForActive = false;
let closeTimer = null;
let cloudApiBase = "";
let cloudAgentToken = "";
let cloudActiveJobId = "";
let cloudPollBusy = false;
let cloudPollingPaused = false;
let cloudPollRetryTimer = null;
let activeNetworkTelemetry = null;
const NETWORK_CAPTURE_LIMIT = 30;
function safeNetworkUrl(value){
  try{
    const u=new URL(value);
    for(const k of [...u.searchParams.keys()]) if(/token|auth|key|secret|session|password|code/i.test(k)) u.searchParams.set(k,"[REDACTED]");
    return u.origin+u.pathname+(u.search?"?"+u.searchParams.toString():"");
  }catch(_){return String(value||"").slice(0,1000);}
}
function safeHeaders(headers){
  const out={};
  for(const h of (headers||[])){
    const name=String(h.name||"").toLowerCase();
    if(["content-type","content-length","location","server","via","x-cache","cf-ray","x-request-id"].includes(name)) out[name]=String(h.value||"").slice(0,160);
  }
  return out;
}
// Passive webRequest telemetry avoids debugger-attach conflicts with DevTools/other extensions.
// Every listener is scoped to the single active AISecure test tab.
function recordNetworkRequest(details){
  const t=activeNetworkTelemetry;
  if(!t||details.tabId!==activeTabId||!t.attached)return;
  const key=details.requestId;
  let rec=t.byId[key];
  if(!rec){
    rec={url:safeNetworkUrl(details.url),method:details.method||"GET",type:details.type||"",startedAt:details.timeStamp||Date.now(),status:null,mimeType:"",durationMs:null,failed:false,redirect:false};
    t.byId[key]=rec;t.requests.push(rec);
    if(t.requests.length>NETWORK_CAPTURE_LIMIT)t.requests.shift();
  }
  return rec;
}
chrome.webRequest.onBeforeRequest.addListener(details=>{recordNetworkRequest(details);},{urls:["http://*/*","https://*/*"]});
chrome.webRequest.onBeforeRedirect.addListener(details=>{
  const r=recordNetworkRequest(details);if(r){r.status=details.statusCode;r.redirect=true;r.redirectUrl=safeNetworkUrl(details.redirectUrl);}
},{urls:["http://*/*","https://*/*"]});
chrome.webRequest.onHeadersReceived.addListener(details=>{
  const r=recordNetworkRequest(details);if(r){r.status=details.statusCode;r.responseHeaders=safeHeaders(details.responseHeaders||[]);r.mimeType=(details.responseHeaders||[]).find(h=>String(h.name).toLowerCase()==="content-type")?.value||"";}
},{urls:["http://*/*","https://*/*"]},["responseHeaders"]);
chrome.webRequest.onCompleted.addListener(details=>{
  const r=recordNetworkRequest(details);if(r){r.status=details.statusCode;r.durationMs=Math.max(0,(details.timeStamp||Date.now())-r.startedAt);r.encodedDataLength=details.responseSize||0;}
},{urls:["http://*/*","https://*/*"]});
chrome.webRequest.onErrorOccurred.addListener(details=>{
  const r=recordNetworkRequest(details);if(r){r.failed=true;r.errorText=String(details.error||"Network request failed").slice(0,300);r.blockedReason=details.ip||"";r.durationMs=Math.max(0,(details.timeStamp||Date.now())-r.startedAt);}
},{urls:["http://*/*","https://*/*"]});
chrome.debugger.onEvent.addListener((source,method,params)=>{
  const t=activeNetworkTelemetry;
  if(!t||source.tabId!==activeTabId)return;
  if(method==="Network.responseReceived"&&t.certDebuggerAttached){
    t.responseEvents=(t.responseEvents||0)+1;
    const response=params?.response||{},details=response.securityDetails;
    if(!details){t.responsesWithoutSecurityDetails=(t.responsesWithoutSecurityDetails||0)+1;return;}
    const cert={
      origin:(()=>{try{return new URL(response.url).origin}catch(_){return ""}})(),
      subject:details.subjectName||"",issuer:details.issuer||"",
      validFrom:details.validFrom?new Date(details.validFrom*1000).toISOString():"",
      validTo:details.validTo?new Date(details.validTo*1000).toISOString():"",
      protocol:details.protocol||"",cipher:details.cipher||"",
      keyExchange:details.keyExchange||"",
      sanList:Array.isArray(details.sanList)?details.sanList.slice(0,40):[],
      certificateId:details.certificateId||"",securityState:response.securityState||""
    };
    const key=cert.origin||response.url;
    const existing=t.certificates.findIndex(x=>x.origin===key);
    if(existing>=0)t.certificates[existing]=cert;else if(t.certificates.length<30)t.certificates.push(cert);
  }
});
async function startNetworkCapture(tabId){
  activeNetworkTelemetry={startedAt:new Date().toISOString(),requests:[],byId:{},certificates:[],capture:"chrome-webRequest+devtools-security",attached:true,certDebuggerAttached:false,captureError:"",certificateError:"",responseEvents:0,responsesWithoutSecurityDetails:0};
  try{
    await chrome.debugger.attach({tabId},"1.3");
    await chrome.debugger.sendCommand({tabId},"Network.enable",{maxTotalBufferSize:10485760,maxResourceBufferSize:1048576});
    try{await chrome.debugger.sendCommand({tabId},"Security.enable");}catch(_){}
    activeNetworkTelemetry.certDebuggerAttached=true;
  }catch(e){
    activeNetworkTelemetry.certificateError=String(e?.message||e||"Certificate inspection unavailable").slice(0,300);
  }
}
async function finishNetworkCapture(tabId){
  const t=activeNetworkTelemetry;
  if(!t)return {capture:"chrome-webRequest",attached:false,requests:[],certificates:[],captureError:"Capture was not started."};
  activeNetworkTelemetry=null;
  if(t.certDebuggerAttached){
    try{await chrome.debugger.detach({tabId});}catch(e){t.certificateError=t.certificateError||String(e?.message||e);}
  }
  const requests=t.requests.map(({startedAt,...r})=>r);
  const summary={capture:t.capture,attached:!!t.attached,certDebuggerAttached:!!t.certDebuggerAttached,certificateError:t.certificateError||"",responseEvents:Number(t.responseEvents||0),responsesWithoutSecurityDetails:Number(t.responsesWithoutSecurityDetails||0),certificates:t.certificates||[],startedAt:t.startedAt,endedAt:new Date().toISOString(),requestCount:requests.length,failedCount:requests.filter(x=>x.failed).length,statusCounts:{},requests,captureError:t.captureError||""};
  for(const r of requests)if(Number.isFinite(r.status)){const k=String(r.status);summary.statusCounts[k]=(summary.statusCounts[k]||0)+1;}
  return summary;
}

const CLOUD_POLL_ALARM = "zt-cloud-agent-poll";
chrome.storage.local.get(["tabLifetimeMs"]).then(v => { if (Number.isFinite(v.tabLifetimeMs)) tabLifetimeMs = Math.max(0, Math.min(60000, v.tabLifetimeMs)); });
const MAX_WAIT_MS = 18000;
let tabLifetimeMs = 10000;
const CLOSE_ALARM = "zt-close-active-test-tab";

const BLOCK_PATTERNS = [
  /website\s+(has\s+been\s+)?blocked/i,
  /access\s+to\s+this\s+(website|site|page)\s+(is\s+)?(blocked|denied|restricted)/i,
  /web\s+page\s+blocked/i, /url\s+blocked/i,
  /access\s+denied\s+by\s+(your\s+)?(organization|administrator|policy)/i,
  /blocked\s+by\s+(your\s+)?(organization|company|administrator|security\s+policy)/i,
  /this\s+site\s+is\s+blocked/i, /category\s+is\s+blocked/i,
  /trend\s+micro.{0,100}(blocked|denied)/i, /vision\s+one.{0,100}(blocked|denied)/i,
  /web\s+reputation.{0,80}(blocked|denied)/i, /ztsa.{0,80}(blocked|denied)/i,
  /internet\s+access\s+is\s+restricted/i,
  /access\s+to\s+the\s+(website|site|page)\s+(is\s+)?(blocked|denied|restricted)/i,
  /zero\s+trust\s+secure\s+access.{0,120}(rule\s+)?block/i,
  /reason\s*:\s*zero\s+trust\s+secure\s+access\s+rule\s+block/i,
  /rule\s+name\s*:\s*[^\n]{0,160}block\s+policy/i,
  /you\s+are\s+not\s+authorized\s+to\s+access/i
];


async function cloudRequest(path, options={}) {
  if (!cloudApiBase || !cloudAgentToken) throw new Error("Cloud agent is not paired.");
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),15000);
  let response;
  try{
    response=await fetch(cloudApiBase.replace(/\/$/,"")+path,{
      ...options,signal:controller.signal,
      headers:{"Content-Type":"application/json","Authorization":"Bearer "+cloudAgentToken,...(options.headers||{})}
    });
  }catch(error){
    if(error?.name==="AbortError")throw new Error("Cloud API request timed out after 15 seconds. Check the extension's Cloudflare pairing and API connection.");
    throw error;
  }finally{clearTimeout(timeout);}
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data.error||("Cloud API error "+response.status));
  return data;
}
async function loadCloudConfig(){
  const saved=await chrome.storage.local.get(["cloudApiBase","cloudAgentToken","cloudActiveJobId"]);
  cloudApiBase=saved.cloudApiBase||"";cloudAgentToken=saved.cloudAgentToken||"";
  cloudActiveJobId=saved.cloudActiveJobId||"";
  if(cloudApiBase&&cloudAgentToken) await chrome.alarms.create(CLOUD_POLL_ALARM,{periodInMinutes:0.5});
}
async function flushCloudOutbox(){
  if(!cloudApiBase||!cloudAgentToken)return;
  const state=await chrome.storage.local.get(["cloudOutbox"]);
  let outbox=state.cloudOutbox||[];
  while(outbox.length){
    try{
      await cloudRequest("/api/agent/results",{method:"POST",body:JSON.stringify(outbox[0])});
      outbox.shift();await chrome.storage.local.set({cloudOutbox:outbox});
    }catch(e){console.warn("ZTSA cloud outbox retained for retry:",e.message);break;}
  }
}
function scheduleCloudPoll(delay=2500){
  if(cloudPollRetryTimer)clearTimeout(cloudPollRetryTimer);
  if(cloudPollingPaused||!cloudApiBase||!cloudAgentToken)return;
  cloudPollRetryTimer=setTimeout(()=>{
    cloudPollRetryTimer=null;
    if(!running&&activeTabId===null) void pollCloudAgent();
  },delay);
}
async function pollCloudAgent(){
  if(cloudPollingPaused||cloudPollBusy||running||activeTabId!==null||!cloudApiBase||!cloudAgentToken||!cloudActiveJobId)return;
  cloudPollBusy=true;
  try{
    await flushCloudOutbox();
    await cloudRequest("/api/agent/heartbeat",{method:"POST",body:JSON.stringify({version:chrome.runtime.getManifest().version})});
    const data=await cloudRequest("/api/agent/jobs/next?job_id="+encodeURIComponent(cloudActiveJobId));
    if(cloudPollingPaused)return;
    if(data.item){
      queue=[data.item];running=true;
      await chrome.storage.local.set({queue,running:true});
      void testNext();
    } else if(data.completed || data.cancelled){
      cloudActiveJobId="";
      await chrome.storage.local.remove(["cloudActiveJobId"]);
    } else {
      // Retry only this active job; never consume another user's/stale job.
      scheduleCloudPoll(1200);
    }
  }catch(e){
    console.warn("ZTSA cloud poll:",e.message);
    // Transient API/D1 errors must not silently stall the remaining URLs.
    scheduleCloudPoll(5000);
  }finally{cloudPollBusy=false;}
}

async function saveResult(status, detail) {
  if (!activeItem || resultSavedForActive) return;
  if (!cloudApiBase || !cloudAgentToken || !activeItem.job_id) {
    throw new Error("Cloudflare pairing is required; start tests from the AISecure website.");
  }
  resultSavedForActive = true;
  const networkTelemetry = activeTabId!==null ? await finishNetworkCapture(activeTabId) : {capture:"chrome-debugger-network",attached:false,requests:[]};
  const pending = {
    telemetry: {network:networkTelemetry},
    result_id: crypto.randomUUID(),
    item: {id: activeItem.id, url: activeItem.url},
    status, detail,
    page_title: activeItem.page_title || "",
    final_url: activeItem.final_url || activeItem.url
  };
  const state = await chrome.storage.local.get(["cloudOutbox"]);
  const outbox = state.cloudOutbox || [];
  outbox.push(pending);
  await chrome.storage.local.set({cloudOutbox: outbox});
  await flushCloudOutbox();
  if (tabLifetimeMs === 0 && running) void closeActiveTabAndContinue();
}

async function inspectActive() {
  if (!activeTabId || !activeItem || resultSavedForActive) return;
  try {
    const out = await chrome.scripting.executeScript({
      target:{tabId:activeTabId},
      func:() => {
        const body=document.body;
        const text=[
          document.title||"",
          body?.innerText||"",
          body?.textContent||"",
          document.documentElement?.innerText||"",
          document.querySelector("main")?.innerText||"",
          document.querySelector("[role=main]")?.innerText||""
        ].filter(Boolean).join("\\n");
        return {title:document.title||"",body:text.slice(0,120000),url:location.href};
      }
    });
    const page = out && out[0] ? out[0].result : null;
    if (!page) throw new Error("No readable page");
    activeItem.page_title=page.title||"";
    activeItem.final_url=page.url||activeItem.url;
    const txt = ((page.title || "") + "\n" + (page.body || "")).slice(0,70000);
    const blockEvidence =
      BLOCK_PATTERNS.some(rx => rx.test(txt)) ||
      (/access\\s+to\\s+the\\s+website\\s+is\\s+restricted/i.test(txt) &&
       /(organization'?s\\s+security\\s+polic|zero\\s+trust\\s+secure\\s+access|rule\\s+name|event\\s+details)/i.test(txt)) ||
      (/zero\\s+trust\\s+secure\\s+access\\s+rule\\s+block/i.test(txt)) ||
      (/RBL\\s+FINSERVE\\s+LTD/i.test(txt) && /website\\s+is\\s+restricted/i.test(txt));
    if (blockEvidence) {
      await saveResult("BLOCKED","Recognized organization ZTSA block page: website access restricted / Zero Trust Secure Access rule block.");
    } else if (activeInspectAttempts < 3) {
      activeInspectAttempts++;
      // Modern SPA sites often render their body after the initial load event.
      // Retry before returning UNCONFIRMED; do not mistake an early empty shell for a block.
      inspectTimer = setTimeout(() => {
        if (activeTabId && activeItem && !resultSavedForActive) void inspectActive();
      }, 2500);
    } else if ((page.body || "").trim().length > 30) {
      await saveResult("ACCESS ALLOWED","Readable page content loaded and no recognized ZTSA block evidence was found. This is a best-effort browser result, not a gateway policy verdict.");
    } else {
      await saveResult("UNCONFIRMED","Page remained unreadable after multiple inspection attempts. It may require JavaScript, sign-in, or additional load time; this is not proof of a block.");
    }
  } catch(e) {
    await saveResult("UNCONFIRMED","Chrome could not inspect page content (browser error, DNS/TLS/network failure, CAPTCHA or restricted page). Not proof of a policy block.");
  }
}

async function closeActiveTabAndContinue() {
  const tabId = activeTabId;
  if (inspectTimer) clearTimeout(inspectTimer);
  inspectTimer = null;
  if (closeTimer) clearTimeout(closeTimer);
  closeTimer = null;
  await chrome.alarms.clear(CLOSE_ALARM);
  activeTabId = null;
  activeItem = null;
  activeInspectAttempts = 0;
  resultSavedForActive = false;
  if (tabId !== null) {
    try { await chrome.tabs.remove(tabId); } catch(e) {}
  }
  // Continue directly from the tab lifecycle event. MV3 service workers may
  // suspend between setTimeout callbacks, which previously throttled cloud jobs.
  if (running) await testNext();
}

async function testNext() {
  if (!running || activeTabId !== null) return;
  const generation = runGeneration;
  const item = queue.shift();
  await chrome.storage.local.set({queue, running});
  if (!item) {
    running = false;
    await chrome.storage.local.set({running:false, queue:[]});
    try { chrome.runtime.sendMessage({type:"QUEUE_FINISHED"}); } catch(e) {}
    // Cloud jobs contain one claimable item per URL. Claim the next item immediately
    // after this browser test finishes instead of waiting for Chrome's 30-second alarm.
    if (cloudApiBase && cloudAgentToken && !cloudPollingPaused) {
      // Claim the next cloud item immediately; do not rely on a fragile timer.
      void pollCloudAgent();
    }
    return;
  }
  activeItem = item;
  activeInspectAttempts = 0;
  resultSavedForActive = false;
  const url = /^https?:\/\//i.test(item.url) ? item.url : "https://" + item.url;
  try {
    const tab = await chrome.tabs.create({url:"about:blank", active:false});
    // Stop may be pressed while Chrome is still creating the background tab.
    if (!running || generation !== runGeneration) {
      try { await chrome.tabs.remove(tab.id); } catch (_) {}
      if (activeItem === item) { activeItem = null; resultSavedForActive = false; }
      return;
    }
    activeTabId = tab.id;
    await startNetworkCapture(tab.id);
    await chrome.tabs.update(tab.id,{url});
    // Inspect if the page has not completed within 18 seconds.
    inspectTimer = setTimeout(() => {
      if (activeTabId === tab.id && !resultSavedForActive) inspectActive();
    }, MAX_WAIT_MS);
    // Use an alarm fallback only for non-zero durations. Zero closes in saveResult().
    if (tabLifetimeMs > 0) {
      await chrome.alarms.create(CLOSE_ALARM, {delayInMinutes: Math.max(0.5, tabLifetimeMs / 60000)});
    }
  } catch(e) {
    await saveResult("UNCONFIRMED","Chrome could not open this website.");
    // No tab was opened; move on after the selected interval.
    if (tabLifetimeMs > 0) closeTimer = setTimeout(() => closeActiveTabAndContinue(), tabLifetimeMs);
    else await closeActiveTabAndContinue();
  }
}

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === CLOSE_ALARM && activeTabId !== null) closeActiveTabAndContinue();
  if (alarm.name === CLOUD_POLL_ALARM) pollCloudAgent();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (tabId === activeTabId && changeInfo.status === "complete" && !resultSavedForActive) {
    setTimeout(() => {
      if (activeTabId === tabId && !resultSavedForActive) inspectActive();
    }, 2200);
  }
});

chrome.tabs.onRemoved.addListener(tabId => {
  if (tabId === activeTabId && activeItem) {
    // If the user closes the test tab manually, record an unconfirmed result if needed,
    // then continue without waiting for the one-minute timer.
    (async()=>{
      if (!resultSavedForActive) await saveResult("UNCONFIRMED","Test tab was closed manually before the result was captured.");
      if (inspectTimer) clearTimeout(inspectTimer);
      inspectTimer = null;
      await chrome.alarms.clear(CLOSE_ALARM);
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = null;
      activeTabId = null;
      activeItem = null;
      resultSavedForActive = false;
      if (running) await testNext();
    })().catch(error=>console.error("ZTSA next URL continuation failed:",error));
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async()=>{
    if (msg.type === "CLOUD_CONFIG") {
      const apiBase=String(msg.apiBase||"").trim().replace(/\/$/,""),agentToken=String(msg.agentToken||"").trim();
      if(!apiBase.startsWith("https://")||!agentToken){sendResponse({ok:false,error:"Invalid secure Cloudflare connection settings."});return;}
      cloudApiBase=apiBase;cloudAgentToken=agentToken;
      await chrome.storage.local.set({cloudApiBase,cloudAgentToken,cloudAgentId:String(msg.agentId||"")});
      await chrome.alarms.create(CLOUD_POLL_ALARM,{periodInMinutes:0.5});
      sendResponse({ok:true,connected:true,agentId:msg.agentId||""});return;
    } else if (msg.type === "CLOUD_PAIR") {
      const apiBase=String(msg.apiBase||"").trim().replace(/\/$/,""),code=String(msg.code||"").trim();
      if(!apiBase.startsWith("https://")||!code){sendResponse({ok:false,error:"Enter the HTTPS API URL and pairing code."});return;}
      const response=await fetch(apiBase+"/api/agents/pair",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code,agent_name:"ZTSA Chrome Agent"})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok){sendResponse({ok:false,error:data.error||"Pairing failed"});return;}
      cloudApiBase=apiBase;cloudAgentToken=data.agent_token;
      await chrome.storage.local.set({cloudApiBase,cloudAgentToken,cloudAgentId:data.agent_id});
        await chrome.alarms.create(CLOUD_POLL_ALARM,{periodInMinutes:0.5});
      sendResponse({ok:true,agentId:data.agent_id});return;
    } else if (msg.type === "CLOUD_STATUS") {
      const paired=!!(cloudApiBase&&cloudAgentToken);
      sendResponse({connected:paired,cloudConnected:paired,apiBase:cloudApiBase});return;
    } else if (msg.type === "CLOUD_DISCONNECT") {
      cloudApiBase="";cloudAgentToken="";
      await chrome.storage.local.remove(["cloudApiBase","cloudAgentToken","cloudAgentId"]);
      await chrome.alarms.clear(CLOUD_POLL_ALARM);sendResponse({ok:true});return;
    } else if (msg.type === "START_TEST" && cloudApiBase && cloudAgentToken) {
      if(running||activeTabId!==null){sendResponse({ok:false,error:"A live test is already running."});return;}
      runGeneration++;
      cloudPollingPaused=false;
      if(cloudPollRetryTimer){clearTimeout(cloudPollRetryTimer);cloudPollRetryTimer=null;}
      const response=await cloudRequest("/api/agent/jobs",{method:"POST",body:JSON.stringify({items:msg.items||[]})});
      cloudActiveJobId=response.job_id||"";
      await chrome.storage.local.set({cloudActiveJobId});
      sendResponse({ok:true,total:response.total,jobId:response.job_id,cloud:true});
      pollCloudAgent();return;
    } else if (msg.type === "SET_TAB_DURATION") {
      tabLifetimeMs = Math.max(0, Math.min(60000, Number(msg.seconds) * 1000 || 0));
      await chrome.storage.local.set({tabLifetimeMs});
      sendResponse({ok:true,seconds:tabLifetimeMs/1000});
    } else if (msg.type === "START_TEST") {
      sendResponse({ok:false,error:"Cloudflare pairing is required. Start tests from the AISecure website."});
    } else if (msg.type === "CLEAR_RESULTS") {
      // Reset is destructive: stop without generating an UNCONFIRMED result,
      // discard any unsent result outbox, and close the active test tab safely.
      cloudPollingPaused = true;
      cloudActiveJobId = "";
      if (cloudPollRetryTimer) { clearTimeout(cloudPollRetryTimer); cloudPollRetryTimer = null; }
      runGeneration++;
      running = false;
      queue = [];
      const tabId = activeTabId;
      activeTabId = null;
      activeItem = null;
      resultSavedForActive = false;
      if (inspectTimer) clearTimeout(inspectTimer);
      inspectTimer = null;
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = null;
      await chrome.alarms.clear(CLOSE_ALARM);
      await chrome.storage.local.set({queue:[],running:false,cloudPollingPaused:true,cloudOutbox:[]});
      await chrome.storage.local.remove(["cloudActiveJobId"]);
      if (tabId !== null) { try { await chrome.tabs.remove(tabId); } catch (_) {} }
      sendResponse({ok:true,cleared:true});
      return;
    } else if (msg.type === "STOP_TEST") {
      // Invalidate any tab creation that is still in flight and prevent the next URL from starting.
      cloudPollingPaused = true;
      cloudActiveJobId="";
      await chrome.storage.local.remove(["cloudActiveJobId"]);
      if(cloudPollRetryTimer){clearTimeout(cloudPollRetryTimer);cloudPollRetryTimer=null;}
      runGeneration++;
      running = false;
      queue = [];
      await chrome.storage.local.set({queue:[],running:false,cloudPollingPaused:true});
      if (activeItem && !resultSavedForActive) {
        await saveResult("UNCONFIRMED","Test stopped by the user before this website finished loading.");
      }
      if (activeTabId !== null) await closeActiveTabAndContinue();
      sendResponse({ok:true,stopped:true});
    } else if (["GET_STATE","SET_ITEMS","ADD_ITEMS","CLEAR_RESULTS"].includes(msg.type)) {
      sendResponse({ok:false,error:"URL inventory and results are managed only by the AISecure website."});
    }
  })().catch(error=>{
    console.error("AISecure extension command failed:",msg?.type,error);
    try{sendResponse({ok:false,error:String(error?.message||error||"Extension command failed")});}catch(_){}
  });
  return true;
});


loadCloudConfig().then(()=>pollCloudAgent());
