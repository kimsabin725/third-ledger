import fs from "node:fs/promises";
import { readOnlyPage } from "../read-only.mjs";
import { RPC, idl, conn } from "../../scripts/read-client.mjs";
import { alerts } from "../../watcher/alerts.mjs";

const base = new URL("./", import.meta.url);
const routes = new Map([
  ["/", ["read-only.html", "text/html; charset=utf-8"]],
  ["/admin/read-only.js", ["dist/read-only.js", "text/javascript; charset=utf-8"]],
  ["/admin", ["index.html", "text/html; charset=utf-8"]],
  ["/admin/settlements", ["index.html", "text/html; charset=utf-8"]],
  ["/admin/security", ["index.html", "text/html; charset=utf-8"]],
  ["/admin/admin.css", ["admin.css", "text/css; charset=utf-8"]],
  ["/admin/main.js", ["dist/main.js", "text/javascript; charset=utf-8"]]
]);

export async function serveAdmin(req, res, url) {
  if (!["/admin/config", "/admin/alerts"].includes(url.pathname) && !routes.has(url.pathname)) return false;
  const rpc = new URL(RPC);
  const headers = {
    "content-security-policy": "default-src 'self'; connect-src 'self' " + rpc.origin + "; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
    "x-content-type-options": "nosniff", "cache-control": "no-store", "referrer-policy": "no-referrer"
  };
  if (req.method !== "GET") res.writeHead(405, headers).end();
  else if (url.pathname === "/admin/alerts") {
    conn.getGenesisHash().then(hash => alerts(hash, url.searchParams.get("pair")))
      .then(rows => res.writeHead(200, { ...headers, "content-type": "application/json" }).end(JSON.stringify(rows)))
      .catch(() => res.writeHead(503, headers).end());
  } else if (url.pathname === "/admin/config") {
    res.writeHead(200, { ...headers, "content-type": "application/json" }).end(JSON.stringify({ rpc: RPC, idl }));
  } else {
    const [file, mime] = routes.get(url.pathname);
    try {
      if (file==="index.html") await fs.access(new URL("dist/main.js",base));
      const bytes = await fs.readFile(new URL(file,base));
      let body = bytes;
      if (file==="read-only.html") {
        const hasBundle = await fs.access(new URL("dist/read-only.js",base)).then(() => true, error => {
          if (error.code==="ENOENT") return false;
          throw error;
        });
        body = await readOnlyPage(bytes.toString("utf8"),url.searchParams,hasBundle);
      }
      if (file==="index.html") body = bytes.toString("utf8")
        .replaceAll("{{view}}",url.pathname==="/admin/security" ? "security" : "settlements")
        .replaceAll("{{title}}",url.pathname==="/admin/security" ? "보안 콘솔" : "정산 콘솔");
      res.writeHead(200,{...headers,"content-type":mime}).end(body);
    } catch (error) {
      res.writeHead(503,{...headers,"content-type":"text/plain; charset=utf-8"})
        .end(error.code==="ENOENT" ? "저장소 루트에서 npm run admin:build 실행 후 새로고침하세요." : "화면 조회 실패 · 다시 조회하세요.");
    }
  }
  return true;
}
