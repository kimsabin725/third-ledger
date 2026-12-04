import assert from "node:assert/strict";
import test from "node:test";
import { formatUsdc } from "./usdc.mjs";

test("화면 금액은 토큰 최소 단위를 소수 여섯 자리의 USDC로 환산한다", () => {
  assert.equal(formatUsdc(0n), "0");
  assert.equal(formatUsdc(1n), "0.000001");
  assert.equal(formatUsdc(1_000n), "0.001");
  assert.equal(formatUsdc(1_000_000n), "1");
  assert.equal(formatUsdc(18_446_744_073_709_551_615n), "18,446,744,073,709.551615");
});
