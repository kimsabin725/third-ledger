import BN from "bn.js";
import { Buffer } from "buffer";
import { PublicKey, Transaction, TransactionInstruction, VersionedTransaction } from "@solana/web3.js";
import { TOKEN } from "./receipt.mjs";

export function refundTransaction(idl, accounts, blockhash) {
  const ix = idl.instructions.find(i => i.name === "return_unidentified");
  const addresses = { ...accounts, token_program: TOKEN };
  return buildTransaction(idl, ix, addresses, blockhash, []);
}

export function protectiveTransaction(idl, name, pair, signer, blockhash, debtorSide) {
  if (!["pause", "cancel_payee", "cancel_rotation"].includes(name)) throw new Error("허용 목록 밖의 명령");
  if (name === "cancel_rotation" && typeof debtorSide !== "boolean") throw new Error("교체 대상 회사가 필요합니다.");
  const ix = idl.instructions.find(i => i.name === name);
  return buildTransaction(idl, ix, { pair, signer }, blockhash, name === "cancel_rotation" ? [Number(debtorSide)] : []);
}

function buildTransaction(idl, ix, addresses, blockhash, args) {
  const keys = ix.accounts.map(a => ({
    pubkey: new PublicKey(addresses[a.name]), isSigner: !!a.signer, isWritable: !!a.writable
  }));
  return new Transaction({ feePayer: keys[0].pubkey, recentBlockhash: blockhash }).add(
    new TransactionInstruction({ programId: new PublicKey(idl.address), keys, data: Buffer.from([...ix.discriminator, ...args]) })
  );
}

export function checkMessage(tx, expected) {
  if (!tx.serializeMessage().equals(expected.serializeMessage()) || !tx.verifySignatures(false)) {
    throw new Error("거래 내용이나 기존 서명이 확인 화면과 다릅니다.");
  }
}

export async function simulateRefund(conn, tx, idl) {
  const versioned = VersionedTransaction.deserialize(tx.serialize({ requireAllSignatures: false }));
  const { value } = await conn.simulateTransaction(versioned, { sigVerify: false, commitment: "confirmed" });
  if (!value.err) return;
  const code = value.err.InstructionError?.[1]?.Custom;
  const error = idl.errors.find(e => e.code === code);
  throw new Error(error ? error.name + " · " + error.msg : JSON.stringify(value.err));
}

export const walletActions = ["pause","extend_pause","cancel_payee","cancel_rotation","hold","create_instruction","approve_instruction","cancel_instruction","pay","sign_statement","open_settlement","record_unidentified","request_remittance","resume","propose_payee","withdraw_excess","record_collection"];
export const squadsActions = ["propose_rotation","confirm_rotation","create_pair","deposit"];

function typed(type, value, idl) {
  if (type === "pubkey") return new PublicKey(value);
  if (type === "bool" && typeof value === "boolean") return value;
  if (type === "string" && typeof value === "string") return value;
  if (["u8","u16","u32","u64","i64"].includes(type)) {
    if (typeof value !== "string" && !Number.isSafeInteger(value)) throw new Error("정수는 십진 문자열로 입력하세요.");
    if (!/^-?\d+$/.test(String(value))) throw new Error("정수 형식을 확인하세요.");
    const number = BigInt(value), bits = BigInt(type.slice(1)), signed = type.startsWith("i");
    if (number < (signed ? -(1n << (bits-1n)) : 0n) || number >= (1n << (signed ? bits-1n : bits))) throw new Error(type + " 범위 밖의 값입니다.");
    return bits === 64n ? new BN(value.toString()) : Number(number);
  }
  if (type?.vec && Array.isArray(value)) return value.map(v => typed(type.vec,v,idl));
  if (type?.array && Array.isArray(value) && value.length === type.array[1]) return value.map(v => typed(type.array[0],v,idl));
  if (type?.defined) {
    const def = idl.types.find(t => t.name === type.defined.name).type;
    if (def.kind === "enum" && def.variants.some(v => v.name === value)) return { [value]: {} };
    if (def.kind === "struct") return Object.fromEntries(def.fields.map(f => [f.name,typed(f.type,value?.[f.name],idl)]));
  }
  throw new Error("IDL 인자 형식을 확인하세요.");
}

export function actionTemplate(name, idl, defaults) {
  const schema = idl.instructions.find(i => i.name === name);
  function sample(t) {
    if (t === "pubkey" || t === "string") return "";
    if (t === "bool") return false;
    if (typeof t === "string") return "0";
    if (t.array) return Array(t.array[1]).fill(0);
    if (t.vec) return [sample(t.vec)];
    const def = idl.types.find(d => d.name === t.defined.name).type;
    return def.kind === "enum" ? def.variants[0].name : Object.fromEntries(def.fields.map(f => [f.name,sample(f.type)]));
  }
  return {
    accounts: Object.fromEntries(schema.accounts.map(a => [a.name,a.address ?? defaults[a.name] ?? ""])),
    args: Object.fromEntries(schema.args.map(a => [a.name,sample(a.type)]))
  };
}

export function operationInstruction(name, idl, coder, form, notes = []) {
  if (![...walletActions,...squadsActions].includes(name)) throw new Error("지원하지 않는 명령");
  const schema = idl.instructions.find(i => i.name === name);
  const programId = new PublicKey(idl.address);
  const keys = schema.accounts.map(a => {
    if (a.optional && !form.accounts[a.name]) return { pubkey:programId, isSigner:false, isWritable:false };
    return {pubkey:new PublicKey(a.address ?? form.accounts[a.name]),isSigner:!!a.signer,isWritable:!!a.writable};
  });
  for (const pubkey of notes) keys.push({pubkey,isSigner:false,isWritable:true});
  const args = Object.fromEntries(schema.args.map(a => [a.name,typed(a.type,form.args[a.name],idl)]));
  return new TransactionInstruction({programId,keys,data:coder.encode(name,args)});
}

export function operationTransaction(name, ix, blockhash) {
  if (!walletActions.includes(name)) throw new Error("Squads에서 처리할 명령입니다.");
  return new Transaction({feePayer:ix.keys.find(k => k.isSigner).pubkey,recentBlockhash:blockhash}).add(ix);
}
