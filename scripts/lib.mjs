import * as anchor from "@anchor-lang/core";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL, SYSVAR_CLOCK_PUBKEY } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction,
  createMintToInstruction, createInitializeMint2Instruction, MINT_SIZE, getAccount,
} from "@solana/spl-token";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const RPC = process.env.RPC_URL ?? "http://127.0.0.1:8899";
export const LOCAL = /127\.0\.0\.1|localhost/.test(RPC);
export const KEYS = path.join(ROOT, ".keys", LOCAL ? "local" : "devnet");
export const UNIT = BigInt(process.env.UNIT ?? (LOCAL ? "1000000" : "1000"));
const IDL_FILE = process.env.IDL ?? (LOCAL ? "target/idl/third_ledger.json" : "idl/third_ledger-devnet-df450a5.json");
export const idl = JSON.parse(fs.readFileSync(path.join(ROOT, IDL_FILE), "utf8"));
export const hasAccount = (ix, name) => idl.instructions.find((i) => i.name === ix)?.accounts.some((a) => a.name === name) ?? false;
export const PID = new PublicKey(idl.address);
async function patientFetch(url, init) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, init);
    if (res.status !== 429 || i >= 30) return res;
    await new Promise((r) => setTimeout(r, Math.min(1_000 * (i + 1), 8_000)));
  }
}
export const conn = new Connection(RPC, { commitment: "confirmed", fetch: patientFetch, disableRetryOnRateLimit: true });
export const bn = (v) => new anchor.BN(v.toString());
export const usdc = (n) => bn(BigInt(n) * UNIT);
export const fmt = (v) => (BigInt(v.toString()) / UNIT).toLocaleString("en-US");
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function chainTime() {
  const a = await conn.getAccountInfo(SYSVAR_CLOCK_PUBKEY, "confirmed");
  return Number(a.data.readBigInt64LE(32));
}
export async function waitUntil(t) {
  while ((await chainTime()) < t) await sleep(2_000);
}

fs.mkdirSync(KEYS, { recursive: true, mode: 0o700 });

export function key(name) {
  const f = path.join(KEYS, `${name}.json`);
  if (!fs.existsSync(f)) fs.writeFileSync(f, JSON.stringify(Array.from(Keypair.generate().secretKey)), { mode: 0o600 });
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(f, "utf8"))));
}

const deployerFile = process.env.DEPLOYER ?? path.join(ROOT, ".keys", "devnet-deployer.json");
export const deployer = fs.existsSync(deployerFile) ? Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(deployerFile, "utf8")))) : Keypair.generate();
export const program = new anchor.Program(idl, new anchor.AnchorProvider(conn, new anchor.Wallet(deployer), { commitment: "confirmed" }));

const pda = (...seeds) => PublicKey.findProgramAddressSync(seeds, PID)[0];
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
export const config = pda(Buffer.from("config"));
export const pairPda = (d, c, m) => pda(Buffer.from("pair"), d.toBuffer(), c.toBuffer(), m.toBuffer());
export const vaultPda = (p) => pda(Buffer.from("vault"), p.toBuffer());
export const notePda = (p, no) => pda(Buffer.from("note"), p.toBuffer(), Buffer.from(no));
export const hashPda = (p, h) => pda(Buffer.from("hash"), p.toBuffer(), Buffer.from(h));
export const settlementPda = (p, period) => pda(Buffer.from("settlement"), p.toBuffer(), u32(period));
export const versionPda = (s, n) => pda(Buffer.from("version"), s.toBuffer(), u16(n));
export const instrPda = (s, req) => pda(Buffer.from("instruction"), s.toBuffer(), Buffer.from(req));
export const ata = (owner, mint) => getAssociatedTokenAddressSync(mint, owner, true);
export const sha = async (s) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", Buffer.from(s))));

export const log = [];
const RUN = path.join(ROOT, ".keys", "runs");
fs.mkdirSync(RUN, { recursive: true });

export function errorCode(e) {
  const logs = e?.logs ?? e?.transactionLogs ?? e?.getLogs?.() ?? [];
  const text = [e?.message ? String(e.message) : "", ...(Array.isArray(logs) ? logs : [])].join("\n");
  return text.match(/Error Code: (\w+)/)?.[1] ?? text.match(/custom program error: (0x[0-9a-f]+)/)?.[1] ?? (text.trim().split("\n")[0].slice(0, 120) || "로그 없음");
}

