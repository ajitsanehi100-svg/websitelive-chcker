// Recovery redeploy marker: use the verified D1 migration + Worker deployment workflow.
// API deployment verification marker: redeploy this Worker with the DB D1 binding from cloud/wrangler.toml.
const cors = {
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Bootstrap-Secret,X-Admin-Key",
  "Access-Control-Allow-Credentials": "true",
  "Access-Control-Max-Age": "86400"
};
const COOKIE="__Host-ztsa_session";
const SESSION_SECONDS=43200;
const json = (data, status=200, extra={}) => new Response(JSON.stringify(data), {status,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...extra}});
const id = () => crypto.randomUUID();
const token = (n=32) => { const b=new Uint8Array(n); crypto.getRandomValues(b); return [...b].map(x=>x.toString(16).padStart(2,"0")).join(""); };
const hash = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,"0")).join("");
const body = async req => { try{return await req.json()}catch{return {}} };
function cookieValue(req,name){const raw=req.headers.get("Cookie")||"";for(const part of raw.split(";")){const i=part.indexOf("=");if(i>0&&part.slice(0,i).trim()===name)return decodeURIComponent(part.slice(i+1).trim());}return "";}
function cookieHeader(value,maxAge=SESSION_SECONDS){return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=${maxAge}`;}
function safeEqual(a,b){if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
async function passwordHash(password,saltHex){
  const salt=saltHex?Uint8Array.from(saltHex.match(/../g).map(x=>parseInt(x,16))):crypto.getRandomValues(new Uint8Array(16));
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt,iterations:100000,hash:"SHA-256"},key,256);
  const derived=[...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,"0")).join("");
  return {salt:[...salt].map(x=>x.toString(16).padStart(2,"0")).join(""),hash:derived};
}
async function createSession(env,user,req){
  const raw=token(32),expires=Math.floor(Date.now()/1000)+SESSION_SECONDS;
  await env.DB.prepare("INSERT INTO user_sessions(id,user_id,organization_id,token_hash,expires_at) VALUES(?,?,?,?,?)").bind(id(),user.id,user.organization_id,await hash(raw),expires).run();
  return json({ok:true,user:{id:user.id,email:user.email,role:user.role,organization_id:user.organization_id}},200,{"Set-Cookie":cookieHeader(raw)});
}
async function auth(req, env, kind="org") {
  if(kind==="agent"){
    const value=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"").trim();
    if(!value)return null;
    return await env.DB.prepare("SELECT id,organization_id,name FROM agents WHERE token_hash=?").bind(await hash(value)).first();
  }
  const session=cookieValue(req,COOKIE);
  if(session){
    const origin=req.headers.get("Origin");
    const allowed=String(env.ALLOWED_ORIGINS||"https://websitelive.aisecureclouds.com").split(",").map(x=>x.trim()).filter(Boolean);
    if(origin&&!allowed.includes(origin)) return null;
    const found=await env.DB.prepare("SELECT u.id,u.email,u.role,s.organization_id FROM user_sessions s JOIN org_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.disabled=0").bind(await hash(session),Math.floor(Date.now()/1000)).first();
    if(found)return found;
  }
  const value=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"").trim();
  if(!value)return null;
  return await env.DB.prepare("SELECT id,name,'bootstrap' AS role FROM organizations WHERE api_token_hash=?").bind(await hash(value)).first();
}
function validUrl(s){try{const u=new URL(s);return (u.protocol==="https:"||u.protocol==="http:")&&!u.username&&!u.password&&u.hostname.includes(".")}catch{return false}}
function compactTelemetry(value){
  const source=value&&typeof value==="object"?value:{};
  const network=source.network&&typeof source.network==="object"?source.network:{};
  const compactRequest=r=>({
    url:String(r?.url||"").slice(0,500),
    method:String(r?.method||"").slice(0,12),
    type:String(r?.type||"").slice(0,32),
    status:Number.isFinite(Number(r?.status))?Number(r.status):null,
    durationMs:Number.isFinite(Number(r?.durationMs))?Math.round(Number(r.durationMs)):null,
    failed:!!r?.failed,
    errorText:String(r?.errorText||"").slice(0,120),
    redirect:!!r?.redirect,
    redirectUrl:String(r?.redirectUrl||"").slice(0,500),
    responseHeaders:Object.fromEntries(Object.entries(r?.responseHeaders||{}).filter(([k])=>["content-type","server","via","location","cf-ray","x-cache","x-request-id"].includes(k)).map(([k,v])=>[k,String(v).slice(0,100)]))
  });
  // TLS certificate metadata is the primary payload for the SSL/TLS Inspector.
  // Trim request telemetry first; never discard certificates just to fit the D1 column.
  const out={network:{
    capture:String(network.capture||"").slice(0,80),
    attached:!!network.attached,
    certDebuggerAttached:!!network.certDebuggerAttached,
    captureError:String(network.captureError||"").slice(0,250),
    certificateError:String(network.certificateError||"").slice(0,250),
    responseEvents:Number(network.responseEvents||0),
    responsesWithoutSecurityDetails:Number(network.responsesWithoutSecurityDetails||0),
    startedAt:String(network.startedAt||"").slice(0,40),
    endedAt:String(network.endedAt||"").slice(0,40),
    requestCount:Number(network.requestCount||0),
    failedCount:Number(network.failedCount||0),
    requests:(network.requests||[]).slice(0,20).map(compactRequest),
    certificates:(network.certificates||[]).slice(0,10).map(c=>({
      origin:String(c?.origin||"").slice(0,200),
      subject:String(c?.subject||"").slice(0,200),
      issuer:String(c?.issuer||"").slice(0,200),
      validFrom:String(c?.validFrom||"").slice(0,40),
      validTo:String(c?.validTo||"").slice(0,40),
      protocol:String(c?.protocol||"").slice(0,40),
      cipher:String(c?.cipher||"").slice(0,80),
      sanList:(c?.sanList||[]).slice(0,12).map(x=>String(x).slice(0,160))
    }))
  }};
  let encoded=JSON.stringify(out);
  while(encoded.length>7600&&out.network.requests.length){out.network.requests.pop();encoded=JSON.stringify(out);}
  if(encoded.length>7900){
    out.network.certificates=out.network.certificates.map(c=>({...c,sanList:c.sanList.slice(0,3)}));
    encoded=JSON.stringify(out);
  }
  return encoded;
}
async function getPublicWorkspace(req,env){
  const key=new Request(new URL("/__internal/cache/public-workspace",req.url).toString(),{method:"GET"});
  try{
    const cached=await caches.default.match(key);
    if(cached)return await cached.json();
  }catch(e){console.warn("ZTSA workspace cache lookup unavailable",e?.message||e);}
  const workspace=await env.DB.prepare("SELECT id,name FROM organizations ORDER BY created_at LIMIT 1").first();
  if(workspace){
    try{
      await caches.default.put(key,new Response(JSON.stringify(workspace),{headers:{"Content-Type":"application/json","Cache-Control":"public, max-age=0, s-maxage=300"}}));
    }catch(e){console.warn("ZTSA workspace cache write unavailable",e?.message||e);}
  }
  return workspace;
}
async function route(req,env){
  const u=new URL(req.url),p=u.pathname;
  if(req.method==="OPTIONS") return new Response(null,{status:204,headers:cors});
  if(p==="/"&&req.method==="GET") return json({ok:true,service:"ztsa-auditor-api",message:"API endpoint only. Use /api/health for health checks.",health:"/api/health"});
  if(p==="/api/health"&&req.method==="GET"){
    let probe;
    try{
      probe=await env.DB.prepare("SELECT COUNT(*) AS count FROM organizations").first();
    }catch(e){
      const message=String(e?.message||e||"");
      console.error("ZTSA D1 connection probe failed",e?.stack||e);
      if(/7500|daily.{0,30}(read|limit)|rows read|free tier/i.test(message)){
        const now=Date.now(),resetAt=new Date(Math.floor(now/86400000)*86400000+86400000).toISOString();
        return json({ok:false,service:"ztsa-auditor-api",version:"0.1.3",database:"quota_exceeded",code:"D1_DAILY_READ_LIMIT",retry_at:resetAt,error:"Cloudflare D1 daily row-read limit has been reached. Existing data is unchanged. Reads will be available after the UTC daily reset, or after upgrading the Cloudflare plan."},429);
      }
      return json({ok:false,service:"ztsa-auditor-api",version:"0.1.3",database:"unavailable",error:"The Worker cannot query its configured D1 database. Verify the DB binding and database availability."},503);
    }
    let pairingTables="ready",enrollmentSchema="ready";
    try{
      const schema=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('agent_pair_codes','agents','agent_enrollment_limits')").all();
      const present=new Set((schema.results||[]).map(row=>row.name));
      if(!present.has("agent_pair_codes")||!present.has("agents"))pairingTables="missing_or_incomplete";
      if(!present.has("agent_pair_codes")||!present.has("agents")||!present.has("agent_enrollment_limits"))enrollmentSchema="missing_or_incomplete";
    }catch(e){
      pairingTables="missing_or_incomplete";enrollmentSchema="missing_or_incomplete";
      console.error("ZTSA agent schema probe failed",e?.stack||e);
    }
    return json({ok:true,service:"ztsa-auditor-api",version:"0.1.3",database:"connected",pairing_tables:pairingTables,enrollment_schema:enrollmentSchema,workspace_initialized:(probe?.count||0)>0});
  }
  if(p==="/api/reputation-check"&&req.method==="POST"){
    if(!env.VIRUSTOTAL_API_KEY)return json({error:"VirusTotal API is not configured. Add VIRUSTOTAL_API_KEY as a Cloudflare Worker secret."},503);
    const b=await body(req),raw=String(b.url||"").trim();
    if(!raw||raw.length>2048)return json({error:"Provide one URL up to 2048 characters."},400);
    let target;
    try{target=new URL(raw);}catch{return json({error:"Invalid URL format."},400);}
    const host=target.hostname.toLowerCase().replace(/^\[|\]$/g,"");
    const privateName=host==="localhost"||host.endsWith(".localhost")||host.endsWith(".local")||host.endsWith(".internal")||host.endsWith(".test");
    const ipv4=/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
    let privateIp=false;
    if(ipv4){
      const n=host.split(".").map(Number);
      privateIp=n.some(x=>x>255)||n[0]===0||n[0]===10||n[0]===127||n[0]>=224||(n[0]===169&&n[1]===254)||(n[0]===172&&n[1]>=16&&n[1]<=31)||(n[0]===192&&n[1]===168);
    }
    if(!["http:","https:"].includes(target.protocol)||target.username||target.password||!host.includes(".")||privateName||privateIp||host.includes(":"))
      return json({error:"Only public HTTP/HTTPS URLs are supported. Private, local, IP-literal and credential-bearing URLs are rejected."},400);
    const urlId=btoa(unescape(encodeURIComponent(target.href))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
    let upstream;
    try{
      upstream=await fetch("https://www.virustotal.com/api/v3/urls/"+urlId,{headers:{"x-apikey":env.VIRUSTOTAL_API_KEY,"Accept":"application/json"}});
    }catch(e){return json({error:"Could not reach VirusTotal. Retry later."},502);}
    if(upstream.status===404)return json({error:"VirusTotal has no existing analysis for this exact URL. No new scan was submitted.",code:"NO_EXISTING_REPORT",permalink:"https://www.virustotal.com/gui/home/url"},404);
    if(upstream.status===429)return json({error:"VirusTotal API quota or rate limit reached. Try again later.",code:"PROVIDER_RATE_LIMIT"},429);
    if(upstream.status===401||upstream.status===403)return json({error:"VirusTotal rejected the configured API key. Verify the Worker secret and API plan."},502);
    if(!upstream.ok)return json({error:"VirusTotal returned HTTP "+upstream.status+"."},502);
    const payload=await upstream.json(),data=payload?.data?.attributes||{},analysis=data.last_analysis_stats||{},results=data.last_analysis_results||{};
    const rank={malicious:0,suspicious:1,harmless:2};
    const vendors=Object.entries(results).map(([engine,value])=>({engine,category:String(value?.category||"unknown"),result:String(value?.result||"")})).filter(x=>Object.prototype.hasOwnProperty.call(rank,x.category)).sort((a,b)=>rank[a.category]-rank[b.category]).slice(0,100);
    const timestamp=Number(data.last_analysis_date||0);
    return json({ok:true,url:target.href,stats:{malicious:Number(analysis.malicious||0),suspicious:Number(analysis.suspicious||0),harmless:Number(analysis.harmless||0),undetected:Number(analysis.undetected||0)},reputation:Number.isFinite(Number(data.reputation))?Number(data.reputation):null,analysis_date:timestamp?new Date(timestamp*1000).toISOString():"",permalink:"https://www.virustotal.com/gui/url/"+urlId,vendors,cached:true,provider:"VirusTotal"});
  }
  if(p==="/api/url-check"&&req.method==="POST"){
    const b=await body(req),urls=Array.isArray(b.urls)?b.urls.slice(0,20):[];
    if(!urls.length)return json({error:"Provide between 1 and 20 HTTP/HTTPS URLs"},400);
    const isPublicHost=host=>{
      const h=String(host||"").toLowerCase().replace(/^\[|\]$/g,"");
      if(!h||h==="localhost"||h.endsWith(".localhost")||h.endsWith(".local")||h.endsWith(".internal")||h.endsWith(".test"))return false;
      if(/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)){
        const n=h.split(".").map(Number);if(n.some(x=>x>255))return false;
        return !(n[0]===10||n[0]===127||n[0]===0||n[0]>=224||(n[0]===169&&n[1]===254)||(n[0]===172&&n[1]>=16&&n[1]<=31)||(n[0]===192&&n[1]===168));
      }
      if(h.includes(":"))return false;
      return h.includes(".")&&!h.startsWith(".")&&!h.endsWith(".");
    };
    const headerNames=["content-type","content-length","server","date","location","cache-control","strict-transport-security","content-security-policy","x-content-type-options","x-frame-options","x-powered-by","via","alt-svc","cf-ray","retry-after"];
    const diagnose=async raw=>{
      const testedAt=new Date().toISOString(),started=Date.now(),redirects=[],seen=new Set();
      let target;
      try{target=new URL(String(raw));}catch{return {url:String(raw).slice(0,2000),reachable:false,http_status:null,detail:"Invalid URL format",error_type:"INVALID_URL",redirects, tested_at:testedAt};}
      if(!["http:","https:"].includes(target.protocol)||target.username||target.password||!isPublicHost(target.hostname))
        return {url:target.href,final_url:target.href,reachable:false,http_status:null,detail:"Only public HTTP/HTTPS URLs with public hostnames are allowed",error_type:"UNSAFE_OR_UNSUPPORTED_URL",redirects,tested_at:testedAt};
      let response=null,error=null,hop=0;
      while(hop<10){
        if(seen.has(target.href)){error="Redirect loop detected";break;}
        seen.add(target.href);
        if(!isPublicHost(target.hostname)||!["http:","https:"].includes(target.protocol)){error="Redirect target is not a permitted public HTTP/HTTPS URL";break;}
        const hopStarted=Date.now();
        try{
          const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
          try{response=await fetch(target.href,{method:"GET",redirect:"manual",signal:controller.signal,headers:{"Range":"bytes=0-0","User-Agent":"AISecure-Cloud-Diagnostics/1.0"}});}
          finally{clearTimeout(timer);}
        }catch(e){
          error=e?.name==="AbortError"?"Connection timed out after 8 seconds":(e?.message||"Network, DNS, TCP or TLS connection failed");
          redirects.push({url:target.href,status:null,elapsed_ms:Date.now()-hopStarted,error});
          break;
        }
        const status=response.status,location=response.headers.get("location");
        const headers={};for(const name of headerNames){const value=response.headers.get(name);if(value!==null)headers[name]=value;}
        redirects.push({url:target.href,status,status_text:response.statusText||"",location:location||null,elapsed_ms:Date.now()-hopStarted,headers});
        if(!(status>=300&&status<400)||!location)break;
        try{await response.body?.cancel();}catch{}
        let next;try{next=new URL(location,target);}catch{error="Server returned an invalid redirect Location header";break;}
        if(target.protocol==="https:"&&next.protocol==="http:"){redirects[redirects.length-1].security_note="HTTPS to HTTP downgrade redirect"; }
        target=next;hop++;
      }
      if(hop>=10&&response&&response.status>=300&&response.status<400)error="Redirect limit exceeded (10 hops)";
      const finalHeaders={};if(response)for(const name of headerNames){const value=response.headers.get(name);if(value!==null)finalHeaders[name]=value;}
      const tls=response&&target.protocol==="https:"?{connection:"HTTPS request completed; certificate validation passed for this fetch",certificate_details:"Not exposed by Cloudflare Workers fetch API",negotiated_protocol:"Not exposed by Cloudflare Workers fetch API"}:{connection:target.protocol==="https:"?"HTTPS connection not confirmed":"Not applicable (HTTP)"};
      const status=response?.status??null;
      if(response?.body){try{await response.body.cancel();}catch{}}
      return {url:String(raw),final_url:target.href,reachable:!!response&&status>0&&status<600&&!error,http_status:status,detail:error||(response?(response.statusText||"HTTP response received"):"Connection failed"),error_type:error?(error.includes("timed out")?"TIMEOUT":error.includes("Redirect")?"REDIRECT_ERROR":"NETWORK_OR_TLS_ERROR"):null,redirects,redirect_count:Math.max(0,redirects.length-1),elapsed_ms:Date.now()-started,protocol:target.protocol.replace(":","").toUpperCase(),hostname:target.hostname,port:target.port||(target.protocol==="https:"?"443":"80"),tls,headers:finalHeaders,tested_at:testedAt};
    };
    const results=await Promise.all(urls.map(diagnose));
    return json({ok:true,source:"cloudflare-worker",classification:"public-url-diagnostics-not-corporate-policy",results});
  }
  if(p==="/api/auth/login"&&req.method==="POST"){
    const b=await body(req),email=String(b.email||"").trim().toLowerCase(),password=String(b.password||"");
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<1||password.length>256) return json({error:"Enter a valid email and password (maximum 256 characters)"},400);
    const now=Math.floor(Date.now()/1000),attempts=await env.DB.prepare("SELECT COUNT(*) n FROM auth_login_attempts WHERE email=? AND attempted_at>?").bind(email,now-900).first();
    if((attempts?.n||0)>=10) return json({error:"Too many login attempts. Try again in 15 minutes."},429);
    const user=await env.DB.prepare("SELECT id,organization_id,email,password_hash,password_salt,role,disabled FROM org_users WHERE email=? ORDER BY created_at LIMIT 1").bind(email).first();
    await env.DB.prepare("INSERT INTO auth_login_attempts(email,attempted_at) VALUES(?,?)").bind(email,now).run();
    if(!user||user.disabled) return json({error:"Invalid email or password"},401);
    const computed=await passwordHash(password,user.password_salt);
    if(!safeEqual(computed.hash,user.password_hash)) return json({error:"Invalid email or password"},401);
    await env.DB.prepare("DELETE FROM auth_login_attempts WHERE attempted_at<?").bind(now-86400).run();
    return createSession(env,user,req);
  }
  if(p==="/api/auth/me"&&req.method==="GET"){
    const user=await auth(req,env,"org");
    if(!user||!user.email) return json({authenticated:false},401);
    return json({authenticated:true,user:{id:user.id,email:user.email,role:user.role,organization_id:user.organization_id}});
  }
  if(p==="/api/auth/logout"&&req.method==="POST"){
    const raw=cookieValue(req,COOKIE);
    if(raw) await env.DB.prepare("DELETE FROM user_sessions WHERE token_hash=?").bind(await hash(raw)).run();
    return json({ok:true},200,{"Set-Cookie":cookieHeader("",0)});
  }
  if(p==="/api/auth/provision-owner"&&req.method==="POST"){
    if(!env.BOOTSTRAP_SECRET||req.headers.get("X-Bootstrap-Secret")!==env.BOOTSTRAP_SECRET) return json({error:"Provisioning authorization failed"},401);
    const b=await body(req),orgId=String(b.organization_id||""),email=String(b.email||"").trim().toLowerCase(),password=String(b.password||"");
    if(!orgId||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<12||password.length>256) return json({error:"Organization ID, valid email and password of 12–256 characters are required"},400);
    const org=await env.DB.prepare("SELECT id FROM organizations WHERE id=?").bind(orgId).first();
    if(!org) return json({error:"Organization not found"},404);
    const count=await env.DB.prepare("SELECT COUNT(*) n FROM org_users WHERE organization_id=?").bind(orgId).first();
    if(count.n>0) return json({error:"An organization owner has already been provisioned"},409);
    const ph=await passwordHash(password);
    await env.DB.prepare("INSERT INTO org_users(id,organization_id,email,password_hash,password_salt,role) VALUES(?,?,?,?,?,'owner')").bind(id(),orgId,email,ph.hash,ph.salt).run();
    return json({ok:true,email,role:"owner"},201);
  }
  if(p==="/api/bootstrap"&&req.method==="POST"){
    if(!env.BOOTSTRAP_SECRET || req.headers.get("X-Bootstrap-Secret")!==env.BOOTSTRAP_SECRET) return json({error:"Bootstrap authorization failed"},401);
    const count=await env.DB.prepare("SELECT COUNT(*) n FROM organizations").first();
    if(count.n>0) return json({error:"Bootstrap already completed"},409);
    const b=await body(req),orgId=id(),apiToken=token(32),orgName=String(b.organization_name||"ZTSA Organization").slice(0,120);
    await env.DB.prepare("INSERT INTO organizations(id,name,api_token_hash) VALUES(?,?,?)").bind(orgId,orgName,await hash(apiToken)).run();
    if(b.owner_email&&b.owner_password){
      const email=String(b.owner_email).trim().toLowerCase(),password=String(b.owner_password);
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<12||password.length>256) return json({error:"Owner email or password is invalid; password must be 12–256 characters"},400);
      const ph=await passwordHash(password);
      await env.DB.prepare("INSERT INTO org_users(id,organization_id,email,password_hash,password_salt,role) VALUES(?,?,?,?,?,'owner')").bind(id(),orgId,email,ph.hash,ph.salt).run();
    }
    const defaults=Array.isArray(b.categories)?b.categories:[];
    const categoryStatements=defaults.slice(0,100).map(c=>env.DB.prepare("INSERT OR IGNORE INTO categories(organization_id,name) VALUES(?,?)").bind(orgId,String(c).slice(0,100)));
    if(categoryStatements.length) await env.DB.batch(categoryStatements);
    return json({organization_id:orgId,organization_name:orgName,api_token:apiToken,warning:"Store this token securely. It is shown only once."},201);
  }
  if(p==="/api/agents/enroll"&&req.method==="POST"){
    if(env.PUBLIC_ACCESS_ENABLED!=="true") return json({error:"Public extension enrollment is disabled"},403);
    const origin=req.headers.get("Origin");
    if(origin!=="https://websitelive.aisecureclouds.com") return json({error:"Enrollment is allowed only from the AISecure website"},403);
    const b=await body(req),installId=String(b.install_id||""),version=String(b.version||"").slice(0,40);
    if(!/^[0-9a-f-]{36}$/i.test(installId)) return json({error:"A valid extension install ID is required"},400);
    const ip=req.headers.get("CF-Connecting-IP")||"unknown",ipHash=await hash(ip),now=Math.floor(Date.now()/1000);
    const limit=await env.DB.prepare("SELECT window_started_at,attempts FROM agent_enrollment_limits WHERE ip_hash=?").bind(ipHash).first();
    if(limit&&limit.window_started_at>now-3600&&limit.attempts>=10) return json({error:"Too many extension enrollments from this network. Try again later."},429);
    await env.DB.prepare("INSERT INTO agent_enrollment_limits(ip_hash,window_started_at,attempts) VALUES(?,?,1) ON CONFLICT(ip_hash) DO UPDATE SET window_started_at=CASE WHEN agent_enrollment_limits.window_started_at<=? THEN excluded.window_started_at ELSE agent_enrollment_limits.window_started_at END,attempts=CASE WHEN agent_enrollment_limits.window_started_at<=? THEN 1 ELSE agent_enrollment_limits.attempts+1 END").bind(ipHash,now,now-3600,now-3600).run();
    const org=await env.DB.prepare("SELECT id FROM organizations ORDER BY created_at LIMIT 1").first();
    if(!org) return json({error:"Public workspace is not initialized"},503);
    let agent=await env.DB.prepare("SELECT id FROM agents WHERE install_id=?").bind(installId).first();
    if(!agent){
      const count=await env.DB.prepare("SELECT COUNT(*) n FROM agents WHERE organization_id=?").bind(org.id).first();
      if((count?.n||0)>=100) return json({error:"Public extension enrollment capacity has been reached"},429);
    }
    const agentId=agent?.id||id(),agentToken=token(32),tokenHash=await hash(agentToken);
    if(agent){
      await env.DB.prepare("UPDATE agents SET token_hash=?,version=?,status='online',last_seen_at=CURRENT_TIMESTAMP WHERE id=?").bind(tokenHash,version,agentId).run();
    }else{
      await env.DB.prepare("INSERT INTO agents(id,organization_id,name,token_hash,version,status,last_seen_at,install_id) VALUES(?,?,?,?,?,'online',CURRENT_TIMESTAMP,?)").bind(agentId,org.id,"AISecure Chrome Extension",tokenHash,version,installId).run();
    }
    return json({agent_id:agentId,agent_token:agentToken,organization_id:org.id},201);
  }
  if(p==="/api/agents/pair"&&req.method==="POST"){
    const b=await body(req),code=String(b.code||"").trim(),codeHash=await hash(code);
    const pair=await env.DB.prepare("SELECT organization_id FROM agent_pair_codes WHERE code_hash=? AND used_at IS NULL AND expires_at>?").bind(codeHash,Math.floor(Date.now()/1000)).first();
    if(!pair) return json({error:"Pairing code invalid or expired"},401);
    const agentId=id(),agentToken=token(32),name=String(b.agent_name||"Chrome agent").slice(0,100);
    await env.DB.batch([
      env.DB.prepare("UPDATE agent_pair_codes SET used_at=CURRENT_TIMESTAMP WHERE code_hash=?").bind(codeHash),
      env.DB.prepare("INSERT INTO agents(id,organization_id,name,token_hash,status,last_seen_at) VALUES(?,?,?,?, 'online',CURRENT_TIMESTAMP)").bind(agentId,pair.organization_id,name,await hash(agentToken))
    ]);
    return json({agent_id:agentId,agent_token:agentToken,organization_id:pair.organization_id},201);
  }
  // Deployment administration is deliberately independent of D1 so it remains available during D1 quota exhaustion.
  if(p==="/api/admin/deployments"){
    const supplied=req.headers.get("X-Admin-Key")||"";
    if(!env.DEPLOY_ADMIN_SECRET||!safeEqual(supplied,env.DEPLOY_ADMIN_SECRET))return json({error:"Administrator authentication required"},401);
    if(!env.GITHUB_DEPLOY_TOKEN||!env.DEPLOY_REPOSITORY)return json({error:"Deployment console is not configured. Set GITHUB_DEPLOY_TOKEN and DEPLOY_REPOSITORY Worker variables/secrets."},503);
    const gh=async(path,options={})=>fetch("https://api.github.com"+path,{...options,headers:{"Accept":"application/vnd.github+json","Authorization":"Bearer "+env.GITHUB_DEPLOY_TOKEN,"X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json",...(options.headers||{})}});
    if(req.method==="GET"){
      const [front,api]=await Promise.all(["deploy-website.yml","deploy-ztsa-cloud.yml"].map(async file=>{
        const response=await gh("/repos/"+env.DEPLOY_REPOSITORY+"/actions/workflows/"+file+"/runs?per_page=20&branch="+encodeURIComponent(env.DEPLOY_BRANCH||"cloud-saas-foundation"));
        const data=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error("GitHub deployment history unavailable ("+response.status+")");
        return (data.workflow_runs||[]).map(run=>({id:run.id,run_number:run.run_number,workflow:file,display_title:run.display_title||run.name,status:run.status,conclusion:run.conclusion,sha:((String(run.display_title||run.name||"").match(/[a-f0-9]{40}/i)||[])[0]||run.head_sha),branch:run.head_branch,created_at:run.created_at,updated_at:run.updated_at,url:run.html_url,rollback_supported:true}));
      }));
      return json({ok:true,deployments:[...front,...api].sort((a,b)=>b.created_at.localeCompare(a.created_at)).slice(0,30)});
    }
    if(req.method==="POST"){
      const b=await body(req),runId=Number(b.run_id);
      if(!Number.isSafeInteger(runId)||runId<=0)return json({error:"Select a valid deployment version first"},400);
      const detail=await gh("/repos/"+env.DEPLOY_REPOSITORY+"/actions/runs/"+runId);
      const run=await detail.json().catch(()=>({}));
      if(!detail.ok||run.status!=="completed"||run.conclusion!=="success")return json({error:"Only a successfully completed deployment can be rolled back"},409);
      const workflow=String(run.path||"").split("@")[0].split("/").pop();
      if(!["deploy-website.yml","deploy-ztsa-cloud.yml"].includes(workflow))return json({error:"This workflow is not an approved AISecure deployment"},403);
      const title=String(run.display_title||run.name||"");
      const targetSha=String((title.match(/[a-f0-9]{40}/i)||[])[0]||run.head_sha||"");
      if(!/^[a-f0-9]{40}$/i.test(targetSha))return json({error:"Deployment commit SHA is invalid"},400);
      const dispatch=await gh("/repos/"+env.DEPLOY_REPOSITORY+"/actions/workflows/"+workflow+"/dispatches",{method:"POST",body:JSON.stringify({ref:env.DEPLOY_BRANCH||"cloud-saas-foundation",inputs:{target_sha:targetSha,deployment_mode:"rollback"}})});
      if(!dispatch.ok){const error=await dispatch.json().catch(()=>({}));return json({error:"Rollback dispatch failed: "+(error.message||dispatch.status)},502);}
      return json({ok:true,workflow,target_sha:targetSha,message:"Rollback deployment queued. Monitor the new GitHub Actions run."},202);
    }
    return json({error:"Method not allowed"},405);
  }
  // Sentinel runner control channel. Legacy ARTEX token routes are intentionally disabled.
  if(p==="/api/artex/runner/next"||p==="/api/artex/runner/result")return json({error:"Legacy runner protocol disabled. Use the Sentinel lease protocol."},410);
  const sentinelRunnerPath=p==="/api/sentinel/runner/claim"||p==="/api/sentinel/runner/heartbeat"||p==="/api/sentinel/runner/result";
  if(sentinelRunnerPath){
    if(req.method!=="POST")return json({error:"Method not allowed"},405);
    const supplied=req.headers.get("X-SENTINEL-RUNNER-SECRET")||"",runnerId=req.headers.get("X-SENTINEL-RUNNER-ID")||"";
    if(!env.SENTINEL_RUNNER_SHARED_SECRET||!safeEqual(supplied,env.SENTINEL_RUNNER_SHARED_SECRET)||!/^[a-zA-Z0-9._-]{3,80}$/.test(runnerId))return json({error:"Runner authentication failed"},401);
    if(p==="/api/sentinel/runner/claim"){
      const now=Math.floor(Date.now()/1000);
      await env.DB.prepare("UPDATE artex_jobs SET status=CASE WHEN attempt_count>=3 THEN 'failed' ELSE 'queued' END,runner_id=NULL,claim_token_hash=NULL,lease_expires_at=NULL,completed_at=CASE WHEN attempt_count>=3 THEN CURRENT_TIMESTAMP ELSE completed_at END WHERE status IN ('claimed','running') AND lease_expires_at IS NOT NULL AND lease_expires_at<=?").bind(now).run();
      const candidate=await env.DB.prepare("SELECT id,organization_id,scope_id,target,profile,authorization_ref,ruleset_version,budget_json,attempt_count FROM artex_jobs WHERE status='queued' AND attempt_count<3 ORDER BY created_at LIMIT 1").first();
      if(!candidate)return json({item:null});
      const claimToken=token(32),claimHash=await hash(claimToken),now=Math.floor(Date.now()/1000),expires=now+60;
      const changed=await env.DB.prepare("UPDATE artex_jobs SET status='claimed',runner_id=?,claim_token_hash=?,lease_expires_at=?,attempt_count=attempt_count+1,started_at=COALESCE(started_at,CURRENT_TIMESTAMP) WHERE id=? AND status='queued' AND attempt_count<3").bind(runnerId,claimHash,expires,candidate.id).run();
      if(!changed.meta.changes)return json({item:null});
      const current=await env.DB.prepare("SELECT id,organization_id,scope_id,target,profile,authorization_ref,ruleset_version,budget_json,attempt_count FROM artex_jobs WHERE id=? AND runner_id=? AND claim_token_hash=? AND lease_expires_at=? AND status='claimed'").bind(candidate.id,runnerId,claimHash,expires).first();
      if(!current)return json({error:"Claim could not be verified"},409);
      const scope=await env.DB.prepare("SELECT id,target,status,authorization_confirmed FROM attack_scopes WHERE id=? AND organization_id=?").bind(current.scope_id,current.organization_id).first();
      if(!scope||scope.status!=="approved"||scope.authorization_confirmed!==1||scope.target!==current.target){
        await env.DB.prepare("UPDATE artex_jobs SET status='failed',result_json=?,completed_at=CURRENT_TIMESTAMP,claim_token_hash=NULL,lease_expires_at=NULL WHERE id=? AND runner_id=? AND claim_token_hash=?").bind(JSON.stringify({error:"Scope authorisation revalidation failed"}),current.id,runnerId,claimHash).run();
        return json({error:"Job scope authorisation is no longer valid"},403);
      }
      return json({item:current,claim_token:claimToken,lease_expires_at:expires});
    }
    const b=await body(req),jobId=String(b.job_id||"").slice(0,80),claimToken=String(b.claim_token||"");
    if(!jobId||!/^[a-f0-9]{64}$/i.test(claimToken))return json({error:"job_id and claim_token are required"},400);
    const claimHash=await hash(claimToken),now=Math.floor(Date.now()/1000);
    if(p==="/api/sentinel/runner/heartbeat"){
      const changed=await env.DB.prepare("UPDATE artex_jobs SET lease_expires_at=? WHERE id=? AND runner_id=? AND claim_token_hash=? AND status IN ('claimed','running') AND lease_expires_at>?").bind(now+60,jobId,runnerId,claimHash,now).run();
      if(!changed.meta.changes)return json({error:"Lease expired, invalid or no longer owned by this runner"},409);
      return json({ok:true,lease_expires_at:now+60});
    }
    const status=String(b.status||""),result=b.result;
    if(!["completed","failed"].includes(status)||!result||typeof result!=="object"||Array.isArray(result))return json({error:"A valid completed/failed result object is required"},400);
    const encoded=JSON.stringify(result);
    if(encoded.length>12000)return json({error:"Runner evidence exceeds the 12 KB limit"},413);
    const changed=await env.DB.prepare("UPDATE artex_jobs SET status=?,result_json=?,completed_at=CURRENT_TIMESTAMP,claim_token_hash=NULL,lease_expires_at=NULL WHERE id=? AND runner_id=? AND claim_token_hash=? AND status IN ('claimed','running') AND lease_expires_at>?").bind(status,encoded,jobId,runnerId,claimHash,now).run();
    if(!changed.meta.changes)return json({error:"Lease expired, invalid, replayed or no longer owned by this runner"},409);
    return json({ok:true});
  }
  const agentPaths=p.startsWith("/api/agent/");
  let identity;
  if(agentPaths){
    identity=await auth(req,env,"agent");
  }else if(p.startsWith("/api/attack-")){
    // External Attack Surface requires a real authenticated organisation user even while legacy public workspace mode is enabled.
    identity=await auth(req,env,"org");
  }else if(env.PUBLIC_ACCESS_ENABLED==="true"){
    const publicOrg=await getPublicWorkspace(req,env);
    if(!publicOrg) return json({error:"Public workspace is not initialized. Run the one-time organization bootstrap first."},503);
    identity={id:publicOrg.id,organization_id:publicOrg.id,name:publicOrg.name,role:"owner",public:true};
  }else{
    identity=await auth(req,env,"org");
  }
  if(!identity) return json({error:"Unauthorized"},401);
  if(identity.role==="bootstrap"&&!(p==="/api/inventory/import"&&req.method==="POST")) return json({error:"Legacy bootstrap token is restricted to inventory import"},403);
  if(identity.email&&req.method!=="GET"&&req.method!=="HEAD"&&req.method!=="OPTIONS"){
    const rawRole=String(identity.role||"viewer").toLowerCase();
    const role=({owner:"admin",admin:"admin",security_reviewer:"security_reviewer",analyst:"auditor",auditor:"auditor",viewer:"viewer"})[rawRole]||"viewer";
    const auditorWrites=["/api/jobs","/api/jobs/stop","/api/results/manual"];
    const reviewerWrites=[...auditorWrites,"/api/inventory/import","/api/inventory/move","/api/policies","/api/exceptions","/api/categories","/api/attack-scopes","/api/attack-scans","/api/attack-intelligence","/api/attack-simulation","/api/attack-artex/jobs"];
    if(role==="viewer"||(role==="auditor"&&!auditorWrites.includes(p))||(role==="security_reviewer"&&!reviewerWrites.includes(p))) return json({error:"Your organization role does not permit this action"},403);
  }
  const orgId=identity.organization_id||identity.id;

  // AISecure ARTEX adapter: queue fixed safe profiles for an isolated runner.
  if(p==="/api/attack-artex/jobs"&&req.method==="POST"){
    if(!["owner","admin","security_reviewer"].includes(String(identity.role||"").toLowerCase()))return json({error:"Owner, Admin or Security Reviewer required"},403);
    const b=await body(req),scopeId=String(b.scope_id||"").slice(0,80),profile=String(b.profile||""),authorizationRef=String(b.authorization_ref||"").trim().slice(0,240);
    if(!["passive_recon","web_posture","detection_validation","banking_tabletop"].includes(profile))return json({error:"Select an approved safe test profile"},400);
    if(authorizationRef.length<8)return json({error:"Written authorisation reference is required"},400);
    const scope=await env.DB.prepare("SELECT id,target,status,authorization_confirmed FROM attack_scopes WHERE id=? AND organization_id=?").bind(scopeId,orgId).first();
    if(!scope||scope.status!=="approved"||scope.authorization_confirmed!==1)return json({error:"Target is not an approved, explicitly authorised EASM scope"},403);
    const jobId=id();
    await env.DB.prepare("INSERT INTO artex_jobs(id,organization_id,scope_id,target,profile,authorization_ref,budget_json,created_by) VALUES(?,?,?,?,?,?,?,?)").bind(jobId,orgId,scope.id,scope.target,profile,authorizationRef,JSON.stringify({max_duration_seconds:120,max_requests:10,max_concurrency:1}),identity.email||identity.id||"reviewer").run();
    return json({ok:true,job_id:jobId,status:"queued",profile,target:scope.target,runner_configured:!!env.SENTINEL_RUNNER_SHARED_SECRET},201);
  }
  if(p==="/api/attack-artex/jobs"&&req.method==="GET"){
    if(!["owner","admin","security_reviewer"].includes(String(identity.role||"").toLowerCase()))return json({error:"Owner, Admin or Security Reviewer required"},403);
    const rows=await env.DB.prepare("SELECT id,scope_id,target,profile,status,authorization_ref,ruleset_version,result_json,created_at,started_at,completed_at FROM artex_jobs WHERE organization_id=? ORDER BY created_at DESC LIMIT 50").bind(orgId).all();
    return json({jobs:rows.results,runner_configured:!!env.SENTINEL_RUNNER_SHARED_SECRET});
  }
  // External Attack Surface — organisation-scoped, non-destructive checks.
  const attackRole=String(identity.role||"").toLowerCase();
  if(p.startsWith("/api/attack-")&&!agentPaths&&!identity.public&&!["owner","admin","security_reviewer"].includes(attackRole))
    return json({error:"An authenticated Owner, Admin or Security Reviewer is required for External Attack Surface."},403);
  if(p==="/api/attack-surface"&&req.method==="GET"&&!agentPaths){
    const scopes=await env.DB.prepare("SELECT id,target,target_type,status,created_at FROM attack_scopes WHERE organization_id=? AND status='approved' ORDER BY created_at DESC LIMIT 500").bind(orgId).all();
    const scans=await env.DB.prepare("SELECT s.id,s.mode,s.target_mode,s.status,s.total_targets,s.completed_targets,s.created_at,s.completed_at,(SELECT COUNT(*) FROM attack_findings f WHERE f.scan_id=s.id AND f.organization_id=s.organization_id) finding_count FROM attack_scans s WHERE s.organization_id=? ORDER BY s.created_at DESC LIMIT 100").bind(orgId).all();
    const assets=await env.DB.prepare("SELECT a.id,a.scope_id,a.asset,a.asset_type,a.discovery_source,a.last_observed_at,a.metadata_json,s.status scope_status FROM attack_assets a JOIN attack_scopes s ON s.id=a.scope_id WHERE a.organization_id=? ORDER BY a.last_observed_at DESC LIMIT 1000").bind(orgId).all();
    const findings=await env.DB.prepare("SELECT f.id,f.scan_id,f.title,f.severity,f.confidence,f.evidence_json,f.remediation,f.status,f.created_at,a.asset FROM attack_findings f JOIN attack_assets a ON a.id=f.asset_id WHERE f.organization_id=? ORDER BY CASE f.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END,f.created_at DESC LIMIT 500").bind(orgId).all();
    return json({scopes:scopes.results,assets:assets.results,scans:scans.results,findings:findings.results});
  }
  if(p==="/api/attack-scopes"&&req.method==="POST"&&!agentPaths){
    const b=await body(req),raw=Array.isArray(b.targets)?b.targets.slice(0,50):[];
    if(b.authorised!==true)return json({error:"Explicit authorisation confirmation is required."},400);
    if(!raw.length)return json({error:"Provide 1–50 authorised domain, public IP or API targets."},400);
    const isPublicIPv4=h=>{if(!/^\\d{1,3}(?:\\.\\d{1,3}){3}$/.test(h))return false;const n=h.split(".").map(Number);if(n.some(x=>x>255))return false;return !(n[0]===0||n[0]===10||n[0]===127||n[0]>=224||(n[0]===169&&n[1]===254)||(n[0]===172&&n[1]>=16&&n[1]<=31)||(n[0]===192&&n[1]===168));};
    const normalized=[];
    for(const item of raw){
      const target=String(item?.target||"").trim(),kind=String(item?.type||"").toLowerCase();
      if(target.length>2048)return json({error:"A target exceeds the 2048 character limit."},400);
      if(kind==="api"){
        let u;try{u=new URL(target);}catch{return json({error:"Invalid API URL: "+target},400);}
        if(!["https:","http:"].includes(u.protocol)||u.username||u.password||u.hostname==="localhost"||u.hostname.endsWith(".local")||u.hostname.endsWith(".internal")||u.hostname.endsWith(".localhost")||u.hostname.endsWith(".test")||!u.hostname.includes(".")||/^\\d/.test(u.hostname)&&!isPublicIPv4(u.hostname))return json({error:"Only public HTTP/HTTPS API URLs are allowed: "+target},400);
        normalized.push({target:u.href,type:"api"});
      }else if(kind==="ip"){
        if(!isPublicIPv4(target))return json({error:"Only public IPv4 addresses are supported; private, loopback, reserved and invalid IPs are rejected."},400);
        normalized.push({target,type:"ip"});
      }else if(kind==="domain"){
        const host=target.toLowerCase().replace(/\.$/,"");
        if(host.length>253||!host.includes(".")||!host.split(".").every(x=>/^(?!-)[a-z0-9-]{1,63}(?<!-)$/.test(x))||["localhost","local","internal","test"].includes(host))return json({error:"Invalid public domain: "+target},400);
        normalized.push({target:host,type:"domain"});
      }else return json({error:"Unsupported target type. Use domain, ip or api."},400);
    }
    const unique=[...new Map(normalized.map(x=>[x.target,x])).values()];
    let created=0;
    for(const x of unique){
      const exists=await env.DB.prepare("SELECT id FROM attack_scopes WHERE organization_id=? AND target=?").bind(orgId,x.target).first();
      if(exists)continue;
      const scopeId=id();
      await env.DB.prepare("INSERT INTO attack_scopes(id,organization_id,target,target_type,authorization_confirmed,created_by) VALUES(?,?,?,?,1,?)").bind(scopeId,orgId,x.target,x.type,identity.email||identity.name||"authorised-workspace-user").run();
      created++;
    }
    await env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,after_json) VALUES(?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||identity.name||"workspace-user",identity.role||"workspace","ATTACK_SCOPE_REGISTERED","attack_scope",JSON.stringify({count:created,target_types:[...new Set(unique.map(x=>x.type))]})).run();
    return json({ok:true,created,duplicates:unique.length-created,message:"Authorised targets registered. Existing URL Inventory and audit records were not changed."},201);
  }
  if(p==="/api/attack-scans"&&req.method==="POST"&&!agentPaths){
    const b=await body(req);
    if(b.authorised!==true)return json({error:"Confirm that all registered targets remain in your authorised testing scope."},400);
    if(b.mode!=="both"||b.target_mode!=="both")return json({error:"This workspace is configured for Both mode and Both target types."},400);
    const scopes=await env.DB.prepare("SELECT id,target,target_type FROM attack_scopes WHERE organization_id=? AND authorization_confirmed=1 ORDER BY created_at DESC LIMIT 20").bind(orgId).all();
    if(!scopes.results.length)return json({error:"Register authorised targets before starting an assessment."},400);
    const scanId=id(),started=new Date().toISOString(),findings=[],assetRows=[];
    const isPrivateIPv4=h=>{if(!/^\\d{1,3}(?:\\.\\d{1,3}){3}$/.test(h))return false;const n=h.split(".").map(Number);return n.some(x=>x>255)||n[0]===0||n[0]===10||n[0]===127||n[0]>=224||(n[0]===169&&n[1]===254)||(n[0]===172&&n[1]>=16&&n[1]<=31)||(n[0]===192&&n[1]===168);};
    const isPrivateIPv6=h=>{const v=String(h||"").toLowerCase();return v==="::"||v==="::1"||v.startsWith("fc")||v.startsWith("fd")||v.startsWith("fe80:")||v.startsWith("ff")||v.startsWith("2001:db8:");};
    const dnsLookup=async(host,type)=>{try{const r=await fetch("https://cloudflare-dns.com/dns-query?name="+encodeURIComponent(host)+"&type="+type,{headers:{Accept:"application/dns-json"},signal:AbortSignal.timeout(5000)});if(!r.ok)return [];const d=await r.json();return (d.Answer||[]).map(x=>String(x.data||"")).filter(Boolean).slice(0,20);}catch{return [];}};
    const certificateTransparency=async(host)=>{try{const r=await fetch("https://crt.sh/?q=%25."+encodeURIComponent(host)+"&output=json",{headers:{"Accept":"application/json","User-Agent":"AISecure-EASM-Passive-Discovery/1.0"},signal:AbortSignal.timeout(8000)});if(!r.ok)return [];const rows=await r.json();const names=new Set();for(const row of (Array.isArray(rows)?rows.slice(0,1500):[])){for(const raw of String(row.name_value||"").split(/\r?\n/)){const name=raw.trim().toLowerCase().replace(/^\*\./,"").replace(/\.$/,"");if(name===host||name.endsWith("."+host))names.add(name);if(names.size>=100)break;}if(names.size>=100)break;}return [...names].sort();}catch{return [];}};
    for(const s of scopes.results){
      let hostname=s.target,probeUrl=s.target_type==="api"?s.target:(s.target_type==="ip"?"https://"+s.target:"https://"+s.target),dns={A:[],AAAA:[],CNAME:[],MX:[],NS:[],TXT:[],CAA:[],DMARC:[]},http=null,ctSubdomains=[];
      if(s.target_type==="api"){try{hostname=new URL(s.target).hostname;}catch{}}
      if(s.target_type!=="ip"){
        const types=["A","AAAA","CNAME","MX","NS","TXT","CAA"];
        const values=await Promise.all(types.map(type=>dnsLookup(hostname,type)));
        dns=Object.fromEntries(types.map((type,index)=>[type,values[index]]));
        dns.DMARC=await dnsLookup("_dmarc."+hostname,"TXT");
        if(s.target_type==="domain")ctSubdomains=await certificateTransparency(hostname);
        if(dns.A.some(isPrivateIPv4)||dns.AAAA.some(isPrivateIPv6)) {http={error:"DNS resolved to a private or reserved IP address; HTTP probe skipped."};}
      }
      if(!http){
        try{
          const u=new URL(probeUrl);if(!["https:","http:"].includes(u.protocol)||isPrivateIPv4(u.hostname))throw new Error("Private or unsupported destination rejected.");
          const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000);
          try{const response=await fetch(u.href,{method:"HEAD",redirect:"manual",signal:controller.signal,headers:{"User-Agent":"AISecure-External-Exposure-Check/1.0"}});http={status:response.status,ok:response.status>0,headers:{server:response.headers.get("server"),strict_transport_security:response.headers.get("strict-transport-security"),content_security_policy:response.headers.get("content-security-policy"),x_content_type_options:response.headers.get("x-content-type-options"),x_frame_options:response.headers.get("x-frame-options")}};}finally{clearTimeout(timer);}
        }catch(e){http={error:e?.name==="AbortError"?"Probe timed out":String(e?.message||"HTTP probe failed").slice(0,200)};}
      }
      const assetId=id(),metadata={dns,http,certificate_transparency_subdomains:ctSubdomains,probe_type:"single-hop HTTP HEAD; redirects not followed; discovered subdomains are passive-only and not probed",tested_at:started};
      assetRows.push({id:assetId,scope_id:s.id,asset:s.target,asset_type:s.target_type,metadata_json:JSON.stringify(metadata)});
      for(const discovered of ctSubdomains){if(discovered===hostname)continue;assetRows.push({id:id(),scope_id:s.id,asset:discovered,asset_type:"subdomain",metadata_json:JSON.stringify({discovery_source:"certificate-transparency",parent_domain:hostname,probe_status:"not_probed",tested_at:started})});}
      if(s.target_type==="domain"&&!dns.A.length&&!dns.AAAA.length)findings.push({asset_id:assetId,title:"No public A/AAAA DNS answer observed",severity:"low",confidence:"potential",evidence_json:JSON.stringify({hostname,dns}),remediation:"Verify authoritative DNS records and confirm whether the domain is intentionally inactive."});
      if(s.target_type==="domain"&&!dns.TXT.some(x=>/^v=spf1(?:\s|$)/i.test(x)))findings.push({asset_id:assetId,title:"SPF record not observed",severity:"medium",confidence:"potential",evidence_json:JSON.stringify({hostname,txt_records:dns.TXT}),remediation:"Review authorised mail senders and publish a correctly scoped SPF record. Avoid multiple SPF records and validate legitimate mail flows before enforcement."});
      if(s.target_type==="domain"&&!dns.DMARC.length)findings.push({asset_id:assetId,title:"DMARC record not observed",severity:"medium",confidence:"potential",evidence_json:JSON.stringify({hostname,dmarc_records:dns.DMARC}),remediation:"Publish a DMARC record beginning with monitoring (p=none), review aggregate reports, then consider quarantine/reject after confirming all legitimate senders."});
      if(http?.status&&probeUrl.startsWith("http://"))findings.push({asset_id:assetId,title:"Target responds over unencrypted HTTP",severity:"medium",confidence:"confirmed",evidence_json:JSON.stringify({probeUrl,status:http.status}),remediation:"Enforce HTTPS and configure an HTTP-to-HTTPS redirect after validating application dependencies."});
      if(http?.status&&probeUrl.startsWith("https://")&&!http.headers.strict_transport_security)findings.push({asset_id:assetId,title:"HSTS response header not observed",severity:"low",confidence:"potential",evidence_json:JSON.stringify({probeUrl,status:http.status,headers:http.headers}),remediation:"Review HSTS applicability and deploy an appropriate Strict-Transport-Security policy after validating subdomain readiness."});
      if(http?.status&&!http.headers.content_security_policy)findings.push({asset_id:assetId,title:"Content Security Policy header not observed",severity:"low",confidence:"potential",evidence_json:JSON.stringify({probeUrl,status:http.status,header:"Content-Security-Policy",observed:null}),remediation:"Review whether the application should enforce a Content-Security-Policy. Start with report-only mode, tune allowed sources, then enforce without breaking business workflows."});
      if(http?.status&&!http.headers.x_content_type_options)findings.push({asset_id:assetId,title:"X-Content-Type-Options header not observed",severity:"low",confidence:"potential",evidence_json:JSON.stringify({probeUrl,status:http.status,header:"X-Content-Type-Options",observed:null}),remediation:"Set X-Content-Type-Options: nosniff on applicable web responses and validate compatibility."});
      if(http?.status&&!http.headers.x_frame_options&&!(http.headers.content_security_policy||"").toLowerCase().includes("frame-ancestors"))findings.push({asset_id:assetId,title:"Clickjacking protection header not observed",severity:"low",confidence:"potential",evidence_json:JSON.stringify({probeUrl,status:http.status,headers:{x_frame_options:null,content_security_policy:http.headers.content_security_policy||null}}),remediation:"For pages that should not be embedded, configure CSP frame-ancestors (preferred) or X-Frame-Options, and allow only required trusted framing origins."});
      if(http?.error)findings.push({asset_id:assetId,title:"HTTP exposure check could not be completed",severity:"info",confidence:"not_verified",evidence_json:JSON.stringify({error:http.error,dns}),remediation:"Verify DNS, network reachability and whether the endpoint intentionally blocks HEAD requests; retest with an approved GET health endpoint if appropriate."});
    }
    await env.DB.prepare("INSERT INTO attack_scans(id,organization_id,mode,target_mode,status,total_targets,completed_targets,summary_json,created_by,completed_at) VALUES(?,?,?,?,'completed',?,?,?, ?,CURRENT_TIMESTAMP)").bind(scanId,orgId,"both","both",scopes.results.length,scopes.results.length,JSON.stringify({finding_count:findings.length,check_type:"passive DNS, DMARC/SPF, certificate-transparency and single-hop HTTP HEAD security-header assessment"}),identity.email||identity.name||"workspace-user").run();
    for(const a of assetRows){
      const prior=await env.DB.prepare("SELECT id,metadata_json FROM attack_assets WHERE organization_id=? AND asset=?").bind(orgId,a.asset).first();
      if(prior){
        let before={},after={};try{before=JSON.parse(prior.metadata_json||"{}");after=JSON.parse(a.metadata_json||"{}");}catch{}
        const oldA=(before.dns?.A||[]).slice().sort().join(","),newA=(after.dns?.A||[]).slice().sort().join(",");
        if(oldA&&newA&&oldA!==newA)findings.push({asset_id:a.id,title:"Behavioural correlation: public DNS A-record set changed",severity:"medium",confidence:"confirmed",evidence_json:JSON.stringify({previous:before.dns?.A||[],current:after.dns?.A||[],observed_at:started}),remediation:"Validate the DNS change against an approved change record and confirm that new IP addresses belong to the expected hosting provider."});
        const oldStatus=before.http?.status||null,newStatus=after.http?.status||null;
        if(oldStatus&&newStatus&&oldStatus!==newStatus)findings.push({asset_id:a.id,title:"Behavioural correlation: HTTP response status changed",severity:"low",confidence:"confirmed",evidence_json:JSON.stringify({previous_status:oldStatus,current_status:newStatus,observed_at:started}),remediation:"Review application deployment, origin health, WAF and CDN changes around the observation time."});
      }
      await env.DB.prepare("INSERT INTO attack_assets(id,organization_id,scope_id,asset,asset_type,discovery_source,last_observed_at,metadata_json) VALUES(?,?,?,?,?,'authorised-scope-safe-probe',CURRENT_TIMESTAMP,?) ON CONFLICT(organization_id,asset) DO UPDATE SET last_observed_at=CURRENT_TIMESTAMP,metadata_json=excluded.metadata_json").bind(a.id,orgId,a.scope_id,a.asset,a.asset_type,a.metadata_json).run();
      const saved=await env.DB.prepare("SELECT id FROM attack_assets WHERE organization_id=? AND asset=?").bind(orgId,a.asset).first();
      for(const f of findings.filter(x=>x.asset_id===a.id))await env.DB.prepare("INSERT INTO attack_findings(id,organization_id,scan_id,asset_id,title,severity,confidence,evidence_json,remediation) VALUES(?,?,?,?,?,?,?,?,?)").bind(id(),orgId,scanId,saved.id,f.title,f.severity,f.confidence,f.evidence_json,f.remediation).run();
    }
    await env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,entity_id,after_json) VALUES(?,?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||identity.name||"workspace-user",identity.role||"workspace","ATTACK_SURFACE_SCAN_COMPLETED","attack_scan",scanId,JSON.stringify({targets:scopes.results.length,findings:findings.length,checks:"DNS and HTTP HEAD only"})).run();
    return json({ok:true,scan_id:scanId,status:"completed",targets:scopes.results.length,findings:findings.length,message:"Safe DNS and HTTP baseline assessment completed. This is not an exploit test or a full port scan."},201);
  }
  // EASM Phase 2: passive brand, breach and exposed-service intelligence.
  if(p==="/api/attack-intelligence"&&req.method==="POST"&&!agentPaths){
    const b=await body(req);
    if(b.authorised!==true)return json({error:"Confirm that intelligence checks are within your authorised scope."},400);
    const scopes=await env.DB.prepare("SELECT id,target,target_type FROM attack_scopes WHERE organization_id=? AND authorization_confirmed=1 ORDER BY created_at DESC LIMIT 50").bind(orgId).all();
    const assets=await env.DB.prepare("SELECT id,scope_id,asset,asset_type,metadata_json FROM attack_assets WHERE organization_id=? ORDER BY last_observed_at DESC LIMIT 500").bind(orgId).all();
    if(!scopes.results.length)return json({error:"Register authorised domains or public IPs first."},400);
    const scanId=id(),findings=[],sources={openphish:"not_checked",hibp:env.HIBP_API_KEY?"configured":"not_configured",shodan:env.SHODAN_API_KEY?"configured":"not_configured"};
    const dns=async(host)=>{try{const r=await fetch("https://cloudflare-dns.com/dns-query?name="+encodeURIComponent(host)+"&type=A",{headers:{Accept:"application/dns-json"},signal:AbortSignal.timeout(4500)});if(!r.ok)return[];const d=await r.json();return(d.Answer||[]).map(x=>String(x.data||"")).filter(x=>/^\d{1,3}(?:\.\d{1,3}){3}$/.test(x)).slice(0,5);}catch{return[];}};
    let feedHosts=new Set();
    try{const r=await fetch("https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt",{signal:AbortSignal.timeout(8000),headers:{"User-Agent":"AISecure-EASM-Threat-Intel/1.0"}});if(r.ok){const txt=await r.text();feedHosts=new Set(txt.split(/\r?\n/).slice(0,100000).map(line=>{try{return new URL(line.trim()).hostname.toLowerCase();}catch{return"";}}).filter(Boolean));sources.openphish="available";}else sources.openphish="unavailable";}catch{sources.openphish="unavailable";}
    const candidateSet=new Set();
    for(const s of scopes.results.filter(x=>x.target_type==="domain")){
      const labels=s.target.split("."),root=labels[0],suffix=labels.slice(1).join(".");
      if(root.length<4)continue;
      const variants=new Set();
      variants.add(root.slice(0,1)+"-"+root.slice(1));
      variants.add(root+"-secure");variants.add("secure-"+root);
      variants.add(root+"-login");variants.add(root+"support");
      for(let i=1;i<Math.min(root.length-1,6);i++)variants.add(root.slice(0,i)+root.slice(i+1));
      for(const v of variants){const host=(v+"."+suffix).toLowerCase();if(host!==s.target&&host.length<=253)candidateSet.add(JSON.stringify({host,parent:s.target,scope_id:s.id}));}
    }
    const candidates=[...candidateSet].slice(0,100).map(x=>JSON.parse(x));
    for(const item of candidates){
      const ips=await dns(item.host);if(!ips.length)continue;
      const asset=assets.results.find(x=>x.scope_id===item.scope_id);
      if(feedHosts.has(item.host)){
        if(asset)findings.push({asset_id:asset.id,title:"Lookalike domain matched OpenPhish feed",severity:"high",confidence:"confirmed",evidence_json:JSON.stringify({candidate_domain:item.host,parent_domain:item.parent,feed:"OpenPhish public feed",dns_a:ips}),remediation:"Escalate to brand protection and registrar/hosting abuse channels. Validate ownership and preserve feed evidence before takedown."});
      }else if(asset){
        findings.push({asset_id:asset.id,title:"Potential brand-impersonation domain resolves in public DNS",severity:"medium",confidence:"potential",evidence_json:JSON.stringify({candidate_domain:item.host,parent_domain:item.parent,dns_a:ips,source:"AISecure passive DNS typo-pattern heuristic",note:"Candidate only; ownership and malicious intent are not verified."}),remediation:"Manually verify the domain, certificate, page content and ownership. Do not classify as phishing solely because it resolves."});
      }
    }
    if(sources.openphish==="available"){
      for(const s of scopes.results){const host=s.target_type==="api"?(()=>{try{return new URL(s.target).hostname;}catch{return"";}})():s.target;if(feedHosts.has(host)){const asset=assets.results.find(x=>x.scope_id===s.id);if(asset)findings.push({asset_id:asset.id,title:"Authorised target appears in OpenPhish feed",severity:"critical",confidence:"confirmed",evidence_json:JSON.stringify({host,feed:"OpenPhish public feed",observed_at:new Date().toISOString()}),remediation:"Immediately validate whether the target is compromised or misclassified. Engage incident response and the feed provider; do not take destructive action based only on one feed."});}}
    }
    if(env.HIBP_API_KEY){
      for(const s of scopes.results.filter(x=>x.target_type==="domain").slice(0,10)){
        const asset=assets.results.find(x=>x.scope_id===s.id);if(!asset)continue;
        try{const r=await fetch("https://haveibeenpwned.com/api/v3/breacheddomain/"+encodeURIComponent(s.target),{headers:{"hibp-api-key":env.HIBP_API_KEY,"user-agent":"AISecure-EASM-Exposure-Intelligence/1.0"},signal:AbortSignal.timeout(7000)});if(r.ok){const rows=await r.json();const count=Array.isArray(rows)?rows.length:0;if(count)findings.push({asset_id:asset.id,title:"Breach-exposed email identities reported for domain",severity:"high",confidence:"confirmed",evidence_json:JSON.stringify({domain:s.target,exposed_identity_count:count,source:"Have I Been Pwned domain search",raw_email_addresses_stored:false}),remediation:"Use the verified-domain breach portal to review affected identities securely. Force password resets where appropriate, revoke active sessions, enforce MFA and investigate reused credentials. AISecure does not store email addresses or passwords."});}else if(r.status===404)sources.hibp="no_domain_breach_records_returned";else if(r.status===401||r.status===403)sources.hibp="configured_but_domain_verification_or_access_required";else sources.hibp="temporarily_unavailable";}catch{sources.hibp="temporarily_unavailable";}
      }
    }
    if(env.SHODAN_API_KEY){
      const ips=[...new Set(assets.results.flatMap(a=>{try{return JSON.parse(a.metadata_json||"{}").dns?.A||[];}catch{return[];}}))].slice(0,10);
      for(const ip of ips){const asset=assets.results.find(a=>{try{return(JSON.parse(a.metadata_json||"{}").dns?.A||[]).includes(ip);}catch{return false;}});if(!asset)continue;
        try{const r=await fetch("https://api.shodan.io/shodan/host/"+encodeURIComponent(ip)+"?key="+encodeURIComponent(env.SHODAN_API_KEY),{signal:AbortSignal.timeout(7000)});if(r.ok){const d=await r.json(),ports=Array.isArray(d.ports)?d.ports:[];if(ports.length)findings.push({asset_id:asset.id,title:"Publicly indexed network services observed by Shodan",severity:ports.some(p=>[21,23,445,3389,5900,6379,9200].includes(p))?"high":"medium",confidence:"confirmed",evidence_json:JSON.stringify({ip,ports,hostnames:(d.hostnames||[]).slice(0,20),source:"Shodan host search",indexed_not_live_verified:true}),remediation:"Verify each exposed service against approved network architecture. Restrict unnecessary services, enforce source allowlists and MFA, patch exposed software, and confirm with the infrastructure owner."});}else sources.shodan="temporarily_unavailable";}catch{sources.shodan="temporarily_unavailable";}
      }
    }
    await env.DB.prepare("INSERT INTO attack_scans(id,organization_id,mode,target_mode,status,total_targets,completed_targets,summary_json,created_by,completed_at) VALUES(?,?, 'both','both','completed',?,?,?, ?,CURRENT_TIMESTAMP)").bind(scanId,orgId,scopes.results.length,scopes.results.length,JSON.stringify({phase:"intelligence",sources,findings:findings.length}),identity.email||identity.name||"workspace-user").run();
    for(const f of findings)await env.DB.prepare("INSERT INTO attack_findings(id,organization_id,scan_id,asset_id,title,severity,confidence,evidence_json,remediation) VALUES(?,?,?,?,?,?,?,?,?)").bind(id(),orgId,scanId,f.asset_id,f.title,f.severity,f.confidence,f.evidence_json,f.remediation).run();
    await env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,entity_id,after_json) VALUES(?,?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||identity.name||"workspace-user",identity.role||"workspace","ATTACK_INTELLIGENCE_RUN","attack_scan",scanId,JSON.stringify({sources,findings:findings.length})).run();
    return json({ok:true,scan_id:scanId,findings:findings.length,sources,brand_candidates_checked:candidates.length,message:"Passive threat-intelligence correlation completed. Candidate domains require analyst validation."},201);
  }
  if(p==="/api/attack-simulation"&&req.method==="POST"&&!agentPaths){
    const b=await body(req);
    if(b.authorised!==true)return json({error:"Confirm that this simulation applies only to your authorised assets."},400);
    const scopes=await env.DB.prepare("SELECT id,target,target_type FROM attack_scopes WHERE organization_id=? AND status='approved' ORDER BY created_at DESC LIMIT 50").bind(orgId).all();
    const assets=await env.DB.prepare("SELECT id,scope_id,asset FROM attack_assets WHERE organization_id=? ORDER BY last_observed_at DESC LIMIT 500").bind(orgId).all();
    if(!scopes.results.length)return json({error:"Register at least one authorised target before running a control simulation."},400);
    const controls=b.controls||{};
    const checks=[
      {key:"firewall_default_deny",title:"Firewall policy bypass",severity:"high",detail:"Default-deny inbound policy and explicit service-port approvals were not confirmed.",fix:"Review inbound firewall rules, remove broad any/any exposure, and allow only business-required ports from approved sources."},
      {key:"firewall_source_allowlist",title:"Network access and exposed services",severity:"high",detail:"Source allowlists and administrative service exposure were not confirmed.",fix:"Restrict management interfaces to approved VPN or zero-trust source ranges; review exposed services and remove unused listeners."},
      {key:"ddos_resilience",title:"DDoS and volumetric disruption",severity:"high",detail:"Upstream mitigation, CDN/origin shielding and response readiness were not confirmed.",fix:"Verify provider-side L3/L4 and L7 DDoS protection, origin IP shielding, capacity plans and escalation runbooks."},
      {key:"dns_security",title:"DNS hijack and spoofing",severity:"high",detail:"DNSSEC, registrar protections and DNS change monitoring were not confirmed.",fix:"Enable DNSSEC where supported, registrar/registry lock, MFA, restricted DNS change roles and out-of-band change alerts."},
      {key:"tls_security",title:"TLS downgrade and weak encryption",severity:"medium",detail:"Modern TLS policy, certificate lifecycle and HSTS were not confirmed.",fix:"Disable obsolete TLS versions and weak ciphers, automate certificate renewal and enforce HSTS after validation."},
      {key:"waf_managed_rules",title:"SQL injection and XSS protection",severity:"high",detail:"WAF managed rules, secure input handling and virtual patching were not confirmed.",fix:"Enable maintained WAF rules, parameterised queries, contextual output encoding and safe staging validation."},
      {key:"csrf_ssrf_protection",title:"CSRF and SSRF protection",severity:"high",detail:"CSRF protections and server-side outbound destination restrictions were not confirmed.",fix:"Use anti-CSRF tokens and SameSite cookies; apply strict outbound allowlists and block cloud metadata access from untrusted workloads."},
      {key:"api_security",title:"API abuse and broken access control",severity:"high",detail:"API object-level authorisation, schema validation and token controls were not confirmed.",fix:"Enforce server-side object-level authorisation, short-lived scoped tokens, schema validation, inventory and API gateway monitoring."},
      {key:"rate_limiting",title:"Bot and automated request abuse",severity:"medium",detail:"Per-IP, per-account and per-endpoint rate limits were not confirmed.",fix:"Apply layered rate limits, bot management, adaptive challenges and alerts; tune thresholds against normal traffic baselines."},
      {key:"phishing_url_protection",title:"Phishing and malicious URL",severity:"high",detail:"Email security, URL reputation and click-time protection were not confirmed.",fix:"Enable SPF, DKIM and DMARC, URL reputation and time-of-click protection, attachment sandboxing and user reporting."},
      {key:"password_spraying",title:"Password spraying",severity:"critical",detail:"Identity protections and detection for low-and-slow password-spray patterns were not confirmed.",fix:"Enforce phishing-resistant MFA, smart lockout, risk-based sign-in controls, IP and ASN anomaly detection, and alerts for distributed low-volume failures. Do not attempt real passwords."},
      {key:"credential_stuffing",title:"Credential stuffing",severity:"critical",detail:"Controls against automated reuse of previously exposed credentials were not confirmed.",fix:"Use breached-password screening, bot management, adaptive rate limits, session-risk analysis, MFA and credential-reset workflows. Do not test real credentials."},
      {key:"mfa_fatigue",title:"MFA fatigue and push bombing",severity:"high",detail:"Number matching and phishing-resistant MFA protections were not confirmed.",fix:"Use phishing-resistant MFA or number matching, limit repeated prompts, alert on push fatigue and train users to report unexpected prompts."},
      {key:"bec_protection",title:"Business email compromise",severity:"high",detail:"Domain authentication and payment-change verification controls were not confirmed.",fix:"Configure DMARC enforcement after monitoring, SPF and DKIM; alert on suspicious mailbox rules and verify payment changes out of band."},
      {key:"malware_ransomware",title:"Malware and ransomware",severity:"critical",detail:"Endpoint prevention, containment and recoverability controls were not confirmed.",fix:"Verify EDR coverage, tamper protection, application control, network isolation playbooks and immutable offline backups with tested recovery."},
      {key:"cloud_iam",title:"Cloud misconfiguration and privilege escalation",severity:"critical",detail:"Least privilege, privileged role governance and public resource checks were not confirmed.",fix:"Review IAM assignments, remove standing privileges, enforce just-in-time access, monitor role changes and block unintended public storage."},
      {key:"data_exfiltration",title:"Data exfiltration",severity:"high",detail:"Sensitive data egress monitoring and DLP controls were not confirmed.",fix:"Classify sensitive data, enforce DLP and egress policies, monitor bulk downloads and unusual destinations, and encrypt data at rest and in transit."},
      {key:"lateral_movement",title:"Lateral movement and internal spread",severity:"high",detail:"Segmentation and privileged endpoint monitoring were not confirmed.",fix:"Segment networks, restrict east-west administration, use separate privileged accounts and monitor remote service, remote logon and credential-access indicators."},
      {key:"supply_chain",title:"Software supply-chain compromise",severity:"high",detail:"Dependency integrity, build provenance and vendor access controls were not confirmed.",fix:"Pin and scan dependencies, generate SBOMs, sign build artifacts, protect CI/CD secrets and review third-party access."},
      {key:"secrets_exposure",title:"Secrets and key exposure",severity:"critical",detail:"Secret scanning, vault governance and key rotation were not confirmed.",fix:"Use managed secret vaults, scan repositories and build logs, apply least-privilege access, rotate exposed keys and audit secret retrieval."},
      {key:"network_segmentation",title:"Network segmentation failure",severity:"high",detail:"Isolation between user, server, management and sensitive-data zones was not confirmed.",fix:"Document trust zones, deny unnecessary east-west paths, restrict management planes and periodically review segmentation rules."},
      {key:"vpn_ztna_access",title:"VPN and Zero Trust access control",severity:"high",detail:"Device posture, conditional access and least-privilege remote access were not confirmed.",fix:"Require managed-device posture, phishing-resistant MFA, conditional access and per-application access; remove broad network-level access."},
      {key:"network_detection",title:"Network threat detection coverage",severity:"medium",detail:"IDS/IPS telemetry, alert delivery and escalation ownership were not confirmed.",fix:"Verify sensor coverage, log forwarding, detection health, alert routing and documented escalation with periodic tabletop exercises."},
      {key:"auth_session",title:"Authentication and session security",severity:"high",detail:"Session lifecycle, secure cookie attributes and logout invalidation were not confirmed.",fix:"Use Secure, HttpOnly and SameSite cookies, rotate session identifiers after authentication, enforce idle and absolute expiry, and invalidate sessions on logout and risk events."},
      {key:"file_upload_security",title:"Unsafe file upload controls",severity:"high",detail:"Upload validation, malware scanning and storage isolation were not confirmed.",fix:"Allowlist file types, verify content signatures, scan uploads, enforce size limits, rename stored objects and keep uploads outside executable web paths."},
      {key:"security_headers_cors",title:"Security headers and CORS policy",severity:"medium",detail:"Browser security headers and restrictive cross-origin policy were not confirmed.",fix:"Review CSP, HSTS, frame-ancestors, nosniff and referrer policy; allow only required trusted CORS origins and methods."},
      {key:"oauth_consent",title:"OAuth consent and malicious application risk",severity:"high",detail:"Application consent governance and risky OAuth permission monitoring were not confirmed.",fix:"Restrict user consent, require admin approval for high-risk permissions, verify publishers, review grants and alert on new high-privilege app permissions."},
      {key:"privileged_access",title:"Privileged account misuse",severity:"critical",detail:"Privileged access approval, just-in-time elevation and session auditing were not confirmed.",fix:"Use PAM and just-in-time elevation, separate admin identities, require strong MFA, record privileged sessions and review role assignments."},
      {key:"service_account_governance",title:"Service account governance",severity:"high",detail:"Service account ownership, interactive sign-in restrictions and credential rotation were not confirmed.",fix:"Assign accountable owners, deny interactive logon where unnecessary, use managed identities or vault-backed credentials, rotate secrets and alert on anomalous use."},
      {key:"edr_coverage",title:"Endpoint detection and response coverage",severity:"high",detail:"EDR agent health, tamper protection and alert forwarding were not confirmed.",fix:"Verify endpoint coverage and sensor health, enable tamper protection, forward high-severity alerts to SIEM and test isolation workflows in an approved lab."},
      {key:"backup_recovery",title:"Backup and disaster recovery readiness",severity:"critical",detail:"Immutable backup coverage and successful restore-test evidence were not confirmed.",fix:"Maintain isolated immutable backups, define RPO/RTO, restrict backup administration and perform documented restore tests."},
      {key:"cloud_storage_exposure",title:"Cloud storage exposure",severity:"high",detail:"Public access restrictions, encryption and storage audit logging were not confirmed.",fix:"Block public access by default, review ACLs and shared links, enforce encryption, apply least privilege and enable access logging."},
      {key:"logging_incident_response",title:"Security logging and incident response",severity:"high",detail:"Central log coverage, time synchronisation and incident playbook readiness were not confirmed.",fix:"Forward identity, endpoint, network, cloud and application logs to SIEM; synchronise clocks, define retention and exercise response playbooks."}
    ];
    const scanId=id(),results=[],asset=assets.results[0];
    for(const check of checks){
      const passed=controls[check.key]===true;
      results.push({control:check.key,title:check.title,status:passed?"control_confirmed":"not_confirmed",severity:passed?"info":check.severity,confidence:"potential",detail:passed?"Operator marked this defensive control as verified; AISecure did not independently inspect vendor configuration.":check.detail,remediation:check.fix});
    }
    const missing=results.filter(x=>x.status==="not_confirmed");
    await env.DB.prepare("INSERT INTO attack_scans(id,organization_id,mode,target_mode,status,total_targets,completed_targets,summary_json,created_by,completed_at) VALUES(?,?, 'assessment','both','completed',?,?,?, ?,CURRENT_TIMESTAMP)").bind(scanId,orgId,scopes.results.length,scopes.results.length,JSON.stringify({phase:"attack_scenario_library",scenario_count:results.length,controls_confirmed:results.length-missing.length,controls_not_confirmed:missing.length,traffic_generated:false,simulation_type:"defensive_control_readiness"}),identity.email||identity.name||"workspace-user").run();
    if(asset)for(const finding of missing)await env.DB.prepare("INSERT INTO attack_findings(id,organization_id,scan_id,asset_id,title,severity,confidence,evidence_json,remediation) VALUES(?,?,?,?,?,?,?,?,?)").bind(id(),orgId,scanId,asset.id,finding.title,finding.severity,"potential",JSON.stringify({simulation:"defensive_control_readiness",control:finding.control,detail:finding.detail,traffic_generated:false,configuration_independently_verified:false}),finding.remediation).run();
    await env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,entity_id,after_json) VALUES(?,?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||identity.name||"workspace-user",identity.role||"workspace","ATTACK_SCENARIO_LIBRARY_COMPLETED","attack_scan",scanId,JSON.stringify({scenarios:results.length,confirmed:results.length-missing.length,not_confirmed:missing.length,traffic_generated:false})).run();
    return json({ok:true,scan_id:scanId,results,scenario_count:results.length,controls_confirmed:results.length-missing.length,controls_not_confirmed:missing.length,traffic_generated:false,message:"Defensive attack-scenario readiness simulation completed. No exploit, credential, malware, phishing or DDoS traffic was generated."},201);
  }
  if(p==="/api/users"&&req.method==="GET"&&!agentPaths){
    if(!["owner","admin"].includes(String(identity.role||"").toLowerCase()))return json({error:"Only an Admin can view organization users"},403);
    const r=await env.DB.prepare("SELECT id,email,role,disabled,created_at FROM org_users WHERE organization_id=? ORDER BY created_at").bind(orgId).all();return json({users:r.results});
  }
  if(p==="/api/users"&&req.method==="POST"&&!agentPaths){
    if(!["owner","admin"].includes(String(identity.role||"").toLowerCase()))return json({error:"Only an Admin can provision organization users"},403);
    const b=await body(req),email=String(b.email||"").trim().toLowerCase(),password=String(b.password||""),role=String(b.role||"viewer").toLowerCase();
    if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)||password.length<12||password.length>256||!["admin","security_reviewer","auditor","viewer"].includes(role))return json({error:"Valid email, 12–256 character password and role Admin/Security Reviewer/Auditor/Viewer are required"},400);
    const exists=await env.DB.prepare("SELECT id FROM org_users WHERE organization_id=? AND email=?").bind(orgId,email).first();if(exists)return json({error:"This email already has an organization account"},409);
    const ph=await passwordHash(password),userId=id();await env.DB.prepare("INSERT INTO org_users(id,organization_id,email,password_hash,password_salt,role) VALUES(?,?,?,?,?,?)").bind(userId,orgId,email,ph.hash,ph.salt,role).run();
    await env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,entity_id,after_json) VALUES(?,?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id,identity.email,identity.role,"USER_PROVISIONED","user",userId,JSON.stringify({email,role})).run();
    return json({ok:true,user:{id:userId,email,role}},201);
  }
  if(p==="/api/compliance/posture"&&req.method==="GET"&&!agentPaths){
    const inv=await env.DB.prepare("SELECT w.id,w.name,w.category,w.url,w.expected_policy,w.risk_level,w.risk_score,w.policy_framework,r.status observed_result,r.tested_at,r.detail,r.final_url,r.http_status,r.error_reason,r.gateway_classification,(SELECT e.exception_id FROM policy_exceptions e WHERE e.organization_id=w.organization_id AND e.inventory_id=w.id AND e.status='active' AND e.expires_at>=date('now') ORDER BY e.created_at DESC LIMIT 1) exception_id FROM website_inventory w LEFT JOIN audit_results r ON r.id=(SELECT rr.id FROM audit_results rr WHERE rr.organization_id=w.organization_id AND (rr.inventory_id=w.id OR rr.url=w.url) ORDER BY rr.tested_at DESC LIMIT 1) WHERE w.organization_id=? ORDER BY w.category,w.name LIMIT 2000").bind(orgId).all();
    const items=inv.results.map(x=>{const observed=x.observed_result||"NOT TESTED";let drift="NOT TESTED";if(x.exception_id)drift="APPROVED EXCEPTION";else if(x.expected_policy==="Monitor")drift="MONITOR";else if(x.expected_policy==="Conditional")drift="CONDITIONAL REVIEW";else if(observed==="UNCONFIRMED"||observed==="NOT TESTED")drift=observed;else if((x.expected_policy==="Allow"&&observed==="ACCESS ALLOWED")||(x.expected_policy==="Block"&&observed==="BLOCKED"))drift="POLICY MATCH";else drift="DRIFT / VIOLATION";return {...x,observed_result:observed,drift_status:drift};});
    return json({items,summary:{total:items.length,allowed:items.filter(x=>x.observed_result==="ACCESS ALLOWED").length,blocked:items.filter(x=>x.observed_result==="BLOCKED").length,unconfirmed:items.filter(x=>x.observed_result==="UNCONFIRMED").length,not_tested:items.filter(x=>x.observed_result==="NOT TESTED").length,drift:items.filter(x=>x.drift_status==="DRIFT / VIOLATION").length,exceptions:items.filter(x=>x.drift_status==="APPROVED EXCEPTION").length}});
  }
  if(p==="/api/policies"&&req.method==="PUT"&&!agentPaths){
    const b=await body(req),entries=Array.isArray(b.items)?b.items.slice(0,500):[];let saved=0;
    for(const x of entries){const policy=String(x.expected_policy||"Monitor"),risk=String(x.risk_level||"Medium"),framework=String(x.policy_framework||"").slice(0,120);if(!["Allow","Block","Monitor","Conditional"].includes(policy)||!["Low","Medium","High","Critical"].includes(risk))continue;
      const before=await env.DB.prepare("SELECT expected_policy,risk_level,policy_framework FROM website_inventory WHERE id=? AND organization_id=?").bind(String(x.id),orgId).first();if(!before)continue;
      await env.DB.batch([
        env.DB.prepare("UPDATE website_inventory SET expected_policy=?,risk_level=?,risk_score=?,policy_framework=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND organization_id=?").bind(policy,risk,({Low:20,Medium:45,High:75,Critical:95})[risk],framework,String(x.id),orgId),
        env.DB.prepare("INSERT INTO inventory_policy_history(id,organization_id,inventory_id,expected_policy,risk_level,policy_framework,changed_by) VALUES(?,?,?,?,?,?,?)").bind(id(),orgId,String(x.id),policy,risk,framework,identity.email||identity.name||"agent"),
        env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,entity_id,before_json,after_json) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||"browser-agent",identity.role||"agent","POLICY_UPDATED","inventory",String(x.id),JSON.stringify(before),JSON.stringify({expected_policy:policy,risk_level:risk,policy_framework:framework}))
      ]);saved++;
    }
    return json({ok:true,saved});
  }
  if(p==="/api/exceptions"&&req.method==="GET"&&!agentPaths){
    const r=await env.DB.prepare("SELECT e.*,w.name,w.url,w.category FROM policy_exceptions e JOIN website_inventory w ON w.id=e.inventory_id WHERE e.organization_id=? ORDER BY e.expires_at DESC LIMIT 500").bind(orgId).all();return json({exceptions:r.results});
  }
  if(p==="/api/exceptions"&&req.method==="POST"&&!agentPaths){
    const b=await body(req),inventoryId=String(b.inventory_id||""),exceptionId=String(b.exception_id||"").trim(),approver=String(b.approver||"").trim(),reason=String(b.reason||"").trim(),expires=String(b.expires_at||"");
    if(!inventoryId||!exceptionId||!approver||!reason||!/^d{4}-d{2}-d{2}$/.test(expires)||expires<new Date().toISOString().slice(0,10))return json({error:"Inventory, exception ID, approver, reason and a future expiry date are required"},400);
    const item=await env.DB.prepare("SELECT id FROM website_inventory WHERE id=? AND organization_id=?").bind(inventoryId,orgId).first();if(!item)return json({error:"Inventory item not found"},404);
    const exceptionRowId=id();await env.DB.prepare("INSERT INTO policy_exceptions(id,organization_id,inventory_id,exception_id,ticket_reference,approver,reason,expires_at,created_by) VALUES(?,?,?,?,?,?,?,?,?)").bind(exceptionRowId,orgId,inventoryId,exceptionId,String(b.ticket_reference||"").slice(0,120),approver,reason,expires,identity.email||"reviewer").run();
    await env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,entity_id,after_json) VALUES(?,?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||"reviewer",identity.role||"reviewer","EXCEPTION_CREATED","exception",exceptionRowId,JSON.stringify({exception_id:exceptionId,inventory_id:inventoryId,expires_at:expires})).run();
    return json({ok:true,id:exceptionRowId},201);
  }
  if(p==="/api/compliance/changes"&&req.method==="GET"&&!agentPaths){
    const r=await env.DB.prepare("SELECT r.inventory_id,r.url,r.name,r.category,r.status,r.tested_at,(SELECT w.expected_policy FROM website_inventory w WHERE w.organization_id=r.organization_id AND (w.id=r.inventory_id OR w.url=r.url) LIMIT 1) expected_policy FROM audit_results r WHERE r.organization_id=? ORDER BY r.tested_at DESC LIMIT 4000").bind(orgId).all();
    const grouped=new Map();for(const row of r.results){const key=row.inventory_id||row.url;if(!grouped.has(key))grouped.set(key,[]);if(grouped.get(key).length<2)grouped.get(key).push(row);}
    const changes=[];for(const [key,history] of grouped){if(history.length<2)continue;const latest=history[0],previous=history[1];if(latest.status===previous.status)continue;let change="STATUS CHANGED";if(latest.status==="ACCESS ALLOWED"&&previous.status!=="ACCESS ALLOWED")change="NEWLY ALLOWED";else if(latest.status==="BLOCKED"&&previous.status!=="BLOCKED")change="NEWLY BLOCKED";if(latest.expected_policy&&((latest.expected_policy==="Block"&&latest.status==="ACCESS ALLOWED")||(latest.expected_policy==="Allow"&&latest.status==="BLOCKED")))change="NEW POLICY DRIFT";changes.push({name:latest.name,url:latest.url,category:latest.category,change,previous_result:previous.status,current_result:latest.status,previous_tested_at:previous.tested_at,current_tested_at:latest.tested_at});}
    return json({changes:changes.slice(0,500)});
  }
  if(p==="/api/audit-events"&&req.method==="GET"&&!agentPaths){
    const r=await env.DB.prepare("SELECT id,actor_email,actor_role,action,entity_type,entity_id,before_json,after_json,created_at FROM audit_events WHERE organization_id=? ORDER BY created_at DESC LIMIT 500").bind(orgId).all();return json({events:r.results});
  }
  if(p==="/api/taxonomy/source-status"&&req.method==="GET"&&!agentPaths){
    if(!["owner","admin","security_reviewer"].includes(String(identity.role||"").toLowerCase()))return json({error:"Not authorized to view taxonomy sync status"},403);
    const source=String(u.searchParams.get("source")||"").slice(0,40);
    if(!["IAB 3.1","Web Filtering","AISecure Security","IPFire DBL"].includes(source))return json({error:"Unsupported taxonomy source"},400);
    const state=await env.DB.prepare("SELECT s.source_key,s.source_label,s.last_sync_at,COUNT(c.category_name) tracked_count FROM taxonomy_source_syncs s LEFT JOIN taxonomy_source_categories c ON c.organization_id=s.organization_id AND c.source_key=s.source_key WHERE s.organization_id=? AND s.source_key=? GROUP BY s.organization_id,s.source_key").bind(orgId,source).first();
    return json({synced:!!state,source,label:state?.source_label||source,last_sync_at:state?.last_sync_at||null,tracked_count:Number(state?.tracked_count||0)});
  }
  if(p==="/api/taxonomy/sync"&&req.method==="POST"&&!agentPaths){
    if(!["owner","admin","security_reviewer"].includes(String(identity.role||"").toLowerCase()))return json({error:"Only an Admin or Security Reviewer can sync taxonomy categories"},403);
    const b=await body(req),source=String(b.source||"").slice(0,40);
    if(!["IAB 3.1","Web Filtering","AISecure Security","IPFire DBL"].includes(source))return json({error:"Unsupported taxonomy source"},400);
    const raw=Array.isArray(b.names)?b.names.slice(0,500):[];
    const names=[...new Map(raw.map(v=>String(v||"").trim().replace(/\s+/g," ").slice(0,100)).filter(Boolean).map(n=>[n.toLowerCase(),n])).values()];
    if(!names.length)return json({error:"No categories supplied for this taxonomy source"},400);
    const existingNames=new Set(),sourceOwnedNames=new Set();
    for(let i=0;i<names.length;i+=100){
      const group=names.slice(i,i+100),marks=group.map(()=>"?").join(",");
      const existing=await env.DB.prepare("SELECT name FROM categories WHERE organization_id=? AND lower(name) IN ("+marks+")").bind(orgId,...group.map(n=>n.toLowerCase())).all();
      (existing.results||[]).forEach(x=>existingNames.add(String(x.name).toLowerCase()));
      const owned=await env.DB.prepare("SELECT DISTINCT lower(category_name) category_name FROM taxonomy_source_categories WHERE organization_id=? AND created_by_sync=1 AND lower(category_name) IN ("+marks+")").bind(orgId,...group.map(n=>n.toLowerCase())).all();
      (owned.results||[]).forEach(x=>sourceOwnedNames.add(String(x.category_name).toLowerCase()));
    }
    const categoryStatements=names.map(name=>env.DB.prepare("INSERT OR IGNORE INTO categories(organization_id,name) VALUES(?,?)").bind(orgId,name));
    for(let i=0;i<categoryStatements.length;i+=100)await env.DB.batch(categoryStatements.slice(i,i+100));
    // A successful explicit source sync claims the selected taxonomy labels even
    // when the labels were previously added with "Add selected to inventory".
    // This makes a later Unsync reverse the source import instead of silently
    // retaining every pre-existing taxonomy label as an unremovable manual category.
    const ownership=names.map(name=>env.DB.prepare("INSERT INTO taxonomy_source_categories(organization_id,source_key,category_name,created_by_sync) VALUES(?,?,?,1) ON CONFLICT(organization_id,source_key,category_name) DO UPDATE SET created_by_sync=1").bind(orgId,source,name));
    for(let i=0;i<ownership.length;i+=100)await env.DB.batch(ownership.slice(i,i+100));
    await env.DB.prepare("INSERT INTO taxonomy_source_syncs(organization_id,source_key,source_label,last_sync_at) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(organization_id,source_key) DO UPDATE SET source_label=excluded.source_label,last_sync_at=CURRENT_TIMESTAMP").bind(orgId,source,source).run();
    const added=names.filter(n=>!existingNames.has(n.toLowerCase())).length;
    await env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,entity_id,after_json) VALUES(?,?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||identity.name||"reviewer",identity.role||"reviewer","GLOBAL_TAXONOMY_SYNC","taxonomy",source,JSON.stringify({source,requested:names.length,added,already_present:names.length-added})).run();
    return json({ok:true,source,requested:names.length,added,already_present:names.length-added});
  }
  if(p==="/api/taxonomy/unsync"&&req.method==="POST"&&!agentPaths){
    if(!["owner","admin","security_reviewer"].includes(String(identity.role||"").toLowerCase()))return json({error:"Only an Admin or Security Reviewer can unsync taxonomy categories"},403);
    const b=await body(req),source=String(b.source||"").slice(0,40);
    if(!["IAB 3.1","Web Filtering","AISecure Security","IPFire DBL"].includes(source))return json({error:"Unsupported taxonomy source"},400);
    const allLinks=await env.DB.prepare("SELECT source_key,category_name,created_by_sync FROM taxonomy_source_categories WHERE organization_id=?").bind(orgId).all();
    const byCategory=new Map();
    for(const link of allLinks.results||[]){
      const key=String(link.category_name).toLowerCase();
      if(!byCategory.has(key))byCategory.set(key,[]);
      byCategory.get(key).push(link);
    }
    const ownedRows=(allLinks.results||[]).filter(x=>x.source_key===source&&Number(x.created_by_sync)===1);
    const urlCounts=await env.DB.prepare("SELECT category,COUNT(*) count FROM website_inventory WHERE organization_id=? GROUP BY category").bind(orgId).all();
    const countByCategory=new Map((urlCounts.results||[]).map(x=>[String(x.category).toLowerCase(),Number(x.count||0)]));
    let deleted=0,retainedShared=0,retainedManual=0,movedUrls=0;
    const mutations=[];
    for(let i=0;i<ownedRows.length;i++){
      if(req.signal.aborted)return json({ok:false,cancelled:true,partial:true,source,processed:i,total:ownedRows.length,deleted,retained_shared:retainedShared,moved_urls:movedUrls,message:"Unsync stopped between batches. Run Unsync again to finish remaining categories."},409);
      const row=ownedRows[i],name=String(row.category_name),others=(byCategory.get(name.toLowerCase())||[]).filter(x=>x.source_key!==source);
      if(others.length){
        const next=others.find(x=>Number(x.created_by_sync)===1);
        if(next)mutations.push(env.DB.prepare("UPDATE taxonomy_source_categories SET created_by_sync=1 WHERE organization_id=? AND source_key=? AND category_name=?").bind(orgId,next.source_key,name));
        retainedShared++;
      }else{
        mutations.push(env.DB.prepare("INSERT INTO categories(organization_id,name) VALUES(?,?) ON CONFLICT(organization_id,name) DO NOTHING").bind(orgId,"Uncategorized"));
        mutations.push(env.DB.prepare("UPDATE website_inventory SET category='Uncategorized',updated_at=CURRENT_TIMESTAMP WHERE organization_id=? AND category=?").bind(orgId,name));
        mutations.push(env.DB.prepare("DELETE FROM categories WHERE organization_id=? AND lower(name)=lower(?)").bind(orgId,name));
        movedUrls+=countByCategory.get(name.toLowerCase())||0;
        deleted++;
      }
      if(mutations.length>=20||i===ownedRows.length-1)await env.DB.batch(mutations.splice(0,mutations.length));
    }
    if(req.signal.aborted)return json({ok:false,cancelled:true,partial:true,source,processed:ownedRows.length,total:ownedRows.length,deleted,retained_shared:retainedShared,moved_urls:movedUrls,message:"Unsync stopped before finalization. Run Unsync again to finish safely."},409);
    const manual=await env.DB.prepare("SELECT COUNT(*) count FROM taxonomy_source_categories WHERE organization_id=? AND source_key=? AND created_by_sync=0").bind(orgId,source).first();
    retainedManual=Number(manual?.count||0);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM taxonomy_source_categories WHERE organization_id=? AND source_key=?").bind(orgId,source),
      env.DB.prepare("DELETE FROM taxonomy_source_syncs WHERE organization_id=? AND source_key=?").bind(orgId,source),
      env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,entity_id,after_json) VALUES(?,?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||identity.name||"reviewer",identity.role||"reviewer","GLOBAL_TAXONOMY_UNSYNC","taxonomy",source,JSON.stringify({source,deleted,retained_shared:retainedShared,retained_manual:retainedManual,moved_urls:movedUrls}))
    ]);
    return json({ok:true,source,deleted,retained_shared:retainedShared,retained_manual:retainedManual,moved_urls:movedUrls});
  }
  if(p==="/api/categories/bulk"&&req.method==="POST"&&!agentPaths){
    if(!["owner","admin","security_reviewer"].includes(String(identity.role||"").toLowerCase()))return json({error:"Only an Admin or Security Reviewer can add taxonomy categories"},403);
    const b=await body(req),raw=Array.isArray(b.names)?b.names.slice(0,500):[];
    const names=[...new Map(raw.map(v=>String(v||"").trim().replace(/\s+/g," ").slice(0,100)).filter(Boolean).map(n=>[n.toLowerCase(),n])).values()];
    if(!names.length)return json({error:"Select at least one taxonomy category"},400);
    const statements=names.map(name=>env.DB.prepare("INSERT OR IGNORE INTO categories(organization_id,name) VALUES(?,?)").bind(orgId,name));
    let created=0;
    for(let i=0;i<statements.length;i+=100){
      const results=await env.DB.batch(statements.slice(i,i+100));
      created+=results.reduce((sum,r)=>sum+Number(r.meta?.changes||0),0);
    }
    const skipped=names.length-created;
    await env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,after_json) VALUES(?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||identity.name||"reviewer",identity.role||"reviewer","TAXONOMY_CATEGORIES_IMPORTED","category",JSON.stringify({requested:names.length,created,skipped,sources:["IAB 3.1","Web Filtering","AISecure Security","IPFire DBL"]})).run();
    return json({ok:true,requested:names.length,created,skipped});
  }
  if(p==="/api/categories"&&req.method==="POST"&&!agentPaths){
    if(!["owner","admin","security_reviewer"].includes(String(identity.role||"").toLowerCase()))return json({error:"Only an Admin or Security Reviewer can add categories"},403);
    const b=await body(req),name=String(b.name||"").trim().replace(/\s+/g," ").slice(0,100);
    if(!name)return json({error:"Category name is required"},400);
    const existing=await env.DB.prepare("SELECT name FROM categories WHERE organization_id=? AND lower(name)=lower(?)").bind(orgId,name).first();
    if(existing)return json({ok:true,created:false,name:existing.name});
    await env.DB.batch([
      env.DB.prepare("INSERT INTO categories(organization_id,name) VALUES(?,?)").bind(orgId,name),
      env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,after_json) VALUES(?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||identity.name||"reviewer",identity.role||"reviewer","CATEGORY_CREATED","category",JSON.stringify({name}))
    ]);
    return json({ok:true,created:true,name},201);
  }
  if(p==="/api/categories"&&req.method==="DELETE"&&!agentPaths){
    if(!["owner","admin","security_reviewer"].includes(String(identity.role||"").toLowerCase()))return json({error:"Your role does not permit category deletion"},403);
    const b=await body(req),name=String(b.name||"").trim().slice(0,100);
    if(!name)return json({error:"Select a category to delete"},400);
    if(name.toLowerCase()==="uncategorized")return json({error:"The Uncategorized system category cannot be deleted"},400);
    const source=await env.DB.prepare("SELECT name FROM categories WHERE organization_id=? AND lower(name)=lower(?)").bind(orgId,name).first();
    if(!source)return json({error:"Category not found"},404);
    const fallbackName="Uncategorized";
    const countRow=await env.DB.prepare("SELECT COUNT(*) count FROM website_inventory WHERE organization_id=? AND category=?").bind(orgId,source.name).first();
    const moved=Number(countRow?.count||0);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO categories(organization_id,name) VALUES(?,?) ON CONFLICT(organization_id,name) DO NOTHING").bind(orgId,fallbackName),
      env.DB.prepare("UPDATE website_inventory SET category=?,updated_at=CURRENT_TIMESTAMP WHERE organization_id=? AND category=?").bind(fallbackName,orgId,source.name),
      env.DB.prepare("DELETE FROM categories WHERE organization_id=? AND name=?").bind(orgId,source.name),
      env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,entity_id,before_json,after_json) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||identity.name||"admin",identity.role||"admin","CATEGORY_DELETED","category",source.name,JSON.stringify({name:source.name,url_count:moved}),JSON.stringify({moved_to:fallbackName,moved}))
    ]);
    return json({ok:true,deleted:source.name,moved,moved_to:fallbackName});
  }
  if(p==="/api/categories"&&req.method==="GET"){
    const r=await env.DB.prepare("SELECT name FROM categories WHERE organization_id=? ORDER BY name").bind(orgId).all();
    return json({categories:r.results.map(x=>x.name)});
  }
  if(p==="/api/inventory/move"&&req.method==="POST"&&!agentPaths){
    if(!["owner","admin","security_reviewer"].includes(String(identity.role||"").toLowerCase()))return json({error:"Only an Admin or Security Reviewer can move inventory URLs"},403);
    const b=await body(req),ids=Array.isArray(b.ids)?[...new Set(b.ids.map(x=>String(x).trim()).filter(Boolean))].slice(0,500):[],target=String(b.category||"").trim().slice(0,100);
    if(!ids.length)return json({error:"Select at least one inventory URL"},400);
    if(!target)return json({error:"Destination category is required"},400);
    const destination=await env.DB.prepare("SELECT name FROM categories WHERE organization_id=? AND lower(name)=lower(?)").bind(orgId,target).first();
    if(!destination)return json({error:"Destination category not found"},404);
    const placeholders=ids.map(()=>"?").join(",");
    const rows=await env.DB.prepare("SELECT id,category FROM website_inventory WHERE organization_id=? AND id IN ("+placeholders+")").bind(orgId,...ids).all();
    const found=rows.results||[];
    if(!found.length)return json({error:"No matching inventory URLs found"},404);
    const updates=found.filter(x=>x.category!==destination.name);
    if(!updates.length)return json({ok:true,moved:0,category:destination.name,selected:found.length});
    const statements=updates.map(x=>env.DB.prepare("UPDATE website_inventory SET category=?,updated_at=CURRENT_TIMESTAMP WHERE organization_id=? AND id=?").bind(destination.name,orgId,x.id));
    for(let i=0;i<statements.length;i+=100)await env.DB.batch(statements.slice(i,i+100));
    await env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,after_json) VALUES(?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||identity.name||"reviewer",identity.role||"reviewer","INVENTORY_URLS_MOVED","inventory",JSON.stringify({ids:updates.map(x=>x.id),count:updates.length,to_category:destination.name,from_categories:[...new Set(updates.map(x=>x.category))]})).run();
    return json({ok:true,moved:updates.length,selected:found.length,category:destination.name});
  }
  if(p==="/api/inventory"&&req.method==="GET"){
    const q=String(u.searchParams.get("q")||"").slice(0,100),cat=u.searchParams.get("category");
    const r=await env.DB.prepare("SELECT id,name,category,url,enabled FROM website_inventory WHERE organization_id=? AND (?='' OR category=?) AND (?='' OR name LIKE '%'||?||'%' OR url LIKE '%'||?||'%') ORDER BY category,name LIMIT 5000").bind(orgId,cat||"",cat||"",q,q,q).all();
    return json({items:r.results});
  }
  if(p==="/api/inventory/import"&&req.method==="POST"){
    if(agentPaths) return json({error:"Forbidden"},403);
    const b=await body(req),items=Array.isArray(b.items)?b.items.slice(0,500):[];
    const stmts=[];
    for(const x of items){
      if(!validUrl(x.url)) continue;
      const cat=String(x.category||"Custom").slice(0,100),name=String(x.name||x.url).slice(0,200);
      const policy=["Allow","Block","Monitor","Conditional"].includes(x.expected_policy)?x.expected_policy:"Monitor";
      const risk=["Low","Medium","High","Critical"].includes(x.risk_level)?x.risk_level:"Medium";
      const riskScore=({Low:20,Medium:45,High:75,Critical:95})[risk];
      const framework=String(x.policy_framework||"").slice(0,120);
      stmts.push(env.DB.prepare("INSERT INTO categories(organization_id,name) VALUES(?,?) ON CONFLICT(organization_id,name) DO NOTHING").bind(orgId,cat));
      stmts.push(env.DB.prepare("INSERT INTO website_inventory(id,organization_id,name,category,url,expected_policy,risk_level,risk_score,policy_framework) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(organization_id,url) DO UPDATE SET name=excluded.name,category=excluded.category,expected_policy=excluded.expected_policy,risk_level=excluded.risk_level,risk_score=excluded.risk_score,policy_framework=excluded.policy_framework,updated_at=CURRENT_TIMESTAMP").bind(id(),orgId,name,cat,x.url,policy,risk,riskScore,framework));
    }
    for(let i=0;i<stmts.length;i+=100) await env.DB.batch(stmts.slice(i,i+100));
    if(items.length) await env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,after_json) VALUES(?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||identity.name||"agent",identity.role||"agent","INVENTORY_UPSERT","inventory",JSON.stringify({submitted:items.length})).run();
    return json({ok:true,accepted:items.length});
  }
  if(p==="/api/inventory/global-sync/status"&&req.method==="GET"&&!agentPaths){
    if(!["owner","admin"].includes(String(identity.role||"").toLowerCase()))return json({error:"Only an Admin can view global feed status"},403);
    const source=String(u.searchParams.get("source")||"").slice(0,80);
    if(!source)return json({error:"source is required"},400);
    const state=await env.DB.prepare("SELECT s.source_key,s.source_label,s.category,s.last_sync_at,COUNT(i.inventory_id) tracked_count FROM global_feed_syncs s LEFT JOIN global_feed_items i ON i.organization_id=s.organization_id AND i.source_key=s.source_key WHERE s.organization_id=? AND s.source_key=? GROUP BY s.organization_id,s.source_key").bind(orgId,source).first();
    return json({synced:!!state,source,label:state?.source_label||"",category:state?.category||"",last_sync_at:state?.last_sync_at||null,tracked_count:Number(state?.tracked_count||0)});
  }
  if(p==="/api/inventory/global-sync/unsync"&&req.method==="POST"&&!agentPaths){
    if(!["owner","admin"].includes(String(identity.role||"").toLowerCase()))return json({error:"Only an Admin can unsync global inventory sources"},403);
    const b=await body(req),source=String(b.source||"").slice(0,80);
    if(!source)return json({error:"source is required"},400);
    const state=await env.DB.prepare("SELECT source_key,source_label FROM global_feed_syncs WHERE organization_id=? AND source_key=?").bind(orgId,source).first();
    if(!state)return json({ok:true,deleted:0,retained_shared:0,retained_manual:0,message:"This source has no tracked sync history."});
    const owned=await env.DB.prepare("SELECT inventory_id FROM global_feed_items WHERE organization_id=? AND source_key=? AND created_by_sync=1").bind(orgId,source).all();
    const manual=await env.DB.prepare("SELECT COUNT(*) count FROM global_feed_items WHERE organization_id=? AND source_key=? AND created_by_sync=0").bind(orgId,source).first();
    let deleted=0,retainedShared=0;
    const ownedIds=(owned.results||[]).map(x=>x.inventory_id);
    for(let i=0;i<ownedIds.length;i+=100){
      const ids=ownedIds.slice(i,i+100),marks=ids.map(()=>"?").join(",");
      const otherRows=await env.DB.prepare("SELECT inventory_id,MIN(source_key) next_source FROM global_feed_items WHERE organization_id=? AND inventory_id IN ("+marks+") AND source_key<>? GROUP BY inventory_id").bind(orgId,...ids,source).all();
      const nextById=new Map((otherRows.results||[]).map(x=>[x.inventory_id,x.next_source]));
      const statements=[];
      for(const inventoryId of ids){
        const nextSource=nextById.get(inventoryId);
        if(nextSource){
          retainedShared++;
          statements.push(env.DB.prepare("UPDATE global_feed_items SET created_by_sync=1 WHERE organization_id=? AND source_key=? AND inventory_id=?").bind(orgId,nextSource,inventoryId));
        }else{
          statements.push(env.DB.prepare("DELETE FROM website_inventory WHERE organization_id=? AND id=?").bind(orgId,inventoryId));
          deleted++;
        }
      }
      for(let j=0;j<statements.length;j+=100)await env.DB.batch(statements.slice(j,j+100));
    }
    await env.DB.batch([
      env.DB.prepare("DELETE FROM global_feed_items WHERE organization_id=? AND source_key=?").bind(orgId,source),
      env.DB.prepare("DELETE FROM global_feed_syncs WHERE organization_id=? AND source_key=?").bind(orgId,source),
      env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,entity_id,after_json) VALUES(?,?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||identity.name||"admin",identity.role||"admin","GLOBAL_INVENTORY_UNSYNC","inventory",source,JSON.stringify({source,deleted,retained_shared:retainedShared,retained_manual:Number(manual?.count||0)}))
    ]);
    return json({ok:true,source,deleted,retained_shared:retainedShared,retained_manual:Number(manual?.count||0)});
  }
  if(p==="/api/inventory/global-sync"&&req.method==="POST"&&!agentPaths){
    if(!["owner","admin"].includes(String(identity.role||"").toLowerCase()))return json({error:"Only an Admin can sync global inventory sources"},403);
    const b=await body(req),source=String(b.source||"opendns-top"),offset=Math.max(0,Math.floor(Number(b.offset)||0)),limit=Math.min(500,Math.max(1,Math.floor(Number(b.limit)||250)));
    const ipfireLists={
      "ads":["Advertising","ads"],"dating":["Dating","dating"],"doh":["DNS-over-HTTPS","doh"],"dynamic-dns":["Dynamic DNS","dynamic-dns"],"gambling":["Gambling","gambling"],"games":["Games","games"],"malware":["Malware","malware"],"phishing":["Phishing","phishing"],"piracy":["Piracy","piracy"],"porn":["Pornography","porn"],"shopping":["Shopping","shopping"],"smart-tv":["Smart TV","smart-tv"],"social":["Social Networks","social"],"streaming":["Streaming","streaming"],"url-shorteners":["URL Shorteners","url-shorteners"],"violence":["Violence","violence"],"vpn-proxies":["VPN & Proxies","vpn-proxies"]
    };
    const sources={
      "opendns-top":{url:"https://raw.githubusercontent.com/opendns/public-domain-lists/master/opendns-top-domains.txt",category:"Global Popular Domains",label:"OpenDNS Top Domains",attribution:"OpenDNS public-domain-lists"},
      "opendns-random":{url:"https://raw.githubusercontent.com/opendns/public-domain-lists/master/opendns-random-domains.txt",category:"Global Random Domains",label:"OpenDNS Random Domains",attribution:"OpenDNS public-domain-lists"}
    };
    if(source.startsWith("ipfire:")){
      const slug=source.slice(7),entry=ipfireLists[slug];
      if(!entry)return json({error:"Unsupported IPFire DBL category"},400);
      sources[source]={url:"https://dbl.ipfire.org/lists/"+entry[1]+"/domains.txt",category:entry[0],label:"IPFire DBL — "+entry[0],attribution:"IPFire DBL community list"};
    }
    const selected=sources[source];if(!selected)return json({error:"Unsupported global inventory source"},400);
    let response;try{response=await fetch(selected.url,{headers:{"Accept":"text/plain","User-Agent":"AISecure-Global-Inventory-Sync/1.0"},cf:{cacheTtl:3600,cacheEverything:true}});}catch(e){return json({error:"Global source unavailable: "+String(e.message||e)},502);}
    if(!response.ok)return json({error:"Global source returned HTTP "+response.status},502);
    const raw=await response.text();
    const domains=[...new Set(raw.replace(/^\uFEFF/,"").split(/\r?\n/).map(line=>line.trim().toLowerCase()).filter(line=>line&&!line.startsWith("#")&&!line.startsWith(";")).map(line=>line.split(/[\s,]+/).pop()).filter(domain=>/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(domain)))].slice(0,20000);
    if(offset>=domains.length)return json({ok:true,source,label:selected.label,total:domains.length,offset,nextOffset:offset,accepted:0,hasMore:false});
    const batch=domains.slice(offset,offset+limit),nowCategory=selected.category;
    await env.DB.prepare("INSERT INTO categories(organization_id,name) VALUES(?,?) ON CONFLICT(organization_id,name) DO NOTHING").bind(orgId,nowCategory).run();
    const placeholders=batch.map(()=>"?").join(",");
    const urls=batch.map(domain=>"https://"+domain);
    const before=await env.DB.prepare("SELECT id,url FROM website_inventory WHERE organization_id=? AND url IN ("+placeholders+")").bind(orgId,...urls).all();
    const existingByUrl=new Map((before.results||[]).map(row=>[row.url,row.id]));
    const missing=batch.filter(domain=>!existingByUrl.has("https://"+domain));
    const inserts=missing.map(domain=>env.DB.prepare("INSERT OR IGNORE INTO website_inventory(id,organization_id,name,category,url,expected_policy,risk_level,risk_score,policy_framework) VALUES(?,?,?,?,?,?,?,?,?)").bind(id(),orgId,domain,nowCategory,"https://"+domain,"Monitor","Medium",45,"Global feed: "+selected.attribution));
    let accepted=0;const createdByUrl=new Set();
    for(let i=0;i<inserts.length;i+=100){
      const group=inserts.slice(i,i+100),results=await env.DB.batch(group);
      results.forEach((result,index)=>{if(Number(result.meta?.changes||0)>0){accepted++;createdByUrl.add("https://"+missing[i+index]);}});
    }
    const after=await env.DB.prepare("SELECT id,url FROM website_inventory WHERE organization_id=? AND url IN ("+placeholders+")").bind(orgId,...urls).all();
    const afterByUrl=new Map((after.results||[]).map(row=>[row.url,row.id]));
    const mappings=batch.filter(domain=>afterByUrl.has("https://"+domain)).map(domain=>env.DB.prepare("INSERT OR IGNORE INTO global_feed_items(organization_id,source_key,inventory_id,created_by_sync) VALUES(?,?,?,?)").bind(orgId,source,afterByUrl.get("https://"+domain),createdByUrl.has("https://"+domain)?1:0));
    for(let i=0;i<mappings.length;i+=100)await env.DB.batch(mappings.slice(i,i+100));
    await env.DB.prepare("INSERT INTO global_feed_syncs(organization_id,source_key,source_label,category,last_sync_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(organization_id,source_key) DO UPDATE SET source_label=excluded.source_label,category=excluded.category,last_sync_at=CURRENT_TIMESTAMP").bind(orgId,source,selected.label,nowCategory).run();
    await env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,after_json) VALUES(?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||identity.name||"admin",identity.role||"admin","GLOBAL_INVENTORY_SYNC","inventory",JSON.stringify({source,label:selected.label,category:nowCategory,offset,processed:batch.length,added:accepted,attribution:selected.attribution})).run();
    const nextOffset=offset+batch.length;
    return json({ok:true,source,label:selected.label,category:nowCategory,total:domains.length,offset,nextOffset,processed:batch.length,accepted,duplicates:batch.length-accepted,hasMore:nextOffset<domains.length});
  }
  if(p==="/api/agents/pair-code"&&req.method==="POST"&&!agentPaths){
    const rnd=new Uint32Array(1);crypto.getRandomValues(rnd);const code=String(100000+(rnd[0]%900000)),expires=Math.floor(Date.now()/1000)+300;
    try{
      await env.DB.prepare("INSERT INTO agent_pair_codes(code_hash,organization_id,expires_at) VALUES(?,?,?)").bind(await hash(code),orgId,expires).run();
      return json({code,expires_in_seconds:300});
    }catch(e){
      console.error("ZTSA pairing-code insert failed",e?.stack||e);
      return json({error:"Extension pairing storage is unavailable. Apply cloud/migrations/0005_ensure_agent_pairing.sql to the production D1 database.",code:"PAIRING_STORAGE_NOT_READY"},503);
    }
  }
  if(p==="/api/jobs"&&req.method==="POST"&&!agentPaths){
    const b=await body(req),category=String(b.category||"").slice(0,100),items=Array.isArray(b.items)?b.items:null;
    let source=[];
    if(items) source=items.filter(x=>validUrl(x.url)).slice(0,500);
    else {
      const r=await env.DB.prepare("SELECT id inventory_id,name,category,url FROM website_inventory WHERE organization_id=? AND enabled=1 AND (?='' OR category=?) ORDER BY category,name LIMIT 500").bind(orgId,category,category).all();
      source=r.results;
    }
    const jobId=id(),stmts=[env.DB.prepare("INSERT INTO audit_jobs(id,organization_id,created_by,category,status,total_count) VALUES(?,?,? ,?,'queued',?)").bind(jobId,orgId,"website",category,source.length)];
    for(const x of source) stmts.push(env.DB.prepare("INSERT INTO audit_job_items(id,job_id,organization_id,inventory_id,name,category,url) VALUES(?,?,?,?,?,?,?)").bind(id(),jobId,orgId,x.inventory_id||null,String(x.name||x.url).slice(0,200),String(x.category||"Custom").slice(0,100),x.url));
    for(let i=0;i<stmts.length;i+=100) await env.DB.batch(stmts.slice(i,i+100));
    return json({job_id:jobId,total:source.length,status:"queued"},201);
  }
  if(p==="/api/jobs"&&req.method==="GET"&&!agentPaths){
    const r=await env.DB.prepare("SELECT * FROM audit_jobs WHERE organization_id=? ORDER BY created_at DESC LIMIT 100").bind(orgId).all();
    return json({jobs:r.results});
  }
  if(p==="/api/agent/inventory"&&req.method==="GET"){
    const r=await env.DB.prepare("SELECT id,name,category,url FROM website_inventory WHERE organization_id=? AND enabled=1 ORDER BY category,name LIMIT 5000").bind(orgId).all();
    return json({items:r.results});
  }
  if(p==="/api/agent/jobs"&&req.method==="POST"){
    const b=await body(req),category=String(b.category||"").slice(0,100);
    let source=[];
    if(Array.isArray(b.items)) source=b.items.filter(x=>validUrl(x.url)).slice(0,500);
    else {const r=await env.DB.prepare("SELECT id inventory_id,name,category,url FROM website_inventory WHERE organization_id=? AND enabled=1 AND (?='' OR category=?) ORDER BY category,name LIMIT 500").bind(orgId,category,category).all();source=r.results;}
    const jobId=id(),stmts=[env.DB.prepare("INSERT INTO audit_jobs(id,organization_id,created_by,category,status,total_count) VALUES(?,?,? ,?,'queued',?)").bind(jobId,orgId,"extension",category,source.length)];
    for(const x of source) stmts.push(env.DB.prepare("INSERT INTO audit_job_items(id,job_id,organization_id,inventory_id,name,category,url) VALUES(?,?,?,?,?,?,?)").bind(id(),jobId,orgId,x.inventory_id||null,String(x.name||x.url).slice(0,200),String(x.category||"Custom").slice(0,100),x.url));
    if(stmts.length>1) await env.DB.batch(stmts);
    return json({job_id:jobId,total:source.length,status:"queued"},201);
  }
  if(p==="/api/agent/results"&&req.method==="GET"){
    const limit=Math.max(1,Math.min(2000,Number(u.searchParams.get("limit")||500)));
    const r=await env.DB.prepare("SELECT id,job_id,name,category,url,status,detail,page_title,final_url,tested_at,http_status,error_reason,redirect_chain,tls_summary,gateway_classification,screenshot_ref,reviewer_notes,source_type,telemetry_json FROM audit_results WHERE organization_id=? ORDER BY tested_at DESC LIMIT ?").bind(orgId,limit).all();
    return json({results:r.results});
  }
  if(p==="/api/agent/heartbeat"&&req.method==="POST"){
    const b=await body(req);await env.DB.prepare("UPDATE agents SET status='online',last_seen_at=CURRENT_TIMESTAMP,version=? WHERE id=?").bind(String(b.version||"").slice(0,40),identity.id).run();
    return json({ok:true});
  }
  if(p==="/api/agent/jobs/next"&&req.method==="GET"){
    const jobId=String(u.searchParams.get("job_id")||"").slice(0,80);
    if(!jobId) return json({error:"job_id is required"},400);
    const job=await env.DB.prepare("SELECT id,status FROM audit_jobs WHERE id=? AND organization_id=?").bind(jobId,orgId).first();
    if(!job) return json({item:null,completed:true});
    if(job.status==="cancelled"||job.status==="completed") return json({item:null,completed:job.status==="completed",cancelled:job.status==="cancelled"});
    const next=await env.DB.prepare("SELECT i.id,i.job_id,i.name,i.category,i.url FROM audit_job_items i JOIN audit_jobs j ON j.id=i.job_id WHERE i.organization_id=? AND i.job_id=? AND j.status IN ('queued','running') AND (i.status='queued' OR (i.status='running' AND i.claimed_by=? AND COALESCE(i.claimed_at,i.created_at)<=datetime('now','-5 minutes'))) ORDER BY CASE WHEN i.status='queued' THEN 0 ELSE 1 END,i.created_at LIMIT 1").bind(orgId,jobId,identity.id).first();
    if(!next) return json({item:null,completed:false});
    const changed=await env.DB.prepare("UPDATE audit_job_items SET status='running',claimed_by=?,claimed_at=CURRENT_TIMESTAMP WHERE id=? AND job_id=? AND (status='queued' OR (status='running' AND claimed_by=? AND COALESCE(claimed_at,created_at)<=datetime('now','-5 minutes'))) AND EXISTS(SELECT 1 FROM audit_jobs WHERE id=audit_job_items.job_id AND status IN ('queued','running'))").bind(identity.id,next.id,jobId,identity.id).run();
    if(!changed.meta.changes) return json({item:null,completed:false});
    await env.DB.prepare("UPDATE audit_jobs SET status='running',started_at=COALESCE(started_at,CURRENT_TIMESTAMP) WHERE id=?").bind(jobId).run();
    return json({item:next});
  }
  if(p==="/api/agent/results"&&req.method==="POST"){
    const b=await body(req),item=b.item||{},status=String(b.status||"UNCONFIRMED");
    if(!["ACCESS ALLOWED","BLOCKED","UNCONFIRMED"].includes(status)||!validUrl(item.url)) return json({error:"Invalid result payload"},400);
    const jobItem=await env.DB.prepare("SELECT * FROM audit_job_items WHERE id=? AND organization_id=? AND claimed_by=?").bind(item.id,orgId,identity.id).first();
    if(!jobItem) return json({error:"Job item not assigned to this agent"},404);
    const resultId=String(b.result_id||id()).slice(0,80),testedAt=new Date().toISOString();
    const duplicate=await env.DB.prepare("SELECT id FROM audit_results WHERE id=? AND organization_id=?").bind(resultId,orgId).first();
    if(duplicate) return json({ok:true,duplicate:true,result_id:resultId});
    await env.DB.batch([
      env.DB.prepare("INSERT INTO audit_results(id,organization_id,job_id,job_item_id,agent_id,inventory_id,name,category,url,status,detail,page_title,final_url,tested_at,http_status,error_reason,redirect_chain,tls_summary,gateway_classification,screenshot_ref,reviewer_notes,source_type,telemetry_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(resultId,orgId,jobItem.job_id,jobItem.id,identity.id,jobItem.inventory_id,jobItem.name,jobItem.category,jobItem.url,status,String(b.detail||"").slice(0,2000),String(b.page_title||"").slice(0,300),String(b.final_url||jobItem.url).slice(0,2000),testedAt,Number.isInteger(b.http_status)?b.http_status:null,String(b.error_reason||"").slice(0,500),JSON.stringify(Array.isArray(b.redirect_chain)?b.redirect_chain.slice(0,30):[]),String(b.tls_summary||"").slice(0,1000),String(b.gateway_classification||"").slice(0,100),String(b.screenshot_ref||"").slice(0,500),String(b.notes||"").slice(0,2000),"chrome-agent",compactTelemetry(b.telemetry)),
      env.DB.prepare("INSERT INTO audit_evidence(id,organization_id,result_id,final_url,http_status,error_reason,redirect_chain,tls_summary,gateway_classification,screenshot_ref,notes,source_type,telemetry_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(id(),orgId,resultId,String(b.final_url||jobItem.url).slice(0,2000),Number.isInteger(b.http_status)?b.http_status:null,String(b.error_reason||"").slice(0,500),JSON.stringify(Array.isArray(b.redirect_chain)?b.redirect_chain.slice(0,30):[]),String(b.tls_summary||"").slice(0,1000),String(b.gateway_classification||"").slice(0,100),String(b.screenshot_ref||"").slice(0,500),String(b.notes||"").slice(0,2000),"chrome-agent",JSON.stringify(b.telemetry||{}).slice(0,8000)),
      env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,entity_id,after_json) VALUES(?,?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id,identity.name,"chrome-agent","AGENT_RESULT_RECORDED","audit_result",resultId,JSON.stringify({status,url:jobItem.url})),
      env.DB.prepare("UPDATE audit_job_items SET status=? WHERE id=?").bind(status,jobItem.id),
      env.DB.prepare("UPDATE audit_jobs SET completed_count=completed_count+1,status=CASE WHEN status='cancelled' THEN 'cancelled' WHEN completed_count+1>=total_count THEN 'completed' ELSE 'running' END,completed_at=CASE WHEN status='cancelled' THEN completed_at WHEN completed_count+1>=total_count THEN CURRENT_TIMESTAMP ELSE completed_at END WHERE id=?").bind(jobItem.job_id)
    ]);
    return json({ok:true,result_id:resultId});
  }
  if(p==="/api/compliance/assessments"&&req.method==="GET"&&!agentPaths){
    const r=await env.DB.prepare("SELECT c.id control_id,f.name framework,f.version,c.control_code,c.title,c.description,a.status,a.evidence,a.reviewer,a.updated_at FROM compliance_controls c JOIN compliance_frameworks f ON f.id=c.framework_id LEFT JOIN compliance_assessments a ON a.control_id=c.id AND a.organization_id=? ORDER BY f.name,c.control_code").bind(orgId).all();
    return json({assessments:r.results});
  }
  if(p==="/api/compliance/assessments"&&req.method==="POST"&&!agentPaths){
    const b=await body(req),entries=Array.isArray(b.assessments)?b.assessments.slice(0,300):[],stmts=[];
    for(const a of entries){
      const controlId=String(a.control_id||"").slice(0,100),status=String(a.status||"Not assessed");
      if(!["Not assessed","Compliant","Partially compliant","Non-compliant","Not applicable"].includes(status)) continue;
      stmts.push(env.DB.prepare("INSERT INTO compliance_assessments(id,organization_id,control_id,status,evidence,reviewer,updated_at) SELECT ?,?,?,?,?,?,CURRENT_TIMESTAMP WHERE EXISTS(SELECT 1 FROM compliance_controls WHERE id=?) ON CONFLICT(organization_id,control_id) DO UPDATE SET status=excluded.status,evidence=excluded.evidence,reviewer=excluded.reviewer,updated_at=CURRENT_TIMESTAMP").bind(id(),orgId,controlId,status,String(a.evidence||"").slice(0,4000),String(a.reviewer||"").slice(0,120),controlId));
    }
    for(let i=0;i<stmts.length;i+=100) await env.DB.batch(stmts.slice(i,i+100));
    return json({ok:true,saved:stmts.length});
  }
  if(p==="/api/results"&&req.method==="GET"&&!agentPaths){
    const limit=Math.max(1,Math.min(2000,Number(u.searchParams.get("limit")||500)));
    const r=await env.DB.prepare("SELECT id,job_id,name,category,url,status,detail,page_title,final_url,tested_at,http_status,error_reason,redirect_chain,tls_summary,gateway_classification,screenshot_ref,reviewer_notes,source_type,telemetry_json FROM audit_results WHERE organization_id=? ORDER BY tested_at DESC LIMIT ?").bind(orgId,limit).all();
    return json({results:r.results});
  }
  if(p==="/api/jobs/stop"&&req.method==="POST"&&!agentPaths){
    const b=await body(req),jobId=String(b.job_id||"").slice(0,80);
    if(!jobId) return json({error:"job_id is required"},400);
    const job=await env.DB.prepare("SELECT id,status FROM audit_jobs WHERE id=? AND organization_id=?").bind(jobId,orgId).first();
    if(!job) return json({error:"Audit job not found"},404);
    if(job.status==="completed"||job.status==="cancelled") return json({ok:true,status:job.status});
    await env.DB.batch([
      env.DB.prepare("UPDATE audit_job_items SET status='cancelled' WHERE job_id=? AND organization_id=? AND status IN ('queued','running')").bind(jobId,orgId),
      env.DB.prepare("UPDATE audit_jobs SET status='cancelled',completed_at=CURRENT_TIMESTAMP WHERE id=? AND organization_id=?").bind(jobId,orgId)
    ]);
    return json({ok:true,status:"cancelled"});
  }
  if(p==="/api/results/reset"&&req.method==="POST"&&!agentPaths){
    if(!["owner","admin"].includes(identity.role||"")) return json({error:"Only organization owners/admins can reset audit results"},403);
    // Reset must also cancel queued/running work; otherwise an old agent job
    // can repopulate the results immediately after the user clears the screen.
    const cancelled=await env.DB.prepare("UPDATE audit_job_items SET status='cancelled' WHERE organization_id=? AND status IN ('queued','running')").bind(orgId).run();
    await env.DB.prepare("UPDATE audit_jobs SET status='cancelled',completed_at=CURRENT_TIMESTAMP WHERE organization_id=? AND status IN ('queued','running')").bind(orgId).run();
    const r=await env.DB.prepare("DELETE FROM audit_results WHERE organization_id=?").bind(orgId).run();
    return json({ok:true,deleted:r.meta.changes||0,cancelled_items:cancelled.meta.changes||0});
  }
  if(p==="/api/results/manual"&&req.method==="POST"&&!agentPaths){
    const b=await body(req),status=String(b.status||"UNCONFIRMED"),item=b.item||{};
    if(!["ACCESS ALLOWED","BLOCKED","UNCONFIRMED"].includes(status)||!validUrl(item.url)) return json({error:"Invalid manual result"},400);
    const resultId=id();
    const testedAt=new Date().toISOString(),resultName=String(item.name||item.url).slice(0,200),resultCategory=String(item.category||"Custom").slice(0,100),notes=String(b.notes||b.detail||"Manually recorded by reviewer").slice(0,2000);
    await env.DB.prepare("INSERT INTO audit_results(id,organization_id,inventory_id,name,category,url,status,detail,final_url,tested_at,http_status,error_reason,redirect_chain,tls_summary,gateway_classification,screenshot_ref,reviewer_notes,source_type,telemetry_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(resultId,orgId,item.id||null,resultName,resultCategory,item.url,status,notes,String(b.final_url||item.url).slice(0,2000),testedAt,Number.isInteger(b.http_status)?b.http_status:null,String(b.error_reason||"").slice(0,500),JSON.stringify(Array.isArray(b.redirect_chain)?b.redirect_chain.slice(0,30):[]),String(b.tls_summary||"").slice(0,1000),String(b.gateway_classification||"").slice(0,100),String(b.screenshot_ref||"").slice(0,500),notes,"manual",JSON.stringify(b.telemetry||{}).slice(0,8000)).run();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO audit_evidence(id,organization_id,result_id,final_url,http_status,error_reason,redirect_chain,tls_summary,gateway_classification,screenshot_ref,notes,source_type,telemetry_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(id(),orgId,resultId,String(b.final_url||item.url).slice(0,2000),Number.isInteger(b.http_status)?b.http_status:null,String(b.error_reason||"").slice(0,500),JSON.stringify(Array.isArray(b.redirect_chain)?b.redirect_chain.slice(0,30):[]),String(b.tls_summary||"").slice(0,1000),String(b.gateway_classification||"").slice(0,100),String(b.screenshot_ref||"").slice(0,500),notes,"manual",JSON.stringify(b.telemetry||{}).slice(0,8000)),
      env.DB.prepare("INSERT INTO audit_events(id,organization_id,actor_id,actor_email,actor_role,action,entity_type,entity_id,after_json) VALUES(?,?,?,?,?,?,?,?,?)").bind(id(),orgId,identity.id||null,identity.email||"manual reviewer",identity.role||"reviewer","MANUAL_RESULT_RECORDED","audit_result",resultId,JSON.stringify({status,url:item.url}))
    ]);
    return json({ok:true,result_id:resultId},201);
  }
  if(p==="/api/reports/summary"&&req.method==="GET"&&!agentPaths){
    const r=await env.DB.prepare("SELECT status,COUNT(*) count FROM audit_results WHERE organization_id=? GROUP BY status").bind(orgId).all();
    const jobs=await env.DB.prepare("SELECT COUNT(*) count FROM audit_jobs WHERE organization_id=?").bind(orgId).first();
    return json({results:r.results,jobs:jobs.count});
  }
  return json({error:"Not found"},404);
}
// Live audit results and job progress must always read directly from D1.
// Edge-caching these endpoints makes the dashboard show stale counters while
// the Chrome agent is submitting results every few seconds.
const PUBLIC_GET_CACHE_TTLS=new Map([
  // Inventory is a large, mostly static list. Keep it at the edge for five minutes.
  ["/api/inventory",300],
  ["/api/categories",300],
  // Live results and job counters are shared at the edge to avoid every open dashboard
  // repeatedly scanning thousands of D1 rows. Writes invalidate these keys immediately.
  ["/api/results",10],
  ["/api/jobs",10],
  ["/api/health",30],
  ["/api/users",120],
  ["/api/taxonomy/source-status",60],
  ["/api/reports/summary",60],
  ["/api/compliance/posture",60],
  ["/api/compliance/assessments",120],
  ["/api/exceptions",60],
  ["/api/compliance/changes",60],
  ["/api/audit-events",60]
]);
function applyOriginPolicy(response,req,env){
  const headers=new Headers(response.headers);
  headers.delete("Access-Control-Allow-Origin");
  const origin=req.headers.get("Origin");
  const allowed=String(env.ALLOWED_ORIGINS||"https://websitelive.aisecureclouds.com").split(",").map(x=>x.trim()).filter(Boolean);
  if(origin&&allowed.includes(origin)) headers.set("Access-Control-Allow-Origin",origin);
  headers.set("Vary","Origin");
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
async function handleRequest(req,env){
  const url=new URL(req.url);
  const cacheTtl=PUBLIC_GET_CACHE_TTLS.get(url.pathname);
  const publicCacheEnabled=env.PUBLIC_ACCESS_ENABLED==="true"&&!req.headers.has("Authorization")&&!req.headers.has("Cookie");
  if(["POST","PUT","PATCH","DELETE"].includes(req.method)&&publicCacheEnabled){
    const response=await route(req,env);
    if(response.status>=200&&response.status<300){
      try{
        const cache=caches.default;
        // Invalidate the dashboard's canonical GET keys after a successful write so
        // category/import/test changes become visible immediately, not after the TTL.
        const keys=["/api/inventory","/api/categories","/api/results?limit=2000","/api/jobs",
          "/api/users","/api/reports/summary","/api/compliance/posture","/api/compliance/assessments",
          "/api/exceptions","/api/compliance/changes","/api/audit-events",
          ...["IAB%203.1","Web%20Filtering","AISecure%20Security","IPFire%20DBL"].map(source=>"/api/taxonomy/source-status?source="+source)];
        await Promise.all(keys.map(path=>cache.delete(new Request(new URL(path,url.origin).toString(),{method:"GET"}))));
      }catch(e){console.warn("ZTSA edge cache invalidation unavailable",e?.message||e);}
    }
    return applyOriginPolicy(response,req,env);
  }
  const cacheable=req.method==="GET"&&publicCacheEnabled&&cacheTtl;
  if(!cacheable)return applyOriginPolicy(await route(req,env),req,env);
  let cache,key;
  try{
    cache=caches.default;
    key=new Request(url.toString(),{method:"GET"});
    const hit=await cache.match(key);
    if(hit)return applyOriginPolicy(hit,req,env);
  }catch(e){
    console.warn("ZTSA edge cache lookup unavailable; using D1 route",e?.message||e);
    return applyOriginPolicy(await route(req,env),req,env);
  }
  const response=await route(req,env);
  if(response.status===200){
    try{
      const headers=new Headers(response.headers);
      headers.set("Cache-Control","public, max-age=0, s-maxage="+cacheTtl);
      headers.delete("Set-Cookie");
      const cached=new Response(response.clone().body,{status:response.status,statusText:response.statusText,headers});
      await cache.put(key,cached);
    }catch(e){
      console.warn("ZTSA edge cache write unavailable",e?.message||e);
    }
  }
  return applyOriginPolicy(response,req,env);
}
export default { async fetch(req,env){
  try{return await handleRequest(req,env)}
  catch(e){
    const message=String(e?.message||e||"");
    console.error("ZTSA Worker request failed",e?.stack||e);
    if(/7500|daily.{0,30}(read|limit)|rows read|free tier/i.test(message)){
      const now=Date.now(),resetAt=new Date(Math.floor(now/86400000)*86400000+86400000).toISOString();
      return applyOriginPolicy(json({ok:false,database:"quota_exceeded",code:"D1_DAILY_READ_LIMIT",retry_at:resetAt,error:"Cloudflare D1 daily row-read limit has been reached. Existing data is unchanged. Reads will be available after the UTC daily reset, or after upgrading the Cloudflare plan."},429),req,env);
    }
    return applyOriginPolicy(json({error:"Internal server error",message:env.ENVIRONMENT==="development"?String(e):undefined},500),req,env);
  }
} };
