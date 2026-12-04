import assert from "node:assert/strict";
import test from "node:test";
import { displayAmount } from "./usdc.mjs";

test("화면 금액은 토큰 최소 단위까지 보존해 0.001 USDC 단위로 표시한다", () => {
  assert.equal(displayAmount(0n), "0 × 0.001 USDC");
  assert.equal(displayAmount(1n), "0.001 × 0.001 USDC");
  assert.equal(displayAmount(-1n), "-0.001 × 0.001 USDC");
  assert.equal(displayAmount(1_000n), "1 × 0.001 USDC");
  assert.equal(displayAmount(1_000_000n), "1,000 × 0.001 USDC");
  assert.equal(displayAmount(18_446_744_073_709_551_615n), "18,446,744,073,709,551.615 × 0.001 USDC");
});
