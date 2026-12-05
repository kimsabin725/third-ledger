import test from "node:test";
import assert from "node:assert/strict";
import { blockedEvidence } from "./display.mjs";
import { orderEvents, payableHistory } from "../payment-history.mjs";

test("막힌 지급은 체인 서명별로 세고 시뮬레이션과 합산하지 않는다", () => {
  const failures = [{signature:"a"}, {signature:"a"}, {signature:"b"}];
  const result = blockedEvidence({complete:true, failures}, ["sim1", "sim2", "sim3"]);
  assert.equal(result.source, "chain");
  assert.equal(result.count, 2);
  assert.deepEqual(result.records.map(r => r.signature), ["a", "b"]);
  const partial = blockedEvidence({complete:false, failures}, ["sim"]);
  assert.equal(partial.count, 2);
  assert.equal(partial.partial, true);
});

test("전체 이력에 실패 거래가 없을 때만 시연 기록을 센다", () => {
  const complete = {complete:true, failures:[]};
  assert.equal(blockedEvidence(complete, ["sim"]).source, "simulation");
  assert.equal(blockedEvidence(complete, ["sim"]).count, 1);
  assert.equal(blockedEvidence(complete, []).count, 0);
  for (const activity of [null, {error:true}, {complete:false}]) {
    assert.equal(blockedEvidence(activity, ["sim"]).count, null);
  }
});

test("지급 가능일, 지급·보류 누계, 정정 확정과 실패 거래를 시간순으로 반영한다", () => {
  const rows = payableHistory([
    {kind:"open_settlement"}, {kind:"propose_statement",number:1,time:1},
    {kind:"sign_statement",number:1,approved:"1000",due:10,time:2},
    {kind:"rejected",code:"BeforePayableDate",time:3,signature:"failed"},
    {kind:"hold",amount:"100",time:10}, {kind:"pay",amount:"400",time:11},
    {kind:"propose_statement",number:2,time:12}, {kind:"resign_statement",time:13},
    {kind:"sign_statement",number:2,approved:"750",due:12,time:14},
    {kind:"rejected",code:"InstructionVersionClosed",time:15},
    {kind:"sign_statement",number:3,approved:"350",due:10,time:16}
  ]);
  assert.deepEqual(rows.map(r => r.today), ["0","0","0","900","500","500","500","350","350","0"]);
  assert.deepEqual(rows[2], {label:"지급 거절 · 출금 0",today:"0",time:3,signature:"failed",code:"BeforePayableDate",rejected:true});
});

test("출발 상태·중간 금액·시각을 증명할 수 없는 사건은 표시하지 않는다", () => {
  const signed = {kind:"sign_statement",number:1,approved:"9007199254740994",due:1,time:2};
  assert.deepEqual(payableHistory([signed]), []);
  const events = [{kind:"rejected",time:1}, {kind:"open_settlement"}, signed, {kind:"pay",amount:"1",time:null},
    {kind:"resign_statement",time:4}, {kind:"hold",time:5}, {kind:"pay",amount:"1",time:6}];
  assert.deepEqual(payableHistory(events).map(r => r.today), ["9007199254740994","9007199254740993"]);
});

test("같은 슬롯은 블록 서명 순서와 명령 순서를 따르고 순서가 누락되면 앞에서 멈춘다", async () => {
  const batch = (slot,signature,kinds) => ({slot,time:slot,signature,events:kinds.map(kind => ({kind}))});
  const batches = [batch(3,"z",["hold"]),batch(2,"b",["pay","hold"]),batch(1,"o",["open_settlement"]),batch(2,"a",["sign_statement"])];
  const ordered = await orderEvents(batches, async slot => {assert.equal(slot,2);return ["a","b"];});
  assert.deepEqual(ordered.map(e => [e.signature,e.kind]), [
    ["o","open_settlement"],["a","sign_statement"],["b","pay"],["b","hold"],["z","hold"]
  ]);
  const partial = await orderEvents(batches, async () => ["b"]);
  assert.deepEqual(partial.map(e => e.signature), ["o"]);
});
