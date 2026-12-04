import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import anchor from "@anchor-lang/core";
import { Keypair, Transaction } from "@solana/web3.js";
import { checkMessage, operationInstruction, operationTransaction, protectiveTransaction, refundTransaction } from "./actions.mjs";

const idl = JSON.parse(fs.readFileSync(new URL("../../idl/third_ledger-devnet.json",import.meta.url)));
const raw = new anchor.BorshInstructionCoder(idl);
const key = () => Keypair.generate().publicKey;

test("부분 서명은 확인한 기록과 블록해시 전체에 묶인다", () => {
  const debtor = Keypair.generate(), creditor = Keypair.generate();
  const accounts = {debtor_signer:debtor.publicKey,creditor_signer:creditor.publicKey,pair:key(),record:key(),mint:key(),vault:key(),destination:key()};
  const hash=String(key());
  const tx=refundTransaction(idl,accounts,hash);
  tx.partialSign(debtor);
  const restored=Transaction.from(tx.serialize({requireAllSignatures:false}));
  checkMessage(restored,refundTransaction(idl,accounts,hash));
  assert.throws(()=>checkMessage(restored,refundTransaction(idl,{...accounts,record:key()},hash)));
  assert.throws(()=>checkMessage(restored,refundTransaction(idl,accounts,String(key()))));
  restored.partialSign(creditor);
  assert.ok(restored.verifySignatures());
});
test("Squads 전용 명령은 일반 서명 거래로 만들 수 없다", () => {
  assert.throws(()=>operationTransaction("deposit",null,String(key())),/Squads/);
  assert.throws(()=>protectiveTransaction(idl,"pay",key(),key(),String(key())),/허용/);
});
test("오경보 해제에는 세 서명자, 선택 보관업자 생략 시에는 두 서명자", () => {
  const accounts = {debtor_signer:key(),creditor_signer:key(),custodian:key(),pair:key()};
  function keys(scope, a) {
    return operationInstruction("resume",idl,raw,{accounts:a,args:{scope}}).keys.filter(k=>k.isSigner);
  }
  assert.equal(keys("NoKeyLeaked",accounts).length,3);
  assert.equal(keys("PayerKey",{...accounts,custodian:""}).length,2);
});
