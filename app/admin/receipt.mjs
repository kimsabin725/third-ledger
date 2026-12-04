export const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const COMPUTE = "ComputeBudget111111111111111111111111111111";

function requireMatch(condition, message) {
  if (!condition) throw new Error(message);
}

export async function evidenceFor(signature) {
  requireMatch(/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature), "원거래 서명 형식을 확인하세요.");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(signature));
  return Array.from(new Uint8Array(digest));
}

function balanceAt(balances, index, mint) {
  const rows = balances?.filter(b => b.accountIndex === index && b.mint === mint);
  requireMatch(rows?.length === 1, "원거래의 토큰 계정과 mint를 확인할 수 없습니다.");
  return BigInt(rows[0].uiTokenAmount.amount);
}

export async function matchDeposit(tx, signature, { source, vault, mint, amount, evidence }) {
  const digest = await evidenceFor(signature);
  requireMatch(evidence?.length === digest.length && digest.every((b, i) => b === evidence[i]), "기록의 증빙과 원거래 서명이 다릅니다.");
  requireMatch(tx?.meta?.err === null && tx.transaction.signatures[0] === signature, "확정된 원거래의 성공 여부와 서명을 확인할 수 없습니다.");
  const message = tx.transaction.message;
  const transfers = message.instructions.filter(ix => String(ix.programId) !== COMPUTE);
  requireMatch(transfers.length === 1 && String(transfers[0].programId) === TOKEN && tx.meta.innerInstructions?.every(g => !g.instructions.length), "단일 SPL 직접 입금인지 확인할 수 없습니다.");
  const { type, info } = transfers[0].parsed ?? {};
  requireMatch(type === "transfer" || type === "transferChecked", "SPL 이체 명령을 확인할 수 없습니다.");
  requireMatch(source !== vault && info.source === source && info.destination === vault, "출발 토큰 계정 또는 도착 금고가 다릅니다.");
  const units = BigInt(amount);
  requireMatch(units > 0n && BigInt(type === "transfer" ? info.amount : info.tokenAmount.amount) === units, "입금 수량이 다릅니다.");
  requireMatch(type !== "transferChecked" || info.mint === mint, "입금 mint가 다릅니다.");
  for (const [address, delta] of [[source, -units], [vault, units]]) {
    const index = message.accountKeys.findIndex(k => String(k.pubkey) === address);
    requireMatch(index >= 0 && balanceAt(tx.meta.postTokenBalances, index, mint) - balanceAt(tx.meta.preTokenBalances, index, mint) === delta, "원거래 잔액 변화가 기록과 다릅니다.");
  }
  return { signature, source, vault, mint, amount: units.toString() };
}
