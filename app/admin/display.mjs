import { formatUsdc } from "../usdc.mjs";

export function periodName(value) {
  const match = /^(\d{4})(0[1-9]|1[0-2])$/.exec(String(value));
  return match ? match[1] + "년 " + Number(match[2]) + "월" : String(value);
}
export function kst(seconds) {
  return new Date((Number(seconds) + 9 * 3600) * 1000).toISOString().slice(0,16).replace("T"," ") + " KST";
}
export function shortAddress(address) {
  return address.length > 8 ? address.slice(0,4) + "…" + address.slice(-4) : address;
}
export function resultBadge([text, kind]) {
  const match = /^(.*?) \((\w+)\)$/.exec(text);
  const reason = (match?.[1] ?? text).replace(/^거절: /, "");
  return { kind, label: ({ bad:"거절", done:"지급됨", ok:"지급 가능" })[kind] ?? reason, reason, code:match?.[2] ?? "" };
}
export function reconciliation(vault, paid, notes, finalizedPaid = paid) {
  if (vault == null && finalizedPaid != null) return "unknown";
  if (vault != null && finalizedPaid != null && BigInt(vault)!==BigInt(finalizedPaid)) return "mismatch";
  if (paid != null && notes != null && BigInt(paid) === BigInt(notes) &&
      (finalizedPaid === null || BigInt(paid) !== BigInt(finalizedPaid))) return "pending";
  if ([vault,paid,notes].some(v=>v == null)) return "unknown";
  return BigInt(vault) === BigInt(paid) && BigInt(paid) === BigInt(notes) ? "match" : "mismatch";
}
export function blockedEvidence(activity, simulations) {
  const records = [...new Map((activity?.failures ?? []).map(row => [row.signature, row])).values()];
  if (records.length) return { count:records.length, source:"chain", partial:!activity.complete, records };
  if (!activity?.complete) return { count:null, source:"unknown", records };
  return { count:simulations.length, source:simulations.length ? "simulation" : "none", records };
}
export function transactionLink(signature, cluster, localOrigin) {
  const label = esc(shortAddress(signature));
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature)) return label;
  let query;
  if (cluster === "mainnet") query = "";
  else if (["devnet","testnet"].includes(cluster)) query = "?cluster=" + cluster;
  else if (cluster === "local" && localOrigin) query = "?cluster=custom&customUrl=" + encodeURIComponent(localOrigin);
  else return label;
  return '<a target="_blank" rel="noreferrer" title="'+signature+'" href="https://explorer.solana.com/tx/'+signature+esc(query)+'">'+label+'</a>';
}
export function esc(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
}
export function timeTag(seconds) {
  return seconds ? '<time title="'+esc(new Date(Number(seconds)*1000).toISOString().replace("T"," ").slice(0,19))+' UTC">'+kst(seconds)+'</time>' : "대기";
}
export function addressTag(value, cluster) {
  const key = String(value);
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(key)) return esc(key);
  const label = cluster === "devnet" ? '<a target="_blank" rel="noopener noreferrer" href="https://explorer.solana.com/address/'+key+'?cluster=devnet">'+shortAddress(key)+'</a>' : shortAddress(key);
  return '<span class="addr" title="'+key+'">'+label+' <button type="button" data-copy="'+key+'" aria-label="전체 주소 복사">복사</button></span>';
}
export const money = value => value == null ? "미확인" : formatUsdc(value);
