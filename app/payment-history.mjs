import { availableToday } from "./verdict.mjs";

// Address history comes back newest first. A block's signature list disambiguates
// distinct transactions in the same slot; instruction order is already known.
export async function orderEvents(batches, blockSignatures) {
  const slots = new Map();
  for (const batch of batches) {
    if (!slots.has(batch.slot)) slots.set(batch.slot, []);
    slots.get(batch.slot).push(batch);
  }
  const events = [];
  for (const slot of [...slots.keys()].sort((a,b) => a-b)) {
    const group = slots.get(slot);
    if (group.length > 1) {
      const signatures = await blockSignatures(slot);
      const index = new Map(signatures.map((sig,i) => [sig,i]));
      if (group.some(tx => !index.has(tx.signature))) return {events, partial:true};
      group.sort((a,b) => index.get(a.signature)-index.get(b.signature));
    }
    for (const tx of group) {
      for (const event of tx.events) events.push({...event, time:tx.time, signature:tx.signature});
    }
  }
  return {events, partial:false};
}

export function payableHistory(events) {
  const rows = [];
  let opened = false, current = 0, paid = 0n;
  let terms;
  for (const e of events) {
    // An address can appear in a rejected payment before its settlement exists.
    if (!opened && e.kind === "rejected") continue;
    let label;
    switch (e.kind) {
      case "open_settlement":
        if (opened) return rows;
        opened = true;
        continue;
      case "propose_statement":
        label = "v" + e.number + (current ? " 정정 제안" : " 명세 제안");
        break;
      case "sign_statement":
        if (e.number !== current + 1 || e.approved == null || e.due == null) return rows;
        current = e.number;
        terms = {approvedTotal:BigInt(e.approved), heldTotal:0n, payableAt:e.due};
        label = "v" + current + (current === 1 ? " 양사 서명" : " 정정 명세 확정");
        break;
      case "resign_statement":
        label = "명세 재서명";
        break;
      case "hold":
        if (!terms || e.amount == null) return rows;
        terms.heldTotal += BigInt(e.amount);
        label = "지급 보류";
        break;
      case "pay":
        if (!terms || e.amount == null) return rows;
        paid += BigInt(e.amount);
        label = "지급";
        break;
      case "rejected":
        label = "지급 거절 · 출금 0";
        break;
      default:
        return rows;
    }
    if (!opened) return rows;
    if (e.time == null) continue;
    const after = terms ? availableToday(terms, {paidTotal:paid}, e.time) : 0n;
    rows.push({label, today:String(after), time:e.time, signature:e.signature,
      code:e.code, rejected:e.kind === "rejected"});
  }
  return rows;
}
