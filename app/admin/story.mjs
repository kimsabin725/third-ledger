import { addressTag, blockedEvidence, transactionLink, esc, money, periodName, reconciliation, timeTag } from "./display.mjs";

// Off-chain observations in docs/devnet-watcher.md, in the recorded scene order.
// RPC cannot return a signature or block time for these simulated payments.
const novemberSimulations = ["지급 가능일 전", "구버전 지급 지시", "중복 집행"];

const badge=(text,tone="")=>'<span class="pill '+tone+'">'+esc(text)+'</span>';
const num=value=>'<td class="amount">'+money(value)+'</td>';

const table=(heads,rows)=>'<div class="table-wrap"><table><thead><tr>'+heads.map(([label,n])=>'<th'+(n?' class="amount"':'')+'>'+label+'</th>').join("")+'</tr></thead><tbody>'+rows+'</tbody></table></div>';
const empty=(n,label)=>'<tr><td colspan="'+n+'" class="empty">'+label+'</td></tr>';

export function renderStory(data, selected, activity, suffix="") {
  const panel=(title,body,id)=>'<section class="card" id="'+id+suffix+'"><div class="section-head"><h2>'+title+'</h2></div>'+body+'</section>';
  if(!data.periods.length) return '<p class="empty">이 거래 쌍에는 등록된 정산 건이 없습니다.</p>';
  const s=data.periods.find(p=>p.period===selected) ?? data.periods[0];
  const blocked=s.instructions.filter(i=>i.result.kind==="bad");
  const state=reconciliation(activity?.out,s.paid,s.notesPaid,activity?.finalizedPaid);
  // These three simulations are documented for this specific public demo, without block times.
  const demo=data.cluster==="devnet" && data.pair==="DNcsTXfLsoHBHnTS2EE52U47XStosqK8AwKWxjyxvyYD" && s.period===202611;
  const evidence=blockedEvidence(activity,demo ? novemberSimulations : []);
  const signatureLink=row=>transactionLink(row.signature,data.cluster,data.localOrigin);
  const sources={
    chain:'체인 기록 <span class="evidence-signatures">'+evidence.records.map(signatureLink).join(" ")+'</span>',
    simulation:'<a href="https://github.com/kimsabin725/third-ledger/blob/main/docs/devnet-watcher.md" target="_blank" rel="noreferrer">RPC 시뮬레이션 기록 · 거절 5건 중 지급 명령 3건</a>',
    none:'확인된 지급 거절 없음',
    unknown:activity?.error ? 'RPC 거래 기록 조회 실패' : activity ? '거래 이력 일부 미확인' : '거래 기록 조회 중'
  };
  const calc='승인 '+money(s.approved)+' − 기지급 '+money(s.paid)+' − 보류 '+money(s.held);
  const checks=[["금고 출금",activity?.out],["장부 기지급",s.paid],["화물별 입금",s.notesPaid]];
  const focus = blocked[0];
  const focusReason = focus?.result.code === "InstructionVersionClosed"
    ? "옛 명세 v"+focus.version : focus?.result.reason;
  const checkLabel = state === "match" ? "✓ 일치" : state === "mismatch" ? "불일치" : state === "pending" ? "확정 대기" : activity ? "자료 미확인" : "확인 중";
  const checkTone = state === "match" ? "good" : state === "mismatch" ? "bad" : "";
  const metrics = `
    <div class="story-metrics">
      <article class="metric primary">
        <span>오늘 지급 가능액</span>
        ${data.pauseUntil>data.now ? '<b class="pill bad">긴급 정지 중 · '+timeTag(data.pauseUntil)+'까지</b>' : ''}
        <strong>${money(s.today)} <small>USDC</small></strong>
        <em>${calc}${s.due > data.now ? " · 지급일 전" : ""}</em>
      </article>
      <article class="metric declines">
        <span>막힌 지급 시도 ${evidence.count == null ? "" : evidence.count+"건"+(evidence.partial?" 이상":"")}</span>
        ${focus ? '<a class="blocked-link" href="#instructions'+suffix+'">'+esc(focus.request)+' · '+money(focus.amount)+' USDC · '+esc(focusReason)+' → 거절</a>' : '<b>현재 차단된 지시 없음</b>'}
        <em>${sources[evidence.source]}</em>
      </article>
      <article class="metric check">
        <div class="section-head"><span>3자 대조</span>${badge(checkLabel, checkTone)}</div>
        <div class="check-values">
          ${checks.map(([label,value]) => `<div><small>${label}</small><b>${money(value)}</b></div>`).join("")}
        </div>
        <em>선택 기간의 명세 지급 · USDC${activity && state === "unknown" ? " · 금고 이력 미확인" : ""}</em>
      </article>
    </div>`;
  const total=data.periods.reduce((sum,p)=>sum+BigInt(p.paid),0n);
  const free=BigInt(data.identified)-BigInt(data.committed)-BigInt(data.collected);
  const recoverable=free>0n ? free : 0n;
  const vaultSummary='금고 잔액 '+money(data.balance)+' USDC'+(BigInt(data.balance)===recoverable?' = ':' · ')+'회수 가능 '+money(recoverable)+' USDC';
  const breakdown=[
    ["장부 식별액",data.identified,"장부에 반영한 입금에서 지급·송금·회수로 나간 금액을 뺀다."],
    ["지급 약정",data.committed,"각 정산 건의 유효 승인액에서 기지급액을 뺀 미지급액을 합한다."],
    ["수납 미송금",data.collected,"대신 받은 것으로 기록한 금액에서 이미 송금한 금액을 뺀다."],
    ["기록된 미식별",data.unidentified,"미식별로 기록한 입금에서 원래 출처로 반환한 금액을 뺀다."],
    ["미기록 입금",BigInt(data.balance)-BigInt(data.identified)-BigInt(data.unidentified),"금고 잔액에서 장부 식별액과 기록된 미식별액을 뺀다."],
    ["회수 가능",recoverable,"장부 식별액에서 지급 약정과 수납 미송금을 뺀다. 하한은 0이다."]
  ];
  const summary='<div class="secondary">누적 지급 <b>'+money(total)+'</b> · 금고 잔액 <b>'+money(data.balance)+'</b> USDC · 정산 기간 <b>'+data.periods.length+'건</b></div>';
  const periods=table([["정산 기간"],["유효 명세"],["승인",1],["기지급",1],["보류",1],["오늘 가능",1]],data.periods.map(p=>
    '<tr data-period="'+p.period+'" class="'+(p.period===s.period?'selected':'')+'"><th scope="row"><button type="button" aria-pressed="'+(p.period===s.period)+'" data-period="'+p.period+'">'+periodName(p.period)+'</button></th><td>'+(p.version?'v'+p.version:'서명 대기')+'</td>'+[p.approved,p.paid,p.held,p.today].map(num).join("")+'</tr>').join(""));
  const ordered=[...blocked,...s.instructions.filter(i=>i.result.kind!=="bad")];
  const commands=table([["요청 번호"],["금액 (USDC)",1],["묶인 버전"],["지급 판정"]],ordered.map(i=>{
    const r=i.result;
    return '<tr class="'+(r.kind==="bad"?'blocked':'')+'"><th scope="row">'+esc(i.request)+'</th>'+num(i.amount)+'<td>v'+i.version+'</td><td>'+badge(r.label,r.kind==="bad"?"bad":r.kind==="done"?"good":"")+(r.kind==="bad"?' <b>'+esc(r.code==="InstructionVersionClosed" ? 'v'+i.version+' 지시는 현재 유효한 v'+s.version+' 명세로 지급할 수 없습니다.' : r.reason)+'</b>':'')+(r.code?'<small class="code">'+esc(r.code)+'</small>':'')+'</td></tr>';
  }).join("")||empty(4,"아직 지급 지시가 없습니다."));
  const timeline='<ol class="timeline">'+s.timeline.map(v=>'<li><strong>v'+v.number+'</strong> '+badge(({active:"유효",closed:"집행 종료",proposed:"서명 대기"})[v.status]??v.status,v.status==="active"?"good":"")+'<div>채무자 '+(v.debtor?'✓ ':'')+timeTag(v.debtor)+'</div><div>채권자 '+(v.creditor?'✓ ':'')+timeTag(v.creditor)+'</div></li>').join("")+'</ol>';
  const cargo=table([["화물 번호"],["승인",1],["보류",1],["입금 누계",1],["잔여",1]],s.notes.map(n=>{
    const net=BigInt(n.approved)-BigInt(n.paid)-BigInt(n.held);
    return '<tr><th scope="row">'+esc(n.number)+'</th>'+[n.approved,n.held,n.paid,net>0n?net:0n].map(num).join("")+'</tr>';
  }).join("")||empty(5,"등록된 화물이 없습니다."));
  const historyRows=(activity?.history ?? []).map(row=>'<tr><th scope="row">'+timeTag(row.time)+'</th><td>'+esc(row.label)+(row.rejected?'<small class="code">'+esc(row.code)+'</small>':'')+'</td>'+num(row.today)+'<td>'+signatureLink(row)+'</td></tr>').join("");
  const historyTable=table([["체인 시각"],["사건"],["직후 가능액 (USDC)",1],["거래 서명"]],historyRows || empty(4,!activity ? "거래 기록 조회 중" : activity.error ? "RPC 거래 기록 조회 실패" : "순서와 금액을 확인할 수 있는 사건이 없습니다."));
  return '<div class="story-heading"><h2>'+periodName(s.period)+'</h2>'+badge(s.version?'유효 명세 v'+s.version:'양사 서명 대기')+(demo?badge('11월 시연 · 기획안의 1 = 0.001 USDC'):'')+'</div>'+metrics+summary
    +panel("기간별 정산",periods,"periods")+panel("지급 지시",commands,"instructions")
    +panel("명세 버전",timeline+'<p class="meta">지급 가능일 '+timeTag(s.due)+' · 수취 계정 '+(s.payee?addressTag(s.payee,data.cluster):'대기')+'</p>',"versions")
    +panel("지급 가능액 이력",(activity?.historyPartial?'<p class="meta">일부 이력 미확인 · 순서와 금액이 확인된 사건만 표시합니다.</p>':'')+historyTable+'<p class="meta">거절 이력은 현재 송금 키가 서명한 지급 시도 기준입니다.</p>',"payment-history")
    +panel("화물별 입금 <small>USDC</small>",cargo,"cargo")
    +panel("금고 및 판정 근거",'<details class="vault-details"><summary>'+vaultSummary+'</summary><dl class="breakdown">'+breakdown.map(([k,v,desc])=>'<div><dt>'+k+'</dt><dd>'+money(v)+' USDC</dd><dd class="explanation">'+desc+'</dd></div>').join("")+'</dl><p>금고 '+addressTag(data.vault,data.cluster)+' · 조회 시각 '+timeTag(data.now)+'</p>'
    +(data.pauseUntil>data.now?'<p>정지 종료 '+timeTag(data.pauseUntil)+'</p>':'')+'</details>',"proof");
}

