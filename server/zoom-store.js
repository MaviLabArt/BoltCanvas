import { randomUUID } from "node:crypto";
import { readFileSync, statfsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import express from "express";
import { prepareArtworkBundle, ARTWORK_IMAGE_LIMITS as limits } from "./artwork-deep-zoom.js";

export function zoomStore(db) {
  // Keep every durable derivative in SQLite. A single online backup includes all levels.
  db.exec(`
    CREATE TABLE IF NOT EXISTS zoom_sets (
      id TEXT PRIMARY KEY, manifest TEXT NOT NULL, thumb BLOB NOT NULL, pending TEXT, expires INTEGER);
    CREATE TABLE IF NOT EXISTS zoom_tiles (
      id TEXT REFERENCES zoom_sets ON DELETE CASCADE, level INTEGER, x INTEGER, y INTEGER,
      body BLOB NOT NULL, PRIMARY KEY(id,level,x,y)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS image_zoom_hash ON product_images(hash);
  `);
  const collect = db.prepare(`DELETE FROM zoom_sets WHERE (expires IS NULL OR expires < ?)
    AND NOT EXISTS (SELECT 1 FROM product_images WHERE hash=zoom_sets.id)`);
  const settle = db.transaction(fn => {
    const result = fn();
    db.prepare(`UPDATE zoom_sets SET pending=NULL, expires=NULL WHERE expires IS NOT NULL
      AND EXISTS (SELECT 1 FROM product_images WHERE hash=zoom_sets.id)`).run();
    collect.run(Date.now());
    return result;
  });
  const insert = db.prepare("INSERT INTO zoom_tiles VALUES(?,?,?,?,?)");
  const commit = db.transaction(({directory,...info}) => {
    const id = randomUUID();
    const thumb = readFileSync(join(directory,"thumb.webp"));
    const data = "data:image/webp;base64,"+readFileSync(join(directory,"detail.webp")).toString("base64");
    db.prepare("INSERT INTO zoom_sets VALUES(?,?,?,?,?)")
      .run(id,JSON.stringify(info),thumb,data,Date.now()+86400000);
    let count=0;
    for(let l=0;l<=info.maxLevel;l++){
      const span=limits.tileSize*2**(info.maxLevel-l);
      for(let x=0;x<Math.ceil(info.width/span);x++)
        for(let y=0;y<Math.ceil(info.height/span);y++){
          const buf=readFileSync(join(directory,"zoom_files",String(l),x+"_"+y+".webp"));
          if(buf.toString("ascii",8,12)!=="WEBP") throw Error("Invalid tile");
          insert.run(id,l,x,y,buf);
          count++;
        }
    }
    if(count!==info.tileCount) throw Error("Incomplete pyramid");
    return {...info,token:"zoom:"+id,thumbnail:"data:image/webp;base64,"+thumb.toString("base64")};
  });
  function resolve(token){
    const hash=token.slice(5);
    const data=db.prepare(`SELECT coalesce(pending,(SELECT data FROM product_images WHERE hash=? LIMIT 1))
      AS data FROM zoom_sets WHERE id=?`).get(hash,hash)?.data;
    if(!data) throw Error("Expired artwork");
    return {hash,data};
  }
  function list(id){
    return db.prepare(`SELECT z.id, z.manifest FROM product_images p LEFT JOIN zoom_sets z ON z.id=p.hash
      WHERE productId=? ORDER BY idx`).all(id).map(r=>r.id?{...JSON.parse(r.manifest),id:r.id}:null);
  }
  let uploading=false;
  function register(app,admin){
    app.post("/api/admin/artwork",admin,(req,res)=>{
      if(uploading) return res.sendStatus(429);
      if(!req.is("application/octet-stream") || req.headers["content-encoding"]) return res.sendStatus(415);
      const size=Number(req.headers["content-length"]);
      if(!Number.isSafeInteger(size)||size<1||size>limits.inputBytes) return res.sendStatus(413);
      collect.run(Date.now());
      for(const path of [tmpdir(),dirname(db.name)]){
        const s=statfsSync(path);
        if(s.bavail*s.bsize<512*1024*1024) return res.sendStatus(507);
      }
      if(db.prepare("SELECT count(*) n FROM zoom_sets WHERE expires IS NOT NULL").get().n>=30)
        return res.sendStatus(507);
      uploading=true;
      const timer=setTimeout(()=>req.destroy(),120000);
      express.raw({type:"application/octet-stream",limit:limits.inputBytes,inflate:false})(req,res,async error=>{
        clearTimeout(timer);
        let bundle;
        try {
          if(error || !Buffer.isBuffer(req.body)) return res.sendStatus(400);
          bundle=await prepareArtworkBundle(req.body,tmpdir());
          if(!res.destroyed) res.set("Cache-Control","no-store").json(commit(bundle));
        } catch(e) {
          res.sendStatus(e.code==="SQLITE_FULL"||e.code==="ENOSPC"?507:422);
        } finally {
          uploading=false;
          if(bundle) await rm(bundle.directory,{recursive:true,force:true}).catch(()=>{});
        }
      });
    });
    app.get("/api/products/:id/zoom/:idx/:hash/:level/:x/:y", (req,res)=>{
      const {id,idx,hash,level,x,y}=req.params;
      res.set({"Cache-Control":"private, no-cache","X-Content-Type-Options":"nosniff"});
      if(![idx,level,x,y].every(v=>/^\d{1,4}$/.test(v))) return res.sendStatus(404);
      const tile=db.prepare(`SELECT t.body FROM products p JOIN product_images i ON p.id=i.productId
        JOIN zoom_tiles t ON t.id=i.hash WHERE p.id=? AND p.hidden=0 AND i.idx=? AND t.id=?
        AND t.level=? AND t.x=? AND t.y=?`).get(id,+idx,hash,+level,+x,+y);
      if(!tile) return res.sendStatus(404);
      res.type("image/webp").set("ETag",'"'+[hash,level,x,y].join("-")+'"').send(tile.body);
    });
  }
  const valid = token => !!db.prepare("SELECT 1 FROM zoom_sets WHERE id=? AND (expires IS NULL OR expires>?)")
    .get(token.slice(5),Date.now());
  async function stageSample(input) {
    const bundle=await prepareArtworkBundle(input,tmpdir());
    try { return commit(bundle).token; }
    finally { await rm(bundle.directory,{recursive:true,force:true}); }
  }
  return {register,resolve,list,settle,valid,stageSample,thumb:hash=>db.prepare("SELECT thumb FROM zoom_sets WHERE id=?").get(hash)?.thumb};
}
