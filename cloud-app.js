(() => {
"use strict";
const $=id=>document.getElementById(id);
let apiBase="",userSession=null,items=[],categories=[],results=[],selected=new Set(),activeManual=null,jobs=[],assessments=[],posture=[],exceptions=[],auditEvents=[],users=[],runChanges=[];
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function api(path,options={}){
 const r=await fetch(apiBase.replace(/\/$/,"")+path,{...options,credentials:"include",headers:{"Content-Type":"application/json",...(options.headers||{})}});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(d.error||("API error "+r.status));
 return d;
}
function setConnected(ok,msg){$("cloudStatus").textContent=msg;$("createPairCode").disabled=!ok;["add","fileImport","openNext","startAll","startSelected","startCategory","runCategoryQuickTest","export","saveCompliance","savePolicies","createException","cancelQueued","loadStarterInventory","exportJson","createUser"].forEach(id=>{const e=$(id);if(e)e.disabled=!ok});}
function fillCategories(){
 for(const id of ["newCategory","categoryFilter"]){const e=$(id),v=e.value;e.innerHTML=id==="categoryFilter"?'<option value="">All categories</option>':"";categories.forEach(c=>e.add(new Option(c,c)));if(v)e.value=v;}
 const quick=$("quickTestCategories");
 if(quick){
  const previouslySelected=new Set([...quick.selectedOptions].map(o=>o.value));
  quick.replaceChildren();
  categories.forEach(c=>{const option=new Option(c,c);option.selected=previouslySelected.has(c);quick.add(option);});
  $("quickCategoryStatus").textContent=categories.length
   ? categories.length+" inventory categories available · "+items.length+" URLs loaded."
   : "No categories found in Inventory.";
 }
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
 const [inv,res,cat,j,comp,post,ex,ev,ch]=await Promise.all([api("/api/inventory"),api("/api/results?limit=2000"),api("/api/categories"),api("/api/jobs"),api("/api/compliance/assessments"),api("/api/compliance/posture"),api("/api/exceptions"),api("/api/audit-events"),api("/api/compliance/changes")]);
 items=inv.items||[];results=res.results||[];categories=cat.categories||[];jobs=j.jobs||[];assessments=comp.assessments||[];posture=post.items||[];exceptions=ex.exceptions||[];auditEvents=ev.events||[];runChanges=ch.changes||[];
 users=[];if(["owner","admin"].includes(String(userSession?.role||"").toLowerCase())){try{users=(await api("/api/users")).users||[];}catch{}}
 renderUsers();renderChanges();
 fillCategories();render();renderCompliance();renderPosture(post.summary||{});renderExceptions();renderAuditEvents();
 const cancellable=jobs.filter(x=>x.status==="queued"||x.status==="running");$("jobToCancel").innerHTML=cancellable.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.id.slice(0,8))+' · '+esc(x.status)+' · '+x.completed_count+'/'+x.total_count+'</option>').join("");$("cancelQueued").disabled=!cancellable.length||!userSession;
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
 const payload=list?{category,items:list.map(x=>({inventory_id:x.inventory_id??x.id,name:x.name,category:x.category,url:x.url}))}:{category};
 const r=await api("/api/jobs",{method:"POST",body:JSON.stringify(payload)});
 $("progress").textContent="Cloud audit job "+r.job_id+" queued for "+r.total+" URL(s). Keep a paired Chrome agent online.";
 await refresh();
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
$("bootstrapWorkspace").onclick=async()=>{
 try{apiBase=$("cloudApiBase").value.trim().replace(/\/$/,"");if(!apiBase.startsWith("https://"))throw new Error("Enter the HTTPS API URL first.");const payload={organization_name:$("bootstrapOrg").value.trim(),owner_email:$("bootstrapEmail").value.trim(),owner_password:$("bootstrapPassword").value};const response=await fetch(apiBase+"/api/bootstrap",{method:"POST",headers:{"Content-Type":"application/json","X-Bootstrap-Secret":$("bootstrapSecret").value},body:JSON.stringify(payload)});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Workspace bootstrap failed.");$("bootstrapStatus").textContent="Workspace created. Sign in with the Admin email and password above."; $("loginEmail").value=payload.owner_email;$("loginPassword").value=payload.owner_password;$("bootstrapSecret").value="";$("bootstrapPassword").value="";localStorage.setItem("ztsa_api_base",apiBase);}catch(e){$("bootstrapStatus").textContent=e.message;}
};
$("loadStarterInventory").onclick=async()=>{
 try{const response=await fetch("seed/compliance-inventory.json");if(!response.ok)throw new Error("Starter inventory file not available in this deployment.");const seed=await response.json();const r=await api("/api/inventory/import",{method:"POST",body:JSON.stringify({items:seed})});$("importStatus").textContent="Loaded "+r.accepted+" starter URLs. Review and approve each expected policy before enforcement.";await refresh();}catch(e){$("importStatus").textContent="Starter inventory import failed: "+e.message;}
};
$("cloudConnect").onclick=async()=>{try{await connect()}catch(e){setConnected(false,"Connection failed: "+e.message)}};
$("cloudDisconnect").onclick=async()=>{try{await fetch(apiBase+"/api/auth/logout",{method:"POST",credentials:"include"});}catch{}userSession=null;apiBase="";localStorage.removeItem("ztsa_api_base");setConnected(false,"Signed out. Cloud records remain stored in D1.");$("authPanel").hidden=false;$("cloudPanel").hidden=true;$("appWorkspace").hidden=true;};
$("createPairCode").onclick=async()=>{try{const r=await api("/api/agents/pair-code",{method:"POST",body:"{}"});$("pairCodeDisplay").textContent="Pairing code: "+r.code+" (valid 5 minutes)";}catch(e){$("signedInAs").textContent=e.message;}};
$("add").onclick=async()=>{const url=normalize($("newUrl").value);if(!url){$("importStatus").textContent="Enter a valid HTTP/HTTPS URL.";return;}try{await addItems([{name:$("newName").value.trim()||url,category:$("newCategory").value||"Custom",url}]);$("newName").value=$("newUrl").value="";}catch(e){$("importStatus").textContent=e.message;}};
$("fileImport").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const raw=await f.text();let rows;if(f.name.toLowerCase().endsWith(".txt"))rows=raw.split(/\r?\n/).filter(Boolean).map(url=>({url,name:url,category:$("newCategory").value||"Custom"}));else{const parsed=f.name.toLowerCase().endsWith(".tsv")?raw.split(/\r?\n/).filter(Boolean).map(line=>line.split("\t")):parseCsv(raw),head=(parsed.shift()||[]).map(x=>x.trim().toLowerCase()),u=head.findIndex(x=>/url|domain/.test(x)),n=head.findIndex(x=>x==="name"),c=head.findIndex(x=>x==="category"),p=head.findIndex(x=>/expected.?policy|policy/.test(x)),risk=head.findIndex(x=>/risk.?level|risk/.test(x)),fw=head.findIndex(x=>/framework|policy.?tag/.test(x));rows=parsed.map(r=>({url:r[u>=0?u:0],name:r[n>=0?n:-1]||"",category:r[c>=0?c:-1]||$("newCategory").value||"Custom",expected_policy:r[p>=0?p:-1]||"Monitor",risk_level:r[risk>=0?risk:-1]||"Medium",policy_framework:r[fw>=0?fw:-1]||""}));}const clean=rows.map(x=>({name:x.name||x.url,category:x.category||"Custom",expected_policy:["Allow","Block","Monitor","Conditional"].includes(x.expected_policy)?x.expected_policy:"Monitor",risk_level:["Low","Medium","High","Critical"].includes(x.risk_level)?x.risk_level:"Medium",policy_framework:x.policy_framework||"",url:normalize(x.url)})).filter(x=>x.url);await addItems(clean);e.target.value="";}catch(err){$("importStatus").textContent="Import failed: "+err.message;}};
$("openNext").onclick=()=>{const map=latestByUrl(),x=items.find(i=>(map.get(i.url)?.status||"NOT TESTED")==="NOT TESTED");if(x)openManual(x.id);else $("progress").textContent="No untested URLs remain.";};
$("startAll").onclick=()=>startAudit();
$("startSelected").onclick=()=>{const list=items.filter(x=>selected.has(x.id)||selected.has(String(x.id)));if(list.length)startAudit(list);else $("progress").textContent="Select at least one URL.";};
$("startCategory").onclick=()=>{const cat=$("categoryFilter").value;if(!cat){$("progress").textContent="Choose a category filter first.";return;}startAudit(null,cat);};
$("runCategoryQuickTest").onclick=async()=>{
 const chosen=[...$("quickTestCategories").selectedOptions].map(o=>o.value);
 if(!chosen.length){$("quickCategoryStatus").textContent="Select at least one category.";return;}
 const chosenSet=new Set(chosen);
 const list=items.filter(x=>chosenSet.has(String(x.category||"")));
 if(!list.length){$("quickCategoryStatus").textContent="No inventory URLs found for the selected categories.";return;}
 const button=$("runCategoryQuickTest");
 button.disabled=true;
 $("quickCategoryStatus").textContent="Queueing "+list.length+" inventory URL(s) across "+chosen.length+" category/categories…";
 try{
  await startAudit(list,chosen.join(", "));
  $("quickCategoryStatus").textContent="Live test queued: "+list.length+" URL(s) from "+chosen.join(", ")+". Results will update from the paired Chrome agent.";
 }catch(e){
  $("quickCategoryStatus").textContent="Could not queue category test: "+e.message;
 }finally{
  button.disabled=!userSession;
 }
};
$("cancelQueued").onclick=async()=>{const jobId=$("jobToCancel").value;if(!jobId)return;try{await api("/api/jobs/stop",{method:"POST",body:JSON.stringify({job_id:jobId})});$("progress").textContent="Queued audit cancelled.";await refresh();}catch(e){$("progress").textContent="Could not cancel audit: "+e.message;}};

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
function reportRows(){const map=latestByUrl();return items.map(x=>{const r=map.get(x.url)||{},p=posture.find(y=>String(y.id)===String(x.id))||{};return {url:x.url,name:x.name,category:x.category,policy_framework:p.policy_framework||"",expected_state:p.expected_policy||"Monitor",observed_result:r.status||"NOT TESTED",drift_status:p.drift_status||"NOT TESTED",risk_level:p.risk_level||"Medium",exception_id:p.exception_id||"",final_resolved_url:r.final_url||"",http_status:r.http_status||"",error_reason:r.error_reason||"",redirect_chain:r.redirect_chain||"[]",tls_summary:r.tls_summary||"",gateway_classification:r.gateway_classification||"",screenshot_ref:r.screenshot_ref||"",tested_timestamp:r.tested_at||"",diagnostic_notes:r.reviewer_notes||r.detail||"",source_type:r.source_type||""};});}
$("export").onclick=()=>{const rows=[["URL","Name","Category","Policy Framework","Expected State","Observed Result","Drift Status","Risk Level","Exception ID","Final Resolved URL","HTTP Status","Error Reason","Redirect Chain","TLS Summary","Gateway Classification","Screenshot Reference","Tested Timestamp","Diagnostic Notes","Source Type"],...reportRows().map(o=>[o.url,o.name,o.category,o.policy_framework,o.expected_state,o.observed_result,o.drift_status,o.risk_level,o.exception_id,o.final_resolved_url,o.http_status,o.error_reason,o.redirect_chain,o.tls_summary,o.gateway_classification,o.screenshot_ref,o.tested_timestamp,o.diagnostic_notes,o.source_type])],csv=rows.map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n"),a=document.createElement("a"),u=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}));a.href=u;a.download="ZTSA_Compliance_Audit.csv";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
$("exportJson").onclick=()=>{const blob=new Blob([JSON.stringify({generated_at:new Date().toISOString(),organization:userSession?.organization_id||"",summary:posture.reduce((a,x)=>{a[x.drift_status]=(a[x.drift_status]||0)+1;return a;},{}),records:reportRows()},null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="ZTSA_Compliance_Audit.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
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