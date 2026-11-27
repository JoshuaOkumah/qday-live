import { add, isOnCurve, multiply, type Curve, type Point } from "./curve.ts";
import { invert, mod } from "./field.ts";
import { randomScalar } from "./random.ts";

export interface KeyPair {
  readonly privateKey: bigint;
  readonly publicKey: { readonly x: bigint; readonly y: bigint };
}

export interface Signature {
  readonly r: bigint;
  readonly s: bigint;
}

export function publicKeyOf(c: Curve, privateKey: bigint): { x: bigint; y: bigint } {
  if (privateKey < 1n || privateKey >= c.n) throw new RangeError("private key out of range");
  const Q = multiply(c, privateKey, c.G);
  if (Q === null) throw new Error("unreachable: k·G = O for 0 < k < n");
  return Q;
}

export function generateKeyPair(c: Curve): KeyPair {
  const privateKey = randomScalar(c.n);
  return { privateKey, publicKey: publicKeyOf(c, privateKey) };
}

/** SHA-256 of a UTF-8 message, as a big-endian integer (not reduced). */
export async function sha256Int(message: string): Promise<bigint> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(message));
  let v = 0n;
  for (const byte of new Uint8Array(digest)) v = (v << 8n) | BigInt(byte);
  return v;
}

/** Standard ECDSA truncation: keep the leftmost bitlen(n) bits of the hash. */
export function hashToScalar(c: Curve, hash: bigint, hashBits = 256): bigint {
  const nBits = c.n.toString(2).length;
  return nBits < hashBits ? hash >> BigInt(hashBits - nBits) : hash;
}

/** ECDSA sign over a precomputed message scalar z. `k` may be fixed for tests. */
export function signDigest(c: Curve, z: bigint, privateKey: bigint, k?: bigint): Signature {
  for (;;) {
    const nonce = k ?? randomScalar(c.n);
    const R = multiply(c, nonce, c.G);
    if (R === null) continue;
    const r = mod(R.x, c.n);
    const s = mod(invert(nonce, c.n) * (z + r * privateKey), c.n);
    if (r !== 0n && s !== 0n) return { r, s };
    if (k !== undefined) throw new Error("bad fixed nonce");
  }
}

export function verifyDigest(c: Curve, z: bigint, sig: Signature, publicKey: Point): boolean {
  const { r, s } = sig;
  if (r < 1n || r >= c.n || s < 1n || s >= c.n) return false;
  if (publicKey === null || !isOnCurve(c, publicKey)) return false;
  const w = invert(s, c.n);
  const u1 = mod(z * w, c.n);
  const u2 = mod(r * w, c.n);
  const X = add(c, multiply(c, u1, c.G), multiply(c, u2, publicKey));
  if (X === null) return false;
  return mod(X.x, c.n) === r;
}

export async function sign(c: Curve, message: string, privateKey: bigint): Promise<Signature> {
  return signDigest(c, hashToScalar(c, await sha256Int(message)), privateKey);
}

export async function verify(c: Curve, message: string, sig: Signature, publicKey: Point): Promise<boolean> {
  return verifyDigest(c, hashToScalar(c, await sha256Int(message)), sig, publicKey);
}
