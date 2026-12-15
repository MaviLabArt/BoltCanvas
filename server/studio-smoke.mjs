// Run against a throwaway Studio home, never a developer's previous preview.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const home = mkdtempSync(join(tmpdir(), "studio-smoke-"));
const origin = "http://127.0.0.1:8080";
async function check(previous) {
  const child = spawn(process.execPath, [fileURLToPath(new URL("./studio.mjs", import.meta.url))], {
    env: { HOME: home, PATH: process.env.PATH }, stdio: ["ignore","pipe","inherit"]
  });
  const stopped = once(child,"exit");
  const timeout = setTimeout(()=>child.kill("SIGKILL"),90000);
  try {
    let pin, loopback = false;
    const lines = createInterface({input:child.stdout});
    for await (const line of lines) {
      if(line.includes("decifratura OK")) loopback = true;
      if(line.includes("PIN:")) { pin = line.split("PIN:").pop().trim(); break; }
    }
    assert(pin && loopback,"Startup or relay self-test failed");
    const get = path=>fetch(origin+path);
    assert.equal((await get("/api/health")).status,200);
    assert.equal((await get("/api/admin/products")).status,401);
    let cookie="";
    const post = (path,body,binary=false)=>fetch(origin+path,{
      method:"POST",headers:{origin,cookie,"Content-Type":binary?"application/octet-stream":"application/json"},
      body:binary?body:JSON.stringify(body)
    });
    assert.equal((await post("/api/checkout/create-invoice",{})).status,403);
    assert.equal((await post("/api/admin/studio-relay",{})).status,401);
    const login=await post("/api/admin/login",{pin});
    assert.equal(login.status,200);
    cookie=login.headers.getSetCookie().map(c=>c.split(";")[0]).join("; ");
    assert.equal((await (await post("/api/admin/studio-relay",{})).json()).verified,true);
    const valuation = "/api/admin/valuation";
    assert.equal((await get(valuation)).status,401);
    const readValuation = async () => (await fetch(origin+valuation+"?catalog=1",{headers:{cookie}})).json();
    const state = await readValuation();
    assert.equal(state.studio,true);
    assert.equal(state.config.enabled,!!previous);
    if (!previous) {
      const save=await fetch(origin+valuation,{method:"PUT",headers:{origin,cookie,"Content-Type":"application/json"},
        body:JSON.stringify({revision:state.revision,config:{...state.config,enabled:true,artist:true}})});
      assert.equal(save.status,200);
      const data=await save.json();
      assert.equal(data.latest.source,"studio");
      assert.equal(data.rows.length,3);
      const row=data.rows.find(item=>item.title==="Demo 01");
      assert.equal((await post(valuation+"/convert",{revision:data.revision,rate:data.latest.rate,confirm:true,
        mode:"dynamic",rows:[{id:row.id,token:row.token,amount:"540",priceSats:693000}]})).status,200);
    }
    const approved=await readValuation();
    assert.equal(approved.active,1);
    // The first pass uploads a fourth eligible artwork; it must survive restart.
    assert.deepEqual(approved.allRows.map(row=>row.title).sort(),
      previous ? ["Demo 01","Demo 02","Demo 03","Synthetic"] : ["Demo 01","Demo 02","Demo 03"]);
    if (previous) {
      const uploaded=approved.allRows.find(row=>row.title==="Synthetic");
      assert.equal(uploaded.mode,"fixed");
      assert.equal(uploaded.priceSats,100);
    }
    assert.equal(approved.allRows.find(row=>row.title==="Demo 01").mode,"dynamic");
    assert.equal(approved.latest.rate,"78000");
    assert.equal((await (await get("/api/products")).json()).find(p=>p.title==="Demo 01").priceSats,693000);
    if (previous) {
      assert.equal((await post(valuation+"/restore",{id:approved.backups[0].id,confirm:true})).status,200);
      assert.equal((await readValuation()).active,0);
    }
    const shippingPath="/api/admin/valuation/shipping/preset";
    assert.equal((await get(shippingPath)).status,401);
    const readShipping=async(unit="")=>(await fetch(origin+shippingPath+unit,{headers:{cookie}})).json();
    let shipping=await readShipping();
    assert.equal(shipping.unit,previous?"CHF":"sats");
    assert.equal(shipping.rows.filter(r=>!r.productId).length,9);
    if(!previous){
      shipping=await readShipping("?unit=CHF");
      assert.equal(shipping.latest.rate,"74000");
      const save=await fetch(origin+shippingPath,{method:"PUT",headers:{origin,cookie,"Content-Type":"application/json"},
        body:JSON.stringify({unit:"CHF",domesticCountry:"IT",token:shipping.token,confirm:true,
          zones:shipping.rows.filter(r=>!r.productId).map(r=>({id:r.zoneId,name:r.name,countries:r.countries,value:r.zoneId==="domestic"?"20":r.value})),overrides:[]})});
      assert.equal(save.status,200);
      shipping=await save.json();
      assert.equal(shipping.savedUnit,"CHF");
    }
    assert.equal(shipping.rows.find(r=>r.zoneId==="domestic"&&!r.productId).value,"20");
    assert.equal(shipping.rows.find(r=>r.zoneId==="domestic"&&!r.productId).priceSats,28000);
    if(previous){
      assert.equal((await post(shippingPath+"/restore",{id:shipping.backups[0].id,token:shipping.token,confirm:true})).status,200);
      assert.equal((await readShipping()).unit,"sats");
    }
    const sample=(await (await get("/api/products")).json()).find(p=>p.title==="Demo 03");
    assert.equal((await (await get("/api/products/"+sample.id+"?images=urls")).json()).zoom[0].height,3600);
    let route=previous;
    if(!route){
      const bytes=await sharp({create:{width:2200,height:1400,channels:3,background:"#865735"}}).jpeg().toBuffer();
      const z=await (await post("/api/admin/artwork",bytes,true)).json();
      assert.equal(z.width,2200);
      const p=await (await post("/api/admin/products",{title:"Synthetic",priceSats:100,images:[z.token]})).json();
      route="/api/products/"+p.id+"/zoom/0/"+z.token.slice(5)+"/"+z.maxLevel+"/0/0";
    }
    const response=await get(route);
    assert.equal(response.status,200);
    assert.equal((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).format,"webp");
    return route;
  } finally {
    child.kill();
    await stopped;
    clearTimeout(timeout);
  }
}
try {
  const first=await check();
  await check(first);
  assert(readdirSync(join(home,"Library","Application Support","Bancarella","Studio-Unified-20261214"))
    .some(name=>name.startsWith("before-start-")));
  console.log("Studio smoke OK",process.platform,process.arch);
} finally {
  rmSync(home,{recursive:true,force:true});
}
