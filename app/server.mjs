import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { getAccount } from "@solana/spl-token";
import { program, conn, ROOT, PID, UNIT, PublicKey, fmt, chainTime, balance, settlementPda, versionPda } from "../scripts/lib.mjs";

const PORT = Number(process.env.PORT ?? 5173);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const short = (k) => { const s = k.toBase58(); return `${s.slice(0, 4)}…${s.slice(-4)}`; };
const when = (t) => (Number(t) ? new Date(Number(t) * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC" : "—");
const statusName = (s) => Object.keys(s)[0];

function latestPair() {
  const dir = path.join(ROOT, ".keys", "runs");
  if (!fs.existsSync(dir)) return null;
  const f = fs.readdirSync(dir).filter((n) => n.startsWith("scene1-")).sort().at(-1);
  return f ? JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).pair : null;
}

const SUSPECT_WINDOW = 7 * 24 * 3600;

function suspect(p, at, from, to) {
  const t = Number(at);
  const open = p.pausedAt.toNumber() !== 0 && t >= p.pausedAt.toNumber() - SUSPECT_WINDOW && t <= p.pausedAt.toNumber();
  return open || (Number(to) !== 0 && t >= Number(from) && t <= Number(to));
}

function verdict(i, s, versions, now, p, paidOn, payeeState) {
  const no = (text, code) => [`거절: ${text} (${code})`, "bad"];
  if (!i.executed && !i.cancelled && payeeState === "missing") return no("수취 토큰 계정이 없음", "AccountNotInitialized");
  if (!i.executed && !i.cancelled && payeeState === "wrong-mint") return no("수취 토큰 계정의 mint가 다름", "ConstraintTokenMint");
  if (p.pausedAt.toNumber() !== 0 && now < p.pauseUntil.toNumber()) return no("정지 중", "Paused");
  if (i.cancelled) return ["취소됨 (InstructionCancelled)", "off"];
  if (!i.approved) return ["미승인 (InstructionNotApproved)", "off"];
  if (i.executed) return ["집행됨", "done"];
  const v = versions[i.version - 1];
  if (i.version !== s.currentVersion || !v || statusName(v.status) !== "active") {
    return no(`지시가 v${i.version}에 묶여 있음, 현재 유효한 명세는 v${s.currentVersion}`, "InstructionVersionClosed");
  }
  if (now < v.payableAt.toNumber()) return no("지급 가능일 전", "BeforePayableDate");
  if (suspect(p, v.debtorSignedAt, p.debtorSuspectFrom, p.debtorSuspectTo) || suspect(p, v.creditorSignedAt, p.creditorSuspectFrom, p.creditorSuspectTo)) {
    return no("의심 기간에 서명된 명세, 새 키로 재서명 필요", "SuspectStatementNeedsResign");
  }
  if (!p.payees.some((k) => k.equals(v.payee))) return no("수취 계정이 등록 목록에 없음", "PayeeNotRegistered");
  const payable = BigInt(v.approvedTotal) - BigInt(s.paidTotal) - BigInt(v.heldTotal);
  if (BigInt(i.amount) > payable) return no(`오늘 가능 ${fmt(payable > 0n ? payable : 0n)}을 넘음`, "ExceedsPayable");
  let sum = 0n;
  const seen = new Set();
  for (const al of i.allocs) {
    const key = al.note.toBase58();
    if (seen.has(key)) return no("같은 항목이 두 번 배분됨", "DuplicateLine");
    seen.add(key);
    const line = v.lines.find((l) => l.note.equals(al.note));
    if (!line) return no("배분 항목이 현재 명세에 없음", "NoteNotInStatement");
    const limit = BigInt(line.approved) - BigInt(line.held) - (paidOn.get(key) ?? 0n);
    if (BigInt(al.amount) > (limit > 0n ? limit : 0n)) return no("항목별 배분 한도를 넘음", "ExceedsNoteLimit");
    sum += BigInt(al.amount);
  }
  if (sum !== BigInt(i.amount)) return no("배분 합계가 지시 금액과 다름", "AllocationSumMismatch");
  const free = BigInt(p.identified) - BigInt(p.collectedOutstanding);
  if (BigInt(i.amount) > free) return no("금고의 명세 지급용 잔액 부족", "InsufficientIdentifiedFunds");
  if (payeeState === "frozen") return no("수취 토큰 계정이 동결됨", "AccountFrozen");
  return ["지급 가능", "ok"];
}

async function settlementView(pairKey, p, period, now) {
  const sKey = settlementPda(pairKey, period);
  const s = await program.account.settlement.fetchNullable(sKey);
  if (!s) return `<section><h2>${period}</h2><p class="muted">정산 건 없음</p></section>`;
  if (s.currentVersion === 0) return `<section><h2>${period}</h2><p class="muted">아직 양사가 서명한 명세가 없다. 오늘 가능 0</p></section>`;
  const versions = [];
  for (let n = 1; ; n++) {
    const v = await program.account.version.fetchNullable(versionPda(sKey, n));
    if (!v) break;
    versions.push(v);
  }
  const v = versions[s.currentVersion - 1];
  const before = now < v.payableAt.toNumber();
  const raw = BigInt(v.approvedTotal) - BigInt(s.paidTotal) - BigInt(v.heldTotal);
  const payable = before || raw < 0n ? 0n : raw;
  const notes = await Promise.all(v.lines.map((l) => program.account.note.fetch(l.note)));
  let payeeState = "ok";
  try {
    const acct = await getAccount(conn, v.payee);
    if (!acct.mint.equals(p.mint)) payeeState = "wrong-mint";
    else if (acct.isFrozen) payeeState = "frozen";
  } catch {
    payeeState = "missing";
  }
  const paidOn = new Map(s.notePaid.map((n) => [n.note.toBase58(), BigInt(n.paid)]));
  const instrs = (await program.account.payInstruction.all([{ memcmp: { offset: 8, bytes: sKey.toBase58() } }])).map((x) => x.account).sort((a, b) => a.requestNo.localeCompare(b.requestNo));

  const tiles = [
    ["승인", fmt(v.approvedTotal)], ["기지급 (모든 버전)", fmt(s.paidTotal)], ["보류", fmt(v.heldTotal)],
    ["오늘 가능", fmt(payable) + (before ? " (지급일 전)" : "")], ...(BigInt(s.overpaid) > 0n ? [["초과 지급", fmt(s.overpaid)]] : []),
  ].map(([k, val]) => `<div class="tile"><div class="k">${k}</div><div class="v">${val}</div></div>`).join("");
  const lineRows = v.lines.map((l, i) => {
    const paid = paidOn.get(l.note.toBase58()) ?? 0n;
    const left = BigInt(l.approved) - BigInt(l.held) - paid;
    return `<tr><td>${esc(notes[i].number)}</td><td class="n">${fmt(l.approved)}</td><td class="n">${fmt(l.held)}</td><td class="n">${fmt(paid)}</td><td class="n">${fmt(left > 0n ? left : 0n)}</td></tr>`;
  }).join("");
  const verRows = versions.map((x) => `<tr class="${statusName(x.status)}"><td>v${x.number}</td><td>${statusName(x.status) === "active" ? "유효" : statusName(x.status) === "closed" ? "집행 종료" : "서명 대기"}</td><td class="n">${fmt(x.approvedTotal)}</td><td>${when(x.debtorSignedAt)}</td><td>${when(x.creditorSignedAt)}</td></tr>`).join("");
  const insRows = instrs.map((i) => {
    const [t, c] = verdict(i, s, versions, now, p, paidOn, payeeState);
    return `<tr><td>${esc(i.requestNo)}</td><td class="n">${fmt(i.amount)}</td><td>v${i.version}</td><td class="${c}">${esc(t)}</td></tr>`;
  }).join("");
  return `<section>
  <h2>${period} 정산 건 · 현재 v${s.currentVersion}</h2>
  <div class="tiles">${tiles}</div>
  <p class="muted">지급 가능일 ${when(v.payableAt)} · 수취 계정 ${short(v.payee)} · 지급 수단 USDC</p>
  <h3>화물별 (debit note)</h3>
  <table><tr><th>번호</th><th class="n">현재 승인</th><th class="n">보류</th><th class="n">입금 누계</th><th class="n">남은 금액</th></tr>${lineRows}</table>
  <h3>명세 버전</h3>
  <table><tr><th>버전</th><th>상태</th><th class="n">승인</th><th>채무자 서명</th><th>채권자 서명</th></tr>${verRows}</table>
  <h3>지급 지시 (지금 누르면)</h3>
  <table><tr><th>송금 요청</th><th class="n">금액</th><th>묶인 버전</th><th>결과</th></tr>${insRows || `<tr><td colspan="4" class="muted">없음</td></tr>`}</table>
</section>`;
}

async function page(pairStr, periods) {
  const pairKey = new PublicKey(pairStr);
  const p = await program.account.pair.fetch(pairKey);
  const now = await chainTime();
  const vaultBal = await balance(p.vault);
  const unidentified = vaultBal - BigInt(p.identified);
  const paused = p.pausedAt.toNumber() !== 0 && now < p.pauseUntil.toNumber();
  const sections = [];
  for (const period of periods) sections.push(await settlementView(pairKey, p, period, now));
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="3"><title>세 번째 장부</title><style>
:root{--bg:#fafaf8;--fg:#1d1d1b;--muted:#6b6b66;--line:#e2e1dc;--tile:#fff;--ok:#1b7f4b;--bad:#b3261e}
@media (prefers-color-scheme:dark){:root{--bg:#161615;--fg:#ecebe6;--muted:#9a9993;--line:#2e2e2b;--tile:#1f1f1d;--ok:#5fc48f;--bad:#f08a80}}
body{background:var(--bg);color:var(--fg);font:15px/1.5 -apple-system,"Apple SD Gothic Neo",system-ui,sans-serif;margin:0;padding:24px 16px;max-width:880px;margin-inline:auto}
h1{font-size:20px;margin:0 0 4px}h2{font-size:17px;margin:28px 0 10px}h3{font-size:14px;margin:18px 0 6px;color:var(--muted)}
.muted{color:var(--muted);font-size:13px}.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px}
.tile{background:var(--tile);border:1px solid var(--line);border-radius:8px;padding:10px 12px}.k{font-size:12px;color:var(--muted)}.v{font-size:22px;font-variant-numeric:tabular-nums}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line)}th{font-weight:500;color:var(--muted);font-size:12px}
.n{text-align:right;font-variant-numeric:tabular-nums}.ok{color:var(--ok)}.bad{color:var(--bad)}.off,.closed td{color:var(--muted)}.done{color:var(--muted)}
.banner{padding:8px 12px;border-radius:8px;border:1px solid var(--bad);color:var(--bad);margin:12px 0}
</style></head><body>
<h1>세 번째 장부 · 읽기 전용</h1>
<p class="muted">거래 쌍 ${short(pairKey)} · 프로그램 ${short(PID)} · 체인 시각 ${when(now)} · 금액 단위 ${Number(UNIT) / 1e6} USDC</p>
${paused ? `<div class="banner">긴급 정지 중 · ${when(p.pauseUntil)}까지</div>` : ""}
<div class="tiles"><div class="tile"><div class="k">지급 금고 잔액</div><div class="v">${fmt(vaultBal)}</div></div>
<div class="tile"><div class="k">장부 잔액 (명령으로 들어온 돈)</div><div class="v">${fmt(p.identified)}</div></div>
<div class="tile"><div class="k">미식별 입금</div><div class="v">${fmt(unidentified > 0n ? unidentified : 0n)}</div></div></div>
${sections.join("\n")}
</body></html>`;
}

http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost");
  if (u.pathname !== "/") { res.writeHead(404).end(); return; }
  const pair = u.searchParams.get("pair") ?? latestPair();
  const periods = (u.searchParams.get("period") ?? "202611").split(",").map(Number);
  try {
    if (!pair) throw new Error("?pair=<거래 쌍 주소> 가 필요하다");
    const html = await page(pair, periods);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html);
  } catch (e) {
    res.writeHead(500, { "content-type": "text/plain; charset=utf-8" }).end(String(e?.message ?? e));
  }
}).listen(PORT, () => console.log(`읽기 전용 화면: http://localhost:${PORT}/`));
