import fs from "node:fs";
import path from "node:path";
import { program, conn, deployer, LOCAL, KEYS, hasAccount, Keypair, PublicKey, TOKEN_PROGRAM_ID, bn, usdc, fmt, sleep, chainTime, waitUntil, send, saveRun, log, balance, fund, ata, sha, versionPda, instrPda, settlementPda, vaultPda, createAssociatedTokenAccountIdempotentInstruction } from "./lib.mjs";

const m = program.methods;
const reject = (r) => console.log(`  거절: ${r.code}`);
const step = (n, text) => console.log(`\n${n}. ${text}`);

async function payAs(ctx, who, req, payee, label) {
  const i = await program.account.payInstruction.fetch(instrPda(ctx.settlement, req));
  return m.pay().accountsPartial({
    payer: who.publicKey, pair: ctx.pair, settlement: ctx.settlement, version: versionPda(ctx.settlement, i.version), instruction: instrPda(ctx.settlement, req),
    mint: ctx.mint, vault: ctx.vault, payee, tokenProgram: TOKEN_PROGRAM_ID,
  }).instruction().then((ix) => [ix, label]);
}

if (process.argv[2] === "--finish") {
  const saved = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
  const k = Object.fromEntries(Object.entries(saved.keys).map(([n, s]) => [n, Keypair.fromSecretKey(Uint8Array.from(s))]));
  const pair = new PublicKey(saved.pair), mint = new PublicKey(saved.mint);
  const ctx = { pair, mint, settlement: settlementPda(pair, 202611), vault: vaultPda(pair) };
  const a1 = ata(k.A.publicKey, mint);
  console.log("장면 2 (이어서)");
  const resumeIx = () => m.resume({ payerKey: {} }).accountsPartial({ debtorSigner: k.bSigner.publicKey, creditorSigner: k.aSigner1.publicKey, ...(hasAccount("resume", "custodian") ? { custodian: null } : {}), pair }).instruction();
  if (hasAccount("resume", "custodian")) {
    step("5-1", "송금 키를 교체하기 전에 송금 키 유출 범위로 양사 해제 시도");
    reject(await send("resume (송금 키 교체 전)", await resumeIx(), [k.bSigner, k.aSigner1], { expectFail: true }));
  }
  step("5-2", "B사 Squads(여기서는 B사 권한자 키)로 송금 키 교체 확정");
  await send("confirm_rotation (B사 송금 키)", await m.confirmRotation(true).accountsPartial({ authority: k.B.publicKey, pair }).instruction(), [k.B]);
  const [ixPaused] = await payAs(ctx, k.newPayer, "R-2", a1);
  reject(await send("pay R-2 (새 송금 키, 정지 중)", ixPaused, [k.newPayer], { expectFail: true }));
  step("5-3", "양사 각 1인 해제. 송금 키만 유출됐으므로 기존 명세 그대로 재개");
  await send("resume (B사 서명자 + A사 서명자, 범위: 송금 키)", await resumeIx(), [k.bSigner, k.aSigner1]);
  const [ixOld] = await payAs(ctx, k.payer, "R-2", a1);
  reject(await send("pay R-2 (유출된 옛 송금 키)", ixOld, [k.payer], { expectFail: true }));
  const before = await balance(a1);
  const [ixNew] = await payAs(ctx, k.newPayer, "R-2", a1);
  await send("pay R-2 (새 송금 키)", ixNew, [k.newPayer]);
  console.log(`  A사 수취 +${fmt((await balance(a1)) - before)}`);
  const f = saveRun("scene2-finish", { pair: saved.pair });
  console.log(`\n장면 2 끝. 기록: ${f}`);
  process.exit(0);
}

const { setupPair } = await import("./pair.mjs");
const ctx = await setupPair("장면 2", 1_000);
const { k, mint, pair, vault, settlement, a1, bUsdc, note, propose, sign, create, approve, screen } = ctx;

const payableAt = (await chainTime()) + ctx.DELAY;
await propose(k.aSigner1, 1, [[note.운임, 1_000], [note.하역, 600], [note.서류, 400]], payableAt);
await sign(k.bSigner, 1);
await send("deposit 1,000", await m.deposit(usdc(1_000)).accountsPartial({ debtor: k.B.publicKey, pair, mint, from: bUsdc, vault, tokenProgram: TOKEN_PROGRAM_ID }).instruction(), [k.B]);
await waitUntil(payableAt);
await create("R-1", 500, [[note.운임, 500]]);
await approve("R-1");
await create("R-2", 100, [[note.하역, 100]]);
await approve("R-2");
await screen("지급 가능일 이후, 승인된 지시 R-1 500 · R-2 100");

