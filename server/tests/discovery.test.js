import express from "express";
import request from "supertest";
import { describe, it, expect } from "vitest";
import { publicOrigin, discoveryPolicy, readablePage } from "../discovery.js";

const origin="https://atelier.invalid";
const catalog=()=>[{id:"work-1",title:"A & B"}];
function site(preview=false,base=origin) {
  const app=express();
  discoveryPolicy(app,{preview,origin:base,catalog});
  app.use((req,res)=>res.send("page"));
  return request(app);
}

describe("Public catalogue discovery",()=>{
  it("uses only an explicit HTTPS site or a single unambiguous HTTPS origin",()=>{
    expect(publicOrigin("",[origin,"http://localhost:8080"])).toBe(origin);
    expect(publicOrigin("",[origin,"https://other.invalid"])).toBe("");
    expect(publicOrigin(origin,[])).toBe(origin);
    expect(publicOrigin("https://user:pass@atelier.invalid",[])).toBe("");
    expect(publicOrigin("https://shop.example.com",[])).toBe("");
  });
  it("separates search from training and ignores incoming Host in the sitemap",async()=>{
    const app=site();
    const robots=await app.get("/robots.txt").expect("Content-Type",/text\/plain/).expect(200);
    expect(robots.text).toContain("User-agent: GPTBot\nDisallow: /");
    expect(robots.text).toContain("OAI-SearchBot");
    expect(robots.text).toContain("Sitemap: "+origin+"/sitemap.xml");
    const xml=await app.get("/sitemap.xml").set("Host","wrong.invalid").expect(200);
    expect(xml.text).toContain(origin+"/product/work-1");
    expect(xml.text).not.toMatch(/wrong.invalid|admin|orders|checkout/);
    await site(false,"").get("/sitemap.xml").expect(404);
  });
  it("keeps preview pages and non-public routes out of search",async()=>{
    await site(true).get("/robots.txt").expect(200,"User-agent: *\nDisallow: /\n");
    await site(true).get("/sitemap.xml").expect(404);
    await site(true).get("/").expect("X-Robots-Tag",/noindex/);
    for(const path of ["/admin","/checkout","/orders","/paid/abc","/api/admin/settings"]) {
      await site().get(path).expect("X-Robots-Tag",/noindex/);
    }
    await site().get("/api/products/item/image/0").expect("TDM-Reservation","1");
  });
  it("renders escaped HTML and machine-readable descriptions without prices",()=>{
    const base="<head></head><body></body>";
    const title='A </script><script>1</script> & $&';
    const page=readablePage(base,{title,origin,path:"/product/work-1",product:{id:"work-1",imageCount:1,priceSats:500}});
    expect(page).not.toContain("<script>1");
    expect(page).not.toContain("priceSats");
    expect(JSON.parse(page.split('application/ld+json">')[1].split("</script>")[0]).name).toBe(title);
    expect(page).toContain(origin+"/api/products/work-1/thumb/0");
    expect(readablePage(base,{origin,path:"/gallery",catalog})).toContain('href="/product/work-1">A &amp; B</a>');
  });
  it("keeps hidden image data and cached validators private while allowing admin preview",async()=>{
    const {app}=await import("../index.js");
    const {Products}=await import("../db.js");
    const item=Products.create({title:"Hidden",priceSats:1,images:["data:image/png;base64,iVBORw0KGgo="]});
    const path="/api/products/"+item.id+"/image/0.png";
    const image=await request(app).get(path).expect(200);
    Products.update(item.id,{hidden:true});
    expect(Products.publicIndex().some(row=>row.id===item.id)).toBe(false);
    await request(app).get(path).set("If-None-Match",image.headers.etag).expect(404);
    await request(app).get(path.replace("/image/","/thumb/")).expect(404);
    const admin=request.agent(app);
    await admin.post("/api/admin/login").send({pin:process.env.ADMIN_PIN}).expect(200);
    await admin.get(path).expect("Cache-Control",/private, no-store/).expect(200);
  });
});
