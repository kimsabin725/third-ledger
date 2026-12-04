import { fmt } from "../scripts/read-client.mjs";
const statusName = (s) => Object.keys(s)[0];
export function availableToday(version, settlement, now) {
  if (now < Number(version.payableAt)) return 0n;
  const net = BigInt(version.approvedTotal) - BigInt(settlement.paidTotal) - BigInt(version.heldTotal);
  return net > 0n ? net : 0n;
}
const SUSPECT_WINDOW = 7 * 24 * 3600;

function suspect(p, at, from, to) {
  const t = Number(at);
  const open = p.pausedAt.toNumber() !== 0 && t >= p.pausedAt.toNumber() - SUSPECT_WINDOW && t <= p.pausedAt.toNumber();
  return open || (Number(to) !== 0 && t >= Number(from) && t <= Number(to));
}

export function verdict(i, s, versions, now, p, paidOn, payeeState) {
  const no = (text, code) => [`거절: ${text} (${code})`, "bad"];
  if (!i.executed && !i.cancelled && payeeState === "missing") return no("수취 토큰 계정이 없음", "AccountNotInitialized");
  if (!i.executed && !i.cancelled && payeeState === "wrong-mint") return no("수취 토큰 계정의 mint가 다름", "ConstraintTokenMint");
  if (p.pausedAt.toNumber() !== 0 && now < p.pauseUntil.toNumber()) return no("정지 중", "Paused");
  if (i.cancelled) return ["취소됨 (InstructionCancelled)", "off"];
  if (!i.approved) return ["미승인 (InstructionNotApproved)", "off"];
  if (i.executed) return ["집행됨", "done"];
  const v = versions[i.version - 1];
  if (i.version !== s.currentVersion || !v || statusName(v.status) !== "active") {
    return no(`지시가 v${i.version}에 묶여 있음, 현재 유효한 명세는 v${s.currentVersion}`, "InstructionVersionClosed");
  }
  if (now < v.payableAt.toNumber()) return no("지급 가능일 전", "BeforePayableDate");
  if (suspect(p, v.debtorSignedAt, p.debtorSuspectFrom, p.debtorSuspectTo) || suspect(p, v.creditorSignedAt, p.creditorSuspectFrom, p.creditorSuspectTo)) {
    return no("의심 기간에 서명된 명세, 새 키로 재서명 필요", "SuspectStatementNeedsResign");
  }
  if (!p.payees.some((k) => k.equals(v.payee))) return no("수취 계정이 등록 목록에 없음", "PayeeNotRegistered");
  const payable = availableToday(v, s, now);
  if (BigInt(i.amount) > payable) return no(`오늘 가능 ${fmt(payable > 0n ? payable : 0n)}을 넘음`, "ExceedsPayable");
  let sum = 0n;
  const seen = new Set();
  for (const al of i.allocs) {
    const key = al.note.toBase58();
    if (seen.has(key)) return no("같은 항목이 두 번 배분됨", "DuplicateLine");
    seen.add(key);
    const line = v.lines.find((l) => l.note.equals(al.note));
    if (!line) return no("배분 항목이 현재 명세에 없음", "NoteNotInStatement");
    const limit = BigInt(line.approved) - BigInt(line.held) - (paidOn.get(key) ?? 0n);
    if (BigInt(al.amount) > (limit > 0n ? limit : 0n)) return no("항목별 배분 한도를 넘음", "ExceedsNoteLimit");
    sum += BigInt(al.amount);
  }
  if (sum !== BigInt(i.amount)) return no("배분 합계가 지시 금액과 다름", "AllocationSumMismatch");
  const free = BigInt(p.identified) - BigInt(p.collectedOutstanding);
  if (BigInt(i.amount) > free) return no("금고의 명세 지급용 잔액 부족", "InsufficientIdentifiedFunds");
  if (payeeState === "frozen") return no("수취 토큰 계정이 동결됨", "AccountFrozen");
  return ["지급 가능", "ok"];
}
