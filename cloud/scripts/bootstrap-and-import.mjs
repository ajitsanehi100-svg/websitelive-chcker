import fs from "node:fs/promises";

const apiBase=(process.env.ZTSA_API_URL||"").replace(/\/$/,"");
const bootstrapSecret=process.env.ZTSA_BOOTSTRAP_SECRET||"";
const organizationName=process.env.ZTSA_ORGANIZATION_NAME||"ZTSA Organization";
if(!apiBase.startsWith("https://")||!bootstrapSecret){
  throw new Error("Set ZTSA_API_URL and ZTSA_BOOTSTRAP_SECRET before running this script.");
}
const seed=JSON.parse(await fs.readFile(new URL("../seed/inventory-v2.2.0.json",import.meta.url),"utf8"));
const boot=await fetch(apiBase+"/api/bootstrap",{
  method:"POST",
  headers:{"Content-Type":"application/json","X-Bootstrap-Secret":bootstrapSecret},
  body:JSON.stringify({organization_name:organizationName,categories:seed.categories})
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
  organization_api_token:apiToken,
  warning:"Copy the API token now. It is returned only once. Do not commit it or share it."
},null,2));
