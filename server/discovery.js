// Only configured public origins may appear in canonical URLs and sitemaps.
export function publicOrigin(configured, origins) {
  const values = configured ? [configured] : origins;
  const valid = new Set();
  for (const value of values) {
    try {
      const url = new URL(value);
      if (url.protocol === "https:" && !url.username && !url.password &&
          url.pathname === "/" && !url.search && !url.hash &&
          !/^(?:localhost|127\.0\.0\.1|\[::1\]|(?:.*\.)?example\.(?:org|net|com))$/i.test(url.hostname)) {
        valid.add(url.origin);
      }
    } catch { /* No guessed domain for malformed settings. */ }
  }
  return valid.size === 1 ? [...valid][0] : "";
}

const pages = ["/", "/gallery", "/about", "/commissions"];
const privateRule = "noindex, nofollow, noarchive";
export function discoveryPolicy(app, {preview, origin, catalog}) {
  app.use((req,res,next)=>{
    res.set("TDM-Reservation","1");
    if (preview || !(pages.includes(req.path) || /^\/product\/[^/]+\/?$/.test(req.path) ||
        /^\/api\/products\/[^/]+\/(?:image|thumb)\//.test(req.path) || req.path.startsWith("/assets/"))) {
      res.set("X-Robots-Tag",privateRule);
    }
    next();
  });
  app.get("/robots.txt", (_req,res)=>{
    res.type("text/plain");
    if (preview) return res.send("User-agent: *\nDisallow: /\n");
    const rules = ["Allow: /","Disallow: /admin","Disallow: /cart","Disallow: /checkout",
      "Disallow: /orders","Disallow: /paid/","Disallow: /api/",
      "Allow: /api/products/*/image/","Allow: /api/products/*/thumb/","Allow: /api/public/store-logo"];
    res.send(["User-agent: GPTBot","Disallow: /","",
      "User-agent: OAI-SearchBot","User-agent: *",...rules,"",
      ...(origin ? ["Sitemap: "+origin+"/sitemap.xml"] : []),""].join("\n"));
  });
  app.get("/sitemap.xml", (_req,res)=>{
    if (preview || !origin) return res.sendStatus(404);
    const paths = [...pages,...catalog().map(row=>"/product/"+encodeURIComponent(row.id))];
    res.type("application/xml").send('<?xml version="1.0" encoding="UTF-8"?>\n'+
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+
      paths.map(path=>"<url><loc>"+origin+path+"</loc></url>").join("\n")+"\n</urlset>");
  });
}

function html(text) {
  return String(text || "").replaceAll("&","&amp;").replaceAll("<","&lt;")
    .replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
}

export function readablePage(base, { origin, path, title, description, product, catalog }) {
  const canonical = origin ? origin+path : "";
  const schema = {
    "@context":"https://schema.org",
    "@type": product ? "Product" : path==="/gallery" ? "CollectionPage" : path==="/about" ? "AboutPage" : "WebPage",
    name:title, description:description || undefined, url:canonical || undefined
  };
  let body = "<h1>"+html(title)+"</h1><p>"+html(description)+"</p>";
  if (product && product.imageCount) {
    const index = Math.min(product.imageCount-1, Math.max(0,Number(product.mainImageIndex)||0));
    const src = "/api/products/"+encodeURIComponent(product.id)+"/thumb/"+index;
    if (origin) schema.image=origin+src;
    body += '<img src="'+html(src)+'" alt="'+html(title)+'">';
  }
  if (path==="/gallery") {
    body += "<ul>"+catalog().map(row=>'<li><a href="/product/'+encodeURIComponent(row.id)+'">'+
      html(row.title)+"</a></li>").join("")+"</ul>";
  }
  const metadata = (canonical ? '<link rel="canonical" href="'+html(canonical)+'">' : "")+
    '<script type="application/ld+json">'+JSON.stringify(schema).replaceAll("<","\\u003c")+"</script>";
  return base.replace("</head>",()=>metadata+"</head>").replace("</body>",()=>
    '<noscript><main>'+body+'<a href="/gallery">Catalogue</a></main></noscript></body>');
}
