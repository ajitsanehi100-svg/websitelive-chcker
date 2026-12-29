(() => {
"use strict";
const $=id=>document.getElementById(id);
let apiBase="",userSession=null,items=[],categories=[],results=[],selected=new Set(),activeManual=null,activeBrowserJobId=null,stopInProgress=false,jobs=[],assessments=[],posture=[],exceptions=[],auditEvents=[],users=[],runChanges=[],postureSummary={};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function api(path,options={}){
 const r=await fetch(apiBase.replace(/\/$/,"")+path,{cache:"no-store",...options,credentials:"include",headers:{"Content-Type":"application/json",...(options.headers||{})}});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(d.error||("API error "+r.status));
 return d;
}
function setConnected(ok,msg){$("cloudStatus").textContent=msg;["add","fileImport","openNext","startAll","startSelected","startCategory","syncGlobalInventory","unsyncGlobalInventory","export","saveCompliance","savePolicies","createException","cancelQueued","loadStarterInventory","exportJson","createUser","addCategory","deleteCategory","moveSelectedUrls","taxonomyAddSelected","taxonomySyncSource","taxonomyUnsyncSource"].forEach(id=>{const e=$(id);if(e)e.disabled=!ok});}
function fillCategories(){
 for(const id of ["newCategory","importCategory","reportCategoryFilter"]){
  const e=$(id);if(!e)continue;const v=e.multiple?Array.from(e.selectedOptions).map(o=>o.value):e.value;
  e.innerHTML="";
  categories.forEach(c=>e.add(new Option(c,c)));
  if(e.multiple){for(const option of e.options)option.selected=Array.isArray(v)&&v.includes(option.value);}else if(v)e.value=v;
 }
 const moveTarget=$("moveSelectedUrlsTo");
 if(moveTarget){
  const previous=moveTarget.value;
  moveTarget.innerHTML='<option value="">Select destination category</option>';
  categories.forEach(c=>moveTarget.add(new Option(c+" ("+items.filter(x=>x.category===c).length+" URLs)",c)));
  if(categories.includes(previous))moveTarget.value=previous;
 }
 const source=$("deleteCategorySelect");
 if(source){
  const previous=source.value;source.innerHTML='<option value="">Select category</option>';
  categories.filter(c=>c.toLowerCase()!=="uncategorized").forEach(c=>source.add(new Option(c+" ("+items.filter(x=>x.category===c).length+" URLs)",c)));
  if(categories.includes(previous)&&previous.toLowerCase()!=="uncategorized")source.value=previous;
 }
 renderInventoryCategoryOptions();
 if(typeof renderTaxonomyCatalog==="function")renderTaxonomyCatalog();
}
function renderInventoryCategoryOptions(){
 const host=$("inventoryCategoryOptions");if(!host)return;
 const previous=new Set(selectedInventoryCategories());
 host.innerHTML=categories.map(category=>'<label class="category-option"><input type="checkbox" value="'+esc(category)+'" '+(previous.has(category)?"checked":"")+'><span class="category-option-name">'+esc(category)+'</span><small>'+items.filter(x=>x.category===category).length.toLocaleString()+' URLs</small></label>').join("")||'<p class="category-empty">No categories found. Add categories or import URLs first.</p>';
 updateInventoryCategoryPicker();
}
let taxonomyUnsyncController=null;
const taxonomyCatalog=JSON.parse(document.getElementById("aisecureTaxonomyData")?.textContent||"[]");
const taxonomySelected=new Set();
let taxonomyVisibleLimit=120,taxonomyVisibleRows=[],taxonomyFilteredRows=[];
function renderTaxonomyCatalog(){
 const query=String($("taxonomySearch")?.value||"").trim().toLowerCase(),source=$("taxonomySource")?.value||"";
 const matches=taxonomyCatalog.map((item,index)=>({item,index})).filter(({item})=>(!source||item.source===source)&&(!query||(item.display+" "+item.group+" "+item.category+" "+item.source).toLowerCase().includes(query)));
 taxonomyFilteredRows=matches;
 taxonomyVisibleRows=matches.slice(0,taxonomyVisibleLimit);
 $("taxonomyCatalogList").innerHTML=taxonomyVisibleRows.map(({item,index})=>{
  const exists=categories.some(c=>c.toLowerCase()===item.category.toLowerCase()),checked=taxonomySelected.has(item.category);
  return '<label class="taxonomy-row'+(exists?' taxonomy-added':'')+'"><input type="checkbox" data-taxonomy-index="'+index+'" '+(checked?'checked ':'')+(exists?'disabled':'')+'><span class="taxonomy-row-copy"><strong>'+esc(item.display)+'</strong><small>'+esc(item.source)+' · '+esc(item.group)+'</small></span>'+(exists?'<span class="taxonomy-added-label">In inventory</span>':'')+'</label>';
 }).join("")||'<p class="muted">No matching taxonomy categories found.</p>';
 const remaining=matches.length-taxonomyVisibleRows.length;
 $("taxonomyShowMore").hidden=remaining<=0;
 $("taxonomyShowMore").textContent=remaining>0?"Show "+Math.min(120,remaining)+" more ("+remaining+" remaining)":"All matching categories shown";
 $("taxonomyCount").textContent=matches.length.toLocaleString()+" taxonomy entries · "+categories.length.toLocaleString()+" inventory categories · "+taxonomySelected.size+" selected";
 $("taxonomySelectVisible").checked=taxonomyVisibleRows.length>0&&taxonomyVisibleRows.every(({item})=>taxonomySelected.has(item.category)||categories.some(c=>c.toLowerCase()===item.category.toLowerCase()));
 $("taxonomyAddSelected").disabled=!userSession||taxonomySelected.size===0;
}
$("taxonomySearch").addEventListener("input",()=>{taxonomyVisibleLimit=120;renderTaxonomyCatalog();});
$("taxonomySource").addEventListener("change",()=>{taxonomyVisibleLimit=120;renderTaxonomyCatalog();});
$("taxonomyShowMore").addEventListener("click",()=>{taxonomyVisibleLimit+=120;renderTaxonomyCatalog();});
$("taxonomyCatalogList").addEventListener("change",e=>{
 const box=e.target.closest("input[data-taxonomy-index]");if(!box)return;
 const item=taxonomyCatalog[Number(box.dataset.taxonomyIndex)];if(!item)return;
 if(box.checked)taxonomySelected.add(item.category);else taxonomySelected.delete(item.category);
 renderTaxonomyCatalog();
});
$("taxonomySelectVisible").addEventListener("change",e=>{
 taxonomyFilteredRows.forEach(({item})=>{
  const exists=categories.some(c=>c.toLowerCase()===item.category.toLowerCase());
  if(exists)return;
  if(e.target.checked)taxonomySelected.add(item.category);else taxonomySelected.delete(item.category);
 });
 renderTaxonomyCatalog();
});
async function refreshTaxonomySourceStatus(){
 const source=$("taxonomySource").value;
 const canManage=["owner","admin","security_reviewer"].includes(String(userSession?.role||"").toLowerCase());
 $("taxonomyUnsyncSource").disabled=true;
 if(!source){
  $("taxonomyStatus").textContent="Choose a taxonomy source to sync or unsync its global categories.";
  return;
 }
 try{
  const state=await api("/api/taxonomy/source-status?source="+encodeURIComponent(source));
  const sourceNames=[...new Set(taxonomyCatalog.filter(x=>x.source===source).map(x=>x.category))];
  const alreadyInInventory=sourceNames.filter(n=>categories.some(c=>c.toLowerCase()===n.toLowerCase())).length;
  if(state.synced){
   $("taxonomyStatus").textContent=source+" synced · "+Number(state.tracked_count||0).toLocaleString()+" tracked categories · "+(state.last_sync_at||"");
   $("taxonomyUnsyncSource").disabled=!canManage||Number(state.tracked_count||0)===0;
  }else{
   $("taxonomyStatus").textContent=source+" is not source-tracked yet. "+alreadyInInventory+" matching categories already exist in inventory; Unsync can safely adopt these taxonomy labels after confirmation.";
   $("taxonomyUnsyncSource").disabled=!canManage||alreadyInInventory===0;
  }
 }catch(e){
  $("taxonomyStatus").textContent="Taxonomy source status unavailable: "+e.message;
  $("taxonomyUnsyncSource").disabled=true;
 }
}
$("taxonomySource").addEventListener("change",()=>{taxonomyVisibleLimit=120;renderTaxonomyCatalog();refreshTaxonomySourceStatus();});
$("taxonomySyncSource").onclick=async()=>{
 const source=$("taxonomySource").value;
 if(!source){$("taxonomyStatus").textContent="Select a taxonomy source first.";return;}
 const names=[...new Set(taxonomyCatalog.filter(x=>x.source===source).map(x=>x.category))];
 if(!names.length)return;
 const button=$("taxonomySyncSource"),unsync=$("taxonomyUnsyncSource"),old=button.textContent;
 button.disabled=true;unsync.disabled=true;button.textContent="Syncing…";
 let added=0,already=0,processed=0;
 $("taxonomyStatus").textContent="Syncing "+source+" global taxonomy categories…";
 try{
  for(let i=0;i<names.length;i+=500){
   const result=await api("/api/taxonomy/sync",{method:"POST",body:JSON.stringify({source,names:names.slice(i,i+500)})});
   added+=Number(result.added||0);already+=Number(result.already_present||0);processed+=Number(result.requested||0);
   $("taxonomyStatus").textContent=source+": processed "+processed+" / "+names.length+" · added "+added+" · already present "+already+".";
  }
  await refresh({full:false});renderTaxonomyCatalog();await refreshTaxonomySourceStatus();
  $("taxonomyStatus").textContent=source+" sync complete: "+added+" new categories added · "+already+" already existed. URLs and audit history preserved.";
 }catch(e){
  $("taxonomyStatus").textContent="Sync paused after "+processed+" categories: "+e.message+". Retry safely skips existing categories.";
 }finally{button.disabled=!userSession;button.textContent=old;await refreshTaxonomySourceStatus();}
};
$("taxonomyUnsyncSource").onclick=async()=>{
 const source=$("taxonomySource").value;
 if(!source)return;
 const sourceNames=[...new Set(taxonomyCatalog.filter(x=>x.source===source).map(x=>x.category))];
 const existingSourceNames=sourceNames.filter(n=>categories.some(c=>c.toLowerCase()===n.toLowerCase()));
 const currentState=await api("/api/taxonomy/source-status?source="+encodeURIComponent(source)).catch(()=>({synced:false,tracked_count:0}));
 const needsAdoption=!currentState.synced&&existingSourceNames.length>0;
 const warning=needsAdoption
  ?" "+existingSourceNames.length+" existing inventory categories match this source but were added before source tracking existed. They will be marked as source-managed, then removed by Unsync; their URLs move to Uncategorized. Continue?"
  :" Unsync source-managed categories? Manually added and shared categories remain; URLs move to Uncategorized and audit history is preserved.";
 if(!window.confirm("Unsync "+source+"?"+warning))return;
 const button=$("taxonomyUnsyncSource"),sync=$("taxonomySyncSource"),old=button.textContent;
 const stop=document.createElement("button");stop.type="button";stop.id="taxonomyUnsyncStop";stop.className="btn btn-danger";stop.textContent="Stop";stop.style.marginLeft="8px";button.insertAdjacentElement("afterend",stop);
 taxonomyUnsyncController=new AbortController();
 stop.onclick=()=>{if(taxonomyUnsyncController&&!taxonomyUnsyncController.signal.aborted){stop.disabled=true;stop.textContent="Stopping…";$("taxonomyStatus").textContent="Stop requested. Waiting for the current small database batch…";taxonomyUnsyncController.abort();}};
 button.disabled=true;sync.disabled=true;button.textContent="Unsyncing…";
 $("taxonomyStatus").textContent="Unsync running. Stop is honored between small database batches; completed batches remain safe and can be retried.";
 try{
  if(needsAdoption){
   for(let i=0;i<existingSourceNames.length;i+=500){
    if(taxonomyUnsyncController.signal.aborted)throw new DOMException("Unsync stopped","AbortError");
    await api("/api/taxonomy/sync",{method:"POST",body:JSON.stringify({source,names:existingSourceNames.slice(i,i+500)})});
   }
   $("taxonomyStatus").textContent="Existing "+source+" taxonomy labels are now source-tracked. Removing source-managed labels…";
  }
  const result=await api("/api/taxonomy/unsync",{method:"POST",signal:taxonomyUnsyncController.signal,body:JSON.stringify({source})});
  await refresh({full:false});renderTaxonomyCatalog();await refreshTaxonomySourceStatus();
  $("taxonomyStatus").textContent=source+" unsync complete: "+result.deleted+" categories removed · "+result.retained_shared+" shared categories retained · "+result.retained_manual+" pre-existing/manual categories retained · "+result.moved_urls+" URLs moved to Uncategorized. No URLs or audit history deleted.";
 }catch(e){
  $("taxonomyStatus").textContent=e.name==="AbortError"?"Stop requested. Some completed batches may already have moved URLs to Uncategorized. Source tracking remains, so click Unsync again to safely finish.":"Unsync failed: "+e.message+". Retry after checking the error.";
  await refresh({full:false});renderTaxonomyCatalog();await refreshTaxonomySourceStatus();
 }finally{taxonomyUnsyncController=null;stop.remove();sync.disabled=!userSession;button.textContent=old;await refreshTaxonomySourceStatus();}
};
refreshTaxonomySourceStatus();
$("taxonomyAddSelected").onclick=async()=>{
 const names=[...taxonomySelected];if(!names.length)return;
 const button=$("taxonomyAddSelected"),old=button.textContent;button.disabled=true;button.textContent="Adding…";
 $("taxonomyStatus").textContent="Adding "+names.length+" taxonomy categories. Existing inventory records will not be modified…";
 let created=0,skipped=0;
 try{
  for(let i=0;i<names.length;i+=500){
   const result=await api("/api/categories/bulk",{method:"POST",body:JSON.stringify({names:names.slice(i,i+500)})});
   created+=Number(result.created||0);skipped+=Number(result.skipped||0);
  }
  taxonomySelected.clear();
  await refresh({full:false});
  renderTaxonomyCatalog();
  $("taxonomyStatus").textContent="Complete: "+created+" categories added · "+skipped+" already existed. Existing URLs and audit history preserved.";
 }catch(e){
  $("taxonomyStatus").textContent="Category import stopped: "+e.message+". Successfully added "+created+" categories so far; retry safely skips existing categories.";
 }finally{button.textContent=old;renderTaxonomyCatalog();}
}
renderTaxonomyCatalog();
function latestByUrl(){const map=new Map();results.forEach(r=>{if(!map.has(r.url))map.set(r.url,r)});return map;}
function filtered(){const q=$("search").value.toLowerCase(),c=$("reportCategoryFilter").value,s=$("statusFilter").value,map=latestByUrl();return items.filter(x=>{const status=map.get(x.url)?.status||"NOT TESTED";return (!q||(x.name+" "+x.url+" "+x.category).toLowerCase().includes(q))&&(!c||x.category===c)&&(!s||status===s)});}
function networkReason(x){
 const e=String(x.errorText||x.blockedReason||"");
 if(/ERR_BLOCKED_BY_ORB/i.test(e))return "Chrome ORB blocked response (check MIME/CORS/response headers; not proof of ZTSA block)";
 if(/ERR_BLOCKED_BY_CLIENT/i.test(e))return "Browser/client extension blocked request";
 if(/ERR_NAME_NOT_RESOLVED|ERR_DNS/i.test(e))return "DNS resolution failure";
 if(/ERR_CERT|CERT_AUTHORITY|SSL|TLS/i.test(e))return "TLS/certificate error";
 if(/ERR_TIMED_OUT|TIMED_OUT/i.test(e))return "Connection timeout";
 if(/ERR_CONNECTION_REFUSED|ERR_CONNECTION_RESET/i.test(e))return "Connection refused/reset";
 if(Number(x.status)===407)return "Proxy authentication required";
 if(Number(x.status)===403)return "HTTP 403 Forbidden (identify source via gateway/server evidence)";
 if(Number(x.status)===451)return "HTTP 451 legal restriction";
 return e||x.blockedReason||"";
}
function renderNetworkTraffic(){
 const tests=results.map(r=>{
  let telemetry=r.telemetry_json||r.telemetry||{};
  if(typeof telemetry==="string"){try{telemetry=JSON.parse(telemetry)}catch(_){telemetry={}}}
  const net=telemetry.network||{};
  return {result:r,net};
 });
 const records=[];
 for(const t of tests)for(const req of (t.net.requests||[]))records.push({...req,testedUrl:t.result.url,testedAt:t.result.tested_at||"",captureAttached:!!t.net.attached});
 records.sort((a,b)=>String(b.testedAt).localeCompare(String(a.testedAt)));
 const certs=tests.flatMap(t=>(t.net.certificates||[]).map(c=>({...c,testedUrl:t.result.url,testedAt:t.result.tested_at||""})));
 const failed=records.filter(x=>x.failed).length,errors=records.filter(x=>Number(x.status)>=400).length;
 const blocked=records.filter(x=>/ERR_BLOCKED_BY_CLIENT|ERR_BLOCKED_BY_ORB/i.test(String(x.errorText||""))||[403,407,451].includes(Number(x.status))).length;
 const main=records.filter(x=>x.type==="main_frame");
 const certFailures=records.filter(x=>/ERR_CERT|SSL|TLS/i.test(String(x.errorText||""))).length;
 const captured=tests.filter(t=>t.net.attached).length;
 const certErrors=tests.map(t=>t.net.certificateError).filter(Boolean);
 $("networkMetrics").innerHTML=[[records.length,"Requests captured"],[failed,"Failed requests"],[errors,"HTTP errors"],[blocked,"Possible blocks"],[certs.length,"TLS certificates"],[certFailures,"TLS errors"]].map(([n,l])=>'<div class="metric"><strong>'+n+'</strong><span>'+l+'</span></div>').join("");
 $("networkCaptureStatus").textContent=records.length
  ?"Captured "+records.length+" requests · "+blocked+" possible block signals · TLS metadata for "+certs.length+" origin(s)."
  :tests.length?"No requests recorded. Agent captured "+captured+"/"+tests.length+" test(s).":"No captured traffic yet.";
 const tlsDebug=tests.map(t=>({url:t.result.url,attached:t.net.certDebuggerAttached,error:t.net.certificateError||"",events:t.net.responseEvents||0,withoutDetails:t.net.responsesWithoutSecurityDetails||0})).filter(x=>x.attached||x.error||x.events);
 if(tlsDebug.length&&!certs.length){const d=tlsDebug[0];$("networkCaptureStatus").textContent+=" TLS debug: debugger "+(d.attached?"attached":"not attached")+", HTTPS response events "+d.events+", responses without security details "+d.withoutDetails+(d.error?" · "+d.error:"")+"."; }
 $("networkTrafficRows").innerHTML=records.slice(0,150).map(x=>{
  const reason=networkReason(x),headers=x.responseHeaders||{};
  return '<tr><td><a href="'+esc(x.url||x.testedUrl)+'" target="_blank" rel="noopener">'+esc(x.url||x.testedUrl)+'</a><br><small>Tested: '+esc(x.testedUrl)+'</small></td><td>'+esc(x.method||"")+'</td><td>'+esc(x.failed?"FAILED":(x.status??"Pending"))+'</td><td>'+esc(x.type||"")+'</td><td>'+esc(x.durationMs==null?"—":Math.round(x.durationMs)+" ms")+'</td><td>'+esc(reason)+'<br><small>'+esc([headers.server,headers.via,headers.location].filter(Boolean).join(" · "))+'</small></td></tr>'
 }).join("")||'<tr><td colspan="6">No requests recorded. Run a fresh live URL test.</td></tr>';
 const tlsRows=certs.slice(0,100).map(c=>'<tr><td>'+esc(c.origin||c.testedUrl||"—")+'</td><td>'+esc(c.subject||"—")+'</td><td>'+esc(c.issuer||"—")+'</td><td>'+esc(c.protocol||"—")+'</td><td>'+esc(c.cipher||"—")+'</td><td>'+esc(c.validFrom||"—")+'</td><td>'+esc(c.validTo||"—")+'</td><td>'+esc((c.sanList||[]).slice(0,8).join(", ")||"—")+'</td></tr>');const tlsFallback=tests.filter(t=>t.result.tls_summary).map(t=>'<tr><td>'+esc(t.result.url)+'</td><td colspan="6">'+esc(t.result.tls_summary)+'</td><td>Certificate metadata not captured</td></tr>');$("tlsCertificateRows").innerHTML=(tlsRows.length?tlsRows:tlsFallback).join("")||'<tr><td colspan="8">'+(certErrors.length?"TLS certificate metadata unavailable: "+esc(certErrors[0]):"No TLS certificate metadata captured yet. Run a fresh HTTPS live test with the AISecure Chrome extension connected.")+'</td></tr>';const tlsStatus=$("tlsCaptureStatus");if(tlsStatus)tlsStatus.textContent=certs.length?certs.length+" certificate record(s) captured":tlsFallback.length?tlsFallback.length+" TLS summary record(s); full certificate details unavailable":"No certificate metadata captured";
}
window.refreshNetworkTelemetry=renderNetworkTraffic;
const networkRefreshButton=document.getElementById("refreshNetworkTelemetry");if(networkRefreshButton)networkRefreshButton.addEventListener("click",renderNetworkTraffic);
const tlsRefreshButton=document.getElementById("refreshTlsTelemetry");if(tlsRefreshButton)tlsRefreshButton.addEventListener("click",renderNetworkTraffic);
function renderDashboard(){
 const select=$("dashboardCategory"),previous=select.value;
 const countsByCategory=new Map();
 items.forEach(item=>{const key=item.category||"Uncategorized";countsByCategory.set(key,(countsByCategory.get(key)||0)+1);});
 select.innerHTML='<option value="">All categories ('+items.length.toLocaleString()+' URLs)</option>'+
  [...countsByCategory.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([category,count])=>'<option value="'+esc(category)+'">'+esc(category)+' ('+count.toLocaleString()+' URLs)</option>').join("");
 if(previous&&countsByCategory.has(previous))select.value=previous;
 const category=select.value,scopedItems=category?items.filter(item=>(item.category||"Uncategorized")===category):items;
 const counts={"ACCESS ALLOWED":0,"BLOCKED":0,"UNCONFIRMED":0,"NOT TESTED":0},map=latestByUrl();
 scopedItems.forEach(item=>{const status=map.get(item.url)?.status||"NOT TESTED";if(Object.prototype.hasOwnProperty.call(counts,status))counts[status]++;else counts.UNCONFIRMED++;});
 const total=scopedItems.length,tested=total-counts["NOT TESTED"],pct=total?Math.round(tested/total*100):0;
 $("dashboardCategoryCount").textContent=(category?category+": ":"All categories: ")+total.toLocaleString()+" URL(s)";
 $("metrics").innerHTML=[["TOTAL URLS",total,"◫","total"],["ACCESS ALLOWED",counts["ACCESS ALLOWED"],"✓","allowed"],["BLOCKED",counts.BLOCKED,"⊘","blocked"],["UNCONFIRMED",counts.UNCONFIRMED,"!","unknown"]].map(([label,value,icon,kind])=>'<div class="dashboard-kpi '+kind+'"><span class="kpi-icon">'+icon+'</span><div><strong>'+Number(value).toLocaleString()+'</strong><span>'+label+'</span></div></div>').join("");
 $("dashboardCoveragePercent").textContent=pct+"%";
 $("dashboardCoverageBar").style.width=pct+"%";
 $("dashboardTestedCount").textContent=tested.toLocaleString();
 $("dashboardPendingCount").textContent=counts["NOT TESTED"].toLocaleString();
 const palette={"ACCESS ALLOWED":"#15966a","BLOCKED":"#d94b55","UNCONFIRMED":"#d58b25","NOT TESTED":"#aab7c8"};
 $("dashboardStatusBars").innerHTML=Object.entries(counts).map(([label,value])=>'<div class="status-bar-row"><div><span><i style="background:'+palette[label]+'"></i>'+label+'</span><b>'+value.toLocaleString()+'</b></div><div class="status-bar-track"><span style="width:'+(total?Math.round(value/total*100):0)+'%;background:'+palette[label]+'"></span></div></div>').join("");
 const catRows=[...countsByCategory.entries()].sort((a,b)=>b[1]-a[1]).slice(0,6);
 $("dashboardCategoryList").innerHTML=catRows.map(([name,count])=>'<div class="dashboard-category-row"><span title="'+esc(name)+'">'+esc(name)+'</span><b>'+count.toLocaleString()+'</b></div>').join("")||'<p class="dashboard-empty">No inventory categories available.</p>';
 const recent=[...results].sort((a,b)=>String(b.tested_at||"").localeCompare(String(a.tested_at||""))).slice(0,5);
 $("dashboardRecentActivity").innerHTML=recent.map(r=>{const status=String(r.status||"UNCONFIRMED"),kind=status==="ACCESS ALLOWED"?"allowed":status==="BLOCKED"?"blocked":"unknown";return '<div class="dashboard-activity-row"><span class="activity-dot '+kind+'"></span><div><strong>'+esc(r.name||r.url||"Website check")+'</strong><small>'+esc(r.tested_at?new Date(r.tested_at).toLocaleString():"Time unavailable")+'</small></div><span class="activity-status '+kind+'">'+esc(status)+'</span></div>';}).join("")||'<p class="dashboard-empty">No saved audit activity yet. Run a Website Access Test to populate this view.</p>';
 const last=[...results].sort((a,b)=>String(b.tested_at||"").localeCompare(String(a.tested_at||"")))[0];
 $("dashboardLastScan").textContent=last?.tested_at?new Date(last.tested_at).toLocaleString():"No scan recorded yet";
 const ext=$("extensionDashboardStatus");if(ext){const connected=!!window.ZTSAExtension?.isConnected?.();ext.textContent=connected?"Connected":"Not detected";ext.className=connected?"dashboard-connected":"dashboard-disconnected";}
}
function websiteRisk(item,result){
 let score=0,signals=[];
 const add=(points,label)=>{score+=points;signals.push(label)};
 try{
  const u=new URL(item.url),host=u.hostname.toLowerCase(),labels=host.split("."),tld=labels[labels.length-1]||"";
  if(u.protocol!=="https:")add(15,"HTTP only");
  if(host.includes("xn--"))add(25,"Punycode hostname");
  if(/^\d{1,3}(\.\d{1,3}){3}$/.test(host))add(20,"IP address host");
  if(new Set(["zip","mov","top","click","country","gq","tk","work","support","rest"]).has(tld))add(10,"Higher-abuse TLD indicator");
  if(/(login|verify|secure|account|wallet|password|payment|update|confirm)[-.]/i.test(host))add(12,"Sensitive wording in hostname");
  if(labels.length>=5)add(8,"Many subdomain labels");
  if(u.href.length>180)add(5,"Long URL");
  if([...u.searchParams.keys()].some(k=>/^(redirect|return|next|continue|url|target|dest|destination)$/i.test(k)))add(8,"Redirect parameter");
 }catch{}
 if(result?.status==="BLOCKED")add(35,"Block-page evidence");
 if(result?.status==="UNCONFIRMED")add(5,"Unconfirmed browser result");
 score=Math.min(100,score);
 return {score,level:score>=70?"HIGH":score>=35?"MEDIUM":score>=15?"LOW-MEDIUM":"LOW",signals};
}
const dnsIpCache=new Map();
async function resolvePublicIp(host){if(!host)return "";if(dnsIpCache.has(host))return dnsIpCache.get(host);const task=(async()=>{try{const response=await fetch("https://cloudflare-dns.com/dns-query?name="+encodeURIComponent(host)+"&type=A",{headers:{accept:"application/dns-json"},cache:"force-cache"});if(!response.ok)return "";const data=await response.json();return (data.Answer||[]).filter(x=>x.type===1).map(x=>x.data).join(", ");}catch{return "";}})();dnsIpCache.set(host,task);return task;}
function render(){
 const map=latestByUrl();
 const inventoryCount=$("inventoryCount");if(inventoryCount)inventoryCount.textContent=items.length.toLocaleString()+" URLs";
 const lastScan=$("lastScanDisplay");if(lastScan){const newest=[...results].sort((a,b)=>String(b.tested_at||"").localeCompare(String(a.tested_at||"")))[0];lastScan.textContent=newest?.tested_at?new Date(newest.tested_at).toLocaleString():"No scan recorded yet";}
 renderDashboard();
 $("readyStatus").textContent="Ready · "+items.length+" URLs loaded · "+selected.size+" selected.";
  const selectedCount=$("selectedUrlActionCount");if(selectedCount)selectedCount.textContent=selected.size.toLocaleString();
 $("selectAllTop").checked=items.length>0&&selected.size===items.length;
 $("all").checked=items.length>0&&filtered().length===selected.size;
 $("rows").innerHTML=filtered().map((x,i)=>{const r=map.get(x.url),s=r?.status||"NOT TESTED",cls=s==="ACCESS ALLOWED"?"allowed":s==="BLOCKED"?"blocked":s==="UNCONFIRMED"?"unknown":"pending";return '<tr><td><input type="checkbox" data-id="'+esc(x.id)+'" '+(selected.has(x.id)?"checked":"")+'></td><td>'+x.id+'</td><td><b>'+esc(x.name)+'</b><br><a href="'+esc(x.url)+'" target="_blank" rel="noopener">'+esc(x.url)+'</a></td><td>'+esc(x.category)+'</td><td><span class="badge '+cls+'">'+esc(s)+'</span></td><td>'+esc(r?.detail||"")+'<br><small>'+esc(r?.tested_at||"Not tested yet")+'</small></td><td class="actions"><button data-open="'+esc(x.id)+'">Open</button><button data-result="ACCESS ALLOWED" data-id="'+esc(x.id)+'">Allowed</button><button data-result="BLOCKED" data-id="'+esc(x.id)+'">Blocked</button><button data-result="UNCONFIRMED" data-id="'+esc(x.id)+'">Unconfirmed</button></td></tr>'}).join("");
 $("rows").querySelectorAll("[data-id]").forEach(e=>e.onchange=()=>{e.checked?selected.add(e.dataset.id):selected.delete(e.dataset.id);$("readyStatus").textContent="Ready · "+items.length+" URLs loaded · "+selected.size+" selected.";});
 $("rows").querySelectorAll("[data-open]").forEach(e=>e.onclick=()=>openManual(e.dataset.open));
 $("rows").querySelectorAll("[data-result]").forEach(e=>e.onclick=()=>recordManual(e.dataset.id,e.dataset.result));
 const live=[...results].sort((a,b)=>String(b.tested_at||"").localeCompare(String(a.tested_at||"")));
 $("liveResultsSummary").textContent=live.length+" saved result(s)";
 const exportButton=$("export");if(exportButton)exportButton.disabled=!live.length;
 $("liveTestRows").innerHTML=live.slice(0,250).map(r=>{
  const status=String(r.status||"UNCONFIRMED"),cls=status==="ACCESS ALLOWED"?"allowed":status==="BLOCKED"?"blocked":"unknown";
  let telemetry={};try{telemetry=typeof r.telemetry_json==="string"?JSON.parse(r.telemetry_json||"{}"):(r.telemetry_json||{});}catch{}
  const ipAddress=r.ip_address||r.resolved_ip||r.remote_ip||r.destination_ip||telemetry.ip_address||telemetry.resolved_ip||telemetry.remote_ip||telemetry.destination_ip||telemetry.ip||"";
  const details=[r.detail,r.error_reason,r.reviewer_notes].filter(Boolean).join(" · ");
  const gateway=[r.gateway_classification,r.http_status?"HTTP "+r.http_status:""].filter(Boolean).join(" · ");
  const risk=websiteRisk({url:r.url||""},r);
  let host="";try{host=new URL(r.url).hostname}catch{host=String(r.url||"")}
  const vt="https://www.virustotal.com/gui/domain/"+encodeURIComponent(host);
  const us="https://urlscan.io/search/#domain:"+encodeURIComponent(host);
  const talos="https://talosintelligence.com/reputation_center/lookup?search="+encodeURIComponent(host);
  const riskColor=risk.score>=70?"#b42318":risk.score>=35?"#b54708":"#087a4b";
  return '<tr><td><b>'+esc(r.name||r.url||"")+'</b><br><a href="'+esc(r.url||"#")+'" target="_blank" rel="noopener">'+esc(r.url||"")+'</a></td><td><span class="ip-address-cell" data-dns-host="'+esc(host)+'">'+esc(ipAddress||"Resolving…")+'</span></td><td><span class="badge '+cls+'">'+esc(status)+'</span></td><td><strong class="risk-score" style="color:'+riskColor+'">'+risk.score+'/100 · '+risk.level+'</strong><small class="risk-signals">'+esc(risk.signals.join(" · ")||"No local URL indicator")+'</small></td><td><span class="badge pending">NOT QUERIED</span><div class="rep-links"><a href="'+vt+'" target="_blank" rel="noopener noreferrer">VirusTotal</a><a href="'+us+'" target="_blank" rel="noopener noreferrer">urlscan</a><a href="'+talos+'" target="_blank" rel="noopener noreferrer">Talos</a></div></td><td>'+esc(r.http_status??"—")+'</td><td class="result-detail">'+esc(details||"No additional block-page details reported.")+'</td><td class="result-detail">'+esc(r.final_url||"—")+'<br><small>'+esc(gateway||"Gateway not identified")+'</small></td><td>'+esc(r.tested_at||"—")+'</td></tr>';
 }).join("")||'<tr><td colspan="9">No live test results yet. Enter websites in Quick Start and select Start Testing.</td></tr>';
 $("liveTestRows").querySelectorAll(".ip-address-cell[data-dns-host]").forEach(cell=>{if(cell.dataset.ipLookupStarted)return;cell.dataset.ipLookupStarted="1";resolvePublicIp(cell.dataset.dnsHost).then(ip=>{if(cell.isConnected)cell.textContent=ip||"Not resolved";});});
 renderNetworkTraffic();
}
async function refresh({full=true}={}){
 const [inventoryData,resultData,jobsData]=await Promise.all([
  api("/api/inventory"),api("/api/results?limit=2000"),api("/api/jobs")
 ]);
 items=inventoryData.items||[];results=resultData.results||[];jobs=jobsData.jobs||[];
 const categoryData=await api("/api/categories");categories=categoryData.categories||[];
 let optional=[];
 if(full){
  optional=await Promise.allSettled([
   api("/api/compliance/assessments"),api("/api/compliance/posture"),api("/api/exceptions"),api("/api/audit-events"),api("/api/compliance/changes")
  ]);
  assessments=optional[0].status==="fulfilled"?(optional[0].value.assessments||[]):[];
  posture=optional[1].status==="fulfilled"?(optional[1].value.items||[]):[];
  postureSummary=optional[1].status==="fulfilled"?(optional[1].value.summary||{}):{};
  exceptions=optional[2].status==="fulfilled"?(optional[2].value.exceptions||[]):[];
  auditEvents=optional[3].status==="fulfilled"?(optional[3].value.events||[]):[];
  runChanges=optional[4].status==="fulfilled"?(optional[4].value.changes||[]):[];
  users=[];if(["owner","admin"].includes(String(userSession?.role||"").toLowerCase())){try{users=(await api("/api/users")).users||[];}catch{}}
  renderUsers();renderChanges();renderCompliance();renderPosture(postureSummary);renderExceptions();renderAuditEvents();
 }
 fillCategories();render();
 const cancellable=jobs.filter(x=>x.status==="queued"||x.status==="running");
 $("jobToCancel").innerHTML=cancellable.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.id.slice(0,8))+' · '+esc(x.status)+' · '+x.completed_count+'/'+x.total_count+'</option>').join("");
 $("cancelQueued").disabled=!cancellable.length||!userSession;
 const active=cancellable.reduce((sum,j)=>sum+Math.max(0,Number(j.total_count||0)-Number(j.completed_count||0)),0);
 const completed=cancellable.reduce((sum,j)=>sum+Number(j.completed_count||0),0);
 $("progress").textContent=cancellable.length
  ? "LIVE TEST · "+completed+" completed · "+active+" remaining · "+cancellable.length+" active job(s) · "+results.length+" results saved. Updates every 5 seconds."
  : items.length+" cloud inventory URLs · "+results.length+" results saved · No active audit jobs."+
    (optional.some(x=>x.status==="rejected")?" Some optional compliance panels are temporarily unavailable.":"");
}

