const cors = {
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Bootstrap-Secret",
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
async function route(req,env){
  const u=new URL(req.url),p=u.pathname;
  if(req.method==="OPTIONS") return new Response(null,{status:204,headers:cors});
  if(p==="/"&&req.method==="GET") return json({ok:true,service:"ztsa-auditor-api",message:"API endpoint only. Use /api/health for health checks.",health:"/api/health"});
  if(p==="/api/health"&&req.method==="GET"){
    try{
      const probe=await env.DB.prepare("SELECT COUNT(*) AS count FROM organizations").first();
      return json({ok:true,service:"ztsa-auditor-api",version:"0.1.0",database:"connected",workspace_initialized:(probe?.count||0)>0});
    }catch(e){
      console.error("ZTSA D1 health probe failed",e?.stack||e);
      return json({ok:false,service:"ztsa-auditor-api",version:"0.1.0",database:"unavailable",error:"D1 database is not ready. Apply the cloud/migrations files and verify the DB binding."},503);
    }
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
  const agentPaths=p.startsWith("/api/agent/");
  let identity;
  if(agentPaths){
    identity=await auth(req,env,"agent");
  }else if(env.PUBLIC_ACCESS_ENABLED==="true"){
    const publicOrg=await env.DB.prepare("SELECT id,name FROM organizations ORDER BY created_at LIMIT 1").first();
    if(!publicOrg) return json({error:"Public workspace is not initialized. Run the one-time organization bootstrap first."},503);
    identity={id:publicOrg.id,organization_id:publicOrg.id,name:publicOrg.name,role:"owner",public:true};
  }else{
    identity=await auth(req,env,"org");
  }
  if(!identity) return json({error:"Unauthorized"},401);
  if(identity.role==="bootstrap"&&!(p==="/api/inventory/import"&&req.method==="POST")) return json({error:"Legacy bootstrap token is restricted to inventory import"},403);
  if(identity.email&&req.method!=="GET"&&req.method!=="HEAD"&&req.method!=="OPTIONS"){
    const role=identity.role||"viewer";
    const analystWrites=["/api/inventory/import","/api/jobs","/api/jobs/stop","/api/results/manual"];
    if(role==="viewer"||(role==="analyst"&&!analystWrites.includes(p))) return json({error:"Your organization role does not permit this action"},403);
  }
  const orgId=identity.organization_id||identity.id;
  if(p==="/api/categories"&&req.method==="GET"){
    const r=await env.DB.prepare("SELECT name FROM categories WHERE organization_id=? ORDER BY name").bind(orgId).all();
    return json({categories:r.results.map(x=>x.name)});
  }
  if(p==="/api/inventory"&&req.method==="GET"){
    const q=String(u.searchParams.get("q")||"").slice(0,100),cat=u.searchParams.get("category");
    const r=await env.DB.prepare("SELECT id,name,category,url,enabled FROM website_inventory WHERE organization_id=? AND (?='' OR category=?) AND (?='' OR name LIKE '%'||?||'%' OR url LIKE '%'||?||'%') ORDER BY category,name LIMIT 2000").bind(orgId,cat||"",cat||"",q,q,q).all();
    return json({items:r.results});
  }
  if(p==="/api/inventory/import"&&req.method==="POST"){
    if(agentPaths) return json({error:"Forbidden"},403);
    const b=await body(req),items=Array.isArray(b.items)?b.items.slice(0,500):[];
    const stmts=[];
    for(const x of items){
      if(!validUrl(x.url)) continue;
      const cat=String(x.category||"Custom").slice(0,100),name=String(x.name||x.url).slice(0,200);
      stmts.push(env.DB.prepare("INSERT INTO categories(organization_id,name) VALUES(?,?) ON CONFLICT(organization_id,name) DO NOTHING").bind(orgId,cat));
      stmts.push(env.DB.prepare("INSERT INTO website_inventory(id,organization_id,name,category,url) VALUES(?,?,?,?,?) ON CONFLICT(organization_id,url) DO UPDATE SET name=excluded.name,category=excluded.category,updated_at=CURRENT_TIMESTAMP").bind(id(),orgId,name,cat,x.url));
    }
    for(let i=0;i<stmts.length;i+=100) await env.DB.batch(stmts.slice(i,i+100));
    return json({ok:true,accepted:items.length});
  }
  if(p==="/api/agents/pair-code"&&req.method==="POST"&&!agentPaths){
    const rnd=new Uint32Array(1);crypto.getRandomValues(rnd);const code=String(100000+(rnd[0]%900000)),expires=Math.floor(Date.now()/1000)+300;
    await env.DB.prepare("INSERT INTO agent_pair_codes(code_hash,organization_id,expires_at) VALUES(?,?,?)").bind(await hash(code),orgId,expires).run();
    return json({code,expires_in_seconds:300});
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
    const r=await env.DB.prepare("SELECT id,name,category,url FROM website_inventory WHERE organization_id=? AND enabled=1 ORDER BY category,name LIMIT 2000").bind(orgId).all();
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
    const r=await env.DB.prepare("SELECT id,job_id,name,category,url,status,detail,page_title,final_url,tested_at FROM audit_results WHERE organization_id=? ORDER BY tested_at DESC LIMIT ?").bind(orgId,limit).all();
    return json({results:r.results});
  }
  if(p==="/api/agent/heartbeat"&&req.method==="POST"){
    const b=await body(req);await env.DB.prepare("UPDATE agents SET status='online',last_seen_at=CURRENT_TIMESTAMP,version=? WHERE id=?").bind(String(b.version||"").slice(0,40),identity.id).run();
    return json({ok:true});
  }
  if(p==="/api/agent/jobs/next"&&req.method==="GET"){
    const next=await env.DB.prepare("SELECT id,job_id,name,category,url FROM audit_job_items WHERE organization_id=? AND (status='queued' OR (status='running' AND COALESCE(claimed_at,created_at)<=datetime('now','-5 minutes'))) ORDER BY CASE WHEN status='queued' THEN 0 ELSE 1 END,created_at LIMIT 1").bind(orgId).first();
    if(!next) return json({item:null});
    const changed=await env.DB.prepare("UPDATE audit_job_items SET status='running',claimed_by=?,claimed_at=CURRENT_TIMESTAMP WHERE id=? AND (status='queued' OR (status='running' AND COALESCE(claimed_at,created_at)<=datetime('now','-5 minutes')))").bind(identity.id,next.id).run();
    if(!changed.meta.changes) return json({item:null});
    await env.DB.prepare("UPDATE audit_jobs SET status='running',started_at=COALESCE(started_at,CURRENT_TIMESTAMP) WHERE id=?").bind(next.job_id).run();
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
      env.DB.prepare("INSERT INTO audit_results(id,organization_id,job_id,job_item_id,agent_id,inventory_id,name,category,url,status,detail,page_title,final_url,tested_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(resultId,orgId,jobItem.job_id,jobItem.id,identity.id,jobItem.inventory_id,jobItem.name,jobItem.category,jobItem.url,status,String(b.detail||"").slice(0,2000),String(b.page_title||"").slice(0,300),String(b.final_url||jobItem.url).slice(0,2000),testedAt),
      env.DB.prepare("UPDATE audit_job_items SET status=? WHERE id=?").bind(status,jobItem.id),
      env.DB.prepare("UPDATE audit_jobs SET completed_count=completed_count+1,status=CASE WHEN completed_count+1>=total_count THEN 'completed' ELSE 'running' END,completed_at=CASE WHEN completed_count+1>=total_count THEN CURRENT_TIMESTAMP ELSE completed_at END WHERE id=?").bind(jobItem.job_id)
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
    const r=await env.DB.prepare("SELECT id,job_id,name,category,url,status,detail,page_title,final_url,tested_at FROM audit_results WHERE organization_id=? ORDER BY tested_at DESC LIMIT ?").bind(orgId,limit).all();
    return json({results:r.results});
  }
  if(p==="/api/jobs/stop"&&req.method==="POST"&&!agentPaths){
    const b=await body(req),jobId=String(b.job_id||"").slice(0,80);
    if(!jobId) return json({error:"job_id is required"},400);
    const job=await env.DB.prepare("SELECT id,status FROM audit_jobs WHERE id=? AND organization_id=?").bind(jobId,orgId).first();
    if(!job) return json({error:"Audit job not found"},404);
    if(job.status==="completed"||job.status==="cancelled") return json({ok:true,status:job.status});
    await env.DB.batch([
      env.DB.prepare("UPDATE audit_job_items SET status='cancelled' WHERE job_id=? AND organization_id=? AND status='queued'").bind(jobId,orgId),
      env.DB.prepare("UPDATE audit_jobs SET status='cancelled',completed_at=CURRENT_TIMESTAMP WHERE id=? AND organization_id=?").bind(jobId,orgId)
    ]);
    return json({ok:true,status:"cancelled"});
  }
  if(p==="/api/results/reset"&&req.method==="POST"&&!agentPaths){
    if(!["owner","admin"].includes(identity.role||"")) return json({error:"Only organization owners/admins can reset audit results"},403);
    const r=await env.DB.prepare("DELETE FROM audit_results WHERE organization_id=?").bind(orgId).run();
    return json({ok:true,deleted:r.meta.changes||0});
  }
  if(p==="/api/results/manual"&&req.method==="POST"&&!agentPaths){
    const b=await body(req),status=String(b.status||"UNCONFIRMED"),item=b.item||{};
    if(!["ACCESS ALLOWED","BLOCKED","UNCONFIRMED"].includes(status)||!validUrl(item.url)) return json({error:"Invalid manual result"},400);
    const resultId=id();
    await env.DB.prepare("INSERT INTO audit_results(id,organization_id,name,category,url,status,detail,tested_at) VALUES(?,?,?,?,?,?,?,?)").bind(resultId,orgId,String(item.name||item.url).slice(0,200),String(item.category||"Custom").slice(0,100),item.url,status,String(b.detail||"Manually recorded by reviewer").slice(0,2000),new Date().toISOString()).run();
    return json({ok:true,result_id:resultId},201);
  }
  if(p==="/api/reports/summary"&&req.method==="GET"&&!agentPaths){
    const r=await env.DB.prepare("SELECT status,COUNT(*) count FROM audit_results WHERE organization_id=? GROUP BY status").bind(orgId).all();
    const jobs=await env.DB.prepare("SELECT COUNT(*) count FROM audit_jobs WHERE organization_id=?").bind(orgId).first();
    return json({results:r.results,jobs:jobs.count});
  }
  return json({error:"Not found"},404);
}
function applyOriginPolicy(response,req,env){
  const headers=new Headers(response.headers);
  headers.delete("Access-Control-Allow-Origin");
  const origin=req.headers.get("Origin");
  const allowed=String(env.ALLOWED_ORIGINS||"https://websitelive.aisecureclouds.com").split(",").map(x=>x.trim()).filter(Boolean);
  if(origin&&allowed.includes(origin)) headers.set("Access-Control-Allow-Origin",origin);
  headers.set("Vary","Origin");
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
export default { async fetch(req,env){
  try{return applyOriginPolicy(await route(req,env),req,env)}
  catch(e){console.error("ZTSA Worker request failed",e?.stack||e);return applyOriginPolicy(json({error:"Internal server error",message:env.ENVIRONMENT==="development"?String(e):undefined},500),req,env)}
} };
