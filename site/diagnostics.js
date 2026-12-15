(()=>{
"use strict";
const $=id=>document.getElementById(id),esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const params=new URLSearchParams(location.search);$("diagUrl").value=params.get("url")||"";
function row(k,v){return "<tr><th>"+esc(k)+"</th><td>"+esc(v??"—")+"</td></tr>";}
$("runDiag").onclick=async()=>{
 const url=$("diagUrl").value.trim();if(!url){$("diagStatus").textContent="Enter a URL first.";return;}
 $("runDiag").disabled=true;$("diagStatus").textContent="Running Cloudflare diagnostics…";$("report").hidden=true;
 try{
  const r=await fetch("https://api.aisecureclouds.com/api/url-check",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({urls:[url]})});
  const data=await r.json();if(!r.ok)throw new Error(data.error||"Diagnostic request failed (HTTP "+r.status+")");
  const x=data.results?.[0];if(!x)throw new Error("No diagnostic result was returned.");
  $("report").hidden=false;
  const summary=[["Result",x.reachable?"REACHABLE":"NOT REACHABLE"],["HTTP status",x.http_status??"—"],["Elapsed",x.elapsed_ms==null?"—":x.elapsed_ms+" ms"],["Redirects",x.redirect_count??0],["Protocol",x.protocol||"—"]];
  $("summary").innerHTML=summary.map(([k,v])=>'<div class="metric"><strong>'+esc(v)+'</strong><span>'+esc(k)+'</span></div>').join("");
  $("diagnosticConclusion").textContent=(x.detail||"No additional error detail.")+" · Tested "+(x.tested_at||"");
  $("redirectRows").innerHTML=(x.redirects||[]).map((h,i)=>"<tr><td>"+(i+1)+"</td><td>"+esc(h.url)+"</td><td>"+esc(h.status??"—")+"</td><td>"+esc(h.location||"—")+"</td><td>"+esc(h.elapsed_ms??"—")+" ms</td></tr>").join("")||'<tr><td colspan="5">No redirect hops captured.</td></tr>';
  $("detailRows").innerHTML=[row("Requested URL",x.url),row("Final URL",x.final_url),row("Hostname",x.hostname),row("Port",x.port),row("Protocol",x.protocol),row("Error type",x.error_type),row("Response detail",x.detail),row("Total elapsed",x.elapsed_ms==null?"—":x.elapsed_ms+" ms"),row("Tested at",x.tested_at)].join("");
  $("tlsRows").innerHTML=Object.entries(x.tls||{}).map(([k,v])=>row(k.replaceAll("_"," "),v)).join("");
  $("headerRows").innerHTML=Object.entries(x.headers||{}).map(([k,v])=>row(k,v)).join("")||'<tr><td colspan="2">No response headers captured.</td></tr>';
  history.replaceState(null,"","/diagnostics.html?url="+encodeURIComponent(url));
 }catch(e){$("diagStatus").textContent="Diagnostic failed: "+e.message;}
 finally{$("runDiag").disabled=false;}
};
if($("diagUrl").value)$("runDiag").click();
})();