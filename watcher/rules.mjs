export function evaluate(event, history, policy) {
  const recent = history.filter(e => e.pair === event.pair && e.time <= event.time && event.time - e.time <= policy.windowSeconds);
  const untrusted = e => e.error && !e.currentSigners && e.signers.some(s => ["역할 없음", "교체된 옛 키"].includes(s.role));
  const trusted = e => !!e.error && e.currentSigners === true;
  const mismatch = e => ["PayeeMismatch", "PayeeNotRegistered"].includes(e.error);
  const confirmedMismatch = e => ["pay", "request_remittance"].includes(e.name) &&
    trusted(e) && mismatch(e) && e.ledgerError === true;
  const repeated = matches => new Set(recent.filter(matches).map(e => e.signature)).size >= policy.rejections;
  const repeatedTrusted = repeated(trusted);
  const rules = [];
  if ((untrusted(event) && repeated(untrusted)) || (trusted(event) && repeatedTrusted)) rules.push("R1");
  if (mismatch(event)) rules.push("R2");
  if (!event.error && event.name === "propose_payee") rules.push("R3");
  if (!event.error && event.name === "propose_rotation") rules.push("R4");
  if (!event.error && event.name === "direct_deposit") rules.push("R5");
  if (!event.error && event.name === "create_instruction" && event.payable != null && BigInt(event.payable) > 0n) {
    const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: policy.timeZone }).format(event.time * 1000));
    if ((hour < policy.businessStartHour || hour >= policy.businessEndHour) && BigInt(event.amount) * 100n >= BigInt(event.payable) * BigInt(policy.largePercent)) rules.push("R6");
  }
  return { rules, pause: confirmedMismatch(event), judge: rules.some(r => ["R3","R4","R6"].includes(r)), cancelPayee: repeatedTrusted && recent.some(confirmedMismatch) };
}

export function decisionFor(result, answer) {
  if (result.pause) return "pause";
  if (!result.judge) return result.rules.length ? "alert" : "none";
  if (answer.action === "cancel_payee" && result.rules.includes("R3") && result.cancelPayee) return "cancel_payee";
  if (answer.action === "cancel_rotation" && result.rules.includes("R4")) return "cancel_rotation";
  return answer.action === "none" ? "none" : "alert";
}
