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
