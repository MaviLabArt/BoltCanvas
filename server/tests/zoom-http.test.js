import {it,expect} from "vitest";
import Database from "better-sqlite3";
import sharp from "sharp";
import request from "supertest";

it("publishes only verified derivatives, protects hidden tiles, survives backup and collects only unshared images",async()=>{
  const {app}=await import("../index.js");
  const a=request.agent(app);
  const path="/api/admin/artwork", base="/api/admin/products";
  const upload=data=>a.post(path).type("application/octet-stream").send(data);
  await upload(Buffer.from("fake")).expect(401);
  await a.post("/api/admin/login").send({pin:process.env.ADMIN_PIN}).expect(200);
  await upload(Buffer.from("<svg/>")).expect(422);
  const jpeg=await sharp({create:{width:2300,height:970,channels:3,background:"#428293"}})
    .jpeg().withMetadata({orientation:6}).toBuffer();
  const {body:z}=await upload(jpeg).expect(200);
  expect([z.width,z.height]).toEqual([970,2300]);
  const payload={title:"Studio",priceSats:20,images:[z.token]};
  await a.post(base).send({...payload,images:["zoom:invalid"]}).expect(409);
  const {body:p}=await a.post(base).send(payload).expect(200);
  const {body:copy}=await a.post(base).send(payload).expect(200);
  const url="/api/products/"+p.id;
  const {body:info}=await request(app).get(url+"?images=urls").expect(200);
  const route="/zoom/0/"+info.zoom[0].id+"/"+z.maxLevel+"/0/0";
  const tile=await request(app).get(url+route).expect(200);
  await request(app).get(url+route).set("If-None-Match",tile.headers.etag).expect(304);
  for(const [link,height] of [[info.imageUrls[0],1800],[info.thumbUrls[0],480]]){
    const {body}=await request(app).get(link).expect(200);
    const meta=await sharp(body).metadata();
    expect(meta.height).toBe(height);
    expect(meta.exif).toBeUndefined();
    expect(meta.format).toBe("webp");
  }
  const source=new Database(process.env.DB_FILE);
  const backup=process.env.DB_FILE+".online";
  await source.backup(backup);
  const db=new Database(backup,{readonly:true});
  expect(db.pragma("integrity_check",{simple:true})).toBe("ok");
  expect(db.pragma("foreign_key_check")).toEqual([]);
  expect(db.prepare("SELECT COUNT(*) n FROM zoom_tiles").get().n).toBe(z.tileCount);
  db.close();
  const edit=base+"/"+p.id;
  const legacy="data:image/webp;base64,"+(await sharp(jpeg).resize(40).webp().toBuffer()).toString("base64");
  await a.put(edit).send({images:[legacy,z.token]}).expect(200);
  await request(app).get(url+route).expect(404);
  const moved=route.replace("/zoom/0/","/zoom/1/");
  await request(app).get(url+moved).expect(200);
  await a.put(edit).send({hidden:true}).expect(200);
  for(const path of [url,url+moved,url+"/thumb/1",url+"/image/1"]) await request(app).get(path).expect(404);
  await a.delete(edit).expect(200);
  await request(app).get("/api/products/"+copy.id+route).expect(200);
  await a.delete(base+"/"+copy.id).expect(200);
  expect(source.prepare("SELECT COUNT(*) n FROM zoom_tiles").get().n).toBe(0);
  source.close();
},30000);

it("isolates legacy SVG and blocks non-image documents on the store origin",async()=>{
  const {app}=await import("../index.js");
  const {Settings,Products}=await import("../db.js");
  const svg="data:image/svg+xml;base64,"+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"/>').toString("base64");
  Settings.setAll({logo:svg,logoLight:svg,nostrStallImage:svg});
  const p=Products.create({title:"SVG",priceSats:2,images:[svg,"data:text/html;base64,SGVsbG8="]});
  const path="/api/products/"+p.id;
  for(const url of ["/api/public/store-logo","/api/public/stall-logo",path+"/image/0"]){
    await request(app).get(url).expect(200).expect("Content-Type",/image\/svg\+xml/)
      .expect("X-Content-Type-Options","nosniff").expect("Content-Security-Policy",/sandbox/);
  }
  await request(app).get(path+"/thumb/0").expect(200).expect("Content-Type",/image\/png/);
  await request(app).get(path+"/image/1").expect(415);
});