const leaked = k.payer;
const thief = Keypair.generate();
await fund([thief.publicKey], 0.01);
const thiefAcct = ata(thief.publicKey, mint);
await send("공격자 토큰 계정 생성", createAssociatedTokenAccountIdempotentInstruction(deployer.publicKey, thiefAcct, thief.publicKey, mint), [deployer]);

step(1, "털린 B사 송금 키로 UI 없이 트랜잭션을 직접 만들어 수취 계정을 자기 계정으로 바꿔 지급");
const [ix1] = await payAs(ctx, leaked, "R-1", thiefAcct);
reject(await send("pay R-1 → 공격자 계정", ix1, [leaked], { expectFail: true }));

step(2, "같은 키로 A사 수취 계정을 자기 계정으로 바꾸는 요청");
reject(await send("propose_payee (송금 키 혼자)", await m.proposePayee(thiefAcct, false).accountsPartial({ signerOne: leaked.publicKey, signerTwo: leaked.publicKey, pair }).instruction(), [leaked], { expectFail: true }));

step(3, "같은 키로 B사 명의 명세 서명이나 지시 승인");
const h = await sha("forged");
reject(await send("propose_statement v2 (송금 키)", await m.proposeStatement(2, [{ note: note.운임, approved: usdc(1_000), held: bn(0) }], a1, bn(payableAt), { usdcOnly: {} }, h).accountsPartial({
  signer: leaked.publicKey, pair, settlement, version: versionPda(settlement, 2),
}).instruction(), [leaked], { expectFail: true }));
await create("R-9", 100, [[note.서류, 100]]);
reject(await send("approve_instruction R-9 (송금 키)", await m.approveInstruction().accountsPartial({ signer: leaked.publicKey, pair, settlement, instruction: instrPda(settlement, "R-9") }).instruction(), [leaked], { expectFail: true }));

step(4, "공격자가 할 수 있는 최대치: 이미 승인된 지시를 A사 계정으로 집행");
const [ix4] = await payAs(ctx, leaked, "R-1", a1);
await send("pay R-1 → A-1", ix4, [leaked]);
console.log(`  A사 수취 ${fmt(await balance(a1))} / 공격자 수취 ${fmt(await balance(thiefAcct))}`);

step("변형", "명세 서명 키까지 털려 다음 달 명세에 공격자 계정을 넣는 경우");
const DEC = 202612, decSettlement = settlementPda(pair, DEC);
await send("open_settlement 2026-12 (B사 서명 키)", await m.openSettlement(DEC).accountsPartial({ signer: k.bSigner.publicKey, pair, settlement: decSettlement }).instruction(), [k.bSigner]);
reject(await send("propose_statement 12월 v1 → 공격자 계정", await m.proposeStatement(1, [{ note: note.운임, approved: usdc(1_000), held: bn(0) }], thiefAcct, bn(payableAt), { usdcOnly: {} }, h).accountsPartial({
  signer: k.bSigner.publicKey, pair, settlement: decSettlement, version: versionPda(decSettlement, 1),
}).instruction(), [k.bSigner], { expectFail: true }));


step(5, "보관업자 긴급 정지 → B사 Squads로 송금 키 교체(24시간 대기, 정지 중)");
await send("pause (보관업자)", await m.pause().accountsPartial({ signer: k.custodian.publicKey, pair }).instruction(), [k.custodian]);
const [ix5] = await payAs(ctx, leaked, "R-2", a1);
reject(await send("pay R-2 (정지 중)", ix5, [leaked], { expectFail: true }));
const newPayer = Keypair.generate();
await fund([newPayer.publicKey], 0.01);
await send("propose_rotation (B사 송금 키 → 새 키)", await m.proposeRotation({ payer: {} }, newPayer.publicKey).accountsPartial({ authority: k.B.publicKey, pair }).instruction(), [k.B]);
reject(await send("confirm_rotation (대기 전)", await m.confirmRotation(true).accountsPartial({ authority: k.B.publicKey, pair }).instruction(), [k.B], { expectFail: true }));

const keys = Object.fromEntries(Object.entries({ ...k, newPayer }).map(([n, x]) => [n, Array.from(x.secretKey)]));
const stateFile = path.join(KEYS, `scene2-${ctx.run}.json`);
fs.writeFileSync(stateFile, JSON.stringify({ pair: pair.toBase58(), mint: mint.toBase58(), keys }), { mode: 0o600 });
const f = saveRun("scene2", { pair: pair.toBase58(), vault: vault.toBase58(), mint: mint.toBase58() });
console.log(`\n장면 2 앞부분 끝. 트랜잭션 ${log.length}건 (거절 ${log.filter((x) => !x.ok).length}건) 기록: ${f}`);
console.log(`24시간 뒤: node scripts/scene2.mjs --finish ${stateFile}`);
