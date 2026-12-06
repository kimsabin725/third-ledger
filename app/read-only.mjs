import { readLedger, readPayments } from "./ledger-data.mjs";
import { esc } from "./admin/display.mjs";
import { renderStory } from "./admin/story.mjs";

export async function readOnlyPage(template, params, hasBundle) {
  const pair = params.get("pair")?.trim();
  let story = '<p class="empty">거래 쌍을 입력하면 정산 기간과 지급 지시를 확인할 수 있습니다.</p>';
  let network = "읽기 전용 장부", refresh = 15000;
  if (pair) {
    try {
      const ledger = await readLedger(pair);
      network = "Solana · "+ledger.cluster;
      refresh = 3000;
      const periods = [...new Set((params.get("period") ?? "").split(",").filter(Boolean).map(Number))];
      if (!ledger.periods.length) story = renderStory(ledger);
      else {
        if (!periods.length) {
          const focus = ledger.periods.find(s => s.instructions.some(i => i.result.kind==="bad")) ?? ledger.periods[0];
          periods.push(focus.period);
        }
        const sections = await Promise.all(periods.map(async (period,index) => {
          if (!ledger.periods.some(p => p.period===period)) return '<p class="empty">'+esc(period)+' · 등록된 정산 건이 없습니다.</p>';
          const activity = await readPayments(pair,period).catch(() => ({error:true}));
          return renderStory(ledger,period,activity,index ? "-"+period : "");
        }));
        story = sections.join("");
      }
    } catch {
      story = '<p class="empty">장부 조회 실패 · 거래 쌍 주소와 RPC 연결을 확인하세요.</p>';
    }
  }
  const enhancement = hasBundle ? '<script type="module" src="/admin/read-only.js"></script>'
    : '<p class="meta">자동 새로고침과 기간 선택을 사용하려면 저장소 루트에서 <code>npm run admin:build</code>를 실행하세요.</p>';
  const values = {enhancement,story,network:esc(network),refresh,pair:esc(pair ?? "")};
  return template.replace(/\{\{(enhancement|story|network|refresh|pair)\}\}/g,(_, key) => values[key]);
}
