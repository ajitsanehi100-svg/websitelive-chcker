(()=>{
"use strict";
const $=id=>document.getElementById(id),esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const params=new URLSearchParams(location.search);$("diagUrl").value=params.get("url")||"";
function row(k,v){return "<tr><th>"+esc(k)+"</th><td>"+esc(v??"—")+"</td></tr>";}
function log(message,kind="info"){
 const li=document.createElement("li"),time=new Date().toLocaleTimeString();li.className="event-"+kind;li.textContent=time+" — "+message;$("eventLog").prepend(li);
}
const API_BASE="https://api.aisecureclouds.com";
function systemRow(layer,status,details,latency="—"){
 const tr=document.createElement("tr");
 [layer,status,details,latency].forEach(v=>{const td=document.createElement("td");td.textContent=String(v??"—");tr.appendChild(td);});
 $("systemRows").appendChild(tr);
}
async function timedFetch(url,options={}){
 const t=performance.now();const response=await fetch(url,{cache:"no-store",...options});
 return {response,ms:Math.round(performance.now()-t)};
}
function renderNetwork(){
 const entries=performance.getEntriesByType("resource").slice(-40).reverse();
 $("networkRows").innerHTML=entries.map(e=>"<tr><td>"+esc(e.name)+"</td><td>"+esc(e.initiatorType)+"</td><td>"+esc(Math.round(e.duration))+" ms</td><td>"+esc(e.transferSize?Math.round(e.transferSize)+" bytes":"Not exposed / cached")+"</td></tr>").join("")||'<tr><td colspan="4">No resource timing entries.</td></tr>';
}
async function runSystemDiagnostics(){
 $("runFullDiag").disabled=true;$("systemStatus").textContent="Running checks…";$("systemRows").innerHTML="";log("Full system diagnostics started.");
 const origin=location.origin;
 systemRow("Website origin",location.protocol==="https:"?"PASS":"FAIL",origin+" · "+location.host, "—");
 log("Website origin: "+origin,location.protocol==="https:"?"success":"error");
 const nav=performance.getEntriesByType("navigation")[0];
 systemRow("Browser navigation", "INFO","Redirects: "+(nav?.redirectCount??"not exposed")+" · DNS "+(nav?Math.round(nav.domainLookupEnd-nav.domainLookupStart):"—")+" ms · TLS "+(nav?Math.round(nav.connectEnd-nav.secureConnectionStart||0):"—")+" ms",nav?Math.round(nav.duration)+" ms":"—");
 try{
  const t=performance.now();const ext=window.ZTSAExtension;
  if(!ext||!ext.isConnected()){systemRow("Chrome extension","NOT DETECTED","Extension bridge did not receive READY handshake. Check extension enabled, site access and reload.");log("Extension READY handshake not detected.","error");}
  else{
   let cloud="not checked";
   try{const st=await ext.getCloudStatus();cloud=st.cloudConnected?"Cloud paired":"Extension detected; Cloud not paired";systemRow("Chrome extension","CONNECTED","Bridge READY · "+cloud,Math.round(performance.now()-t)+" ms");log("Extension handshake OK; "+cloud,"success");}
   catch(e){systemRow("Chrome extension","PARTIAL","Extension responds to page, but Cloud status failed: "+e.message,Math.round(performance.now()-t)+" ms");log("Extension Cloud status error: "+e.message,"error");}
  }
 }catch(e){systemRow("Chrome extension","ERROR",e.message);}
 try{
  const {response,ms}=await timedFetch(API_BASE+"/api/health");
  const data=await response.json().catch(()=>({}));
  const ok=response.ok&&data.ok===true&&data.database==="connected";
  systemRow("Cloudflare API / D1",ok?"PASS":"FAIL","HTTP "+response.status+" · "+(data.service||"unknown")+" · DB "+(data.database||"unknown")+" · "+(data.version||""),ms+" ms");
  log("API health HTTP "+response.status+"; database "+(data.database||"unknown"),ok?"success":"error");
 }catch(e){systemRow("Cloudflare API / D1","FAIL",e.message,"—");log("API health fetch failed: "+e.message,"error");}
 try{
  // POST JSON intentionally exercises the same browser CORS preflight path used by the URL test API.
  const {response,ms}=await timedFetch(API_BASE+"/api/url-check",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({urls:["https://example.com"]})});
  const data=await response.json().catch(()=>({}));
  systemRow("Browser → API CORS / route",response.ok?"PASS":"HTTP ERROR","POST /api/url-check · HTTP "+response.status+" · "+(data.error||"CORS and route accepted"),ms+" ms");
  log("Browser CORS/API POST check HTTP "+response.status,response.ok?"success":"error");
 }catch(e){systemRow("Browser → API CORS / route","FAIL",e.message,"—");log("Browser-to-API request failed. Likely CORS, DNS, TLS, browser extension or network route: "+e.message,"error");}
 renderNetwork();
 $("systemStatus").textContent="System diagnostics complete · "+new Date().toLocaleString();
 log("System diagnostics completed.","success");
 $("runFullDiag").disabled=false;
}
function advice(x){
 const items=[];
 if(x.error_type==="INVALID_URL")items.push("Check the URL syntax and include https:// or http://.");
 if(x.error_type==="UNSAFE_OR_UNSUPPORTED_URL")items.push("Only public HTTP/HTTPS hostnames are accepted. Private and local addresses are blocked by the diagnostic service.");
 if(x.error_type==="TIMEOUT")items.push("The endpoint did not respond within the diagnostic timeout. Check origin availability, firewall rules, routing and server load.");
 if(x.error_type==="NETWORK_OR_TLS_ERROR")items.push("The Cloudflare-origin request failed before receiving an HTTP response. Check DNS resolution, network reachability, TLS handshake and origin firewall.");
 if(x.error_type==="REDIRECT_ERROR")items.push("Inspect the redirect chain for loops, invalid Location values, excessive hops or HTTPS-to-HTTP downgrade.");
 if(x.http_status===401||x.http_status===403)items.push("The server returned an authentication/authorization response. Check access policy, WAF, authentication and allowlists.");
 if(x.http_status===404)items.push("The server returned 404. Verify the requested path and application routing.");
 if(x.http_status>=500)items.push("The origin returned a server-side error. Check application logs, upstream dependencies and reverse-proxy health.");
 if(x.http_status>=300&&x.http_status<400)items.push("Review the final redirect destination and confirm it is expected and remains on HTTPS.");
 if(x.tls?.connection?.includes("certificate validation passed"))items.push("HTTPS certificate validation succeeded for this Cloudflare-origin fetch. Detailed issuer/expiry/cipher metadata is not exposed by this runtime.");
 if(!items.length)items.push("No obvious failure was identified from the Cloudflare-origin HTTP check. Compare with the user's browser, corporate proxy, DNS and ZTSA path if the issue is user-specific.");
 return items;
}
$("runFullDiag").onclick=runSystemDiagnostics;\nwindow.addEventListener("load",()=>setTimeout(runSystemDiagnostics,900));\n$("runDiag").onclick=async()=>{
 const url=$("diagUrl").value.trim();if(!url){$("diagStatus").textContent="Enter a URL first.";return;}
 $("runDiag").disabled=true;$("diagStatus").textContent="Running Cloudflare-origin diagnostics…";$("report").hidden=true;$("eventLog").innerHTML="";
 const started=performance.now();log("Diagnostic started for "+url);log("Validating URL and public-host restrictions");
 try{
  const parsed=new URL(url);if(!["http:","https:"].includes(parsed.protocol))throw new Error("Only HTTP and HTTPS URLs are supported.");
  log("URL syntax valid. Requesting diagnostic API.");
  const apiStarted=performance.now();
  const r=await fetch("https://api.aisecureclouds.com/api/url-check",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({urls:[url]})});
  log("Diagnostic API responded with HTTP "+r.status+" in "+Math.round(performance.now()-apiStarted)+" ms",r.ok?"success":"error");
  const data=await r.json();if(!r.ok)throw new Error(data.error||"Diagnostic request failed (HTTP "+r.status+")");
  const x=data.results?.[0];if(!x)throw new Error("No diagnostic result was returned.");
  log("Cloudflare probe completed. "+(x.redirects?.length||0)+" redirect hop(s) captured.");
  (x.redirects||[]).forEach((hop,i)=>log("Hop "+(i+1)+": "+hop.url+" → "+(hop.status??"No HTTP response")+(hop.location?" | Location: "+hop.location:""),hop.error?"error":"info"));
  if(x.error_type)log("Failure classification: "+x.error_type+" — "+x.detail,"error");
  else log("Final HTTP status: "+x.http_status+"; elapsed: "+x.elapsed_ms+" ms","success");
  if(x.tls)log("HTTPS/TLS: "+(x.tls.connection||"Status unavailable"));
  $("report").hidden=false;
  const summary=[["Result",x.reachable?"REACHABLE":"NOT REACHABLE"],["HTTP status",x.http_status??"—"],["Elapsed",x.elapsed_ms==null?"—":x.elapsed_ms+" ms"],["Redirects",x.redirect_count??0],["Protocol",x.protocol||"—"]];
  $("summary").innerHTML=summary.map(([k,v])=>'<div class="metric"><strong>'+esc(v)+'</strong><span>'+esc(k)+'</span></div>').join("");
  $("diagnosticConclusion").textContent=(x.detail||"No additional error detail.")+" · Tested "+(x.tested_at||"");
  $("redirectRows").innerHTML=(x.redirects||[]).map((h,i)=>"<tr><td>"+(i+1)+"</td><td>"+esc(h.url)+"</td><td>"+esc(h.status??"—")+"</td><td>"+esc(h.location||"—")+"</td><td>"+esc(h.elapsed_ms??"—")+" ms</td></tr>").join("")||'<tr><td colspan="5">No redirect hops captured.</td></tr>';
  $("detailRows").innerHTML=[row("Requested URL",x.url),row("Final URL",x.final_url),row("Hostname",x.hostname),row("Port",x.port),row("Protocol",x.protocol),row("Error type",x.error_type),row("Response detail",x.detail),row("Total elapsed",x.elapsed_ms==null?"—":x.elapsed_ms+" ms"),row("Tested at",x.tested_at)].join("");
  $("tlsRows").innerHTML=Object.entries(x.tls||{}).map(([k,v])=>row(k.replaceAll("_"," "),v)).join("");
  $("headerRows").innerHTML=Object.entries(x.headers||{}).map(([k,v])=>row(k,v)).join("")||'<tr><td colspan="2">No response headers captured.</td></tr>';
  $("recommendations").innerHTML=advice(x).map(v=>"<p>"+esc(v)+"</p>").join("");
  log("Report rendered in "+Math.round(performance.now()-started)+" ms total.","success");
  history.replaceState(null,"","/diagnostics.html?url="+encodeURIComponent(url));
 }catch(e){$("diagStatus").textContent="Diagnostic failed: "+e.message;log("Diagnostic failed: "+e.message,"error");}
 finally{$("runDiag").disabled=false;}
};
if($("diagUrl").value)$("runDiag").click();
})();