import { displayAmount } from "../usdc.mjs";

export function formatPair(pair, connected, balance, openRecords, now) {
  const when = n => new Date(Number(n) * 1000).toISOString();
  const interval = (from,to) => Number(to) ? when(from) + " ~ " + when(to) : "없음";
  const duration = time => Math.max(Number(time)-now,0) + "초";
  const roles = { debtor:pair.debtor, creditor:pair.creditor, custodian:pair.custodian, ...pair.debtorRoles, ...pair.creditorRoles };
  const pending = (label,proposal,who) => proposal ? label + "  " + (proposal.account ?? proposal.newKey) + " · " + duration(proposal.readyAt) + " · 취소 " + who : label + "  없음";
  const free = BigInt(pair.identified)-BigInt(pair.committed)-BigInt(pair.collectedOutstanding);
  return [
    ...Object.entries(roles).map(([name,key]) => name + "  " + key + (String(key) === connected ? " (연결한 지갑)" : "")),
    "채무자 의심 기간  " + interval(pair.debtorSuspectFrom,pair.debtorSuspectTo),
    "채권자 의심 기간  " + interval(pair.creditorSuspectFrom,pair.creditorSuspectTo),
    "열린 사건의 서명 점검 기간  " + interval(Number(pair.pausedAt)-7*86400,pair.pausedAt),
    "정지 남은 시간  " + duration(pair.pauseUntil) + (Number(pair.pausedAt) ? " · " + pair.pausedBy : ""),
    pending("수취 변경",pair.pendingPayee,"채무자 명세 서명자·보관업자"),
    pending("채무자 키 교체",pair.pendingDebtorRotation,"채권자 서명자·보관업자"),
    pending("채권자 키 교체",pair.pendingCreditorRotation,"채무자 명세 서명자·보관업자"),
    "금고  " + pair.vault + " · 잔액 " + displayAmount(balance),
    "identified " + displayAmount(pair.identified) + " · committed " + displayAmount(pair.committed) + " · 수납 미송금 " + displayAmount(pair.collectedOutstanding),
    "기록된 미식별 " + displayAmount(pair.unidentifiedRecorded) + " (" + openRecords + "건) · 미기록 " + displayAmount(BigInt(balance)-BigInt(pair.identified)-BigInt(pair.unidentifiedRecorded)),
    "회수 가능액 " + displayAmount(free>0n ? free : 0n)
  ].join("\n");
}
