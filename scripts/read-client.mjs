import { Program } from "@anchor-lang/core";
import { Connection, PublicKey, SYSVAR_CLOCK_PUBKEY } from "@solana/web3.js";
import { getAccount } from "@solana/spl-token";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const RPC = process.env.RPC_URL ?? "http://127.0.0.1:8899";
export const LOCAL = ["localhost","127.0.0.1","[::1]"].includes(new URL(RPC).hostname);
export const UNIT = BigInt(process.env.UNIT ?? (LOCAL ? "1000000" : "1000"));
const IDL_FILE = process.env.IDL ?? (LOCAL ? "target/idl/third_ledger.json" : "idl/third_ledger-devnet.json");
export const idl = JSON.parse(fs.readFileSync(path.join(ROOT, IDL_FILE), "utf8"));
export const PID = new PublicKey(idl.address);
async function patientFetch(url, init) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, init);
    if (res.status !== 429 || i >= 30) return res;
    await new Promise((r) => setTimeout(r, Math.min(1_000 * (i + 1), 8_000)));
  }
}
export const conn = new Connection(RPC, { commitment: "confirmed", fetch: patientFetch, disableRetryOnRateLimit: true });
export const fmt = (v) => (BigInt(v.toString()) / UNIT).toLocaleString("en-US");
export async function chainTime() {
  const a = await conn.getAccountInfo(SYSVAR_CLOCK_PUBKEY, "confirmed");
  return Number(a.data.readBigInt64LE(32));
}
export { PublicKey };
export const readProgram = new Program(idl, { connection: conn });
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
export async function balance(acct) {
  try { return (await getAccount(conn, acct)).amount; } catch { return 0n; }
}
