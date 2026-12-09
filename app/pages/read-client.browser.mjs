// Browser stand-in for scripts/read-client.mjs. GitHub Pages has no server,
// so the ledger reader talks to devnet RPC directly from the page.
import { Program } from "@anchor-lang/core";
import { Connection, PublicKey, SYSVAR_CLOCK_PUBKEY } from "@solana/web3.js";
import idlJson from "../../idl/third_ledger-devnet.json";

export const RPC = "https://api.devnet.solana.com";
export const LOCAL = false;
export const UNIT = 1000n;
export const idl = idlJson;
export const PID = new PublicKey(idl.address);
async function patientFetch(url, init) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, init);
    if (res.status !== 429 || i >= 30) return res;
    await new Promise((r) => setTimeout(r, Math.min(1_000 * (i + 1), 8_000)));
  }
}
export const conn = new Connection(RPC, { commitment: "confirmed", fetch: patientFetch, disableRetryOnRateLimit: true });
export async function chainTime() {
  const a = await conn.getAccountInfo(SYSVAR_CLOCK_PUBKEY, "confirmed");
  return Number(a.data.readBigInt64LE(32));
}
export { PublicKey };
export const readProgram = new Program(idl, { connection: conn });
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
export const settlementPda = (p, period) => PublicKey.findProgramAddressSync([Buffer.from("settlement"), p.toBuffer(), u32(period)], PID)[0];
