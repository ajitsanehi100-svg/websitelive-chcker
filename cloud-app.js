(() => {
"use strict";
const $=id=>document.getElementById(id);
let apiBase="",userSession=null,items=[],categories=[],results=[],selected=new Set(),activeManual=null,jobs=[],assessments=[];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function api(path,options={}){
 const r=await fetch(apiBase.replace(/\/$/,"")+path,{...options,credentials:"include",headers:{"Content-Type":"application/json",...(options.headers||{})}});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(d.error||("API error "+r.status));
 return d;
}
function setConnected(ok,msg){$("cloudStatus").textContent=msg;$("createPairCode").disabled=!ok;["add","fileImport","openNext","startAll","startSelected","startCategory","export","saveCompliance"].forEach(id=>{const e=$(id);if(e)e.disabled=!ok});}
function fillCategories(){
 for(const id of ["newCategory","categoryFilter"]){const e=$(id),v=e.value;e.innerHTML=id==="categoryFilter"?'<option value="">All categories</option>':"";categories.forEach(c=>e.add(new Option(c,c)));if(v)e.value=v;}
}
function latestByUrl(){const map=new Map();results.forEach(r=>{if(!map.has(r.url))map.set(r.url,r)});return map;}
function filtered(){const q=$("search").value.toLowerCase(),c=$("categoryFilter").value,s=$("statusFilter").value,map=latestByUrl();return items.filter(x=>{const status=map.get(x.url)?.status||"NOT TESTED";return (!q||(x.name+" "+x.url+" "+x.category).toLowerCase().includes(q))&&(!c||x.category===c)&&(!s||status===s)});}
function render(){
 const map=latestByUrl(),counts={"Total":items.length,"Not tested":0,"Allowed":0,"Blocked":0,"Unconfirmed":0};
 items.forEach(x=>{const s=map.get(x.url)?.status||"NOT TESTED";if(s==="NOT TESTED")counts["Not tested"]++;else if(s==="ACCESS ALLOWED")counts.Allowed++;else if(s==="BLOCKED")counts.Blocked++;else counts.Unconfirmed++;});
 $("metrics").innerHTML=Object.entries(counts).map(([k,v])=>'<div class="metric"><strong>'+v+'</strong><span>'+k+'</span></div>').join("");
 $("rows").innerHTML=filtered().map((x,i)=>{const r=map.get(x.url),s=r?.status||"NOT TESTED",cls=s==="ACCESS ALLOWED"?"allowed":s==="BLOCKED"?"blocked":s==="UNCONFIRMED"?"unknown":"pending";return '<tr><td><input type="checkbox" data-id="'+esc(x.id)+'" '+(selected.has(x.id)?"checked":"")+'></td><td>'+x.id+'</td><td><b>'+esc(x.name)+'</b><br><a href="'+esc(x.url)+'" target="_blank" rel="noopener">'+esc(x.url)+'</a><br><small>'+esc(r?.detail||"")+'</small></td><td>'+esc(x.category)+'</td><td><span class="badge '+cls+'">'+esc(s)+'</span><br><small>'+esc(r?.tested_at||"")+'</small></td><td class="actions"><button data-open="'+esc(x.id)+'">Open</button><button data-result="ACCESS ALLOWED" data-id="'+esc(x.id)+'">Allowed</button><button data-result="BLOCKED" data-id="'+esc(x.id)+'">Blocked</button><button data-result="UNCONFIRMED" data-id="'+esc(x.id)+'">Unconfirmed</button></td></tr>'}).join("");
 $("rows").querySelectorAll("[data-id]").forEach(e=>e.onchange=()=>e.checked?selected.add(e.dataset.id):selected.delete(e.dataset.id));
 $("rows").querySelectorAll("[data-open]").forEach(e=>e.onclick=()=>openManual(e.dataset.open));
 $("rows").querySelectorAll("[data-result]").forEach(e=>e.onclick=()=>recordManual(e.dataset.id,e.dataset.result));
}
async function refresh(){
 const [inv,res,cat,j,comp]=await Promise.all([api("/api/inventory"),api("/api/results?limit=2000"),api("/api/categories"),api("/api/jobs"),api("/api/compliance/assessments")]);
 items=inv.items||[];results=res.results||[];categories=cat.categories||[];jobs=j.jobs||[];assessments=comp.assessments||[];
 fillCategories();render();renderCompliance();
 const active=jobs.filter(x=>x.status==="queued"||x.status==="running").length;
 $("progress").textContent=items.length+" cloud inventory URLs · "+results.length+" saved results · "+active+" active audit jobs.";
}
async function connect(){
 apiBase=$("cloudApiBase").value.trim().replace(/\/$/,"");
 const email=$("loginEmail").value.trim(),password=$("loginPassword").value;
 if(!apiBase.startsWith("https://"))throw new Error("Enter the HTTPS Worker API URL.");
 const h=await fetch(apiBase+"/api/health");if(!h.ok)throw new Error("Cloud API health check failed.");
 const response=await fetch(apiBase+"/api/auth/login",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||"Sign-in failed.");
 userSession=data.user;await refresh();$("loginPassword").value="";
 setConnected(true,"Signed in as "+userSession.email+". Cloud inventory and results are loaded.");
 $("authPanel").hidden=true;$("cloudPanel").hidden=false;$("appWorkspace").hidden=false;
 $("signedInAs").textContent="Signed in as "+userSession.email+" · "+userSession.role;
 localStorage.setItem("ztsa_api_base",apiBase);
}
async function addItems(list){
 const r=await api("/api/inventory/import",{method:"POST",body:JSON.stringify({items:list})});
 await refresh();$("importStatus").textContent="Saved "+r.accepted+" website record(s) to cloud inventory.";
}
function normalize(raw){let s=String(raw||"").trim();if(!s)return "";if(!/^https?:\/\//i.test(s))s="https://"+s;try{const u=new URL(s);return ["http:","https:"].includes(u.protocol)&&!u.username&&!u.password?u.href:"";}catch{return "";}}
function parseCsv(text){const out=[];let row=[],field="",quoted=false;for(let i=0;i<text.length;i++){const c=text[i],n=text[i+1];if(quoted){if(c==='"'&&n==='"'){field+='"';i++;}else if(c==='"')quoted=false;else field+=c;}else if(c==='"')quoted=true;else if(c===","){row.push(field);field="";}else if(c==="\n"){row.push(field);out.push(row);row=[];field="";}else if(c!=="\r")field+=c;}if(field||row.length){row.push(field);out.push(row);}return out;}
async function startAudit(list=null,category=""){
 const payload=list?{items:list.map(x=>({name:x.name,category:x.category,url:x.url}))}:{category};
 const r=await api("/api/jobs",{method:"POST",body:JSON.stringify(payload)});
 $("progress").textContent="Cloud audit job "+r.job_id+" queued for "+r.total+" URL(s). Keep a paired Chrome agent online.";
 await refresh();
}
async function recordManual(id,status){
 const x=items.find(i=>String(i.id)===String(id));if(!x)return;
 await api("/api/results/manual",{method:"POST",body:JSON.stringify({item:x,status,detail:"Manually recorded by reviewer in website dashboard."})});
 await refresh();
}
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
$("cloudConnect").onclick=async()=>{try{await connect()}catch(e){setConnected(false,"Connection failed: "+e.message)}};
$("cloudDisconnect").onclick=async()=>{try{await fetch(apiBase+"/api/auth/logout",{method:"POST",credentials:"include"});}catch{}userSession=null;apiBase="";localStorage.removeItem("ztsa_api_base");setConnected(false,"Signed out. Cloud records remain stored in D1.");$("authPanel").hidden=false;$("cloudPanel").hidden=true;$("appWorkspace").hidden=true;};
$("createPairCode").onclick=async()=>{try{const r=await api("/api/agents/pair-code",{method:"POST",body:"{}"});$("pairCodeDisplay").textContent="Pairing code: "+r.code+" (valid 5 minutes)";}catch(e){$("signedInAs").textContent=e.message;}};
$("add").onclick=async()=>{const url=normalize($("newUrl").value);if(!url){$("importStatus").textContent="Enter a valid HTTP/HTTPS URL.";return;}try{await addItems([{name:$("newName").value.trim()||url,category:$("newCategory").value||"Custom",url}]);$("newName").value=$("newUrl").value="";}catch(e){$("importStatus").textContent=e.message;}};
$("fileImport").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{let rows;if(f.name.toLowerCase().endsWith(".txt"))rows=f.text? (await f.text()).split(/\r?\n/).filter(Boolean).map(url=>({url,name:url,category:$("newCategory").value||"Custom"})):[];else{const parsed=parseCsv(await f.text()),head=(parsed.shift()||[]).map(x=>x.trim().toLowerCase()),u=head.findIndex(x=>/url|domain/.test(x)),n=head.findIndex(x=>x==="name"),c=head.findIndex(x=>x==="category");rows=parsed.map(r=>({url:r[u>=0?u:0],name:r[n>=0?n:""]||"",category:r[c>=0?c:""]||$("newCategory").value||"Custom"}));}const clean=rows.map(x=>({name:x.name||x.url,category:categories.includes(x.category)?x.category:($("newCategory").value||"Custom"),url:normalize(x.url)})).filter(x=>x.url);await addItems(clean);e.target.value="";}catch(err){$("importStatus").textContent="Import failed: "+err.message;}};
$("openNext").onclick=()=>{const map=latestByUrl(),x=items.find(i=>(map.get(i.url)?.status||"NOT TESTED")==="NOT TESTED");if(x)openManual(x.id);else $("progress").textContent="No untested URLs remain.";};
$("startAll").onclick=()=>startAudit();
$("startSelected").onclick=()=>{const list=items.filter(x=>selected.has(x.id)||selected.has(String(x.id)));if(list.length)startAudit(list);else $("progress").textContent="Select at least one URL.";};
$("startCategory").onclick=()=>{const cat=$("categoryFilter").value;if(!cat){$("progress").textContent="Choose a category filter first.";return;}startAudit(null,cat);};
const duration=$("tabDuration");
if(duration) duration.addEventListener("change",async()=>{
 try{
  if(!window.ZTSAExtension?.isConnected()) throw new Error("Chrome extension is not connected.");
  await window.ZTSAExtension.setTabDuration(Number(duration.value));
  $("extensionCommandStatus").textContent="Tab close duration set to "+duration.value+" second(s) in Chrome extension.";
 }catch(e){$("extensionCommandStatus").textContent=e.message;}
});
$("testSpecific").onclick=async()=>{
 const lines=$("specificUrls").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const list=lines.map(raw=>{const url=normalize(raw);return url?{url,name:new URL(url).hostname,category:"Custom"}:null;}).filter(Boolean);
 if(!list.length){$("specificStatus").textContent="Enter at least one valid URL or domain.";return;}
 try{await startAudit(list);$("specificStatus").textContent="Queued "+list.length+" URL(s) for the paired Chrome extension.";}
 catch(e){$("specificStatus").textContent="Could not queue URLs: "+e.message;}
};

$("search").oninput=render;$("categoryFilter").onchange=render;$("statusFilter").onchange=render;
$("selectVisible").onclick=()=>filtered().forEach(x=>selected.add(x.id))||render();
$("clearSelection").onclick=()=>{selected.clear();render();};
$("all").onchange=e=>{filtered().forEach(x=>e.target.checked?selected.add(x.id):selected.delete(x.id));render();};
$("export").onclick=()=>{const map=latestByUrl(),rows=[["Name","Category","URL","Result","Details","Timestamp"],...items.map(x=>{const r=map.get(x.url)||{};return[x.name,x.category,x.url,r.status||"NOT TESTED",r.detail||"",r.tested_at||""]})],csv=rows.map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n"),a=document.createElement("a"),u=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}));a.href=u;a.download="ZTSA_Cloud_Audit.csv";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
apiBase=localStorage.getItem("ztsa_api_base")||"";
$("cloudPanel").hidden=true;$("appWorkspace").hidden=true;
if(apiBase.startsWith("https://")){
 $("cloudApiBase").value=apiBase;
 fetch(apiBase+"/api/auth/me",{credentials:"include"}).then(async r=>{if(!r.ok)throw new Error("No active session");const d=await r.json();userSession=d.user;await refresh();$("authPanel").hidden=true;$("cloudPanel").hidden=false;$("appWorkspace").hidden=false;$("signedInAs").textContent="Signed in as "+userSession.email+" · "+userSession.role;setConnected(true,"Session restored.");}).catch(()=>{userSession=null;});
}
$("cloudConnect").onclick=async()=>{try{await connect()}catch(e){setConnected(false,"Sign-in failed: "+e.message)}};
$("loginPassword").addEventListener("keydown",e=>{if(e.key==="Enter")$("cloudConnect").click()});
setInterval(()=>{if(userSession)refresh().catch(e=>{if(/401|Unauthorized/i.test(e.message)){userSession=null;$("authPanel").hidden=false;$("cloudPanel").hidden=true;$("appWorkspace").hidden=true;$("cloudStatus").textContent="Your session expired. Please sign in again.";}});},7000);
})();