async function refreshLive(){
 const [resultData,jobsData]=await Promise.all([
  api("/api/results?limit=2000"),api("/api/jobs")
 ]);
 results=resultData.results||[];
 jobs=jobsData.jobs||[];
 render();
 const cancellable=jobs.filter(x=>x.status==="queued"||x.status==="running");
 $("jobToCancel").innerHTML=cancellable.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.id.slice(0,8))+' · '+esc(x.status)+' · '+x.completed_count+'/'+x.total_count+'</option>').join("");
 $("cancelQueued").disabled=!cancellable.length||!userSession;
}

let attackSession=null,attackData={scopes:[],assets:[],scans:[],findings:[]};
function renderAttackSurface(){
 const d=attackData,confirmed=d.findings.filter(x=>x.confidence==="confirmed").length;
 $("attackAssetCount").textContent=(d.assets||[]).length||d.scopes.length;
 $("attackScanCount").textContent=d.scans.length;
 $("attackFindingCount").textContent=confirmed;
 $("attackReviewCount").textContent=d.findings.length-confirmed;
 $("attackAssetRows").innerHTML=d.scopes.length?d.scopes.map(s=>{const a=(d.assets||[]).find(x=>x.scope_id===s.id);return '<tr><td><b>'+esc(s.target)+'</b>'+(a?'<br><small>'+esc(a.discovery_source||"")+'</small>':'')+'</td><td>'+esc(s.target_type.toUpperCase())+'</td><td>'+esc(s.status)+'</td><td>'+esc(a?.last_observed_at||s.created_at||"—")+'</td></tr>';}).join(""):'<tr><td colspan="4">No authorised targets registered yet.</td></tr>';
 $("attackScanRows").innerHTML=d.scans.length?d.scans.map(s=>'<tr><td><code>'+esc(String(s.id).slice(0,8))+'</code></td><td>'+esc(s.mode)+' / '+esc(s.target_mode)+'</td><td>'+esc(s.completed_targets)+' / '+esc(s.total_targets)+'</td><td>'+esc(s.status)+' · '+esc(s.finding_count||0)+' findings</td><td>'+esc(s.created_at||"")+'</td></tr>').join(""):'<tr><td colspan="5">No assessments recorded yet.</td></tr>';
 $("attackFindingRows").innerHTML=d.findings.length?d.findings.map(x=>'<tr><td>'+esc(x.asset)+'</td><td><b>'+esc(x.title)+'</b><br><small>'+esc(x.status||"open")+'</small></td><td><span class="badge '+(x.severity==="critical"||x.severity==="high"?"blocked":x.severity==="medium"?"unknown":"pending")+'">'+esc(x.severity)+'</span></td><td>'+esc(x.confidence||"potential")+'</td><td><code>'+esc(String(x.evidence_json||"").slice(0,500))+'</code></td><td>'+esc(x.remediation||"")+'</td></tr>').join(""):'<tr><td colspan="6">No findings available.</td></tr>';
}
async function refreshAttackSurface(){
 const d=await api("/api/attack-surface");
 attackData={scopes:d.scopes||[],assets:d.assets||[],scans:d.scans||[],findings:d.findings||[]};
 renderAttackSurface();
}
function setAttackAccess(user){
 attackSession=user||null;
 const allowed=!!user&&["owner","admin","security_reviewer"].includes(String(user.role||"").toLowerCase());
 $("attackAuthPanel").hidden=false;
 $("attackLoginEmail").hidden=!!user;$("attackLoginPassword").hidden=!!user;$("attackLogin").hidden=!!user;
 $("attackLogout").hidden=!user;
 $("attackAuthStatus").textContent=user?(allowed?"Signed in as "+user.email+" · "+user.role+". EASM access enabled.":"Signed in as "+user.email+", but your role cannot manage External Attack Surface."):"Sign in with your organisation account to access authorised targets and findings.";
 ["attackTargets","attackAuthorised","attackAddTargets","attackRunScan","attackRefresh"].forEach(id=>{const e=$(id);if(e)e.disabled=!allowed;});
}
async function initAttackSurface(){
 try{
  const me=await api("/api/auth/me");
  setAttackAccess(me.user);
  if(["owner","admin","security_reviewer"].includes(String(me.user?.role||"").toLowerCase()))await refreshAttackSurface();
 }catch{setAttackAccess(null);}
}
$("attackLogin")?.addEventListener("click",async()=>{
 const button=$("attackLogin"),status=$("attackAuthStatus"),email=$("attackLoginEmail").value.trim(),password=$("attackLoginPassword").value;
 if(!email||!password){status.textContent="Enter your organisation email and password.";return;}
 button.disabled=true;status.textContent="Signing in securely…";
 try{
  const response=await fetch(apiBase+"/api/auth/login",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||"Sign-in failed.");
  $("attackLoginPassword").value="";
  setAttackAccess(data.user);
  if(!["owner","admin","security_reviewer"].includes(String(data.user?.role||"").toLowerCase()))throw new Error("Your role does not have EASM permissions.");
  await refreshAttackSurface();
 }catch(e){status.textContent=e.message;}
 finally{button.disabled=false;}
});
$("attackLogout")?.addEventListener("click",async()=>{
 try{await fetch(apiBase+"/api/auth/logout",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"}});}catch{}
 attackSession=null;attackData={scopes:[],assets:[],scans:[],findings:[]};setAttackAccess(null);renderAttackSurface();
});
$("attackAddTargets")?.addEventListener("click",async()=>{
 const status=$("attackScopeStatus"),raw=$("attackTargets").value.split(/\\r?\\n/).map(x=>x.trim()).filter(Boolean);
 if(!raw.length){status.textContent="Enter at least one domain, public IP or API URL.";return;}
 if(!$("attackAuthorised").checked){status.textContent="Confirm that you own these targets or have written authorisation.";return;}
 const targets=raw.map(target=>({target,type:/^https?:\\/\\//i.test(target)?"api":/^\\d{1,3}(?:\\.\\d{1,3}){3}$/.test(target)?"ip":"domain"}));
 const button=$("attackAddTargets");button.disabled=true;status.textContent="Registering authorised targets…";
 try{const result=await api("/api/attack-scopes",{method:"POST",body:JSON.stringify({targets,authorised:true})});status.textContent=result.message||"Targets registered.";await refreshAttackSurface();}
 catch(e){status.textContent="Registration failed: "+e.message;}
 finally{button.disabled=false;}
});
$("attackRunScan")?.addEventListener("click",async()=>{
 const status=$("attackScanStatus"),button=$("attackRunScan");
 if(!window.confirm("Start a non-destructive assessment of approved targets? It performs DNS lookups and single-hop HTTP HEAD/header checks only."))return;
 button.disabled=true;status.textContent="Assessment running. Please wait…";
 try{const result=await api("/api/attack-scans",{method:"POST",body:JSON.stringify({authorised:true,mode:"both",target_mode:"both"})});status.textContent=result.message||"Assessment completed.";await refreshAttackSurface();}
 catch(e){status.textContent="Assessment failed: "+e.message;}
 finally{button.disabled=false;}
});
$("attackRefresh")?.addEventListener("click",()=>refreshAttackSurface().catch(e=>$("attackScopeStatus").textContent=e.message));
async function connect(){
 
$("runReputationCheck")?.addEventListener("click",async()=>{
 const input=$("reputationUrl"),status=$("reputationStatus"),button=$("runReputationCheck"),panel=$("reputationResults");
 const raw=String(input?.value||"").trim();
 let target;
 try{target=new URL(/^https?:\/\//i.test(raw)?raw:"https://"+raw);}catch{status.textContent="Enter a valid URL.";return;}
 const host=target.hostname.toLowerCase();
 if(!["http:","https:"].includes(target.protocol)||target.username||target.password||!host.includes(".")||host==="localhost"||host.endsWith(".local")||host.endsWith(".internal")||host.endsWith(".test")||/^(10\.|127\.|192\.168\.|169\.254\.)/.test(host)){status.textContent="Only public HTTP/HTTPS URLs are supported. Private, local and credential-bearing URLs are not allowed.";return;}
 button.disabled=true;panel.hidden=true;status.textContent="Querying VirusTotal reputation…";
 try{
  const data=await api("/api/reputation-check",{method:"POST",body:JSON.stringify({url:target.href})});
  const stats=data.stats||{},malicious=Number(stats.malicious||0),suspicious=Number(stats.suspicious||0),harmless=Number(stats.harmless||0),undetected=Number(stats.undetected||0);
  const verdict=malicious>0?"MALICIOUS":suspicious>0?"SUSPICIOUS":"NO DETECTIONS";
  const cls=malicious>0?"blocked":suspicious>0?"unknown":"allowed";
  $("reputationSummary").innerHTML='<span class="badge '+cls+'">'+verdict+'</span><strong>'+esc(data.url||target.href)+'</strong><span class="muted">Source: VirusTotal · '+esc(data.analysis_date||"Analysis date unavailable")+'</span>';
  $("reputationMetrics").innerHTML=[["Malicious",malicious],["Suspicious",suspicious],["Harmless",harmless],["Undetected",undetected]].map(([k,v])=>'<div class="metric"><strong>'+v+'</strong><span>'+k+'</span></div>').join("");
  $("reputationMeta").innerHTML='<span><b>Community reputation:</b> '+esc(data.reputation??"Not available")+'</span><span><b>Last analysis:</b> '+esc(data.analysis_date||"Not available")+'</span><span><b>Permalink:</b> <a href="'+esc(data.permalink||"https://www.virustotal.com/")+'" target="_blank" rel="noopener noreferrer">Open VirusTotal report ↗</a></span>';
  const vendors=Array.isArray(data.vendors)?data.vendors:[];
  $("reputationVendorRows").innerHTML=vendors.length?vendors.map(v=>'<tr><td>'+esc(v.engine)+'</td><td>'+esc(v.category)+'</td><td>'+esc(v.result||"—")+'</td></tr>').join(""):'<tr><td colspan="3">No vendor details were returned.</td></tr>';
  panel.hidden=false;status.textContent="Reputation lookup completed. No scan history was written to D1.";
 }catch(e){status.textContent="Reputation lookup unavailable: "+e.message;}
 finally{button.disabled=false;}
});

apiBase="https://api.aisecureclouds.com";
 await initAttackSurface();
 let h,health;
 try{
  h=await fetch(apiBase+"/api/health",{method:"GET",mode:"cors",cache:"no-store"});
  health=await h.json().catch(()=>({}));
 }catch(e){
  throw new Error("Cannot reach "+apiBase+"/api/health. Check the API custom domain, DNS, SSL certificate and Worker deployment. Browser detail: "+(e?.message||"Network/CORS error"));
 }
 if(!h.ok){
  if(health.database==="quota_exceeded"||health.code==="D1_DAILY_READ_LIMIT"){
   const reset=health.retry_at?new Date(health.retry_at).toLocaleString(): "the next UTC daily reset";
   throw new Error("D1 daily read limit reached. Existing data is unchanged. Retry after "+reset+". "+(health.error||""));
  }
  throw new Error("Cloud API health check returned HTTP "+h.status+": "+(health.error||health.message||health.database||"Worker request failed"));
 }
 if(health.database!=="connected")throw new Error("Cloud API is responding, but D1 is not connected: "+(health.error||health.database||"database status unknown"));
 userSession={id:"public",email:"Public workspace",role:"owner",organization_id:"public"};
 await refresh();
 setConnected(true,"Connected to Cloudflare D1. Public workspace is ready.");
 $("appWorkspace").hidden=false;
 localStorage.setItem("ztsa_api_base",apiBase);
}
async function addItems(list){
 const r=await api("/api/inventory/import",{method:"POST",body:JSON.stringify({items:list})});
 await refresh();$("importStatus").textContent="Saved "+r.accepted+" website record(s) to cloud inventory.";
}
function normalize(raw){let s=String(raw||"").trim();if(!s)return "";if(!/^https?:\/\//i.test(s))s="https://"+s;try{const u=new URL(s);return ["http:","https:"].includes(u.protocol)&&!u.username&&!u.password?u.href:"";}catch{return "";}}
function parseCsv(text){const out=[];let row=[],field="",quoted=false;for(let i=0;i<text.length;i++){const c=text[i],n=text[i+1];if(quoted){if(c==='"'&&n==='"'){field+='"';i++;}else if(c==='"')quoted=false;else field+=c;}else if(c==='"')quoted=true;else if(c===","){row.push(field);field="";}else if(c==="\n"){row.push(field);out.push(row);row=[];field="";}else if(c!=="\r")field+=c;}if(field||row.length){row.push(field);out.push(row);}return out;}
async function waitForExtensionReady(timeoutMs=20000){
 const deadline=Date.now()+timeoutMs;
 while(Date.now()<deadline){
  if(window.ZTSAExtension?.isReadyForAudit())return true;
  if(extensionReady&&apiBase&&userSession)await autoConnectExtension();
  await new Promise(resolve=>setTimeout(resolve,400));
 }
 const status=$("extensionCommandStatus")?.textContent||"";
 throw new Error(status&&status!=="Extension detected. Connecting automatically to Cloudflare…"?status:"Chrome extension is detected but cloud pairing is not ready. Check extension status and retry.");
}
function selectedInventoryCategories(){return Array.from($("inventoryCategoryOptions")?.querySelectorAll("input[type=checkbox]:checked")||[]).map(o=>o.value);}
function updateInventoryCategoryPicker(){const picked=selectedInventoryCategories(),count=picked.length,summary=$("inventoryCategorySummary"),hint=$("inventoryCategoryHint"),all=$("selectAllInventoryCategories");if(summary)summary.textContent=count?count+" categor"+(count===1?"y":"ies")+" selected":"All categories";if(hint)hint.textContent=count?picked.slice(0,3).join(", ")+(count>3?" +"+(count-3)+" more":"")+" · "+items.filter(x=>picked.includes(x.category)).length.toLocaleString()+" URLs":"All categories · "+items.length.toLocaleString()+" URLs";if(all)all.textContent=count===categories.length&&count?"All selected":"Select all";}
async function applyTabDuration(){const value=Number($("tabDuration")?.value??$("inventoryTabDuration")?.value??5);const seconds=[0,5,10,15,30,60].includes(value)?value:5;localStorage.setItem("aisecureTabDuration",String(seconds));if(window.ZTSAExtension?.isConnected())await window.ZTSAExtension.setTabDuration(seconds);return seconds;}
async function startAudit(list=null,category=""){
 if(activeBrowserJobId||jobs.some(x=>x.status==="queued"||x.status==="running"))throw new Error("A live audit is already running. Stop it before starting another.");
 await waitForExtensionReady();
 await applyTabDuration();
 const categorySet=Array.isArray(category)&&category.length?new Set(category):null;
 const source=Array.isArray(list)?list:items.filter(x=>categorySet?categorySet.has(x.category):(!category||x.category===category));
 const payload=source.map(x=>({name:x.name,category:x.category,url:x.url})).filter(x=>x.url);
 if(!payload.length)throw new Error("No URLs available to test.");
 const controls=["startAll","startSelected","startCategory","cancelQueued"];
 controls.forEach(id=>{if($(id))$(id).disabled=true;});
 $("progress").textContent="Submitting "+payload.length+" selected URL(s) to the Chrome background agent…";
 try{
  const r=await window.ZTSAExtension.startTest(payload);
  activeBrowserJobId=r.jobId||null;stopInProgress=false;
  $("progress").textContent="LIVE TEST RUNNING · 0/"+r.total+" results received. Results will appear automatically as each URL finishes.";
  // Start live polling immediately; do not wait for the initial inventory/results refresh.
  scheduleRefresh();
  await refresh({full:false});
 }catch(e){
  activeBrowserJobId=null;
  throw e;
 }finally{
  controls.forEach(id=>{if($(id))$(id).disabled=false;});
  if($("cancelQueued"))$("cancelQueued").disabled=!activeBrowserJobId;
 }
}
async function recordManual(id,status){
 const x=items.find(i=>String(i.id)===String(id));if(!x)return;
 const redirects=$("evidenceRedirects").value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
 await api("/api/results/manual",{method:"POST",body:JSON.stringify({item:x,status,final_url:$("evidenceFinalUrl").value.trim()||x.url,http_status:$("evidenceHttpStatus").value?Number($("evidenceHttpStatus").value):null,error_reason:$("evidenceError").value,tls_summary:$("evidenceTls").value,gateway_classification:$("evidenceGateway").value,screenshot_ref:$("evidenceScreenshot").value,redirect_chain:redirects,notes:$("evidenceNotes").value||"Manually recorded by reviewer in website dashboard.",telemetry:{review_method:"manual-browser-review"}})});
 await refresh();
}
function renderChanges(){
 $("changeRows").innerHTML=runChanges.map(x=>'<tr><td><b>'+esc(x.name)+'</b><br><small>'+esc(x.url)+'</small></td><td>'+esc(x.change)+'</td><td>'+esc(x.previous_result)+'</td><td>'+esc(x.current_result)+'</td><td>'+esc(x.current_tested_at)+'</td></tr>').join("");
}
function renderUsers(){
 const admin=["owner","admin"].includes(String(userSession?.role||"").toLowerCase());
 $("userAdminPanel").hidden=!admin;
 $("userRows").innerHTML=users.map(u=>'<tr><td>'+esc(u.email)+'</td><td>'+esc(u.role)+'</td><td>'+(u.disabled?"Disabled":"Active")+'</td><td>'+esc(u.created_at)+'</td></tr>').join("");
}
$("createUser").onclick=async()=>{
 try{const payload={email:$("newUserEmail").value.trim(),password:$("newUserPassword").value,role:$("newUserRole").value};const r=await api("/api/users",{method:"POST",body:JSON.stringify(payload)});$("userAdminStatus").textContent="Created "+r.user.email+" as "+r.user.role+"."; $("newUserEmail").value=$("newUserPassword").value="";await refresh();}catch(e){$("userAdminStatus").textContent="User not created: "+e.message;}
};
function renderPosture(summary){
 const keys=[["Total URLs","total"],["Access Allowed","allowed"],["Blocked","blocked"],["Unconfirmed","unconfirmed"],["Not Tested","not_tested"],["Policy Drift","drift"],["Exceptions","exceptions"]];
 $("complianceSummary").innerHTML=keys.map(([label,key])=>'<div class="metric"><strong>'+Number(summary[key]||0)+'</strong><span>'+label+'</span></div>').join("");
 $("policyRows").innerHTML=posture.map(x=>'<tr><td><b>'+esc(x.name)+'</b><br><small>'+esc(x.url)+'</small></td><td>'+esc(x.expected_policy)+'</td><td>'+esc(x.risk_level)+'</td><td>'+esc(x.policy_framework||"—")+'</td><td>'+esc(x.observed_result)+'</td><td><span class="badge '+(x.drift_status==="POLICY MATCH"?"allowed":x.drift_status==="DRIFT / VIOLATION"?"blocked":x.drift_status==="APPROVED EXCEPTION"?"unknown":"pending")+'">'+esc(x.drift_status)+'</span></td><td><select data-policy-id="'+esc(x.id)+'" data-field="policy"><option '+(x.expected_policy==="Allow"?"selected":"")+'>Allow</option><option '+(x.expected_policy==="Block"?"selected":"")+'>Block</option><option '+(x.expected_policy==="Monitor"?"selected":"")+'>Monitor</option><option '+(x.expected_policy==="Conditional"?"selected":"")+'>Conditional</option></select> <select data-policy-id="'+esc(x.id)+'" data-field="risk"><option '+(x.risk_level==="Low"?"selected":"")+'>Low</option><option '+(x.risk_level==="Medium"?"selected":"")+'>Medium</option><option '+(x.risk_level==="High"?"selected":"")+'>High</option><option '+(x.risk_level==="Critical"?"selected":"")+'>Critical</option></select></td></tr>').join("");
 const sel=$("exceptionInventory");sel.innerHTML=items.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+' — '+esc(x.category)+'</option>').join("");
}
function renderExceptions(){
 $("exceptionRows").innerHTML=exceptions.map(x=>'<tr><td>'+esc(x.exception_id)+'</td><td>'+esc(x.name)+'</td><td>'+esc(x.ticket_reference||"—")+'</td><td>'+esc(x.approver)+'</td><td>'+esc(x.expires_at)+'</td><td>'+esc(x.status)+'</td></tr>').join("");
}
function renderAuditEvents(){
 $("auditEventRows").innerHTML=auditEvents.map(x=>'<tr><td>'+esc(x.created_at)+'</td><td>'+esc(x.actor_email||"—")+'</td><td>'+esc(x.actor_role||"—")+'</td><td>'+esc(x.action)+'</td><td>'+esc(x.entity_type)+' '+esc(x.entity_id||"")+'</td></tr>').join("");
}
$("savePolicies").onclick=async()=>{
 try{const ids=[...new Set([...$("policyRows").querySelectorAll("[data-policy-id]")].map(e=>e.dataset.policyId))];const values=ids.map(id=>({id,expected_policy:$("policyRows").querySelector('[data-policy-id="'+CSS.escape(id)+'"][data-field="policy"]').value,risk_level:$("policyRows").querySelector('[data-policy-id="'+CSS.escape(id)+'"][data-field="risk"]').value,policy_framework:(posture.find(x=>String(x.id)===String(id))||{}).policy_framework||""}));const r=await api("/api/policies",{method:"PUT",body:JSON.stringify({items:values})});$("policyStatus").textContent="Saved "+r.saved+" policy records.";await refresh();}catch(e){$("policyStatus").textContent="Policy save failed: "+e.message;}
};
$("createException").onclick=async()=>{
 try{const payload={inventory_id:$("exceptionInventory").value,exception_id:$("exceptionId").value.trim(),ticket_reference:$("exceptionTicket").value.trim(),approver:$("exceptionApprover").value.trim(),expires_at:$("exceptionExpiry").value,reason:$("exceptionReason").value.trim()};await api("/api/exceptions",{method:"POST",body:JSON.stringify(payload)});$("exceptionStatus").textContent="Exception created and recorded in audit activity.";["exceptionId","exceptionTicket","exceptionApprover","exceptionExpiry","exceptionReason"].forEach(id=>$(id).value="");await refresh();}catch(e){$("exceptionStatus").textContent="Exception not saved: "+e.message;}
};
function renderCompliance(){
 const body=$("complianceRows");if(!body)return;
 const opts=["Not assessed","Compliant","Partially compliant","Non-compliant","Not applicable"];
 body.innerHTML=assessments.map(a=>'<tr><td>'+esc(a.framework)+' '+esc(a.version)+'</td><td>'+esc(a.control_code)+'</td><td>'+esc(a.title)+' — '+esc(a.description)+'</td><td><select data-comp-status="'+esc(a.control_id)+'">'+opts.map(s=>'<option '+((a.status||"Not assessed")===s?"selected":"")+'>'+s+'</option>').join("")+'</select></td><td><textarea data-comp-evidence="'+esc(a.control_id)+'" rows="2">'+esc(a.evidence||"")+'</textarea></td></tr>').join("");
 $("saveCompliance").disabled=!userSession;
}
$("saveCompliance").onclick=async()=>{
 try{
  const values=assessments.map(a=>({control_id:a.control_id,status:$("complianceRows").querySelector('[data-comp-status="'+CSS.escape(a.control_id)+'"]').value,evidence:$("complianceRows").querySelector('[data-comp-evidence="'+CSS.escape(a.control_id)+'"]').value,reviewer:"Website reviewer"}));
  const r=await api("/api/compliance/assessments",{method:"POST",body:JSON.stringify({assessments:values})});
  $("complianceStatus").textContent="Saved "+r.saved+" cloud compliance assessments.";await refresh();
 }catch(e){$("complianceStatus").textContent="Save failed: "+e.message;}
};
function openManual(id){const x=items.find(i=>String(i.id)===String(id));if(!x)return;window.open(x.url,"_blank","noopener");activeManual=x.id;$("progress").textContent="Opened "+x.url+". Use the result buttons after manual review.";}
$("savePolicies").disabled=true;
$("bootstrapWorkspace")?.remove();
$("loadStarterInventory").onclick=async()=>{
 try{const response=await fetch("seed/compliance-inventory.json");if(!response.ok)throw new Error("Starter inventory file not available in this deployment.");const seed=await response.json();const r=await api("/api/inventory/import",{method:"POST",body:JSON.stringify({items:seed})});$("importStatus").textContent="Loaded "+r.accepted+" starter URLs. Review and approve each expected policy before enforcement.";await refresh();}catch(e){$("importStatus").textContent="Starter inventory import failed: "+e.message;}
};
$("cloudConnect")?.remove();
$("cloudDisconnect")?.remove();
const setHealthCard=(id,detailId,state,detail,kind="pending")=>{
 const stateEl=$(id),detailEl=$(detailId);if(!stateEl||!detailEl)return;
 stateEl.textContent=state;stateEl.className="health-state "+kind;detailEl.textContent=detail;
};
$("runHealthStatus").onclick=async()=>{
 const button=$("runHealthStatus");button.disabled=true;
 $("healthStatusMessage").textContent="Checking Cloud API and D1 connection…";
 setHealthCard("healthApiState","healthApiDetail","Checking…","Requesting /api/health");
 setHealthCard("healthDbState","healthDbDetail","Checking…","Waiting for database probe");
 try{
  const started=performance.now();
  const response=await fetch(apiBase+"/api/health",{method:"GET",mode:"cors",cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  const elapsed=Math.round(performance.now()-started);
  const apiOk=response.ok&&data.ok===true;
  setHealthCard("healthApiState","healthApiDetail",apiOk?"Online":"Error","HTTP "+response.status+" · "+elapsed+" ms",apiOk?"good":"bad");
  const dbOk=data.database==="connected";
  const dbState=dbOk?"Connected":data.database==="quota_exceeded"?"Read quota reached":"Unavailable";
  const dbDetail=data.error||data.database||"No database status returned";
  setHealthCard("healthDbState","healthDbDetail",dbState,dbDetail,dbOk?"good":"bad");
  if(data.retry_at)$("healthStatusMessage").textContent="D1 daily read limit reached. Retry after "+new Date(data.retry_at).toLocaleString()+". Existing data is unchanged.";
  else $("healthStatusMessage").textContent=apiOk&&dbOk?"Cloud API and D1 are responding normally.":"Health check failed: "+(data.error||data.database||("HTTP "+response.status));
 }catch(e){
  setHealthCard("healthApiState","healthApiDetail","Unreachable",e.message,"bad");
  setHealthCard("healthDbState","healthDbDetail","Not verified","API connection failed","bad");
  $("healthStatusMessage").textContent="Could not reach Cloud API: "+e.message;
 }finally{
  $("healthLastChecked").textContent=new Date().toLocaleTimeString();
  const ext=window.ZTSAExtension;
  if(ext?.isConnected())setHealthCard("healthExtensionState","healthExtensionDetail","Connected","Extension bridge detected","good");
  else setHealthCard("healthExtensionState","healthExtensionDetail","Not detected","Enable the AISecure Chrome extension","bad");
  button.disabled=false;
 }
};
$("runCloudTest").onclick=async()=>{
 const lines=[...new Set($("cloudTestUrls").value.split(/\r?\n/).map(x=>normalize(x)).filter(Boolean))].slice(0,20);
 if(!lines.length){$("cloudTestStatus").textContent="Enter at least one valid HTTP or HTTPS URL.";return;}
 const button=$("runCloudTest");button.disabled=true;$("cloudTestStatus").textContent="Testing "+lines.length+" URL(s) from Cloudflare…";
 $("cloudTestRows").innerHTML="";
 try{
  const r=await api("/api/url-check",{method:"POST",body:JSON.stringify({urls:lines})});
  $("cloudTestRows").innerHTML=(r.results||[]).map(x=>'<tr><td><a class="diagnostic-link" href="/diagnostics.html?url='+encodeURIComponent(x.url)+'" target="_blank" rel="noopener">'+esc(x.url)+'</a><br><a class="muted" href="/diagnostics.html?url='+encodeURIComponent(x.url)+'" target="_blank" rel="noopener">Open URL diagnostics →</a></td><td><span class="badge '+(x.reachable?"allowed":"unknown")+'">'+(x.reachable?"REACHABLE":"NOT REACHABLE")+'</span></td><td>'+esc(x.http_status??"—")+'</td><td>'+esc(x.detail||"")+'</td><td>'+esc(x.tested_at||"")+'</td></tr>').join("");
  $("cloudTestStatus").textContent="Completed "+(r.results||[]).length+" cloud diagnostic check(s). Select a URL to open its detailed redirect, response, timing and TLS report. These results do not represent ZTSA allow/block decisions.";
 }catch(e){$("cloudTestStatus").textContent="Cloud URL test failed: "+e.message;}
 finally{button.disabled=false;}
};
let autoConnectInFlight=false,extensionReady=false,autoConnectRetryAfter=0;
async function autoConnectExtension(){
 // The extension can announce READY before the page's Cloudflare health check finishes.
 // Never call the enrollment API until connect() has established apiBase and userSession.
 if(autoConnectInFlight||!apiBase||!userSession||!extensionReady||!window.ZTSAExtension?.isConnected())return;
 if(Date.now()<autoConnectRetryAfter)return;
 autoConnectInFlight=true;
 try{
  const status=await window.ZTSAExtension.getCloudStatus();
  if(status.cloudConnected){autoConnectRetryAfter=0;$("extensionCommandStatus").textContent="Chrome extension connected directly to Cloudflare. Live browser testing is ready.";$("pairCodeDisplay").textContent="Chrome extension: connected · background agent online";return;}
  let installId=localStorage.getItem("aisecure_extension_install_id");
  if(!installId){installId=crypto.randomUUID();localStorage.setItem("aisecure_extension_install_id",installId);}
  const enrolled=await api("/api/agents/enroll",{method:"POST",body:JSON.stringify({install_id:installId,version:"2.5.0"})});
  await window.ZTSAExtension.configure(apiBase,enrolled.agent_token,enrolled.agent_id);
  const confirmed=await window.ZTSAExtension.getCloudStatus();
  if(!confirmed.cloudConnected)throw new Error("Extension did not confirm its Cloudflare agent token.");
  autoConnectRetryAfter=0;
  $("extensionCommandStatus").textContent="Chrome extension automatically connected to Cloudflare. Live browser testing is ready.";
  $("pairCodeDisplay").textContent="Chrome extension: connected · background agent online";
 }catch(e){
  autoConnectRetryAfter=Date.now()+5000;
  $("extensionCommandStatus").textContent="Extension detected; Cloudflare auto-connect retrying: "+e.message;
  $("pairCodeDisplay").textContent="Chrome extension auto-connect: retrying";
 }finally{autoConnectInFlight=false;}
}
window.addEventListener("ZTSA_EXTENSION_READY",()=>{extensionReady=true;if(apiBase&&userSession)autoConnectExtension();});

async function refreshGlobalFeedStatus(){
 const source=$("globalSyncSource").value;
 const canManage=["owner","admin"].includes(String(userSession?.role||"").toLowerCase());
 $("globalFeedState").textContent="Checking global source…";
 $("unsyncGlobalInventory").disabled=true;
 try{
  const state=await api("/api/inventory/global-sync/status?source="+encodeURIComponent(source));
  if(state.synced){
   $("globalFeedState").textContent="Synced · "+Number(state.tracked_count||0).toLocaleString()+" tracked records";
   $("unsyncGlobalInventory").disabled=!canManage||Number(state.tracked_count||0)===0;
   $("globalSyncStatus").textContent=(state.label||source)+" last synced "+(state.last_sync_at||"")+" · "+Number(state.tracked_count||0).toLocaleString()+" source-linked records. Unsync removes only records owned by this source.";
  }else{
   $("globalFeedState").textContent="Not synced";
   $("globalSyncStatus").textContent="This source has not been synced in this workspace.";
   $("unsyncGlobalInventory").disabled=true;
  }
 }catch(e){
  $("globalFeedState").textContent="Status unavailable";
  $("unsyncGlobalInventory").disabled=true;
 }
}
$("globalSyncSource").addEventListener("change",refreshGlobalFeedStatus);
$("syncGlobalInventory").onclick=async()=>{
 const button=$("syncGlobalInventory"),unsync=$("unsyncGlobalInventory"),source=$("globalSyncSource").value;
 if(!source)return;
 button.disabled=true;unsync.disabled=true;const original=button.textContent;button.textContent="Syncing…";
 let offset=0,added=0,processed=0,total=0,duplicates=0;
 try{
  while(true){
   const result=await api("/api/inventory/global-sync",{method:"POST",body:JSON.stringify({source,offset,limit:500})});
   total=result.total;added+=result.accepted;processed+=result.processed;duplicates+=result.duplicates;
   offset=result.nextOffset;
   $("globalSyncStatus").textContent=result.label+": processed "+processed.toLocaleString()+" / "+total.toLocaleString()+" domains · added "+added.toLocaleString()+" · duplicates skipped "+duplicates.toLocaleString()+".";
   if(!result.hasMore)break;
  }
  await refresh();
  await refreshGlobalFeedStatus();
  $("globalSyncStatus").textContent="Sync complete: "+processed.toLocaleString()+" domains checked · "+added.toLocaleString()+" new inventory records added · "+duplicates.toLocaleString()+" duplicates skipped. Existing/manual records preserved.";
 }catch(e){
  $("globalSyncStatus").textContent="Sync paused at "+processed.toLocaleString()+" / "+(total||"unknown")+" domains. "+added.toLocaleString()+" new records were added. Error: "+e.message+" Retry Sync; duplicate URLs are skipped.";
 }finally{button.disabled=!userSession;button.textContent=original;await refreshGlobalFeedStatus();}
};
$("unsyncGlobalInventory").onclick=async()=>{
 const source=$("globalSyncSource").value;
 if(!source)return;
 if(!window.confirm("Unsync this global source? Only domains created by this source will be removed. Manually added URLs, audit history and records shared with other active sources will be preserved."))return;
 const button=$("unsyncGlobalInventory"),sync=$("syncGlobalInventory"),old=button.textContent;
 button.disabled=true;sync.disabled=true;button.textContent="Unsyncing…";
 $("globalSyncStatus").textContent="Removing source-owned domains and preserving manual inventory…";
 try{
  const result=await api("/api/inventory/global-sync/unsync",{method:"POST",body:JSON.stringify({source})});
  await refresh();
  await refreshGlobalFeedStatus();
  $("globalSyncStatus").textContent="Unsync complete: "+Number(result.deleted||0).toLocaleString()+" source-owned URLs removed · "+Number(result.retained_shared||0).toLocaleString()+" URLs retained because another global source still uses them · "+Number(result.retained_manual||0).toLocaleString()+" manually created URLs retained. Audit history preserved.";
 }catch(e){
  $("globalSyncStatus").textContent="Unsync failed: "+e.message+". No manual inventory records are intentionally removed.";
 }finally{sync.disabled=!userSession;button.textContent=old;await refreshGlobalFeedStatus();}
};
refreshGlobalFeedStatus();
$("add").onclick=async()=>{const url=normalize($("newUrl").value);if(!url){$("importStatus").textContent="Enter a valid HTTP/HTTPS URL.";return;}try{await addItems([{name:$("newName").value.trim()||url,category:$("newCategory").value||"Custom",url}]);$("newName").value=$("newUrl").value="";}catch(e){$("importStatus").textContent=e.message;}};
$("fileImport").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const raw=await f.text();let rows;if(f.name.toLowerCase().endsWith(".txt"))rows=raw.split(/\r?\n/).filter(Boolean).map(url=>({url,name:url,category:$("importCategory").value||"Custom"}));else{const parsed=f.name.toLowerCase().endsWith(".tsv")?raw.split(/\r?\n/).filter(Boolean).map(line=>line.split("\t")):parseCsv(raw),head=(parsed.shift()||[]).map(x=>x.trim().toLowerCase()),u=head.findIndex(x=>/url|domain/.test(x)),n=head.findIndex(x=>x==="name"),c=head.findIndex(x=>x==="category"),p=head.findIndex(x=>/expected.?policy|policy/.test(x)),risk=head.findIndex(x=>/risk.?level|risk/.test(x)),fw=head.findIndex(x=>/framework|policy.?tag/.test(x));rows=parsed.map(r=>({url:r[u>=0?u:0],name:r[n>=0?n:-1]||"",category:r[c>=0?c:-1]||$("importCategory").value||"Custom",expected_policy:r[p>=0?p:-1]||"Monitor",risk_level:r[risk>=0?risk:-1]||"Medium",policy_framework:r[fw>=0?fw:-1]||""}));}const clean=rows.map(x=>({name:x.name||x.url,category:x.category||"Custom",expected_policy:["Allow","Block","Monitor","Conditional"].includes(x.expected_policy)?x.expected_policy:"Monitor",risk_level:["Low","Medium","High","Critical"].includes(x.risk_level)?x.risk_level:"Medium",policy_framework:x.policy_framework||"",url:normalize(x.url)})).filter(x=>x.url);await addItems(clean);e.target.value="";}catch(err){$("importStatus").textContent="Import failed: "+err.message;}};
$("openNext").onclick=()=>{const map=latestByUrl(),x=items.find(i=>(map.get(i.url)?.status||"NOT TESTED")==="NOT TESTED");if(x)openManual(x.id);else $("progress").textContent="No untested URLs remain.";};
$("startAll").onclick=()=>startAudit().then(showLiveOutput).catch(e=>$("progress").textContent="Live test could not start: "+e.message);
$("startSelected").onclick=()=>{const list=items.filter(x=>selected.has(x.id)||selected.has(String(x.id)));if(list.length)startAudit(list).then(showLiveOutput).catch(e=>$("progress").textContent="Live test could not start: "+e.message);else $("progress").textContent="Select at least one URL.";};
function showLiveOutput(){const panel=$("liveTestResultsPanel");if(panel){panel.hidden=false;panel.classList.remove("live-output-open");}}
$("startCategory").onclick=()=>{const cats=selectedInventoryCategories();startAudit(null,cats).then(showLiveOutput).catch(e=>$("progress").textContent="Live test could not start: "+e.message);};
$("cancelQueued").onclick=async()=>{if(stopInProgress)return;stopInProgress=true;const button=$("cancelQueued");button.disabled=true;button.textContent="Stopping…";let errors=[];try{const jobId=activeBrowserJobId||$("jobToCancel").value;if(jobId){try{await api("/api/jobs/stop",{method:"POST",body:JSON.stringify({job_id:jobId})});}catch(e){errors.push("Cloud queue: "+e.message);}}if(window.ZTSAExtension?.isConnected()){try{await window.ZTSAExtension.stopTest();}catch(e){errors.push("Chrome extension: "+e.message);}}activeBrowserJobId=null;await refresh({full:false});$("progress").textContent=errors.length?"Stop completed with warnings: "+errors.join(" | "):"STOPPED · Active browser tab closed · Remaining URLs cancelled. Saved results preserved.";}catch(e){$("progress").textContent="Stop failed: "+e.message;}finally{stopInProgress=false;button.textContent="Stop test";button.disabled=!jobs.some(x=>x.status==="queued"||x.status==="running");}};
$("resetResults").onclick=async()=>{
 if(stopInProgress)return;
 const hasActiveAudit=!!activeBrowserJobId||jobs.some(x=>x.status==="queued"||x.status==="running");
 const confirmText=hasActiveAudit
  ?"Stop the active audit and delete all saved audit results? Your URL inventory will be kept. This cannot be undone."
  :"Delete all saved audit results for this workspace? Your URL inventory and categories will be kept. This cannot be undone.";
 if(!window.confirm(confirmText))return;
 const button=$("resetResults");button.disabled=true;button.textContent="Resetting…";stopInProgress=true;
 let extensionWarning="";
 try{
  // Clear D1 first so a slow/unresponsive extension can never block the reset UI.
  await api("/api/results/reset",{method:"POST",body:"{}"});
  activeBrowserJobId=null;
  results=[];jobs=[];selected.clear();
  render();
  $("progress").textContent="Results cleared from Cloudflare. Cleaning up Chrome agent…";
  // Extension cleanup is best-effort and bounded; it must not hold Reset in a pending state.
  if(window.ZTSAExtension?.isConnected()){
   try{
    const cleanup=await Promise.race([
     window.ZTSAExtension.clearResults(),
     new Promise((_,reject)=>setTimeout(()=>reject(new Error("Chrome agent cleanup timed out")),4000))
    ]);
    if(!cleanup?.ok)extensionWarning=cleanup?.error||"Chrome agent cleanup did not confirm.";
   }catch(e){extensionWarning=e.message||String(e);}
  }
  await refresh({full:false});
  $("progress").textContent=extensionWarning
   ?"RESET COMPLETE · Cloud results deleted and inventory preserved. Chrome cleanup warning: "+extensionWarning
   :"RESET COMPLETE · All saved results deleted, active jobs cancelled and pending Chrome results cleared. URL inventory preserved.";
 }catch(e){
  $("progress").textContent="Reset failed: "+e.message;
 }finally{
  stopInProgress=false;button.textContent="Reset results";button.disabled=false;
 }
};

const duration=$("tabDuration"),inventoryDuration=$("inventoryTabDuration");
const savedDuration=localStorage.getItem("aisecureTabDuration");
const initialDuration=["0","5","10","15","30","60"].includes(savedDuration)?savedDuration:"5";
[duration,inventoryDuration].filter(Boolean).forEach(control=>{control.value=initialDuration;control.addEventListener("change",()=>{const seconds=control.value;[duration,inventoryDuration].filter(Boolean).forEach(other=>other.value=seconds);localStorage.setItem("aisecureTabDuration",seconds);if(window.ZTSAExtension?.isConnected())window.ZTSAExtension.setTabDuration(Number(seconds)).catch(()=>{});const status=$("quickStartStatus");if(status)status.textContent="Tab duration set to "+seconds+" second(s) for all browser testing.";});});
$("inventoryCategoryOptions")?.addEventListener("change",()=>{const count=selectedInventoryCategories().length;$("startCategory").textContent=count?"▶ Live test "+count+" selected categor"+(count===1?"y":"ies"):"▶ Live test all categories";updateInventoryCategoryPicker();});
$("selectAllInventoryCategories")?.addEventListener("click",()=>{$("inventoryCategoryOptions")?.querySelectorAll("input[type=checkbox]").forEach(o=>o.checked=true);$("startCategory").textContent="▶ Live test all categories";updateInventoryCategoryPicker();});
$("clearInventoryCategories")?.addEventListener("click",()=>{$("inventoryCategoryOptions")?.querySelectorAll("input[type=checkbox]").forEach(o=>o.checked=false);$("startCategory").textContent="▶ Live test all categories";updateInventoryCategoryPicker();});
$("selectMatching").onclick=()=>{const lines=$("specificUrls").value.split(/\r?\n/).map(x=>normalize(x)).filter(Boolean);const wanted=new Set(lines);items.filter(x=>wanted.has(normalize(x.url))).forEach(x=>selected.add(x.id));render();$("specificStatus").textContent="Selected "+selected.size+" matching inventory URL(s).";};
async function runQuickAudit(raw){
 const status=$("quickStartStatus");
 const button=$("overviewStart");
 const lines=String(raw||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const list=lines.map(rawUrl=>{const url=normalize(rawUrl);return url?{url,name:new URL(url).hostname,category:"Quick Start"}:null;}).filter(Boolean);
 if(!list.length){
  const message="Enter at least one valid HTTP or HTTPS URL/domain.";
  if(status)status.textContent=message;
  if($("progress"))$("progress").textContent=message;
  return;
 }
 if(button)button.disabled=true;
 const message="Submitting "+list.length+" URL(s) to the connected Chrome agent…";
 if(status)status.textContent=message;
 if($("progress"))$("progress").textContent=message;
 try{
  await startAudit(list);
  const resultsPanel=$("liveTestResultsPanel");
  if(resultsPanel)resultsPanel.scrollIntoView({behavior:"smooth",block:"start"});
  const done="LIVE TEST STARTED · "+list.length+" URL(s) queued. Chrome will open each URL in a background tab; results will appear below on this page.";
  if(status)status.textContent=done;
  if($("progress"))$("progress").textContent=done;
 }catch(e){
  const failed="Quick Start failed: "+(e?.message||String(e));
  if(status)status.textContent=failed;
  if($("progress"))$("progress").textContent=failed;
 }finally{
  if(button)button.disabled=!window.ZTSAExtension?.isConnected();
 }
}
window.startQuickAudit=runQuickAudit;

async function runModuleQuickAudit(inputId,statusId,buttonId,kind){
 const input=$(inputId),status=$(statusId),button=$(buttonId);
 const raw=String(input?.value||"").trim();
 if(!raw){if(status)status.textContent="Enter a website URL first.";input?.focus();return;}
 let url;
 try{url=normalize(raw);if(!url)throw new Error("Invalid URL");const parsed=new URL(url);if(!["http:","https:"].includes(parsed.protocol))throw new Error("Only HTTP/HTTPS URLs are supported.");if(kind==="tls"&&parsed.protocol!=="https:")throw new Error("SSL/TLS inspection requires an HTTPS URL.");}
 catch(error){if(status)status.textContent=error.message||"Enter a valid HTTP/HTTPS URL.";return;}
 if(button)button.disabled=true;
 if(status)status.textContent="Submitting "+url+" to the connected Chrome agent…";
 try{
  await startAudit([{url,name:new URL(url).hostname,category:kind==="tls"?"SSL/TLS Quick Start":"Network Quick Start"}]);
  if(status)status.textContent="LIVE TEST STARTED · "+url+" · Results will populate below as Chrome captures traffic"+(kind==="tls"?" and certificate metadata.":".");
  if(kind==="network")$("networkTrafficPanel")?.scrollIntoView({behavior:"smooth",block:"start"});
  else $("tlsInspectorPanel")?.scrollIntoView({behavior:"smooth",block:"start"});
 }catch(error){if(status)status.textContent="Test could not start: "+(error?.message||String(error));}
 finally{if(button)button.disabled=!window.ZTSAExtension?.isConnected();}
}
$("networkQuickStart")?.addEventListener("click",()=>runModuleQuickAudit("networkQuickUrl","networkQuickStatus","networkQuickStart","network"));
$("networkQuickUrl")?.addEventListener("keydown",event=>{if(event.key==="Enter")runModuleQuickAudit("networkQuickUrl","networkQuickStatus","networkQuickStart","network");});
$("tlsQuickStart")?.addEventListener("click",()=>runModuleQuickAudit("tlsQuickUrl","tlsQuickStatus","tlsQuickStart","tls"));
$("tlsQuickUrl")?.addEventListener("keydown",event=>{if(event.key==="Enter")runModuleQuickAudit("tlsQuickUrl","tlsQuickStatus","tlsQuickStart","tls");});

$("overviewStart").addEventListener("click",()=>runQuickAudit($("overviewUrls").value));
$("overviewUrls").addEventListener("keydown",event=>{if((event.ctrlKey||event.metaKey)&&event.key==="Enter"){event.preventDefault();runQuickAudit($("overviewUrls").value);}});
$("testSpecific").onclick=async()=>{
 const value=$("specificUrls").value;
 await runQuickAudit(value);
};

$("addCategory").onclick=async()=>{
 const name=$("newCategoryName").value.trim();
 if(!name){$("categoryManageStatus").textContent="Enter a category name.";return;}
 if(categories.some(c=>c.toLowerCase()===name.toLowerCase())){$("categoryManageStatus").textContent="This category already exists.";return;}
 const button=$("addCategory");button.disabled=true;
 try{
  const result=await api("/api/categories",{method:"POST",body:JSON.stringify({name})});
  $("newCategoryName").value="";
  await refresh({full:false});
  $("categoryManageStatus").textContent=result.created===false?"Category already exists.":"Category added successfully: "+name;
 }catch(e){$("categoryManageStatus").textContent="Category add failed: "+e.message;}
 finally{button.disabled=!userSession;}
};
$("deleteCategory").onclick=async()=>{
 const name=$("deleteCategorySelect").value;
 const status=$("categoryManageStatus");
 if(!name){status.textContent="Select a category to delete.";return;}
 const count=items.filter(x=>x.category===name).length;
 if(!window.confirm('Delete category "'+name+'"? '+count+' URL(s) will be retained under "Uncategorized". Historical audit results will be preserved.')){
  status.textContent="Category deletion cancelled.";
  return;
 }
 const button=$("deleteCategory"),oldText=button.textContent;
 button.disabled=true;button.textContent="Deleting...";
 status.textContent='Deleting "'+name+'" and moving its URLs to Uncategorized...';
 try{
  const result=await api("/api/categories",{method:"DELETE",body:JSON.stringify({name})});
  selected.clear();
  await refresh({full:false});
  status.textContent='Success: "'+name+'" deleted. '+result.moved+' URL(s) moved to Uncategorized. Audit history preserved.';
 }catch(e){
  status.textContent="Delete failed: "+e.message;
  window.alert("Category delete failed: "+e.message);
 }finally{
  button.disabled=!userSession;
  button.textContent=oldText;
 }
};
$("moveSelectedUrls").onclick=async()=>{
 const ids=[...selected].map(String),target=$("moveSelectedUrlsTo").value;
 if(!ids.length){$("moveSelectedStatus").textContent="Select at least one URL using the inventory table checkboxes.";return;}
 if(!target){$("moveSelectedStatus").textContent="Choose a destination category.";return;}
 const button=$("moveSelectedUrls");button.disabled=true;
 try{
  const result=await api("/api/inventory/move",{method:"POST",body:JSON.stringify({ids,category:target})});
  selected.clear();
  await refresh({full:false});
  $("moveSelectedStatus").textContent=result.moved+" URL(s) moved to "+result.category+". Audit results and history were preserved.";
 }catch(e){$("moveSelectedStatus").textContent="Move failed: "+e.message;}
 finally{button.disabled=!userSession;}
};
$("search").oninput=render;$("reportCategoryFilter").onchange=render;$("statusFilter").onchange=render;
$("selectVisible").onclick=()=>filtered().forEach(x=>selected.add(x.id))||render();
$("clearSelection").onclick=()=>{selected.clear();render();};
$("dashboardCategory").onchange=renderDashboard;
const refreshDashboardButton=$("refreshSecurityDashboard");if(refreshDashboardButton)refreshDashboardButton.addEventListener("click",()=>{render();refreshDashboardButton.textContent="✓ Updated";setTimeout(()=>{refreshDashboardButton.textContent="↻ Refresh view";},1400);});
$("all").onchange=e=>{filtered().forEach(x=>e.target.checked?selected.add(x.id):selected.delete(x.id));$("selectAllTop").checked=e.target.checked;render();};
$("selectAllTop").onchange=e=>{items.forEach(x=>e.target.checked?selected.add(x.id):selected.delete(x.id));$("all").checked=e.target.checked;render();};
function reportRows(){const map=latestByUrl();return items.map(x=>{const r=map.get(x.url)||{},p=posture.find(y=>String(y.id)===String(x.id))||{};return {url:x.url,name:x.name,category:x.category,policy_framework:p.policy_framework||"",expected_state:p.expected_policy||"Monitor",observed_result:r.status||"NOT TESTED",drift_status:p.drift_status||"NOT TESTED",risk_level:p.risk_level||"Medium",exception_id:p.exception_id||"",final_resolved_url:r.final_url||"",http_status:r.http_status||"",error_reason:r.error_reason||"",redirect_chain:r.redirect_chain||"[]",tls_summary:r.tls_summary||"",gateway_classification:r.gateway_classification||"",screenshot_ref:r.screenshot_ref||"",tested_timestamp:r.tested_at||"",diagnostic_notes:r.reviewer_notes||r.detail||"",source_type:r.source_type||""};});}
$("export").onclick=async()=>{
 const headers=["URL","Name","Category","IP Address","Live Result","Risk Score","Reputation","HTTP Status","Allow / Block Details","Final URL / Gateway","Tested At"];
 const exported=await Promise.all([...results].sort((a,b)=>String(b.tested_at||"").localeCompare(String(a.tested_at||""))).map(async r=>{
  let telemetry={};
  try{telemetry=typeof r.telemetry_json==="string"?JSON.parse(r.telemetry_json||"{}"):(r.telemetry_json||{});}catch{}
  let host="";
  try{host=new URL(r.url).hostname;}catch{}
  const ip=r.ip_address||r.resolved_ip||r.remote_ip||r.destination_ip||telemetry.ip_address||telemetry.resolved_ip||telemetry.remote_ip||telemetry.destination_ip||telemetry.ip||await resolvePublicIp(host);
  return [r.url||"",r.name||"",r.category||"",ip,r.status||"UNCONFIRMED",websiteRisk({url:r.url||""},r).score,r.reputation||"NOT QUERIED",r.http_status??"",[r.detail,r.error_reason,r.reviewer_notes].filter(Boolean).join(" · "),r.final_url||"",r.tested_at||""];
 }));
 const rows=[headers,...exported];
 const csv=rows.map(row=>row.map(value=>'"'+String(value??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
 const link=document.createElement("a");
 const objectUrl=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}));
 link.href=objectUrl;link.download="AISecure_Live_Website_Security_Results.csv";link.click();
 setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
};
 $("refreshLiveResults").onclick=()=>{$("resetResults").click();};
$("exportJson").onclick=()=>{const blob=new Blob([JSON.stringify({generated_at:new Date().toISOString(),organization:userSession?.organization_id||"",summary:posture.reduce((a,x)=>{a[x.drift_status]=(a[x.drift_status]||0)+1;return a;},{}),records:reportRows()},null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="AISecure_Compliance_Audit.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
let deploymentAdminKey="",deploymentRows=[];
async function deploymentAdminRequest(path,options={}){
 const response=await fetch(apiBase+path,{cache:"no-store",...options,headers:{"Content-Type":"application/json","X-Admin-Key":deploymentAdminKey,...(options.headers||{})}});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||("Deployment API error "+response.status));
 return data;
}
function renderDeploymentHistory(){
 const body=$("deploymentHistoryRows"),select=$("deploymentVersionSelect");
 const successful=deploymentRows.filter(x=>x.status==="completed"&&x.conclusion==="success");
 select.innerHTML='<option value="">Select a successful deployment version</option>'+successful.map(x=>'<option value="'+esc(x.id)+'">#'+esc(x.run_number)+' · '+esc(x.workflow==="deploy-website.yml"?"Frontend":"Cloud API")+' · '+esc(x.sha.slice(0,12))+'</option>').join("");
 select.disabled=!successful.length;
 $("rollbackDeployment").disabled=!successful.length;
 body.innerHTML=deploymentRows.map(x=>'<tr><td>#'+esc(x.run_number)+' / '+esc(x.id)+'</td><td>'+esc(x.workflow==="deploy-website.yml"?"Frontend":"Cloud API")+'</td><td>'+esc(x.status)+(x.conclusion?" · "+esc(x.conclusion):"")+'</td><td><code>'+esc(x.sha.slice(0,12))+'</code></td><td>'+esc(new Date(x.created_at).toLocaleString())+'</td><td><a href="'+esc(x.url)+'" target="_blank" rel="noopener">GitHub Actions ↗</a></td></tr>').join("")||'<tr><td colspan="6">No deployments found.</td></tr>';
}
async function loadDeploymentHistory(){
 const status=$("deploymentAdminStatus");
 if(!deploymentAdminKey){status.textContent="Enter the administrator key first.";return;}
 status.textContent="Loading GitHub deployment history…";
 try{
  const data=await deploymentAdminRequest("/api/admin/deployments");
  deploymentRows=data.deployments||[];
  renderDeploymentHistory();
  $("refreshDeployments").disabled=false;
  status.textContent="Unlocked · "+deploymentRows.length+" deployment run(s) loaded. Version IDs are GitHub Actions run numbers and commit SHAs.";
 }catch(e){status.textContent="Could not load deployment history: "+e.message;}
}
$("loadDeployments").onclick=()=>{deploymentAdminKey=$("deploymentAdminKey").value.trim();$("deploymentAdminKey").value="";loadDeploymentHistory();};
$("refreshDeployments").onclick=loadDeploymentHistory;
$("rollbackDeployment").onclick=async()=>{
 const runId=Number($("deploymentVersionSelect").value),selected=deploymentRows.find(x=>x.id===runId);
 if(!selected){$("deploymentAdminStatus").textContent="Select a successful deployment version.";return;}
 const component=selected.workflow==="deploy-ztsa-cloud.yml"?"Cloud API Worker":"website frontend";
 const warning=selected.workflow==="deploy-ztsa-cloud.yml"?" API rollback does not reverse D1 migrations; database schema and data remain unchanged.":"";
 if(!window.confirm("Roll back "+component+" to commit "+selected.sha+" (run #"+selected.run_number+")?"+warning))return;
 $("rollbackDeployment").disabled=true;
 $("deploymentAdminStatus").textContent="Requesting rollback…";
 try{
  const result=await deploymentAdminRequest("/api/admin/deployments",{method:"POST",body:JSON.stringify({run_id:runId})});
  $("deploymentAdminStatus").textContent=result.message+" Target: "+result.target_sha+".";
  await loadDeploymentHistory();
 }catch(e){$("deploymentAdminStatus").textContent="Rollback failed: "+e.message;}
 finally{$("rollbackDeployment").disabled=false;}
};
apiBase="https://api.aisecureclouds.com";
$("appWorkspace").hidden=false;
let refreshTimer=null,refreshFailures=0;
function scheduleRefresh(){
 if(refreshTimer)clearTimeout(refreshTimer);
 if(!userSession)return;
 if(extensionReady&&!window.ZTSAExtension?.isCloudPaired())autoConnectExtension();
 const active=!!activeBrowserJobId||jobs.some(x=>x.status==="queued"||x.status==="running");
 // Avoid continuously scanning the 5,000-URL inventory while the dashboard is idle.
 // Active tests still update promptly; exponential backoff protects D1 during outages.
 const delay=refreshFailures?Math.min(300000,15000*Math.pow(2,Math.min(refreshFailures-1,5))):(active?10000:300000);
 refreshTimer=setTimeout(async()=>{
  if(document.visibilityState==="visible"){
   try{
    await refreshLive();
    refreshFailures=0;
    if(activeBrowserJobId){
     const job=jobs.find(x=>String(x.id)===String(activeBrowserJobId));
     if(job){
      const done=Number(job.completed_count||0),total=Number(job.total_count||0);
      if(job.status==="completed"||job.status==="cancelled"){
       $("progress").textContent=(job.status==="completed"?"LIVE TEST COMPLETED":"LIVE TEST CANCELLED")+" · "+done+"/"+total+" results saved.";
       activeBrowserJobId=null;
      }else{
       $("progress").textContent="LIVE TEST RUNNING · "+done+"/"+total+" results saved. Dashboard is refreshing automatically.";
      }
     }else{
      $("progress").textContent="LIVE TEST RUNNING · Waiting for Cloudflare job status and browser results…";
     }
    }
   }catch(e){refreshFailures=Math.min(refreshFailures+1,5);$("progress").textContent="Live result refresh failed: "+e.message+" · retrying with backoff."; }
  }
  scheduleRefresh();
 },delay);
}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&userSession){refresh({full:false}).then(scheduleRefresh).catch(e=>setConnected(false,"Cloud refresh failed: "+e.message));}});
connect().then(()=>{autoConnectRetryAfter=0;autoConnectExtension();refreshGlobalFeedStatus();refreshTaxonomySourceStatus();scheduleRefresh();}).catch(e=>{setConnected(false,"Cloud connection failed: "+e.message);$("progress").textContent="Cloud database connection failed: "+e.message;});
})();