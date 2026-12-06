import test from "node:test";
import assert from "node:assert/strict";
import { periodName, kst, timeTag, shortAddress, addressTag, resultBadge, reconciliation } from "./display.mjs";
test("정산 기간을 연월로 표시한다",()=>{
  assert.equal(periodName(202611),"2026년 11월"); assert.equal(periodName(202613),"202613");
});
test("KST 날짜 경계와 UTC 도움말을 표시한다",()=>{
  const t=Date.parse("2026-12-31T16:28:00Z")/1000;
  assert.equal(kst(t),"2027-01-01 01:28 KST");
  assert.match(timeTag(t),/2026-12-31 16:28:00 UTC/); assert.equal(timeTag(0),"대기");
});
test("공개 키를 줄이고 devnet에서만 탐색기 링크를 표시한다",()=>{
  const key="BLVrLLxUTJPiJJtvHMp4FSrfXGrX3rrRk8Sd9HdMd9Rx";
  assert.equal(shortAddress(key),"BLVr…d9Rx");
  assert.ok(addressTag(key,"devnet").includes('data-copy="'+key+'"'));
  assert.ok(!addressTag(key,"local").includes("href="));
  assert.equal(addressTag("<x>","devnet"),"&lt;x&gt;");
});
test("기존 지급 판정을 배지·사유·오류 코드로 나눈다",()=>{
  assert.deepEqual(resultBadge(["거절: 구버전 (InstructionVersionClosed)","bad"]),{label:"거절",reason:"구버전",code:"InstructionVersionClosed",kind:"bad"});
  for(const [text,kind,label] of [["집행됨","done","지급됨"],["취소됨 (InstructionCancelled)","off","취소됨"],["미승인 (InstructionNotApproved)","off","미승인"],["지급 가능","ok","지급 가능"]]) assert.equal(resultBadge([text,kind]).label,label);
});
test("3자 대조는 전체 최소 단위로 비교하고 미확인을 0과 구분한다",()=>{
  assert.equal(reconciliation("0",0n,"0"),"match");
  assert.equal(reconciliation("9007199254740993","9007199254740992","9007199254740992"),"mismatch");
  assert.equal(reconciliation("1","1","0"),"mismatch");
  assert.equal(reconciliation(null,"0","0"),"unknown");
});
test("확정 시점 차이와 같은 시점의 실제 금액 차이를 구분한다",()=>{
  assert.equal(reconciliation("500","1400","1400","700"),"mismatch");
  assert.equal(reconciliation("0","700","700","0"),"pending");
  assert.equal(reconciliation(null,"0","0",null),"pending");
  assert.equal(reconciliation(null,"700","700","0"),"unknown");
  assert.equal(reconciliation("0","700","700","700"),"mismatch");
  assert.equal(reconciliation("700","700","700","700"),"match");
});
