import test from "node:test";
import assert from "node:assert/strict";
import { evidenceFor, matchDeposit, TOKEN } from "./receipt.mjs";

const sig = "2".repeat(88);
const amount = "9007199254740993";
const record = { source: "source", vault: "vault", mint: "mint", amount, evidence: await evidenceFor(sig) };
const balances = (src, vault) => [src, vault].map((amount, accountIndex) => ({ accountIndex, mint: "mint", uiTokenAmount: { amount } }));
const transfer = { programId: TOKEN, parsed: { type: "transfer", info: { source: "source", destination: "vault", amount } } };
const original = {
  transaction: { signatures: [sig], message: { accountKeys: [{ pubkey: "source" }, { pubkey: "vault" }], instructions: [transfer] } },
  meta: { err: null, innerInstructions: [], preTokenBalances: balances(amount, "0"), postTokenBalances: balances("0", amount) }
};

test("직접 입금의 원거래와 최소 단위 정밀도", async () => {
  assert.equal((await matchDeposit(original, sig, record)).amount, amount);
});
for (const [name, modify] of [
  ["금액 불일치", (t, r) => { r.amount = "9007199254740992"; }],
  ["다른 출발 계정", (t, r) => { r.source = "other"; }],
  ["다른 금고", (t, r) => { r.vault = "other"; }],
  ["다른 mint", (t, r) => { r.mint = "other"; }],
  ["증빙 불일치", (t, r) => { r.evidence[0] ^= 1; }],
  ["거절된 거래", t => { t.meta.err = "failed"; }],
  ["내부 이체", t => { t.meta.innerInstructions.push({ instructions: [{}] }); }],
  ["모호한 복수 이체", t => { t.transaction.message.instructions.push(transfer); }],
  ["잔액 불일치", t => { t.meta.postTokenBalances = balances("1", amount); }]
]) test(name, async () => {
  const t = structuredClone(original), r = structuredClone(record);
  modify(t, r);
  await assert.rejects(matchDeposit(t, sig, r));
});
test("원거래 누락", async () => assert.rejects(matchDeposit(null, sig, record)));
