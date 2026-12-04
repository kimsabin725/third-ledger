export function formatUsdc(value) {
  const raw = BigInt(value.toString());
  const whole = (raw / 1_000_000n).toLocaleString("ko-KR");
  const fraction = (raw % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return fraction ? whole + "." + fraction : whole;
}
