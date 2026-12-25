
let queue = [];
let running = false;
let runGeneration = 0;
let activeTabId = null;
let activeItem = null;
let inspectTimer = null;
let resultSavedForActive = false;
let closeTimer = null;
let cloudApiBase = "";
let cloudAgentToken = "";
let cloudActiveJobId = "";
let cloudPollBusy = false;
let cloudPollingPaused = false;
let cloudPollRetryTimer = null;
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
  /internet\s+access\s+is\s+restricted/i, /you\s+are\s+not\s+authorized\s+to\s+access/i
];


async function cloudRequest(path, options={}) {
  if (!cloudApiBase || !cloudAgentToken) throw new Error("Cloud agent is not paired.");
  const response=await fetch(cloudApiBase.replace(/\/$/,"")+path,{
    ...options,
    headers:{"Content-Type":"application/json","Authorization":"Bearer "+cloudAgentToken,...(options.headers||{})}
  });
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
async function syncCloudInventory(){
  if(!cloudApiBase||!cloudAgentToken)return;
  const [inv,res]=await Promise.all([
    cloudRequest("/api/agent/inventory"),
    cloudRequest("/api/agent/results?limit=2000").catch(()=>({results:[]}))
  ]);
  const latest=new Map();
  for(const r of (res.results||[])){if(!latest.has(r.url))latest.set(r.url,r);}
  const items=(inv.items||[]).map(x=>{
    const r=latest.get(x.url);
    return {...x,status:r?.status||"NOT TESTED",detail:r?.detail||"Cloud inventory item",timestamp:r?.tested_at||""};
  });
  await chrome.storage.local.set({items});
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
    await syncCloudInventory();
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

async function notify(item, status, detail) {
  const title = status === "ACCESS ALLOWED" ? "ACCESS ALLOWED" :
                status === "BLOCKED" ? "WEBSITE BLOCKED" : "RESULT UNCONFIRMED";
  const message = `${item.name || item.url}\n${item.url}\n${detail || ""}`.slice(0,240);
  try {
    await chrome.notifications.create(`zt-${Date.now()}-${item.id}`, {
      type:"basic", iconUrl:"icon.png", title, message, priority:1
    });
  } catch(e) {
    try { await chrome.notifications.create("", {type:"basic", title, message, priority:1}); } catch(_) {}
  }
}

async function saveResult(status, detail) {
  if (!activeItem || resultSavedForActive) return;
  resultSavedForActive = true;
  const cloudJob=!!(cloudApiBase&&cloudAgentToken&&activeItem.job_id);
  const updated = {...activeItem, status, detail, timestamp:new Date().toISOString()};
  if(!cloudJob){
    const data = await chrome.storage.local.get(["items"]);
    const items = data.items || [];
    const idx = items.findIndex(x => String(x.id) === String(activeItem.id));
    if (idx >= 0) items[idx] = {...items[idx], ...updated};
    else items.push(updated); // Preserve standalone/local mode.
    await chrome.storage.local.set({items});
  }
  if(cloudJob){
    // In cloud mode the website is the results UI. Keep a durable retry outbox,
    // but do not make local extension storage the source of truth.
    const pending={result_id:crypto.randomUUID(),item:{id:activeItem.id,url:activeItem.url},status,detail,
      page_title:activeItem.page_title||"",final_url:activeItem.final_url||activeItem.url};
    const outboxState=await chrome.storage.local.get(["cloudOutbox"]);
    const outbox=outboxState.cloudOutbox||[];outbox.push(pending);
    await chrome.storage.local.set({cloudOutbox:outbox});
    await flushCloudOutbox();
  }
  // Notify without delaying tab closure; the result is already persisted.
  if(!cloudJob) void notify(updated, status, detail);
  // At 0 seconds, close as soon as the result has been saved.
  if (tabLifetimeMs === 0 && running) {
    void closeActiveTabAndContinue();
  }
}

async function inspectActive() {
  if (!activeTabId || !activeItem || resultSavedForActive) return;
  try {
    const out = await chrome.scripting.executeScript({
      target:{tabId:activeTabId},
      func:() => ({
        title:document.title || "",
        body:document.body ? (document.body.innerText || document.body.textContent || "") : "",
        url:location.href
      })
    });
    const page = out && out[0] ? out[0].result : null;
    if (!page) throw new Error("No readable page");
    activeItem.page_title=page.title||"";
    activeItem.final_url=page.url||activeItem.url;
    const txt = ((page.title || "") + "\n" + (page.body || "")).slice(0,70000);
    if (BLOCK_PATTERNS.some(rx => rx.test(txt))) {
      await saveResult("BLOCKED","Recognized web-filter/block-page text detected. Verify against your organization's ZTSA block page.");
    } else if ((page.body || "").trim().length > 30) {
      await saveResult("ACCESS ALLOWED","Page content loaded and no configured block-page phrase was detected. This is a best-effort result, not a gateway policy log.");
    } else {
      await saveResult("UNCONFIRMED","Page loaded without enough readable content to determine access.");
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
  resultSavedForActive = false;
  const url = /^https?:\/\//i.test(item.url) ? item.url : "https://" + item.url;
  try {
    const tab = await chrome.tabs.create({url, active:false});
    // Stop may be pressed while Chrome is still creating the background tab.
    if (!running || generation !== runGeneration) {
      try { await chrome.tabs.remove(tab.id); } catch (_) {}
      if (activeItem === item) { activeItem = null; resultSavedForActive = false; }
      return;
    }
    activeTabId = tab.id;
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
      await syncCloudInventory();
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
      await syncCloudInventory();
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
      runGeneration++;
      cloudPollingPaused=false;
      if(cloudPollRetryTimer){clearTimeout(cloudPollRetryTimer);cloudPollRetryTimer=null;}
      if (running || activeTabId !== null) { sendResponse({ok:false,error:"A live test is already running."}); return; }
      queue = msg.items || [];
      running = true;
      await chrome.storage.local.set({queue,running:true});
      sendResponse({ok:true,total:queue.length});
      testNext();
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
    } else if (msg.type === "GET_STATE") {
      const s = await chrome.storage.local.get(["items","queue","running"]);
      sendResponse({items:s.items||[],queue:s.queue||[],running:!!s.running});
    } else if (msg.type === "SET_ITEMS") {
      await chrome.storage.local.set({items:msg.items||[]});
      sendResponse({ok:true});
    } else if (msg.type === "ADD_ITEMS") {
      const s = await chrome.storage.local.get(["items"]);
      const old=s.items||[], map=new Map(old.map(x=>[x.url.toLowerCase(),x]));
      for (const x of (msg.items||[])) {
        const key=x.url.toLowerCase();
        if (!map.has(key)) map.set(key,x);
      }
      const merged=[...map.values()];
      await chrome.storage.local.set({items:merged});
      sendResponse({ok:true,count:merged.length});
    } else if (msg.type === "CLEAR_RESULTS") {
      const s=await chrome.storage.local.get(["items"]);
      const items=(s.items||[]).map(x=>({...x,status:"NOT TESTED",detail:"Not tested yet",timestamp:""}));
      await chrome.storage.local.set({items});
      sendResponse({ok:true});
    }
  })().catch(error=>{
    console.error("AISecure extension command failed:",msg?.type,error);
    try{sendResponse({ok:false,error:String(error?.message||error||"Extension command failed")});}catch(_){}
  });
  return true;
});


loadCloudConfig().then(()=>pollCloudAgent());
