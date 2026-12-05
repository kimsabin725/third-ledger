import assert from "node:assert/strict";
import { checkLocalFixture } from "./local-fixture.mjs";
import { PublicKey, Transaction } from "@solana/web3.js";
import { createTransferCheckedInstruction } from "@solana/spl-token";
import anchor from "@anchor-lang/core";
import { checkMessage, operationInstruction, operationTransaction, refundTransaction, simulateRefund } from "../app/admin/actions.mjs";
import { evidenceFor, matchDeposit } from "../app/admin/receipt.mjs";

await checkLocalFixture();
const { setupPair } = await import("./pair.mjs");
const { conn, send, bn, idl, PID, program, balance, usdc, instrPda, versionPda, TOKEN_PROGRAM_ID, chainTime } = await import("./lib.mjs");
const { k, pair, vault, mint, bUsdc, a1, note, propose, sign, settlement, m } = await setupPair("관리자 콘솔", 20);
const units = 1000001n;
const before = await balance(bUsdc);
const { sig } = await send("SPL 직접 입금", createTransferCheckedInstruction(bUsdc, mint, vault, k.B.publicKey, units, 6), [k.B]);
const evidence = await evidenceFor(sig);
const next = (await program.account.pair.fetch(pair)).unidentifiedCount;
const index = Buffer.alloc(4);
index.writeUInt32LE(next);
const [record] = PublicKey.findProgramAddressSync([Buffer.from("unidentified"), pair.toBuffer(), index], PID);
await send("미식별 입금 기록", await program.methods.recordUnidentified(bUsdc, bn(units), evidence).accountsPartial({
  signer: k.bSigner.publicKey, pair, vault, record
}).instruction(), [k.bSigner]);

const original = await conn.getParsedTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
const entry = await program.account.unidentified.fetch(record);
const receipt = { source: String(entry.source), vault: String(vault), mint: String(mint), amount: String(entry.amount), evidence: entry.evidence };
await matchDeposit(original, sig, receipt);
await assert.rejects(matchDeposit(original, sig, { ...receipt, amount: "1" }));
const accounts = { debtor_signer: k.bSigner.publicKey, creditor_signer: k.aSigner1.publicKey, pair, record, mint, vault, destination: bUsdc };
const validity = await conn.getLatestBlockhash();
const tx = refundTransaction(idl, accounts, validity.blockhash);
await simulateRefund(conn, tx, idl);
tx.partialSign(k.bSigner);
const wire = tx.serialize({ requireAllSignatures: false }).toString("base64");
const restored = Transaction.from(Buffer.from(wire, "base64"));
const expected = refundTransaction(idl, accounts, validity.blockhash);
checkMessage(restored, expected);
await matchDeposit(await conn.getParsedTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }), sig, receipt);
await simulateRefund(conn, restored, idl);
restored.partialSign(k.aSigner1);
const signature = await conn.sendRawTransaction(restored.serialize());
const result = await conn.confirmTransaction({ ...validity, signature }, "confirmed");
assert.equal(result.value.err, null);
assert.equal((await program.account.unidentified.fetch(record)).returned, true);
assert.equal(await balance(bUsdc), before);
console.log("로컬 원거래 대조, 금액 불일치 차단, 양사 서명 반환, 출발 계정 잔액 복원 확인", signature);

const rawCoder = new anchor.BorshInstructionCoder(idl);
async function operation(name, accounts, args, signers, error) {
  const ix = operationInstruction(name, idl, rawCoder, { accounts: { pair, mint, vault, ...accounts }, args });
  const tx = operationTransaction(name, ix, (await conn.getLatestBlockhash()).blockhash);
  if (error) {
    await assert.rejects(simulateRefund(conn, tx, idl), new RegExp(error));
    console.log(name, error);
    return;
  }
  await simulateRefund(conn, tx, idl);
  await send(name, ix, signers);
}
await propose(k.aSigner1,1,[[note.운임,10]],await chainTime());
await sign(k.bSigner,1);
await send("금고 준비", await m.deposit(usdc(10)).accountsPartial({debtor:k.B.publicKey,pair,mint,from:bUsdc,vault,tokenProgram:TOKEN_PROGRAM_ID}).instruction(), [k.B]);
const request = "콘솔-1";
const instruction = instrPda(settlement, request);
const base = { settlement, version:versionPda(settlement,1), instruction };
await operation("create_instruction",{...base,signer:k.instructor.publicKey},{request_no:request,amount:"1000000",allocs:[{note:note.운임,amount:"1000000"}]},[k.instructor]);
assert.equal((await program.account.payInstruction.fetch(instruction)).approved,false);
await operation("approve_instruction",{...base,signer:k.approver.publicKey},{},[k.approver]);
assert.ok((await program.account.payInstruction.fetch(instruction)).approved);
await operation("pay",{...base,payer:k.payer.publicKey,payee:a1},{},[k.payer]);
assert.ok((await program.account.payInstruction.fetch(instruction)).executed);
assert.equal(await balance(a1),1000000n);
await operation("pause",{signer:k.custodian.publicKey},{},[k.custodian]);
assert.ok((await program.account.pair.fetch(pair)).pausedBy.equals(k.custodian.publicKey));
await operation("extend_pause",{signer:k.custodian.publicKey},{},[],"PauseExtensionNeedsOtherSigner");
const sides = {debtor_signer:k.bSigner.publicKey,creditor_signer:k.aSigner1.publicKey};
await operation("resume",sides,{scope:"PayerKey"},[],"LeakedKeyNotRotated");
await operation("resume",sides,{scope:"NoKeyLeaked"},[],"CustodianSignatureRequired");
await operation("resume",{...sides,custodian:k.custodian.publicKey},{scope:"NoKeyLeaked"},[k.bSigner,k.aSigner1,k.custodian]);
assert.equal(Number((await program.account.pair.fetch(pair)).pausedAt),0);
await operation("propose_payee",{signer_one:k.aSigner1.publicKey,signer_two:k.aSigner2.publicKey},{account:bUsdc,remove:false},[k.aSigner1,k.aSigner2]);
assert.ok((await program.account.pair.fetch(pair)).pendingPayee);
await operation("cancel_payee",{signer:k.custodian.publicKey},{},[k.custodian]);
assert.equal((await program.account.pair.fetch(pair)).pendingPayee,null);
console.log("지시 생성·승인·지급, 정지·오경보 해제, 수취 변경 취소 확인");
