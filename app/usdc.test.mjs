import assert from "node:assert/strict";
import test from "node:test";
import { displayAmount } from "./usdc.mjs";

test("USDC는 소수 셋째 자리까지 표시하고 더 작은 금액도 보존한다", () => {
  assert.equal(displayAmount(0n), "0.000 USDC");
  assert.equal(displayAmount(1n), "0.000001 USDC");
  assert.equal(displayAmount(-1n), "-0.000001 USDC");
  assert.equal(displayAmount(1_000n), "0.001 USDC");
  assert.equal(displayAmount(1_000_000n), "1.000 USDC");
  assert.equal(displayAmount(18_446_744_073_709_551_615n), "18,446,744,073,709.551615 USDC");
});
