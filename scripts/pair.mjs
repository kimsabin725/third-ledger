import {
  program, conn, deployer, config, PID, LOCAL, UNIT, Keypair, PublicKey, SystemProgram, TOKEN_PROGRAM_ID,
  bn, usdc, fmt, sleep, chainTime, waitUntil, send, fund, balance, ensureMint, mintTo, ata, sha,
  pairPda, vaultPda, notePda, hashPda, settlementPda, versionPda, instrPda, createAssociatedTokenAccountIdempotentInstruction,
} from "./lib.mjs";

export async function setupPair(sceneName, funding = 2_000) {
  const NOV = 202611;
  const DELAY = Number(process.env.PAYABLE_DELAY ?? (LOCAL ? 30 : 75));
  const run = Date.now().toString(36);
  const k = Object.fromEntries(["B", "A", "custodian", "bSigner", "instructor", "approver", "payer", "aSigner1", "aSigner2"].map((n) => [n, Keypair.generate()]));

  const mint = await ensureMint();
  const pair = pairPda(k.B.publicKey, k.A.publicKey, mint);
  const vault = vaultPda(pair);
  const settlement = settlementPda(pair, NOV);
  const a1 = ata(k.A.publicKey, mint);
  const bUsdc = ata(k.B.publicKey, mint);
  const m = program.methods;

  async function ensureConfig() {
    if (await conn.getAccountInfo(config)) return;
    const programData = PublicKey.findProgramAddressSync([PID.toBuffer()], new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111"))[0];
    const ix = await m.initialize().accountsPartial({ authority: deployer.publicKey, program: PID, programData, config, usdcMint: mint, systemProgram: SystemProgram.programId }).instruction();
    await send("initialize (허용 mint 고정)", ix, [deployer]);
  }

  async function screen(title) {
    const s = await program.account.settlement.fetch(settlement);
    const v = await program.account.version.fetch(versionPda(settlement, s.currentVersion));
    const now = await chainTime();
    const payable = now < v.payableAt.toNumber() ? 0n : BigInt(v.approvedTotal) - BigInt(s.paidTotal) - BigInt(v.heldTotal);
    const per = s.notePaid.map((n) => `${labels.get(n.note.toBase58())} ${fmt(n.paid)}`).join(" · ");
    console.log(`  화면 v${s.currentVersion}: 승인 ${fmt(v.approvedTotal)} / 기지급 ${fmt(s.paidTotal)} / 보류 ${fmt(v.heldTotal)} / 오늘 가능 ${fmt(payable > 0n ? payable : 0n)}${title ? `  (${title})` : ""}`);
    console.log(`  화물별 입금: ${per}`);
    return { s, v, payable };
  }

  const labels = new Map();
  const step = (n, text) => console.log(`\n${n}. ${text}`);

  console.log(`${sceneName} · ${LOCAL ? "로컬" : "devnet"} · 프로그램 ${PID.toBase58()} · 금액 단위 ${UNIT} (기획안 숫자 1 = ${Number(UNIT) / 1e6} USDC)`);
  await fund(Object.values(k).map((x) => x.publicKey), 0.03);
  await ensureConfig();
  if (LOCAL) await mintTo(mint, k.B.publicKey, BigInt(funding) * UNIT);
  else {
    const src = ata(deployer.publicKey, mint);
    const { createTransferCheckedInstruction } = await import("@solana/spl-token");
    await send(`B사 계정에 USDC 이체 (${funding.toLocaleString("en-US")})`, [
      createAssociatedTokenAccountIdempotentInstruction(deployer.publicKey, bUsdc, k.B.publicKey, mint),
      createTransferCheckedInstruction(src, mint, bUsdc, deployer.publicKey, BigInt(funding) * UNIT, 6),
    ], [deployer]);
  }
  await send("A사 수취 계정 A-1 생성", createAssociatedTokenAccountIdempotentInstruction(deployer.publicKey, a1, k.A.publicKey, mint), [deployer]);

  const roles = { signer: k.bSigner.publicKey, instructor: k.instructor.publicKey, approver: k.approver.publicKey, payer: k.payer.publicKey };
  await send("create_pair (B사 → A사)", await m.createPair(roles, k.custodian.publicKey).accountsPartial({
    debtor: k.B.publicKey, creditor: k.A.publicKey, config, mint, pair, vault, debtorRefund: bUsdc, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
  }).instruction(), [k.B]);
  await send("accept_pair (A사, 수취 계정 A-1 등록)", await m.acceptPair({ signerA: k.aSigner1.publicKey, signerB: k.aSigner2.publicKey }, [a1]).accountsPartial({ creditor: k.A.publicKey, pair }).instruction(), [k.A]);

  const notes = [["DN-1101", "운임", 1_000], ["DN-1102", "하역", 600], ["DN-1103", "서류", 400]];
  const note = {};
  for (const [no, label, amt] of notes) {
    const h = await sha(`${run}/${no}.pdf`);
    note[label] = notePda(pair, no);
    labels.set(note[label].toBase58(), label);
    await send(`register_note ${no} ${label} ${amt}`, await m.registerNote(no, { service: {} }, usdc(amt), h).accountsPartial({
      signer: k.aSigner1.publicKey, pair, note: note[label], fileHashRecord: hashPda(pair, h), systemProgram: SystemProgram.programId,
    }).instruction(), [k.aSigner1]);
  }
  await send("open_settlement 2026-11", await m.openSettlement(NOV).accountsPartial({ signer: k.bSigner.publicKey, pair, settlement, systemProgram: SystemProgram.programId }).instruction(), [k.bSigner]);

  async function propose(who, n, lines, payableAt) {
    const details = await sha(`${run}/v${n}`);
    await send(`propose_statement v${n}`, await m.proposeStatement(n, lines.map(([nt, a]) => ({ note: nt, approved: usdc(a), held: bn(0) })), a1, bn(payableAt), { usdcOnly: {} }, details).accountsPartial({
      signer: who.publicKey, pair, settlement, version: versionPda(settlement, n), systemProgram: SystemProgram.programId,
    }).instruction(), [who]);
  }
  async function sign(who, n, opts) {
    const v = await program.account.version.fetch(versionPda(settlement, n));
    const terms = { revision: v.revision, approvedTotal: v.approvedTotal, payee: v.payee, payableAt: v.payableAt, detailsHash: v.detailsHash };
    const ix = await m.signStatement(n, terms).accountsPartial({ signer: who.publicKey, pair, settlement, version: versionPda(settlement, n), prevVersion: n > 1 ? versionPda(settlement, n - 1) : null })
      .remainingAccounts(v.lines.map((l) => ({ pubkey: l.note, isSigner: false, isWritable: true }))).instruction();
    return send(`sign_statement v${n} (${who === k.bSigner ? "B사" : "A사"})`, ix, [who], opts);
  }
  async function create(req, amt, allocs, opts) {
    const s = await program.account.settlement.fetch(settlement);
    return send(`create_instruction ${req} ${amt}`, await m.createInstruction(req, usdc(amt), allocs.map(([nt, a]) => ({ note: nt, amount: usdc(a) }))).accountsPartial({
      signer: k.instructor.publicKey, pair, settlement, version: versionPda(settlement, s.currentVersion), instruction: instrPda(settlement, req), systemProgram: SystemProgram.programId,
    }).instruction(), [k.instructor], opts);
  }
  const approve = async (req) => send(`approve_instruction ${req}`, await m.approveInstruction().accountsPartial({ signer: k.approver.publicKey, pair, settlement, instruction: instrPda(settlement, req) }).instruction(), [k.approver]);
  async function pay(req, opts, label = "") {
    const i = await program.account.payInstruction.fetch(instrPda(settlement, req));
    return send(`pay ${req}${label}`, await m.pay().accountsPartial({
      payer: k.payer.publicKey, pair, settlement, version: versionPda(settlement, i.version), instruction: instrPda(settlement, req), mint, vault, payee: a1, tokenProgram: TOKEN_PROGRAM_ID,
    }).instruction(), [k.payer], opts);
  }
  const reject = (r) => console.log(`  거절: ${r.code}`);

  return { k, mint, pair, vault, settlement, a1, bUsdc, note, labels, propose, sign, create, approve, pay, screen, reject, step, NOV, DELAY, m, run };
}
