const apiBase=(process.env.ZTSA_API_URL||"").replace(/\/$/,"");
const bootstrapSecret=process.env.ZTSA_BOOTSTRAP_SECRET||"";
const organizationId=process.env.ZTSA_ORGANIZATION_ID||"";
const email=(process.env.ZTSA_OWNER_EMAIL||"").trim().toLowerCase();
const password=process.env.ZTSA_OWNER_PASSWORD||"";
if(!apiBase.startsWith("https://")||!bootstrapSecret||!organizationId||!email||password.length<12){
  throw new Error("Set ZTSA_API_URL, ZTSA_BOOTSTRAP_SECRET, ZTSA_ORGANIZATION_ID, ZTSA_OWNER_EMAIL and ZTSA_OWNER_PASSWORD (at least 12 characters).");
}
const response=await fetch(apiBase+"/api/auth/provision-owner",{
  method:"POST",
  headers:{"Content-Type":"application/json","X-Bootstrap-Secret":bootstrapSecret},
  body:JSON.stringify({organization_id:organizationId,email,password})
});
const data=await response.json().catch(()=>({}));
if(!response.ok) throw new Error(data.error||"Owner provisioning failed.");
console.log(JSON.stringify({ok:true,email:data.email,role:data.role},null,2));
