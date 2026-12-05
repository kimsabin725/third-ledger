import fs from "node:fs";
import { clusterFor } from "../app/cluster.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair, PublicKey } from "@solana/web3.js";
import { ROOT, conn, idl, readProgram as program, chainTime } from "../scripts/read-client.mjs";
import { act } from "./act.mjs";
import { roles, eventsFor } from "./events.mjs";
import { judge, configuredModels } from "./judge.mjs";
import { pollCycle, readAtStartup } from "./poll.mjs";
import { evaluate, decisionFor } from "./rules.mjs";
import { eventId, PendingActions, readJournal } from "./journal.mjs";

export const policy = JSON.parse(fs.readFileSync(new URL("./policy.json", import.meta.url)));
const logDir = fileURLToPath(new URL("./log/", import.meta.url));

async function signatures(connection, address, since) {
  const rows = [];
  let before;
  for (;;) {
    const page = await connection.getSignaturesForAddress(address, { before, limit: 100 }, "confirmed");
    for (const item of page) {
      if (item.blockTime != null && item.blockTime < since) return rows;
      rows.push(item);
    }
    if (page.length < 100) return rows;
    before = page.at(-1).signature;
  }
}

export async function watch({ pairs, key, apiKey, models, once = false, decide = judge }, {
  connection = conn, ledger = program, clock = chainTime, directory = logDir, decode = eventsFor, perform = act
} = {}) {
  const startup = { once, interval: policy.pollMs, report: error => console.error("감시자 시작 조회 실패", error.message) };
  const genesis = await readAtStartup(() => connection.getGenesisHash(), startup);
  if (!["local","devnet"].includes(clusterFor(genesis, connection.rpcEndpoint))) throw new Error("로컬 체인과 devnet 전용이다.");
  await readAtStartup(() => fs.mkdirSync(directory, { recursive: true, mode: 0o700 }), startup);
  const file = path.join(directory, genesis + ".jsonl");
  const history = [], seen = new Map(), oldKeys = new Map();
  const pending = new PendingActions();
  const remember = row => {
    if (row.roles) {
      if (!oldKeys.has(row.pair)) oldKeys.set(row.pair, new Set());
      for (const k of Object.keys(row.roles)) oldKeys.get(row.pair).add(k);
    }
    if (row.event) {
      history.push(row.event);
      seen.set(eventId(row.event), row.event.time);
    }
  };
  const audit = row => {
    const serialized = JSON.stringify({ loggedAt: new Date().toISOString(), ...row });
    const line = apiKey ? serialized.replaceAll(apiKey, "[redacted]") : serialized;
    // A partial last line must not swallow the next decision on replay.
    fs.appendFileSync(file, "\n" + line + "\n", { mode: 0o600 });
    if (row.rules?.length || (row.action && row.action !== "none") || row.error) console.log(line);
  };
  function report(error, pair, trigger) {
    const message = String(error.message).slice(0,500);
    try { audit({ pair, trigger, error: message }); }
    catch (diskError) {
      console.error("감시자 기록 실패", diskError.code, apiKey ? message.replaceAll(apiKey, "[redacted]") : message);
    }
  }
  const cutoff = await readAtStartup(clock, startup) - policy.windowSeconds;
  await readAtStartup(async () => {
    history.length = 0;
    seen.clear();
    oldKeys.clear();
    pending.entries.clear();
    await readJournal(file, row => {
      if (row.event && !row.eventId && row.event.time >= cutoff) {
        // Earlier versions also recorded actions that the current rules only alert on.
        const decision = evaluate(row.event, [...history, row.event], policy);
        if (decisionFor(decision, row.answer ?? {}) === row.action) pending.remember(row);
      } else if (row.eventId || row.result) {
        pending.remember(row);
      }
      if (row.roles || row.event?.time >= cutoff) remember(row);
    });
  }, startup);
  const previousRoles = new Map();
  function prepare(now) {
    const since = now - policy.windowSeconds;
    for (const [k, t] of seen) if (t < since) seen.delete(k);
    for (let i = history.length - 1; i >= 0; i--) if (history[i].time < since) history.splice(i,1);
  }

  async function execute(item, now) {
    const { event, action, previousAttempt } = item;
    const log = details => {
      const row = { pair: event.pair, trigger: event.signature, eventId: eventId(event), ...details };
      audit(row);
      pending.remember(row);
    };
    await perform(action, event, { conn: connection, program: ledger, idl, key, now, previousAttempt, audit: log });
  }

  async function scan(pairKey, now) {
    const since = now - policy.windowSeconds;
    let firstError;
    const failed = (error, signature) => {
      firstError ??= error;
      report(error, pairKey, signature);
    };
    for (const item of pending.entries.values()) {
      if (item.event.pair !== pairKey) continue;
      try { await execute(item, now); } catch (error) { failed(error, item.event.signature); }
    }
    const addr = new PublicKey(pairKey);
    const p = await ledger.account.pair.fetch(addr);
    if (!p.custodian.equals(key.publicKey)) throw new Error("설정한 거래 쌍의 보관업자가 다르다.");
    const current = roles(p);
    if (JSON.stringify(current) !== previousRoles.get(pairKey)) {
      const row = { pair: pairKey, roles: current };
      audit(row); remember(row); previousRoles.set(pairKey, JSON.stringify(current));
    }
    const pages = await Promise.all([addr,p.vault].map(a => signatures(connection,a,since)));
    const rows = [...new Map(pages.flat().map(r => [r.signature,r])).values()].sort((a,b) => a.slot-b.slot);
    async function inspect(r) {
      const tx = await connection.getParsedTransaction(r.signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
      if (!tx?.meta || tx.blockTime == null) return;
      for (const e of await decode(tx, pairKey, p, oldKeys.get(pairKey), ledger, idl)) {
        const id = eventId(e);
        if (seen.has(id)) continue;
        const decision = evaluate(e, [...history,e], policy);
        const log = row => audit({ pair: pairKey, trigger: e.signature, ...row });
        const answer = decision.judge ? await decide(e, { key: apiKey, models, timeoutMs: policy.timeoutMs, audit: log }) : { action: "none", reason: "", model: null };
        const action = decisionFor(decision, answer);
        const row = { event: e, eventId: id, rules: decision.rules, answer, action, pair: pairKey };
        audit(row); remember(row);
        pending.remember(row);
        const item = pending.entries.get(id);
        if (item) {
          try { await execute(item, now); } catch (error) { failed(error, e.signature); }
        }
      }
      seen.set(pairKey + "/tx/" + r.signature, r.blockTime);
    }
    for (const r of rows) {
      if (r.blockTime == null || seen.has(pairKey + "/tx/" + r.signature)) continue;
      try { await inspect(r); } catch (error) { failed(error, r.signature); }
    }
    if (once && firstError) throw firstError;
  }

  do {
    const error = await pollCycle(pairs, {
      clock, prepare, scan,
      report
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
