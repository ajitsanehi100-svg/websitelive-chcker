(() => {
"use strict";
const $=id=>document.getElementById(id);
const DEFAULT_CATEGORIES=["AI tools","Email","Online file sharing","Ads and tracking","Developer and code hosting","Social and communication","Storage and cloud platforms","Suspicious / threat-intel URLs","URL shorteners and redirectors","VPN, proxy and anonymizer services","Remote access and remote administration","Paste sites and code sharing","Peer-to-peer and torrent","DNS over HTTPS and public DNS","Cybersecurity and threat intelligence","File transfer and upload portals","Business SaaS and collaboration","Streaming, media and entertainment","Online shopping and marketplaces","Financial, crypto and payment platforms","Gaming and game distribution","Identity, authentication and SSO","Web hosting, CDN and dynamic DNS","Custom"];
let apiBase="https://api.aisecureclouds.com",user={role:"owner",email:"Public workspace"},items=[],categories=[],results=[],jobs=[],selected=new Set(),seenResults=new Set(),seedAttempted=false;
let latest=new Map(),lastJobId="";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function api(path,options={}){
 const r=await fetch(apiBase.replace(/\/$/,"")+path,{...options,credentials:"omit",headers:{"Content-Type":"application/json",...(options.headers||{})}});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(d.error||("API error "+r.status));
 return d;
}
function normalize(raw){let s=String(raw||"").trim();if(!s)return "";if(!/^https?:\/\//i.test(s))s="https://"+s;try{const u=new URL(s);return ["http:","https:"].includes(u.protocol)&&!u.username&&!u.password&&u.hostname.includes(".")?u.href:"";}catch{return "";}}
function hostOf(s){try{return new URL(s).hostname.toLowerCase()}catch{return String(s||"").toLowerCase()}}
function fillSelect(id,values,allLabel=""){const e=$(id),old=e.value;e.replaceChildren();if(allLabel)e.add(new Option(allLabel,""));values.forEach(v=>e.add(new Option(v,v)));if([...e.options].some(o=>o.value===old))e.value=old;}
function statusClass(s){return s==="ACCESS ALLOWED"?"allowed":s==="BLOCKED"?"blocked":s==="UNCONFIRMED"?"unknown":"pending";}
function latestResults(){latest=new Map();for(const r of results){if(!latest.has(r.url))latest.set(r.url,r);}return latest;}
function visibleItems(){const q=$("search").value.trim().toLowerCase(),cat=$("categoryFilter").value,status=$("statusFilter").value;return items.filter(x=>{const r=latest.get(x.url),s=r?.status||"NOT TESTED";return(!q||(x.name+" "+x.url+" "+x.category).toLowerCase().includes(q))&&(!cat||x.category===cat)&&(!status||s===status);});}
function renderMetrics(){
 const counts={"Total URLs":items.length,"ACCESS ALLOWED":0,"BLOCKED":0,"UNCONFIRMED":0,"NOT TESTED":0};
 items.forEach(x=>{const s=latest.get(x.url)?.status||"NOT TESTED";counts[s]=(counts[s]||0)+1;});
 $("metrics").innerHTML=Object.entries(counts).map(([k,v])=>'<div class="metric"><strong>'+v+'</strong><span>'+esc(k)+'</span></div>').join("");
 $("inventoryCount").textContent=items.length+" URLs";
}
function renderRows(){
 const visible=visibleItems();
 $("rows").innerHTML=visible.map((x,i)=>{const r=latest.get(x.url),s=r?.status||"NOT TESTED";return '<tr><td><input type="checkbox" data-select="'+esc(x.id)+'" '+(selected.has(String(x.id))?"checked":"")+'></td><td>'+(i+1)+'</td><td><b>'+esc(x.name)+'</b><br><a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.url)+'</a><br><small>'+esc(r?.detail||"")+'</small></td><td>'+esc(x.category)+'</td><td><span class="badge '+statusClass(s)+'">'+esc(s)+'</span></td><td>'+esc(r?.tested_at?new Date(r.tested_at).toLocaleString():"—")+'</td><td><div class="row-actions"><button class="open-btn" data-open="'+esc(x.id)+'">Open</button><button class="allowed-btn" data-result="ACCESS ALLOWED" data-id="'+esc(x.id)+'">Allowed</button><button class="blocked-btn" data-result="BLOCKED" data-id="'+esc(x.id)+'">Blocked</button><button class="unknown-btn" data-result="UNCONFIRMED" data-id="'+esc(x.id)+'">Unconfirmed</button></div></td></tr>';}).join("")||'<tr><td colspan="7" class="empty">No websites match the current filters.</td></tr>';
 $("rows").querySelectorAll("[data-select]").forEach(e=>e.onchange=()=>{e.checked?selected.add(e.dataset.select):selected.delete(e.dataset.select);$("tableStatus").textContent=selected.size+" selected.";});
 $("rows").querySelectorAll("[data-open]").forEach(e=>e.onclick=()=>openForReview(e.dataset.open));
 $("rows").querySelectorAll("[data-result]").forEach(e=>{e.disabled=user?.role==="viewer";e.onclick=()=>recordResult(e.dataset.id,e.dataset.result);});
 $("checkAll").checked=visible.length>0&&visible.every(x=>selected.has(String(x.id)));
 $("tableStatus").textContent=visible.length+" visible · "+selected.size+" selected · "+items.length+" total.";
}
function renderCategoryUrls(){
 const filter=$("categoryUrlFilter"),search=$("categoryUrlSearch");
 if(!filter.options.length){
  const all=[...new Set([...DEFAULT_CATEGORIES,...categories,...items.map(x=>x.category)])].sort((a,b)=>DEFAULT_CATEGORIES.indexOf(a)-DEFAULT_CATEGORIES.indexOf(b));
  fillSelect("categoryUrlFilter",all,"All categories");
 }
 const category=filter.value,q=(search.value||"").trim().toLowerCase();
 const list=items.filter(x=>(!category||x.category===category)&&(!q||(x.name+" "+x.url).toLowerCase().includes(q)));
 $("categoryUrlCount").textContent=list.length+" URLs";
 $("categoryUrlRows").innerHTML=list.map((x,i)=>{const r=latest.get(x.url),s=r?.status||"NOT TESTED";return '<tr><td>'+(i+1)+'</td><td>'+esc(x.name)+'</td><td><a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.url)+'</a></td><td><span class="badge '+statusClass(s)+'">'+esc(s)+'</span></td></tr>';}).join("")||'<tr><td colspan="4" class="empty">No URLs found in this category.</td></tr>';
}
function renderJobs(){
 $("jobsRows").innerHTML=jobs.map(j=>'<tr><td>'+esc(new Date(j.created_at+"Z").toLocaleString())+'</td><td><code>'+esc(j.id)+'</code></td><td>'+esc(j.created_by||"website")+'</td><td><span class="badge pending">'+esc(j.status)+'</span></td><td>'+esc((j.completed_count||0)+" / "+(j.total_count||0))+'</td></tr>').join("")||'<tr><td colspan="5" class="empty">No audit jobs created yet.</td></tr>';
}
function render(){latestResults();renderMetrics();renderRows();renderJobs();renderCategoryUrls();setPermissions();}
function setPermissions(){const readOnly=user?.role==="viewer",canReset=["owner","admin"].includes(user?.role);["addUrl","fileImport","testAll","testSelected","testCategory","testSpecific","stopTest"].forEach(id=>{const e=$(id);if(e)e.disabled=readOnly;});$("reset").disabled=!canReset;}
function fillCategories(){
 const all=[...new Set([...DEFAULT_CATEGORIES,...categories])].sort((a,b)=>DEFAULT_CATEGORIES.indexOf(a)-DEFAULT_CATEGORIES.indexOf(b));
 fillSelect("importCategory",all);fillSelect("newCategory",all);fillSelect("categoryFilter",all,"All categories");
}
function buildDuration(){
 const s=$("tabDuration"),saved=localStorage.getItem("ztsa_tab_duration")??"0";s.replaceChildren();
 for(let n=0;n<=60;n++){const o=new Option(n===0?"0 seconds — close after result capture":n+" second"+(n===1?"":"s"),String(n));s.add(o);}
 s.value=saved;
 s.onchange=()=>{localStorage.setItem("ztsa_tab_duration",s.value);$("durationNote").textContent="Saved "+s.value+" second(s). This preference will be applied when the browser extension is connected.";};
}
function parseCsv(text){const out=[];let row=[],field="",quoted=false;for(let i=0;i<text.length;i++){const c=text[i],n=text[i+1];if(quoted){if(c==='"'&&n==='"'){field+='"';i++;}else if(c==='"')quoted=false;else field+=c;}else if(c==='"')quoted=true;else if(c===","){row.push(field);field="";}else if(c==="\n"){row.push(field);out.push(row);row=[];field="";}else if(c!=="\r")field+=c;}if(field||row.length){row.push(field);out.push(row);}return out;}
async function seedIfEmpty(){
 if(seedAttempted||items.length)return;seedAttempted=true;
 $("runStatus").textContent="D1 inventory is empty. Loading the 266 default websites from the uploaded extension inventory…";
 const r=await fetch("inventory-seed.json",{cache:"no-store"});if(!r.ok)throw new Error("Default inventory seed file could not be loaded.");
 const data=await r.json();const list=data.items||[];
 for(let i=0;i<list.length;i+=500)await api("/api/inventory/import",{method:"POST",body:JSON.stringify({items:list.slice(i,i+500)})});
 $("importStatus").textContent="Initial inventory imported: "+list.length+" website records.";
}
async function refresh(){
 const [inv,res,cat,j]=await Promise.all([api("/api/inventory"),api("/api/results?limit=2000"),api("/api/categories"),api("/api/jobs")]);
 items=inv.items||[];results=res.results||[];categories=cat.categories||[];
 if(!items.length)await seedIfEmpty();
 if(!items.length&&seedAttempted){const inv2=await api("/api/inventory");items=inv2.items||[];}
 jobs=j.jobs||[];
 const currentIds=new Set(results.map(r=>r.id));
 if(seenResults.size){for(const r of results){if(!seenResults.has(r.id))notifyResult(r);}}
 seenResults=currentIds;
 fillCategories();render();
 $("runStatus").textContent=items.length+" URLs in Cloudflare D1 · "+results.length+" saved results · "+jobs.filter(x=>["queued","running"].includes(x.status)).length+" queued/running jobs.";
 $("dbStatus").innerHTML="<i></i> D1 connected";
}
function notifyResult(r){
 if("Notification"in window&&Notification.permission==="granted")new Notification(r.status,{body:(r.name||r.url)+" — "+r.detail,icon:"icon.svg"});
}
async function importItems(list){
 if(!list.length)throw new Error("No valid URLs were found.");
 let accepted=0;
 for(let i=0;i<list.length;i+=500){const r=await api("/api/inventory/import",{method:"POST",body:JSON.stringify({items:list.slice(i,i+500)})});accepted+=r.accepted||0;}
 await refresh();$("importStatus").textContent="Saved/imported "+accepted+" website records to Cloudflare D1.";
}
function readFileRows(file,text){
 if(file.name.toLowerCase().endsWith(".txt"))return text.split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith("#")).map(url=>({url,name:url,category:$("importCategory").value||"Custom"}));
 const rows=parseCsv(file.name.toLowerCase().endsWith(".tsv")?text.replace(/\t/g,","):text),head=(rows.shift()||[]).map(x=>x.trim().toLowerCase());
 const find=tests=>head.findIndex(h=>tests.some(re=>re.test(h))),u=find([/^url$/,/website.?url/,/^domain$/,/hostname/,/destination.?url/]),n=find([/^name$/,/website/,/service/]),c=find([/^category$/,/type$/,/group/]);
 return rows.map(r=>({url:r[u>=0?u:0]||"",name:n>=0?r[n]||"": "",category:c>=0&&r[c]?r[c]:$("importCategory").value||"Custom"}));
}
async function addUrl(){
 const url=normalize($("newUrl").value);if(!url)throw new Error("Enter a valid HTTP/HTTPS URL or domain.");
 await importItems([{name:$("newName").value.trim()||hostOf(url),category:$("newCategory").value||"Custom",url}]);
 $("newName").value="";$("newUrl").value="";
}
async function queueAudit(list=null,category=""){
 const payload=list?{items:list.map(x=>({name:x.name,category:x.category,url:x.url}))}:{category};
 const r=await api("/api/jobs",{method:"POST",body:JSON.stringify(payload)});
 lastJobId=r.job_id;$("runStatus").textContent="Audit job "+r.job_id+" queued for "+r.total+" URL(s). It will wait for the browser-agent integration.";
 await refresh();
}
function selectedItems(){return items.filter(x=>selected.has(String(x.id)));}
async function recordResult(id,status){
 const x=items.find(i=>String(i.id)===String(id));if(!x)return;
 const detail=status==="ACCESS ALLOWED"?"Manually reviewed by an authorized user; page content appeared accessible.":status==="BLOCKED"?"Manually reviewed and the organization's access-block page was observed.":"Manual review could not confirm access.";
 await api("/api/results/manual",{method:"POST",body:JSON.stringify({item:x,status,detail})});
 await refresh();
}
function openForReview(id){const x=items.find(i=>String(i.id)===String(id));if(!x)return;window.open(x.url,"_blank","noopener,noreferrer");$("runStatus").textContent="Opened "+x.url+" in a new tab. Review the page, then record the result in the inventory table.";}
async function stopQueued(){
 const active=jobs.find(j=>j.status==="queued"||j.status==="running");if(!active){$("runStatus").textContent="No active queued job to cancel.";return;}
 await api("/api/jobs/stop",{method:"POST",body:JSON.stringify({job_id:active.id})});await refresh();$("runStatus").textContent="Cancellation requested for job "+active.id+".";
}
async function resetResults(){
 if(!confirm("Delete all saved audit results for this organization? Website inventory will remain unchanged."))return;
 const r=await api("/api/results/reset",{method:"POST",body:"{}"});await refresh();$("runStatus").textContent="Reset "+r.deleted+" saved audit results. Inventory was not changed.";
}
function exportCsv(){
 const rows=[["Name","Category","URL","Result","Details","Timestamp"],...items.map(x=>{const r=latest.get(x.url)||{};return[x.name,x.category,x.url,r.status||"NOT TESTED",r.detail||"Not tested yet",r.tested_at||""];})];
 const csv=rows.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
 const a=document.createElement("a"),u=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}));a.href=u;a.download="ZTSA_Live_Access_Audit.csv";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);
}
function bind(){
 $("addUrl").onclick=async()=>{try{await addUrl();}catch(e){$("importStatus").textContent=e.message;}};
 $("fileImport").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const parsed=readFileRows(f,await f.text()),clean=parsed.map(x=>({name:x.name||hostOf(normalize(x.url)),category:categories.includes(x.category)?x.category:(x.category||$("importCategory").value||"Custom"),url:normalize(x.url)})).filter(x=>x.url);await importItems(clean);e.target.value="";}catch(err){$("importStatus").textContent=err.message;}};
 $("testAll").onclick=async()=>{try{await queueAudit();}catch(e){$("runStatus").textContent=e.message;}};
 $("testSelected").onclick=async()=>{const list=selectedItems();if(!list.length){$("runStatus").textContent="Select at least one website first.";return;}try{await queueAudit(list);}catch(e){$("runStatus").textContent=e.message;}};
 $("testCategory").onclick=async()=>{const c=$("categoryFilter").value;if(!c){$("runStatus").textContent="Choose a category filter first.";return;}try{await queueAudit(items.filter(x=>x.category===c));}catch(e){$("runStatus").textContent=e.message;}};
 $("testSpecific").onclick=async()=>{const list=$("specificUrls").value.split(/\r?\n/).map((raw,i)=>{const url=normalize(raw);return url?{name:hostOf(url),category:"Custom",url}:null;}).filter(Boolean);if(!list.length){$("specificStatus").textContent="Enter at least one valid URL/domain.";return;}try{await queueAudit(list);$("specificStatus").textContent="Queued "+list.length+" URL(s) for browser-agent execution.";}catch(e){$("specificStatus").textContent=e.message;}};
 $("selectByUrl").onclick=()=>{const hosts=new Set($("specificUrls").value.split(/\r?\n/).map(x=>normalize(x)).filter(Boolean).map(hostOf));const found=items.filter(x=>hosts.has(hostOf(x.url)));found.forEach(x=>selected.add(String(x.id)));renderRows();$("specificStatus").textContent="Selected "+found.length+" matching inventory URLs.";};
 $("selectVisible").onclick=()=>visibleItems().forEach(x=>selected.add(String(x.id)))||renderRows();
 $("clearSelection").onclick=()=>{selected.clear();renderRows();};
 $("checkAll").onchange=e=>{visibleItems().forEach(x=>e.target.checked?selected.add(String(x.id)):selected.delete(String(x.id)));renderRows();};
 ["search","categoryFilter","statusFilter"].forEach(id=>$(id).addEventListener(id==="search"?"input":"change",renderRows));
 $("stopTest").onclick=async()=>{try{await stopQueued();}catch(e){$("runStatus").textContent=e.message;}};
 $("reset").onclick=async()=>{try{await resetResults();}catch(e){$("runStatus").textContent=e.message;}};
 $("export").onclick=exportCsv;
 $("refresh").onclick=async()=>{try{await refresh();}catch(e){$("runStatus").textContent=e.message;}};
 $("categoryUrlFilter").addEventListener("change",renderCategoryUrls);
 $("categoryUrlSearch").addEventListener("input",renderCategoryUrls);
 $("notifyEnable").onclick=async()=>{if(!("Notification"in window)){$("runStatus").textContent="This browser does not support desktop notifications.";return;}const p=await Notification.requestPermission();$("runStatus").textContent="Desktop notification permission: "+p;};
}
bind();
async function init(){
 // Load the uploaded extension's website inventory locally first. This keeps category-to-URL
 // visibility available even if the Cloudflare API/DNS is currently unreachable.
 fillCategories();
 buildDuration();
 try{
  const seedResponse=await fetch("inventory-seed.json",{cache:"no-store"});
  if(!seedResponse.ok)throw new Error("Could not load local inventory seed (HTTP "+seedResponse.status+").");
  const seedData=await seedResponse.json();
  if(Array.isArray(seedData.items)&&seedData.items.length){
   items=seedData.items;
   categories=[...new Set(items.map(x=>x.category))];
   fillCategories();render();
   $("runStatus").textContent="Loaded "+items.length+" websites from the original extension inventory. Connecting to Cloudflare D1…";
  }
 }catch(seedError){
  $("runStatus").textContent="Local inventory could not load: "+seedError.message;
 }
 try{
  $("runStatus").textContent+=" Cloud API connection in progress…";
  const health=await fetch(apiBase+"/api/health");
  if(!health.ok)throw new Error("Cloud API health check failed (HTTP "+health.status+").");
  buildDuration();
  await refresh();
 }catch(e){
  $("dbStatus").textContent="Cloud database unavailable";
  $("runStatus").textContent=(items.length?"Local inventory loaded: "+items.length+" websites · ":"")+"Cloud API unavailable: "+e.message+". URLs and category mapping are shown from the original extension seed; cloud saving and shared audit history require API connectivity.";
  render();
 }
}
init();
setInterval(()=>refresh().catch(e=>{$("runStatus").textContent="Cloud refresh failed: "+e.message;}),12000);
})();