export async function send(label, ixs, signers, { expectFail = false } = {}) {
  const tx = new Transaction().add(...(Array.isArray(ixs) ? ixs : [ixs]));
  tx.feePayer = signers[0].publicKey;
  tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
  tx.sign(...signers);
  const sig = anchor.utils.bytes.bs58.encode(tx.signature);
  try {
    await conn.sendRawTransaction(tx.serialize(), { skipPreflight: expectFail });
    const res = await conn.confirmTransaction(sig, "confirmed");
    if (res.value.err) {
      let t = null;
      for (let i = 0; i < 20 && !t; i++) {
        t = await conn.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
        if (!t) await sleep(1_000);
      }
      const code = errorCode({ logs: t?.meta?.logMessages ?? [] });
      log.push({ label, sig, ok: false, code });
      if (!expectFail) throw new Error(`${label} 실패: ${code}`);
      return { sig, code };
    }
    log.push({ label, sig, ok: true });
    if (!LOCAL) await sleep(400);
    if (expectFail) throw new Error(`${label}: 거절돼야 하는데 통과함 (${sig})`);
    return { sig };
  } catch (e) {
    if (String(e.message).includes("거절돼야") || String(e.message).includes(" 실패: ")) throw e;
    let code = errorCode(e);
    let landed = false;
    if (expectFail) {
      for (let i = 0; i < 20; i++) {
        const t = await conn.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
        if (t) { code = errorCode({ logs: t.meta?.logMessages ?? [] }); landed = true; break; }
        await sleep(1_000);
      }
    }
    log.push(landed ? { label, sig, ok: false, code } : { label, ok: false, code, preflight: true });
    if (!expectFail) throw new Error(`${label} 실패: ${code}`);
    return { code };
  }
}

export function saveRun(name, extra = {}) {
  const f = path.join(RUN, `${name}-${LOCAL ? "local" : "devnet"}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(f, JSON.stringify({ rpc: LOCAL ? "local" : RPC, program: PID.toBase58(), unit: UNIT.toString(), ...extra, log }, null, 2));
  return f;
}

export async function fund(pubkeys, sol = 0.05) {
  if (LOCAL) {
    for (const k of pubkeys) {
      const s = await conn.requestAirdrop(k, 2 * LAMPORTS_PER_SOL);
      await conn.confirmTransaction(s, "confirmed");
    }
    return;
  }
  const ixs = [];
  for (const k of pubkeys) {
    const bal = await conn.getBalance(k);
    if (bal < sol * LAMPORTS_PER_SOL / 2) ixs.push(SystemProgram.transfer({ fromPubkey: deployer.publicKey, toPubkey: k, lamports: Math.round(sol * LAMPORTS_PER_SOL) }));
  }
  if (ixs.length) await send("역할 키 수수료 충전", ixs, [deployer]);
}

export async function balance(acct) {
  try { return (await getAccount(conn, acct)).amount; } catch { return 0n; }
}

export async function ensureMint() {
  const f = path.join(KEYS, "mint.json");
  if (process.env.MINT) return new PublicKey(process.env.MINT);
  if (fs.existsSync(f)) return new PublicKey(JSON.parse(fs.readFileSync(f, "utf8")).mint);
  if (!LOCAL) throw new Error("devnet에서는 MINT 환경 변수로 Circle devnet USDC 주소를 넘긴다");
  await fund([deployer.publicKey]);
  const m = Keypair.generate();
  const rent = await conn.getMinimumBalanceForRentExemption(MINT_SIZE);
  await send("시험용 USDC mint 생성", [
    SystemProgram.createAccount({ fromPubkey: deployer.publicKey, newAccountPubkey: m.publicKey, lamports: rent, space: MINT_SIZE, programId: TOKEN_PROGRAM_ID }),
    createInitializeMint2Instruction(m.publicKey, 6, deployer.publicKey, null),
  ], [deployer, m]);
  fs.writeFileSync(f, JSON.stringify({ mint: m.publicKey.toBase58() }));
  return m.publicKey;
}

export async function mintTo(mint, owner, amount) {
  const a = ata(owner, mint);
  await send("시험용 USDC 발행", [
    createAssociatedTokenAccountIdempotentInstruction(deployer.publicKey, a, owner, mint),
    createMintToInstruction(mint, a, deployer.publicKey, amount),
  ], [deployer]);
  return a;
}

export { anchor, Keypair, PublicKey, SystemProgram, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction };
