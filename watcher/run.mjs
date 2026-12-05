import fs from "node:fs";
import { clusterFor } from "../app/cluster.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { Keypair, PublicKey } from "@solana/web3.js";
import { ROOT, conn, idl, readProgram as program, chainTime } from "../scripts/read-client.mjs";
import { act } from "./act.mjs";
import { roles, eventsFor } from "./events.mjs";
import { judge, configuredModels } from "./judge.mjs";
import { pollCycle, readAtStartup } from "./poll.mjs";
import { evaluate, decisionFor } from "./rules.mjs";

export const policy = JSON.parse(fs.readFileSync(new URL("./policy.json", import.meta.url)));
const logDir = fileURLToPath(new URL("./log/", import.meta.url));

async function signatures(address, since) {
  const rows = [];
  let before;
  for (;;) {
    const page = await conn.getSignaturesForAddress(address, { before, limit: 100 }, "confirmed");
    for (const item of page) {
      if (item.blockTime != null && item.blockTime < since) return rows;
      rows.push(item);
    }
    if (page.length < 100) return rows;
    before = page.at(-1).signature;
  }
}

export async function watch({ pairs, key, apiKey, models, once = false, decide = judge }) {
  const startup = { once, interval: policy.pollMs, report: error => console.error("감시자 시작 조회 실패", error.message) };
  const genesis = await readAtStartup(() => conn.getGenesisHash(), startup);
  if (!["local","devnet"].includes(clusterFor(genesis, conn.rpcEndpoint))) throw new Error("로컬 체인과 devnet 전용이다.");
  fs.mkdirSync(logDir, { recursive: true, mode: 0o700 });
  const file = path.join(logDir, genesis + ".jsonl");
  const history = [], seen = new Map(), oldKeys = new Map();
  const remember = row => {
    if (row.roles) {
      if (!oldKeys.has(row.pair)) oldKeys.set(row.pair, new Set());
      for (const k of Object.keys(row.roles)) oldKeys.get(row.pair).add(k);
    }
    if (row.event) {
      history.push(row.event);
      seen.set(row.event.pair + "/" + row.event.signature + "/" + row.event.index, row.event.time);
    }
  };
  const audit = row => {
    const serialized = JSON.stringify({ loggedAt: new Date().toISOString(), ...row });
    const line = apiKey ? serialized.replaceAll(apiKey, "[redacted]") : serialized;
    fs.appendFileSync(file, line + "\n", { mode: 0o600 });
    if (row.rules?.length || (row.action && row.action !== "none") || row.error) console.log(line);
  };
  if (fs.existsSync(file)) {
    const cutoff = await readAtStartup(chainTime, startup) - policy.windowSeconds;
    const lines = createInterface({ input:fs.createReadStream(file, { encoding:"utf8" }), crlfDelay:Infinity });
    for await (const line of lines) {
      if (!line) continue;
      const row = JSON.parse(line);
      if (row.roles || row.event?.time >= cutoff) remember(row);
    }
  }
  const previousRoles = new Map();
  function prepare(now) {
    const since = now - policy.windowSeconds;
    for (const [k, t] of seen) if (t < since) seen.delete(k);
    for (let i = history.length - 1; i >= 0; i--) if (history[i].time < since) history.splice(i,1);
  }

  async function scan(pairKey, now) {
    const since = now - policy.windowSeconds;
    const addr = new PublicKey(pairKey);
    const p = await program.account.pair.fetch(addr);
    if (!p.custodian.equals(key.publicKey)) throw new Error("설정한 거래 쌍의 보관업자가 다르다.");
    const current = roles(p);
    if (JSON.stringify(current) !== previousRoles.get(pairKey)) {
      const row = { pair: pairKey, roles: current };
      audit(row); remember(row); previousRoles.set(pairKey, JSON.stringify(current));
    }
    const pages = await Promise.all([addr,p.vault].map(a => signatures(a,since)));
    const rows = [...new Map(pages.flat().map(r => [r.signature,r])).values()].sort((a,b) => a.slot-b.slot);
    for (const r of rows) {
      if (r.blockTime == null || seen.has(pairKey + "/tx/" + r.signature)) continue;
      const tx = await conn.getParsedTransaction(r.signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
      if (!tx?.meta || tx.blockTime == null) continue;
      for (const e of await eventsFor(tx, pairKey, p, oldKeys.get(pairKey), program, idl)) {
        const id = pairKey + "/" + e.signature + "/" + e.index;
        if (seen.has(id)) continue;
        const decision = evaluate(e, [...history,e], policy);
        const log = row => audit({ pair: pairKey, trigger: e.signature, ...row });
        const answer = decision.judge ? await decide(e, { key: apiKey, models, timeoutMs: policy.timeoutMs, audit: log }) : { action: "none", reason: "", model: null };
        const action = decisionFor(decision, answer);
        const row = { event: e, rules: decision.rules, answer, action, pair: pairKey };
        audit(row); remember(row);
        if (!["none","alert"].includes(action)) {
          try { await act(action, e, { conn, program, idl, key, now, audit: log }); }
          catch (error) { log({ action, error: String(error.message).slice(0,500) }); }
        }
      }
      seen.set(pairKey + "/tx/" + r.signature, r.blockTime);
    }
  }

  do {
    const error = await pollCycle(pairs, {
      clock: chainTime, prepare, scan,
      report: (error, pair) => audit({ pair, error: String(error.message).slice(0,500) })
    });
    if (once && error) throw error;
    if (!once) await new Promise(r => setTimeout(r, policy.pollMs));
  } while (!once);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const location = fs.realpathSync(process.env.WATCHER_KEY);
  if (!path.relative(fs.realpathSync(ROOT), location).startsWith(".." + path.sep)) throw new Error("WATCHER_KEY는 저장소 밖에 둔다.");
  const pairs = (process.env.PAIRS ?? "").split(",").map(p => p.trim()).filter(Boolean);
  if (!pairs.length) throw new Error("PAIRS에 거래 쌍 주소가 필요하다.");
  await watch({ pairs, key: Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(location)))),
    apiKey: process.env.OPENROUTER_API_KEY, models: configuredModels() });
}
