// Builds the admin console as a static site for GitHub Pages: node scripts/build-pages.mjs [outdir]
import { build } from "esbuild";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.resolve(root, process.argv[2] ?? "site");
const admin = path.join(root, "app/admin");
await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(out, { recursive: true });

const browserClient = {
  name: "browser-read-client",
  setup(b) {
    b.onResolve({ filter: /scripts\/read-client\.mjs$/ }, () => ({ path: path.join(root, "app/pages/read-client.browser.mjs") }));
    // Anchor's NodeWallet requires these lazily; the read-only console never calls it.
    b.onResolve({ filter: /^(fs|process)$/ }, args => ({ path: args.path, namespace: "node-stub" }));
    b.onLoad({ filter: /.*/, namespace: "node-stub" }, () => ({ contents: "module.exports = {};", loader: "js" }));
  }
};
await build({
  entryPoints: [path.join(root, "app/pages/entry.js")], outfile: path.join(out, "main.js"),
  bundle: true, format: "esm", minify: true, target: "es2022",
  define: { "process.env.ANCHOR_BROWSER": "true" }, inject: [path.join(admin, "buffer.mjs")],
  plugins: [browserClient], logLevel: "warning"
});
await fs.copyFile(path.join(admin, "admin.css"), path.join(out, "admin.css"));

const rpc = "https://api.devnet.solana.com";
const csp = `default-src 'self'; connect-src 'self' ${rpc} wss://api.devnet.solana.com; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'`;
const notice = '<p class="meta">공개 페이지 · Solana devnet을 브라우저에서 직접 읽습니다. 감시자는 운영자 쪽에서 도는 프로그램이라 이 페이지에는 사건 기록이 표시되지 않습니다. devnet 감시 기록은 <a href="https://github.com/kimsabin725/third-ledger/blob/main/docs/devnet-watcher.md" target="_blank" rel="noopener noreferrer">문서</a>에 있습니다.</p>';
const template = await fs.readFile(path.join(admin, "index.html"), "utf8");
const page = (view, title) => template
  .replaceAll("{{view}}", view).replaceAll("{{title}}", title)
  .replace('<meta charset="utf-8">', `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer">`)
  .replace('href="/admin/admin.css"', 'href="admin.css"')
  .replace('src="/admin/main.js"', 'src="main.js"')
  .replace('href="/admin/settlements"', 'href="settlements.html"')
  .replace('href="/admin/security"', 'href="security.html"')
  .replace('<p class="meta">자동 정지는 R2 규칙만 결정합니다.</p>', '<p class="meta">자동 정지는 R2 규칙만 결정합니다.</p>' + notice);
for (const [file, view, title] of [["index.html","settlements","정산 콘솔"],["settlements.html","settlements","정산 콘솔"],["security.html","security","보안 콘솔"]]) {
  const html = page(view, title);
  if (html.includes("/admin/")) throw new Error(file + "에 서버 경로가 남았습니다.");
  await fs.writeFile(path.join(out, file), html);
}
await fs.writeFile(path.join(out, ".nojekyll"), "");
console.log("정적 콘솔 " + path.relative(root, out) + "/");