async function get(path,params) {
  const response=await fetch(path+"?"+new URLSearchParams(params));
  if(!response.ok) throw new Error((await response.json()).error || "장부 RPC 조회 실패");
  return response.json();
}

export function mountStory(root) {
  let generation=0;
  let selection=0;
  let ledger;
  async function show(period,changeUrl,background=false) {
    const ticket=++selection;
    const model=ledger;
    const key=model.pair+"/"+period;
    const paint=activity=>{
      const expanded=root.dataset.periodKey===key && root.querySelector(".vault-details")?.open;
      root.innerHTML=renderStory(model,period,activity);
      root.dataset.periodKey=key;
      if(expanded) root.querySelector(".vault-details").open=true;
    };
    if(!background || !model.periods.length) paint(null);
    if(changeUrl){
      const url=new URL(location.href); url.searchParams.set("period",period);history.replaceState(null,"",url);
    }
    if(!model.periods.length) return;
    let activity;
    try {activity=await get("/api/payments",{pair:model.pair,period});}
    catch {activity={error:true};}
    if(ticket===selection && model===ledger) paint(activity);
  }
  root.addEventListener("click",event=>{
    const row=event.target.closest("[data-period]");
    if(row && ledger) void show(Number(row.dataset.period),true);
  });
  function clear() {
    generation++; selection++; ledger=null;
    root.textContent="거래 쌍의 장부를 조회하고 있습니다…";
  }
  async function load(pair,requested,background=false) {
    if(!background) clear();
    const ticket=++generation;
    try {
      const model=await get("/api/ledger",{pair});
      if(ticket!==generation)return;
      ledger=model;
      const wanted=background ? new URLSearchParams(location.search).get("period") ?? requested : requested;
      const focus=model.periods.find(s=>s.period===Number(wanted)) ?? model.periods.find(s=>s.instructions.some(i=>i.result.kind==="bad")) ?? model.periods[0];
      const rendered=show(focus?.period,false,background);
      if(background) await rendered;
      return model;
    } catch(error) {
      if(ticket===generation) root.textContent="장부 조회 실패 · "+error.message;
      throw error;
    }
  }
  return {load,clear};
}
export function installCopy() {
  document.addEventListener("click",async event=>{
    const button=event.target.closest("[data-copy]");
    if(!button)return;
    try {await navigator.clipboard.writeText(button.dataset.copy);button.textContent="복사됨";}
    catch {button.textContent=button.dataset.copy;}
  });
}
