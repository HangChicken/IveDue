// Serve the Worker locally through Node: worker.fetch + site/public as ASSETS.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const repo = process.argv[2];
const worker = (await import(path.join(repo, "site/ivedue-worker.js"))).default;
const pub = path.join(repo, "site/public");
const types = { ".mp4": "video/mp4", ".jpg": "image/jpeg", ".woff2": "font/woff2" };
const ASSETS = { fetch: async (req) => {
  const p = path.join(pub, new URL(req.url).pathname);
  if (!fs.existsSync(p)) return new Response("nf", { status: 404 });
  return new Response(fs.readFileSync(p), { headers: { "content-type": types[path.extname(p)] || "application/octet-stream" } });
} };
http.createServer(async (req, res) => {
  const r = await worker.fetch(new Request("http://localhost:8788" + req.url), { ASSETS }, { waitUntil() {} });
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(8788, () => console.log("site on http://localhost:8788"));
