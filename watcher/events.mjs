import { TOKEN } from "../app/admin/receipt.mjs";
import { availableToday } from "../app/verdict.mjs";

export function roles(pair) {
  const keys = { debtor: pair.debtor, creditor: pair.creditor, custodian: pair.custodian, ...pair.debtorRoles, ...pair.creditorRoles };
  return Object.fromEntries(Object.entries(keys).map(([role, key]) => [String(key), role]));
}

// Runtime frame boundaries distinguish the ledger's own Anchor error from a CPI error.
function ledgerReported(logs, programId, code, name) {
  let depth = 0;
  let reported = false;
  for (const line of logs ?? []) {
    const invoke = /^Program (\w+) invoke \[(\d+)\]$/.exec(line);
    if (invoke) {
      depth = Number(invoke[2]);
      if (depth === 1) reported = false;
    } else if (/^Program \w+ (?:success$|failed:)/.test(line)) {
      if (depth === 1 && line.startsWith(`Program ${programId} failed:`)) return reported;
      depth--;
    } else if (depth === 1 && line.startsWith("Program log: AnchorError") &&
               line.includes(`Error Code: ${name}. Error Number: ${code}.`)) {
      reported = true;
    }
  }
  return false;
}

export async function instructionAmount(program, address) {
  const account = await program.account.payInstruction.getAccountInfo(address);
  if (!account?.owner.equals(program.programId)) return null;
  try {
    return program.coder.accounts.decode("payInstruction", account.data).amount.toString();
  } catch {
    return null;
  }
}

export async function eventsFor(tx, pairKey, pair, known, program, idl) {
  const message = tx.transaction.message;
  const table = roles(pair);
  const failed = tx.meta?.err;
  const failure = failed?.InstructionError;
  const signers = message.accountKeys.filter(k => k.signer).map(k => ({
    key: String(k.pubkey), role: table[String(k.pubkey)] ?? (known.has(String(k.pubkey)) ? "교체된 옛 키" : "역할 없음")
  }));
  const base = { time: tx.blockTime, signature: tx.transaction.signatures[0], pair: pairKey, signers };
  const result = [];
  const entries = [];
  for (const [outer, top] of message.instructions.entries()) {
    entries.push({ index:String(outer), outer, ix:top, withinLedger:false });
    if (failed) continue;
    const stack = [String(top.programId)];
    const nested = tx.meta?.innerInstructions?.find(g => g.index === outer)?.instructions ?? [];
    for (const [i,inner] of nested.entries()) {
      const height = inner.stackHeight ?? 2;
      stack.length = height - 1;
      entries.push({ index:outer + "." + i, outer, ix:inner, withinLedger:stack.includes(idl.address) });
      stack.push(String(inner.programId));
    }
  }
  for (const { index, outer, ix, withinLedger } of entries) {
    if (failed && failure?.[0] !== outer) continue;
    const info = ix.parsed?.info;
    if (!failed && !withinLedger && String(ix.programId) === TOKEN && ["transfer","transferChecked"].includes(ix.parsed?.type) && info.destination === String(pair.vault)) {
      result.push({ ...base, name: "direct_deposit", index, amount: info.amount ?? info.tokenAmount.amount });
    }
    if (String(ix.programId) !== idl.address || !ix.data) continue;
    let decoded;
    try { decoded = program.coder.instruction.decode(ix.data, "base58"); }
    catch { continue; }
    if (!decoded) continue;
    const name = decoded.name.replace(/[A-Z]/g, s => "_" + s.toLowerCase());
    const schema = idl.instructions.find(i => i.name === name);
    const keys = Object.fromEntries(schema.accounts.map((a, i) => [a.name, String(ix.accounts[i])]));
    if (keys.pair !== pairKey) continue;
    const d = decoded.data;
    const error = failed ? (idl.errors.find(e => e.code === failure[1]?.Custom)?.name ?? "거절") : null;
    const required = schema.accounts.filter(a => a.signer);
    const currentSigners = required.length > 0 && required.every(a =>
      signers.some(s => s.key === keys[a.name] && Object.hasOwn(table, s.key)));
    const ledgerError = !!error && ledgerReported(tx.meta.logMessages, idl.address, failure[1]?.Custom, error);
    const recipient = keys.payee ?? keys.destination ?? d.payee?.toString();
    const e = { ...base, index, name, error, currentSigners, ledgerError, amount: d.amount?.toString() ?? null, recipient: recipient ?? null,
      registered: recipient ? pair.payees.some(p => String(p) === recipient) : null, request: d.requestNo?.slice(0,64), note: typeof d.number === "string" ? d.number.slice(0,64) : undefined };
    if (name === "propose_payee") Object.assign(e, { proposed: String(d.account), remove: d.remove });
    if (name === "propose_rotation") Object.assign(e, { proposed: String(d.newKey), debtorSide: keys.authority === String(pair.debtor), role: Object.keys(d.role)[0] });
    if (keys.instruction && keys.instruction !== "undefined" && ["pay","approve_instruction"].includes(name)) {
      e.amount = await instructionAmount(program, keys.instruction);
    }
    if (name === "create_instruction" && !error) {
      const [v,s] = await Promise.all([program.account.version.fetch(keys.version), program.account.settlement.fetch(keys.settlement)]);
      e.payable = v.number === s.currentVersion ? availableToday(v,s,tx.blockTime).toString() : "0";
    }
    result.push(e);
  }
  return result;
}
