// B사 법인 지갑을 Squads v4 2-of-3 멀티시그로 두고, 그 금고 주소를 거래 쌍의 채무자 권한자로 쓴다.
// Squads가 하는 일은 기획안대로 두 가지: 지급 금고에 입금, 자기 회사 역할 키 교체.
import * as multisig from "@sqds/multisig";
import fs from "node:fs";
import path from "node:path";
import { TransactionMessage, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { createTransferCheckedInstruction } from "@solana/spl-token";
import {
  program, conn, deployer, config, PID, LOCAL, UNIT, KEYS, Keypair, PublicKey, SystemProgram, TOKEN_PROGRAM_ID,
  usdc, fmt, send, saveRun, log, fund, balance, ensureMint, mintTo, ata, pairPda, vaultPda, createAssociatedTokenAccountIdempotentInstruction,
} from "./lib.mjs";

const m = program.methods;
const finish = process.argv[2] === "--finish" ? JSON.parse(fs.readFileSync(process.argv[3], "utf8")) : null;
const load = (s) => Keypair.fromSecretKey(Uint8Array.from(s));
const members = finish ? finish.members.map(load) : [Keypair.generate(), Keypair.generate(), Keypair.generate()];
const createKey = finish ? load(finish.createKey) : Keypair.generate();
const A = finish ? load(finish.A) : Keypair.generate();
const roles = { signer: Keypair.generate(), instructor: Keypair.generate(), approver: Keypair.generate(), payer: Keypair.generate() };
const custodian = Keypair.generate();
const aSigners = [Keypair.generate(), Keypair.generate()];

console.log(`Squads 연결 · ${LOCAL ? "로컬(devnet Squads v4 프로그램 복제)" : "devnet"} · 프로그램 ${PID.toBase58()}`);
if (!finish) await fund([...members.map((x) => x.publicKey), A.publicKey], 0.05);
const mint = await ensureMint();
if (!(await conn.getAccountInfo(config))) {
  const programData = PublicKey.findProgramAddressSync([PID.toBuffer()], new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111"))[0];
  await send("initialize (허용 mint 고정)", await m.initialize().accountsPartial({ authority: deployer.publicKey, program: PID, programData, config, usdcMint: mint, systemProgram: SystemProgram.programId }).instruction(), [deployer]);
}

const [msPda] = multisig.getMultisigPda({ createKey: createKey.publicKey });
const [bVault] = multisig.getVaultPda({ multisigPda: msPda, index: 0 });
const [programConfig] = multisig.getProgramConfigPda({});
const { treasury } = await multisig.accounts.ProgramConfig.fromAccountAddress(conn, programConfig);
const bVaultUsdc = ata(bVault, mint);
if (!finish) {
  await send("Squads 멀티시그 생성 (B사, 2-of-3)", multisig.instructions.multisigCreateV2({
    treasury, createKey: createKey.publicKey, creator: members[0].publicKey, multisigPda: msPda, configAuthority: null, threshold: 2,
    members: members.map((x) => ({ key: x.publicKey, permissions: multisig.types.Permissions.all() })), timeLock: 0, rentCollector: null,
  }), [members[0], createKey]);
  console.log(`  B사 Squads 금고 주소(=채무자 권한자): ${bVault.toBase58()}`);
  await send("B사 Squads 금고에 수수료용 SOL", SystemProgram.transfer({ fromPubkey: members[0].publicKey, toPubkey: bVault, lamports: 0.03 * LAMPORTS_PER_SOL }), [members[0]]);
  if (LOCAL) await mintTo(mint, bVault, 100n * UNIT);
  else await send("B사 Squads 금고에 USDC", [
    createAssociatedTokenAccountIdempotentInstruction(deployer.publicKey, bVaultUsdc, bVault, mint),
    createTransferCheckedInstruction(ata(deployer.publicKey, mint), mint, bVaultUsdc, deployer.publicKey, 100n * UNIT, 6),
  ], [deployer]);
}

let txIndex = 0n;
async function viaSquads(label, ix) {
  txIndex += 1n;
  const { blockhash } = await conn.getLatestBlockhash();
  const message = new TransactionMessage({ payerKey: bVault, recentBlockhash: blockhash, instructions: [ix] });
  await send(`Squads #${txIndex} 거래 생성: ${label}`, multisig.instructions.vaultTransactionCreate({
    multisigPda: msPda, transactionIndex: txIndex, creator: members[0].publicKey, vaultIndex: 0, ephemeralSigners: 0, transactionMessage: message,
  }), [members[0]]);
  await send(`Squads #${txIndex} 제안`, multisig.instructions.proposalCreate({ multisigPda: msPda, transactionIndex: txIndex, creator: members[0].publicKey }), [members[0]]);
  await send(`Squads #${txIndex} 승인 1/2`, multisig.instructions.proposalApprove({ multisigPda: msPda, transactionIndex: txIndex, member: members[0].publicKey }), [members[0]]);
  await send(`Squads #${txIndex} 승인 2/2`, multisig.instructions.proposalApprove({ multisigPda: msPda, transactionIndex: txIndex, member: members[1].publicKey }), [members[1]]);
  const { instruction } = await multisig.instructions.vaultTransactionExecute({ connection: conn, multisigPda: msPda, transactionIndex: txIndex, member: members[1].publicKey });
  return send(`Squads #${txIndex} 실행: ${label}`, instruction, [members[1]]);
}

if (finish) {
  txIndex = BigInt(finish.txIndex);
  const pairF = new PublicKey(finish.pair);
  await viaSquads("confirm_rotation (B사 송금 키 교체 확정)", await m.confirmRotation(true).accountsPartial({ authority: bVault, pair: pairF }).instruction());
  const pf = await program.account.pair.fetch(pairF);
  console.log(`  B사 송금 키: ${pf.debtorRoles.payer.toBase58()}`);
  const f = saveRun("squads-finish", { pair: finish.pair });
  console.log(`\nSquads 키 교체 확정 끝. 기록: ${f}`);
  process.exit(0);
}

const pair = pairPda(bVault, A.publicKey, mint);
const vault = vaultPda(pair);
const a1 = ata(A.publicKey, mint);
await send("A사 수취 계정 생성", createAssociatedTokenAccountIdempotentInstruction(deployer.publicKey, a1, A.publicKey, mint), [deployer]);
await viaSquads("create_pair", await m.createPair(
  { signer: roles.signer.publicKey, instructor: roles.instructor.publicKey, approver: roles.approver.publicKey, payer: roles.payer.publicKey }, custodian.publicKey,
).accountsPartial({ debtor: bVault, creditor: A.publicKey, config, mint, pair, vault, debtorRefund: bVaultUsdc, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId }).instruction());
await send("accept_pair (A사)", await m.acceptPair({ signerA: aSigners[0].publicKey, signerB: aSigners[1].publicKey }, [a1]).accountsPartial({ creditor: A.publicKey, pair }).instruction(), [A]);

const before = await balance(vault);
await viaSquads("deposit 100 (Squads 금고 → 지급 금고)", await m.deposit(usdc(100)).accountsPartial({ debtor: bVault, pair, mint, from: bVaultUsdc, vault, tokenProgram: TOKEN_PROGRAM_ID }).instruction());
const p1 = await program.account.pair.fetch(pair);
console.log(`  지급 금고 +${fmt((await balance(vault)) - before)} / 장부 잔액(identified) ${fmt(p1.identified)}`);

const newPayer = Keypair.generate();
await viaSquads("propose_rotation (B사 송금 키 교체, 24시간 대기)", await m.proposeRotation({ payer: {} }, newPayer.publicKey).accountsPartial({ authority: bVault, pair }).instruction());
const p2 = await program.account.pair.fetch(pair);
console.log(`  대기 중 교체: ${p2.pendingDebtorRotation.newKey.toBase58()} (확정 가능 시각 ${new Date(p2.pendingDebtorRotation.readyAt.toNumber() * 1000).toISOString()})`);

const r = await send("propose_rotation을 Squads 멤버 키 하나로 직접 시도", await m.proposeRotation({ approver: {} }, Keypair.generate().publicKey).accountsPartial({ authority: members[0].publicKey, pair }).instruction(), [members[0]], { expectFail: true });
console.log(`  거절: ${r.code}`);

const stateFile = path.join(KEYS, `squads-${Date.now().toString(36)}.json`);
fs.writeFileSync(stateFile, JSON.stringify({ members: members.map((x) => Array.from(x.secretKey)), createKey: Array.from(createKey.secretKey), A: Array.from(A.secretKey), pair: pair.toBase58(), txIndex: txIndex.toString() }), { mode: 0o600 });
console.log(`24시간 뒤: node scripts/squads.mjs --finish ${stateFile}`);
const f = saveRun("squads", { multisig: msPda.toBase58(), bVault: bVault.toBase58(), pair: pair.toBase58(), vault: vault.toBase58() });
console.log(`\nSquads 연결 끝. 트랜잭션 ${log.length}건 기록: ${f}`);
