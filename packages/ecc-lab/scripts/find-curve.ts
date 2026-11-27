/**
 * Finds the toy curve used by Q-Day Live and proves its group order is prime.
 *
 *   npx tsx scripts/find-curve.ts
 *
 * Method: p is the largest prime below 2^32 with p ≡ 3 (mod 4). We fix a = -3 and try
 * b = 1, 2, 3, … For each curve we take a point P and search the Hasse interval
 * [p + 1 - 2√p, p + 1 + 2√p] for m with m·P = O. If m is prime and larger than the
 * interval's width, then ord(P) = m, m divides #E, and #E lies in that interval, so #E = m.
 */
import { add, multiply, negate, liftX, type Curve, type Point } from "../src/curve.ts";
import { isProbablePrime, isqrt } from "../src/field.ts";

function largestPrime3mod4Below(limit: bigint): bigint {
  for (let q = limit - 1n; ; q--) if (q % 4n === 3n && isProbablePrime(q)) return q;
}

/** All m in [lo, lo + width] with m·P = O, via BSGS over the interval. */
function ordersInInterval(c: Curve, P: Point, lo: bigint, width: bigint): bigint[] {
  const s = isqrt(width) + 1n;
  const table = new Map<string, bigint[]>();
  let R: Point = null;
  for (let j = 0n; j < s; j++) {
    const key = R === null ? "O" : `${R.x},${R.y}`;
    table.set(key, [...(table.get(key) ?? []), j]);
    R = add(c, R, P);
  }
  const step = negate(c, multiply(c, s, P));
  // want (lo + i·s + j)·P = O  ⇔  j·P = -(lo + i·s)·P
  let T = negate(c, multiply(c, lo, P));
  const found: bigint[] = [];
  for (let i = 0n; i * s <= width; i++) {
    const key = T === null ? "O" : `${T.x},${T.y}`;
    for (const j of table.get(key) ?? []) {
      const m = lo + i * s + j;
      if (m - lo <= width) found.push(m);
    }
    T = add(c, T, step);
  }
  return found;
}

const p = largestPrime3mod4Below(2n ** 32n);
const a = p - 3n;
const twoSqrtP = isqrt(4n * p) + 1n;
const lo = p + 1n - twoSqrtP;
const width = 2n * twoSqrtP;

for (let b = 1n; b < 10_000n; b++) {
  if ((4n * a ** 3n + 27n * b * b) % p === 0n) continue; // singular
  const base = { name: "", p, a, b, G: { x: 0n, y: 0n }, n: 0n, h: 1n } satisfies Curve;
  let G: Point = null;
  for (let x = 1n; G === null; x++) G = liftX(base, x, false);
  const ms = ordersInInterval(base, G, lo, width);
  if (ms.length !== 1) continue;
  const n = ms[0]!;
  if (!isProbablePrime(n) || n <= width || n === p) continue;
  console.log({ p, a, b, Gx: G.x, Gy: G.y, n, bits: n.toString(2).length });
  break;
}
