import fs from "node:fs/promises";

const apiBase=(process.env.ZTSA_API_URL||"").replace(/\/$/,"");
const bootstrapSecret=process.env.ZTSA_BOOTSTRAP_SECRET||"";
const organizationName=process.env.ZTSA_ORGANIZATION_NAME||"ZTSA Organization";
const ownerEmail=(process.env.ZTSA_OWNER_EMAIL||"").trim().toLowerCase();
const ownerPassword=process.env.ZTSA_OWNER_PASSWORD||"";
if(!apiBase.startsWith("https://")||!bootstrapSecret||!ownerEmail||ownerPassword.length<12){
  throw new Error("Set ZTSA_API_URL, ZTSA_BOOTSTRAP_SECRET, ZTSA_OWNER_EMAIL and ZTSA_OWNER_PASSWORD (at least 12 characters).");
}
const seed=JSON.parse(await fs.readFile(new URL("../seed/inventory-v2.2.0.json",import.meta.url),"utf8"));
const boot=await fetch(apiBase+"/api/bootstrap",{
  method:"POST",
  headers:{"Content-Type":"application/json","X-Bootstrap-Secret":bootstrapSecret},
  body:JSON.stringify({organization_name:organizationName,owner_email:ownerEmail,owner_password:ownerPassword,categories:seed.categories})
});
const bootData=await boot.json();
if(!boot.ok) throw new Error(bootData.error||"Organization bootstrap failed.");
const apiToken=bootData.api_token;
let imported=0;
for(let i=0;i<seed.items.length;i+=100){
  const chunk=seed.items.slice(i,i+100);
  const r=await fetch(apiBase+"/api/inventory/import",{
    method:"POST",
    headers:{"Content-Type":"application/json","Authorization":"Bearer "+apiToken},
    body:JSON.stringify({items:chunk})
  });
  const data=await r.json();
  if(!r.ok) throw new Error(data.error||"Inventory import failed at record "+i);
  imported+=data.accepted||0;
}
console.log(JSON.stringify({
  organization_id:bootData.organization_id,
  organization_name:bootData.organization_name,
  imported_records:imported,
  original_records:seed.record_count,
  category_count:seed.categories.length,
  owner_login:ownerEmail,
  organization_api_token_saved_for_legacy_import_only:true,
  warning:"Use the owner email/password to sign in. Keep bootstrap credentials private and delete them from your shell after use."
},null,2));
