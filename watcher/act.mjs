import { protectiveTransaction, simulateRefund } from "../app/admin/actions.mjs";

export async function act(action, event, { conn, program, idl, key, now, audit }) {
  if (!["pause","cancel_payee","cancel_rotation"].includes(action)) {
    audit({ action, result: "거부", reason: "허용 목록 밖의 명령" });
    return;
  }
  const pair = await program.account.pair.fetch(event.pair);
  if (!pair.custodian.equals(key.publicKey)) throw new Error("보관업자 키 불일치");
  if (action === "pause" && (Number(pair.pauseUntil) > now || (Number(pair.pausedAt) && pair.pausedBy.equals(key.publicKey)))) {
    audit({ action, result: "기존 사건" }); return;
  }
  if (action === "cancel_payee" && (!pair.pendingPayee || String(pair.pendingPayee.account) !== event.proposed || pair.pendingPayee.remove !== event.remove)) throw new Error("수취 변경 제안 불일치");
  if (action === "cancel_rotation") {
    const pending = event.debtorSide ? pair.pendingDebtorRotation : pair.pendingCreditorRotation;
    if (!pending || String(pending.newKey) !== event.proposed || Object.keys(pending.role)[0] !== event.role) throw new Error("키 교체 제안 불일치");
  }
  const validity = await conn.getLatestBlockhash("confirmed");
  const tx = protectiveTransaction(idl, action, event.pair, key.publicKey, validity.blockhash, event.debtorSide);
  await simulateRefund(conn, tx, idl);
  tx.sign(key);
  const signature = await conn.sendRawTransaction(tx.serialize());
  audit({ action, result: "제출", signature });
  const result = await conn.confirmTransaction({ signature, ...validity }, "confirmed");
  if (result.value.err) throw new Error(JSON.stringify(result.value.err));
  audit({ action, result: "확정", signature });
  return signature;
}
