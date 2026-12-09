// Answers the console's server routes inside the browser for the GitHub Pages build.
import { readLedger, readPayments } from "../ledger-data.mjs";
import { RPC, idl, PublicKey } from "./read-client.browser.mjs";

export const DEMO_PAIR = "DNcsTXfLsoHBHnTS2EE52U47XStosqK8AwKWxjyxvyYD";

const params = new URLSearchParams(location.search);
if (!params.get("pair")) {
  params.set("pair", DEMO_PAIR);
  history.replaceState(null, "", location.pathname + "?" + params + location.hash);
}

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });
const original = globalThis.fetch.bind(globalThis);

async function route(url) {
  if (url.pathname.endsWith("/admin/config")) return json(200, { rpc: RPC, idl });
  // The watcher runs next to the operator's node, not on a static host.
  if (url.pathname.endsWith("/admin/alerts")) return json(200, null);
  const pair = url.searchParams.get("pair");
  try { new PublicKey(pair || ""); }
  catch { return json(400, { error: "거래 쌍 주소를 확인하세요." }); }
  try {
    if (url.pathname.endsWith("/api/ledger")) return json(200, await readLedger(pair));
    const period = Number(url.searchParams.get("period"));
    if (!Number.isSafeInteger(period)) return json(400, { error: "잘못된 정산 기간" });
    return json(200, await readPayments(pair, period));
  } catch (error) {
    const missing = String(error.message).includes("Account does not exist") || String(error.message).includes("discriminator");
    return json(missing ? 404 : 503, { error: missing ? "이 네트워크에서 거래 쌍을 찾지 못했습니다." : "RPC에서 장부 데이터를 읽지 못했습니다. 다시 조회하세요." });
  }
}

globalThis.fetch = (input, init) => {
  if (typeof input === "string" && input.startsWith("/")) {
    const url = new URL(input, location.origin);
    if (/\/(admin\/(config|alerts)|api\/(ledger|payments))$/.test(url.pathname)) return route(url);
  }
  return original(input, init);
};
