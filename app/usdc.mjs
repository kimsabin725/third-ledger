export function formatUsdc(value) {
  const raw = BigInt(value.toString());
  const magnitude = raw < 0n ? -raw : raw;
  const whole = (magnitude / 1_000_000n).toLocaleString("ko-KR");
  const fraction = (magnitude % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "").padEnd(3, "0");
  return (raw < 0n ? "-" : "") + whole + "." + fraction;
}

export function displayAmount(value) {
  return formatUsdc(value) + " USDC";
}
