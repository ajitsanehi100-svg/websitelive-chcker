(()=>{"use strict";
const API="https://api.aisecureclouds.com",$=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let session=null,data={scopes:[],assets:[],scans:[],findings:[]};
async function call(path,options={}){const r=await fetch(API+path,{...options,credentials:"include",cache:"no-store",headers:{"Content-Type":"application/json",...(options.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||("API error "+r.status));return d;}
function msg(id,value,error=false){const e=$(id);if(e){e.textContent=value;e.style.color=error?"#b42318":"";}}
function canManage(user){return !!user&&["owner","admin","security_reviewer"].includes(String(user.role||"").toLowerCase());}
function setAccess(user){session=user||null;const allowed=canManage(user);$("attackLoginEmail").hidden=!!user;$("attackLoginPassword").hidden=!!user;$("attackLogin").hidden=!!user;$("attackLogout").hidden=!user;$("attackAuthStatus").textContent=user?(allowed?"Signed in as "+user.email+" · "+user.role+". EASM access enabled.":"Signed in as "+user.email+", but your role cannot manage External Attack Surface."):"Sign in with your organisation account to access authorised targets and findings.";["attackTargets","attackAuthorised","attackAddTargets","attackRunScan","attackRefresh","attackRunIntel","attackRefreshRisk","attackPdfReport","attackExportFindings","attackRunSimulation"].forEach(id=>{const e=$(id);if(e)e.disabled=!allowed;});}
function render(){const scopes=data.scopes,assets=data.assets,scans=data.scans,findings=data.findings;const confirmed=findings.filter(x=>x.confidence==="confirmed").length;$("attackAssetCount").textContent=assets.length||scopes.length;$("attackScanCount").textContent=scans.length;$("attackFindingCount").textContent=confirmed;$("attackReviewCount").textContent=findings.length-confirmed;
$("attackAssetRows").innerHTML=scopes.length?scopes.map(s=>{const a=assets.find(x=>x.scope_id===s.id);return '<tr><td><strong>'+esc(s.target)+'</strong>'+(a?'<br><small>'+esc(a.discovery_source||"")+'</small>':'')+'</td><td>'+esc(s.target_type.toUpperCase())+'</td><td><span class="badge">'+esc(s.status)+'</span></td><td>'+esc(a?.last_observed_at||s.created_at||"—")+'</td></tr>';}).join(""):'<tr><td colspan="4">No authorised targets registered yet.</td></tr>';
$("attackScanRows").innerHTML=scans.length?scans.map(x=>'<tr><td>'+esc(x.id.slice(0,8))+'</td><td>'+esc(x.mode)+' / '+esc(x.target_mode)+'</td><td>'+esc(x.completed_targets)+' / '+esc(x.total_targets)+'</td><td>'+esc(x.status)+' · '+esc(x.finding_count||0)+' findings</td><td>'+esc(x.created_at)+'</td></tr>').join(""):'<tr><td colspan="5">No assessments recorded yet.</td></tr>';
$("attackFindingRows").innerHTML=findings.length?findings.map(x=>{let evidence={};try{evidence=JSON.parse(x.evidence_json||"{}");}catch{}return '<tr><td>'+esc(x.asset||"—")+'</td><td><strong>'+esc(x.title)+'</strong><br><small>'+esc(x.status||"open")+'</small></td><td>'+esc(x.severity)+'</td><td>'+esc(x.confidence)+'</td><td><details><summary>View evidence</summary><pre>'+esc(JSON.stringify(evidence,null,2))+'</pre></details></td><td>'+esc(x.remediation)+'</td></tr>';}).join(""):'<tr><td colspan="6">No findings available.</td></tr>';
const technical=assets.filter(x=>{try{const m=JSON.parse(x.metadata_json||"{}");return !!(m.dns||m.http); }catch{return false;}});
$("attackTechnicalRows").innerHTML=technical.length?technical.map(x=>{let m={};try{m=JSON.parse(x.metadata_json||"{}");}catch{}const d=m.dns||{},h=m.http||{},records=[...(d.A||[]),...(d.AAAA||[])];const dnsText=records.length?records.slice(0,3).join(", "):(d.NS||[]).length?"NS: "+d.NS.slice(0,2).join(", "):(d.MX||[]).length?"MX records found":"No public A/AAAA answer";const headers=h.headers||{};const headerNames=["strict_transport_security","content_security_policy","x_content_type_options","x_frame_options"],present=headerNames.filter(k=>headers[k]).length;const status=h.status?"HTTP "+h.status:(h.error||"Not checked");const ct=(m.certificate_transparency_subdomains||[]).length;return '<tr><td><strong>'+esc(x.asset)+'</strong><br><small>'+esc(x.asset_type||"asset")+'</small></td><td>'+esc(dnsText)+'<br><small>MX '+((d.MX||[]).length)+' · NS '+((d.NS||[]).length)+' · TXT '+((d.TXT||[]).length)+' · CAA '+((d.CAA||[]).length)+' · DMARC '+((d.DMARC||[]).length)+'</small></td><td>'+esc(status)+'</td><td>'+present+' / 4 observed<br><small>HSTS · CSP · nosniff · frame protection</small></td><td>'+ct+' CT names</td><td>'+esc(m.tested_at||x.last_observed_at||"—")+'</td></tr>';}).join(""):'<tr><td colspan="6">No live technical evidence yet. Register an approved target and run Live Recon &amp; Exposure Checks.</td></tr>';
}
async function refresh(){const d=await call("/api/attack-surface");data={scopes:d.scopes||[],assets:d.assets||[],scans:d.scans||[],findings:d.findings||[]};render();msg("attackScanStatus","Workspace data refreshed.");}
function classify(v){const s=v.trim();if(/^https?:\/\//i.test(s))return"api";if(/^\d{1,3}(?:\.\d{1,3}){3}$/.test(s))return"ip";return"domain";}
$("attackLogin")?.addEventListener("click",async()=>{const b=$("attackLogin"),email=$("attackLoginEmail").value.trim(),password=$("attackLoginPassword").value;if(!email||!password){msg("attackAuthStatus","Enter your organisation email and password.",true);return;}b.disabled=true;msg("attackAuthStatus","Signing in securely…");try{const r=await fetch(API+"/api/auth/login",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"Sign-in failed.");$("attackLoginPassword").value="";setAccess(d.user);if(!canManage(d.user))throw new Error("Your role does not have EASM permissions.");await refresh();}catch(e){msg("attackAuthStatus",e.message,true);}finally{b.disabled=false;}});
$("attackLogout")?.addEventListener("click",async()=>{try{await fetch(API+"/api/auth/logout",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"}});}catch{}setAccess(null);data={scopes:[],assets:[],scans:[],findings:[]};render();});
$("attackAddTargets")?.addEventListener("click",async()=>{const raw=$("attackTargets").value.split(/[\n,;]+/).map(x=>x.trim()).filter(Boolean);if(!raw.length)return msg("attackScopeStatus","Enter at least one target.",true);if(!$("attackAuthorised").checked)return msg("attackScopeStatus","Confirm written authorisation before registering targets.",true);if(raw.length>50)return msg("attackScopeStatus","Maximum 50 targets per submission.",true);const b=$("attackAddTargets");b.disabled=true;try{const d=await call("/api/attack-scopes",{method:"POST",body:JSON.stringify({targets:raw.map(target=>({target,type:classify(target)})),authorised:true})});msg("attackScopeStatus",d.message||("Registered "+d.created+" target(s)."));$("attackTargets").value="";await refresh();}catch(e){msg("attackScopeStatus",e.message,true);}finally{b.disabled=false;}});
$("attackRefresh")?.addEventListener("click",()=>refresh().catch(e=>msg("attackScopeStatus",e.message,true)));
$("attackRefreshEvidence")?.addEventListener("click",()=>refresh().catch(e=>msg("attackScanStatus",e.message,true)));
$("attackExportFindings")?.addEventListener("click",()=>{const rows=[["Asset","Finding","Severity","Confidence","Status","Evidence","Remediation"],...data.findings.map(x=>[x.asset,x.title,x.severity,x.confidence,x.status,x.evidence_json,x.remediation])];const csv=rows.map(row=>row.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");const url=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="AISecure_External_Attack_Surface_Findings.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
$("attackRunScan")?.addEventListener("click",async()=>{if(!window.confirm("Run passive DNS, certificate-transparency and single-hop HTTP security-header checks against approved targets? No exploit, brute-force, port scan or load test will run."))return;const b=$("attackRunScan");b.disabled=true;msg("attackScanStatus","Live recon and exposure checks running…");try{const d=await call("/api/attack-scans",{method:"POST",body:JSON.stringify({mode:"both",target_mode:"both",authorised:true})});msg("attackScanStatus",d.message||"Live recon and exposure checks completed. Review technical evidence and findings below.");await refresh();}catch(e){msg("attackScanStatus",e.message,true);}finally{b.disabled=false;}});
(async()=>{try{const me=await call("/api/auth/me");setAccess(me.user);if(canManage(me.user))await refresh();}catch{setAccess(null);msg("attackScanStatus","Sign in with an organisation account to load EASM data.");}})();

let lastIntelSources={openphish:"not_checked",hibp:"not_configured",shodan:"not_configured"};
function riskModel(){
 const fs=(data.findings||[]).filter(x=>!["resolved","false_positive"].includes(String(x.status||"open").toLowerCase()));
 const weights={critical:25,high:15,medium:7,low:2,info:0};
 const raw=fs.reduce((n,x)=>n+(weights[String(x.severity||"info").toLowerCase()]||0),0);
 const score=Math.max(0,Math.min(100,raw));
 const band=score>=75?"Critical":score>=50?"High":score>=25?"Moderate":"Low";
 const brand=fs.filter(x=>/brand-impersonation|lookalike domain|OpenPhish/i.test(x.title)).length;
 const breach=fs.filter(x=>/breach-exposed|credential/i.test(x.title)).length;
 const services=fs.filter(x=>/publicly indexed network services/i.test(x.title)).length;
 $("attackRiskScore").textContent=fs.length?score+"/100":"—";
 $("attackRiskBand").textContent=fs.length?band+" residual exposure":"Run an assessment first";
 $("attackBrandCount").textContent=brand;
 $("attackBreachCount").textContent=breach;
 $("attackServiceCount").textContent=services;
 return {score,band,brand,breach,services,total:fs.length};
}
function renderIntelSources(){
 const labels={openphish:"OpenPhish public phishing feed",hibp:"Have I Been Pwned · verified domain",shodan:"Shodan · indexed service intelligence"};
 $("attackIntelSources").innerHTML=Object.entries(labels).map(([key,label])=>'<tr><td>'+esc(label)+'</td><td>'+esc(lastIntelSources[key]||"not_checked")+'</td><td>'+esc(key==="openphish"?"Public feed match; candidate domains need analyst review":key==="hibp"?"Aggregate exposed identity count only; no raw email/password storage":"Indexed public ports and service metadata; not live verified")+'</td></tr>').join("")+'<tr><td>Behavioural correlation</td><td>Enabled</td><td>DNS A-record and HTTP status changes between authorised assessments</td></tr>';
}
$("attackRunIntel")?.addEventListener("click",async()=>{
 if(!$("attackAuthorised").checked){msg("attackIntelStatus","Confirm the authorised scope checkbox before running intelligence checks.",true);return;}
 const b=$("attackRunIntel");b.disabled=true;msg("attackIntelStatus","Checking passive phishing intelligence, breach indicators and indexed services…");
 try{const d=await call("/api/attack-intelligence",{method:"POST",body:JSON.stringify({authorised:true})});lastIntelSources=d.sources||lastIntelSources;await refresh();riskModel();renderIntelSources();msg("attackIntelStatus",(d.message||"Intelligence correlation completed.")+" Findings added: "+d.findings+".");}
 catch(e){msg("attackIntelStatus",e.message,true);}
 finally{b.disabled=false;}
});
$("attackRefreshRisk")?.addEventListener("click",()=>{const r=riskModel();renderIntelSources();msg("attackIntelStatus","Risk recalculated from "+r.total+" recorded findings. This is an explainable weighted model.");});
$("attackPdfReport")?.addEventListener("click",()=>{
 const reportWindow=window.open("","_blank");if(!reportWindow){msg("attackIntelStatus","Allow pop-ups for this site to generate the printable PDF report.",true);return;}
 const r=riskModel(),now=new Date().toLocaleString(),assets=data.assets||[],scopes=data.scopes||[],findings=data.findings||[];
 const row=(x)=>'<tr><td>'+esc(x.asset||"—")+'</td><td>'+esc(x.title)+'</td><td>'+esc(x.severity)+'</td><td>'+esc(x.confidence)+'</td><td>'+esc(x.status)+'</td><td>'+esc(x.evidence_json||'No evidence captured')+'</td><td>'+esc(x.remediation)+'</td></tr>';
 const html='<!doctype html><html><head><meta charset="utf-8"><title>AISecure EASM Security Assessment</title><style>body{font:12px/1.5 Arial,sans-serif;color:#172b4d;margin:32px}h1{color:#123d70;margin-bottom:4px}.muted{color:#64748b}.score{font-size:34px;font-weight:700;color:#087e78}section{margin:24px 0}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccd6e2;padding:7px;text-align:left;vertical-align:top}th{background:#edf3f8} .note{background:#f3f6fa;padding:12px;border-left:4px solid #2d8caa}@media print{body{margin:14mm}button{display:none}}</style></head><body><h1>AISecure · External Attack Surface</h1><div class="muted">Security assessment report · Generated '+esc(now)+'</div><section><h2>Executive risk summary</h2><div class="score">'+(r.total?r.score+"/100":"Not rated")+'</div><b>Risk band: '+esc(r.band)+'</b><p>Registered scopes: '+scopes.length+' · Discovered assets: '+assets.length+' · Findings: '+findings.length+'</p><p>Brand candidates: '+r.brand+' · Breach indicators: '+r.breach+' · Exposed-service indicators: '+r.services+'</p></section><section><h2>Authorised scope</h2><table><thead><tr><th>Target</th><th>Type</th><th>Status</th></tr></thead><tbody>'+scopes.map(x=>'<tr><td>'+esc(x.target)+'</td><td>'+esc(x.target_type)+'</td><td>'+esc(x.status)+'</td></tr>').join("")+'</tbody></table></section><section><h2>Findings and remediation</h2><table><thead><tr><th>Asset</th><th>Finding</th><th>Severity</th><th>Confidence</th><th>Status</th><th>Evidence</th><th>Recommended action</th></tr></thead><tbody>'+findings.map(row).join("")+'</tbody></table></section><section><h2>Intelligence source status</h2><pre>'+esc(JSON.stringify(lastIntelSources,null,2))+'</pre></section><div class="note"><b>Methodology and limitations:</b> Risk score is an explainable weighted model, not a generative-AI judgement. Phishing lookalikes are candidate indicators until validated. HIBP contributes aggregate domain exposure counts only; no raw credentials are stored. Shodan observations are indexed third-party intelligence and are not live-verified. Behavioural correlations indicate observed DNS/HTTP changes, not proof of compromise. This report is not a penetration test or compliance certification.</div><p class="muted">Confidential · Prepared by AISecure</p><script>window.onload=()=>setTimeout(()=>window.print(),400)<\/script></body></html>';
 reportWindow.document.open();reportWindow.document.write(html);reportWindow.document.close();
});

async function refreshArtexJobs(){
 try{
  const [surface,jobs]=await Promise.all([call("/api/attack-surface"),call("/api/attack-artex/jobs")]);
  data.scopes=surface.scopes||data.scopes||[];
  const select=$("artexScope"),current=select.value;
  select.innerHTML='<option value="">Select approved target…</option>'+data.scopes.filter(s=>s.status==="approved").map(s=>'<option value="'+esc(s.id)+'">'+esc(s.target)+'</option>').join("");
  if(data.scopes.some(s=>s.id===current&&s.status==="approved"))select.value=current;
  $("artexJobRows").innerHTML=(jobs.jobs||[]).length?(jobs.jobs||[]).map(j=>{let result={};try{result=JSON.parse(j.result_json||"{}");}catch{}return '<tr><td>'+esc(j.id.slice(0,8))+'</td><td>'+esc(j.target)+'</td><td>'+esc(j.profile)+'</td><td>'+esc(j.status)+'</td><td>'+esc(j.created_at)+'</td><td>'+(result.summary?esc(result.summary):"—")+'</td></tr>';}).join(""):'<tr><td colspan="6">No ARTEX adapter jobs yet.</td></tr>';
  msg("artexAdapterStatus",jobs.runner_configured?"Isolated runner secret detected. Queue is available; verify the runner host is isolated before enabling execution.":"Queue/API foundation is present, but ARTEX runner is not configured. Jobs will remain queued until an isolated runner is provisioned.");
 }catch(e){msg("artexAdapterStatus",e.message,true);}
}
$("artexRefreshJobs")?.addEventListener("click",refreshArtexJobs);
$("artexQueueJob")?.addEventListener("click",async()=>{
 if(!session||!canManage(session)){msg("artexAdapterStatus","Sign in as Owner, Admin or Security Reviewer.",true);return;}
 if(!$("attackAuthorised")?.checked){msg("artexAdapterStatus","Confirm the authorised EASM scope first.",true);return;}
 const scopeId=$("artexScope").value,authorizationRef=$("artexAuthRef").value.trim(),profile=$("artexProfile").value;
 if(!scopeId){msg("artexAdapterStatus","Select an approved target.",true);return;}
 if(authorizationRef.length<8){msg("artexAdapterStatus","Enter the written authorisation or change reference.",true);return;}
 const button=$("artexQueueJob");button.disabled=true;msg("artexAdapterStatus","Submitting fixed safe profile to the isolated job queue…");
 try{
  const result=await call("/api/attack-artex/jobs",{method:"POST",body:JSON.stringify({scope_id:scopeId,profile,authorization_ref:authorizationRef})});
  msg("artexAdapterStatus","Job "+result.job_id+" queued for "+result.target+". Runner configured: "+(result.runner_configured?"yes":"no")+". No ARTEX code runs in the Cloudflare Worker.");
  await refreshArtexJobs();
 }catch(e){msg("artexAdapterStatus",e.message,true);}
 finally{button.disabled=false;}
});
const totalScenarios=document.querySelectorAll(".sim-scenario").length;
if($("attackSimulationCount"))$("attackSimulationCount").textContent=totalScenarios+" scenarios available";
$("attackRunSimulation")?.addEventListener("click",async()=>{
 if(!session||!canManage(session)){msg("attackSimulationStatus","Sign in with an Owner, Admin or Security Reviewer account.",true);return;}
 if(!$("attackAuthorised").checked){msg("attackSimulationStatus","Confirm the authorised target scope before running the simulation.",true);return;}
 const controls={};document.querySelectorAll(".sim-scenario").forEach(e=>{controls[e.dataset.key]=e.checked;});
 const b=$("attackRunSimulation");b.disabled=true;
 msg("attackSimulationStatus","Evaluating all "+totalScenarios+" defensive attack scenarios. No traffic is sent to targets.");
 try{
  const d=await call("/api/attack-simulation",{method:"POST",body:JSON.stringify({authorised:true,controls})});
  $("attackSimulationResults").innerHTML=(d.results||[]).map(x=>'<article class="attack-sim-result '+(x.status==="control_confirmed"?"passed":"review")+'"><div><b>'+esc(x.title)+'</b><span class="attack-sim-pill">'+(x.status==="control_confirmed"?"Marked verified":"Needs validation")+'</span></div><p>'+esc(x.detail)+'</p><small>Severity: '+esc(x.severity)+' · Confidence: '+esc(x.confidence)+'</small>'+(x.status==="not_confirmed"?'<p><b>Recommended action:</b> '+esc(x.remediation)+'</p>':'')+'</article>').join("");
  await refresh();riskModel();
  msg("attackSimulationStatus","All "+d.scenario_count+" scenarios evaluated: "+d.controls_confirmed+" controls marked verified; "+d.controls_not_confirmed+" need validation. No attack traffic was generated.");
 }catch(e){msg("attackSimulationStatus",e.message,true);}
 finally{b.disabled=false;}
});

$("simSelectAll")?.addEventListener("change",e=>{
 document.querySelectorAll(".sim-scenario").forEach(x=>{x.checked=e.target.checked;});
 $("attackSimulationCount").textContent=e.target.checked?totalScenarios+" / "+totalScenarios+" controls marked verified":"0 / "+totalScenarios+" controls marked verified";
});
document.querySelectorAll(".sim-scenario").forEach(x=>x.addEventListener("change",()=>{
 const all=[...document.querySelectorAll(".sim-scenario")];
 $("simSelectAll").checked=all.length>0&&all.every(y=>y.checked);
 $("attackSimulationCount").textContent=all.filter(y=>y.checked).length+" / "+all.length+" controls marked verified";
}));

const scrollTopButton=$("pageScrollTop");
const pageScrollContainer=document.querySelector(".page");
if(scrollTopButton){
 const currentScroll=()=>Math.max(pageScrollContainer?.scrollTop||0,window.scrollY||document.documentElement.scrollTop||0);
 const updateScrollTopVisibility=()=>{
  const y=currentScroll();
  const canScroll=!!pageScrollContainer&&pageScrollContainer.scrollHeight>pageScrollContainer.clientHeight+8;
  scrollTopButton.classList.toggle("visible",y>120||canScroll&&y>40);
 };
 pageScrollContainer?.addEventListener("scroll",updateScrollTopVisibility,{passive:true});
 window.addEventListener("scroll",updateScrollTopVisibility,{passive:true});
 window.addEventListener("resize",updateScrollTopVisibility,{passive:true});
 updateScrollTopVisibility();
 scrollTopButton.addEventListener("click",()=>{
  const behavior=window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth";
  if(pageScrollContainer)pageScrollContainer.scrollTo({top:0,behavior});
  window.scrollTo({top:0,behavior});
 });
}

})();