/** Uniform random integer in [1, n - 1] using the platform CSPRNG (rejection sampling). */
export function randomScalar(n: bigint): bigint {
  const bits = n.toString(2).length;
  const bytes = Math.ceil(bits / 8);
  const buf = new Uint8Array(bytes);
  const mask = (1n << BigInt(bits)) - 1n;
  for (;;) {
    globalThis.crypto.getRandomValues(buf);
    let v = 0n;
    for (const byte of buf) v = (v << 8n) | BigInt(byte);
    v &= mask;
    if (v >= 1n && v < n) return v;
  }
}
