/** Fixed-width hex, so digits "tick" in place instead of the string changing length. */
export function hex(v: bigint, width = 8): string {
  return "0x" + v.toString(16).padStart(width, "0");
}

export function num(v: number | bigint): string {
  return v.toLocaleString("en-GB");
}

export function shortAddr(a: string): string {
  return a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

/** uqor → QOR (1 QOR = 1,000,000 uqor), exact, no floating point. */
export function qor(uqor: bigint | number | string): string {
  const v = BigInt(uqor);
  const whole = v / 1_000_000n;
  const frac = (v % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return `${whole.toLocaleString("en-GB")}${frac ? "." + frac : ""} QOR`;
}

/** Rewrite "N uqor" amounts in our own UI text as QOR. Never used on verbatim chain replies. */
export const qorify = (text: string) => text.replace(/\b(\d+) uqor\b/g, (_m, n: string) => qor(n));
