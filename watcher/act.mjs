import { protectiveTransaction, simulateRefund } from "../app/admin/actions.mjs";
import { utils } from "@anchor-lang/core";

export async function act(action, event, { conn, program, idl, key, now, previousAttempt, audit }) {
  if (!["pause","cancel_payee","cancel_rotation"].includes(action)) {
    audit({ action, result: "거부", reason: "허용 목록 밖의 명령" });
    return;
  }
  const pair = await program.account.pair.fetch(event.pair);
  if (!pair.custodian.equals(key.publicKey)) throw new Error("보관업자 키 불일치");
  if (previousAttempt) {
    const { signature, lastValidBlockHeight } = previousAttempt;
    const { value: [status] } = await conn.getSignatureStatuses([signature], { searchTransactionHistory: true });
    if (status && !status.err) {
      if (["confirmed", "finalized"].includes(status.confirmationStatus) || status.confirmations === null) {
        audit({ action, result: "확정", signature });
      }
      return;
    }
    if (!status && lastValidBlockHeight != null && await conn.getBlockHeight("confirmed") <= lastValidBlockHeight) return;
  }
  if (action === "pause" && (Number(pair.pauseUntil) > now || (Number(pair.pausedAt) && pair.pausedBy.equals(key.publicKey)))) {
    audit({ action, result: "기존 사건" }); return;
  }
  let proposal;
  if (action === "cancel_payee") {
    proposal = pair.pendingPayee;
    if (!proposal || String(proposal.account) !== event.proposed || proposal.remove !== event.remove) {
      audit({ action, result: "종료된 제안" }); return;
    }
  }
  if (action === "cancel_rotation") {
    proposal = event.debtorSide ? pair.pendingDebtorRotation : pair.pendingCreditorRotation;
    if (!proposal || String(proposal.newKey) !== event.proposed || Object.keys(proposal.role)[0] !== event.role) {
      audit({ action, result: "종료된 제안" }); return;
    }
  }
  const readyAt = proposal?.readyAt.toString();
  if (previousAttempt?.readyAt != null && previousAttempt.readyAt !== readyAt) {
    audit({ action, result: "종료된 제안" }); return;
  }
  const validity = await conn.getLatestBlockhash("confirmed");
  const tx = protectiveTransaction(idl, action, event.pair, key.publicKey, validity.blockhash, event.debtorSide);
  await simulateRefund(conn, tx, idl);
  tx.sign(key);
  const signature = utils.bytes.bs58.encode(tx.signature);
  const attempt = { action, signature, lastValidBlockHeight: validity.lastValidBlockHeight, readyAt };
  audit({ ...attempt, result: "전송 준비" });
  await conn.sendRawTransaction(tx.serialize());
  audit({ ...attempt, result: "제출" });
  const result = await conn.confirmTransaction({ signature, ...validity }, "confirmed");
  if (result.value.err) throw new Error(JSON.stringify(result.value.err));
  audit({ action, result: "확정", signature });
  return signature;
}
