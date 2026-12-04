export const DISPLAY_UNIT = "× 0.001 USDC";

export function formatMilliUsdc(value) {
  const raw = BigInt(value.toString());
  const magnitude = raw < 0n ? -raw : raw;
  const whole = (magnitude / 1_000n).toLocaleString("ko-KR");
  const fraction = (magnitude % 1_000n).toString().padStart(3, "0").replace(/0+$/, "");
  return (raw < 0n ? "-" : "") + whole + (fraction ? "." + fraction : "");
}

export function displayAmount(value) {
  return formatMilliUsdc(value) + " " + DISPLAY_UNIT;
}
