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
