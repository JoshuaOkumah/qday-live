import { invert, mod, powMod } from "./field.ts";

/** An affine point, or `null` for the point at infinity (the group identity). */
export type Point = { readonly x: bigint; readonly y: bigint } | null;

export const INFINITY: Point = null;

/** Short Weierstrass curve y^2 = x^3 + a·x + b over F_p, with base point G of prime order n. */
export interface Curve {
  readonly name: string;
  readonly p: bigint;
  readonly a: bigint;
  readonly b: bigint;
  readonly G: { readonly x: bigint; readonly y: bigint };
  /** Order of G (prime). */
  readonly n: bigint;
  /** Cofactor #E / n. */
  readonly h: bigint;
}

export function isOnCurve(c: Curve, P: Point): boolean {
  if (P === null) return true;
  const { x, y } = P;
  if (x < 0n || x >= c.p || y < 0n || y >= c.p) return false;
  return mod(y * y - (x * x * x + c.a * x + c.b), c.p) === 0n;
}

export function pointEquals(P: Point, Q: Point): boolean {
  if (P === null || Q === null) return P === Q;
  return P.x === Q.x && P.y === Q.y;
}

export function negate(c: Curve, P: Point): Point {
  if (P === null) return null;
  return { x: P.x, y: mod(-P.y, c.p) };
}

export function double(c: Curve, P: Point): Point {
  if (P === null || P.y === 0n) return null;
  const { p } = c;
  const lambda = mod((3n * P.x * P.x + c.a) * invert(2n * P.y, p), p);
  const x = mod(lambda * lambda - 2n * P.x, p);
  const y = mod(lambda * (P.x - x) - P.y, p);
  return { x, y };
}

export function add(c: Curve, P: Point, Q: Point): Point {
  if (P === null) return Q;
  if (Q === null) return P;
  const { p } = c;
  if (P.x === Q.x) {
    if (mod(P.y + Q.y, p) === 0n) return null; // P + (-P)
    return double(c, P);
  }
  const lambda = mod((Q.y - P.y) * invert(Q.x - P.x, p), p);
  const x = mod(lambda * lambda - P.x - Q.x, p);
  const y = mod(lambda * (P.x - x) - P.y, p);
  return { x, y };
}

/** Scalar multiplication k·P by double-and-add. Negative k multiplies -P. */
export function multiply(c: Curve, k: bigint, P: Point): Point {
  if (k < 0n) return multiply(c, -k, negate(c, P));
  let result: Point = null;
  let addend: Point = P;
  let e = k;
  while (e > 0n) {
    if (e & 1n) result = add(c, result, addend);
    addend = double(c, addend);
    e >>= 1n;
  }
  return result;
}

/** Recover y from x and the parity of y. Needs p ≡ 3 (mod 4). */
export function liftX(c: Curve, x: bigint, yOdd: boolean): Point {
  if (c.p % 4n !== 3n) throw new Error("liftX needs p ≡ 3 mod 4");
  const rhs = mod(x * x * x + c.a * x + c.b, c.p);
  const y0 = powMod(rhs, (c.p + 1n) / 4n, c.p);
  if (mod(y0 * y0, c.p) !== rhs) return null; // x is not on the curve
  const y = (y0 & 1n) === (yOdd ? 1n : 0n) ? y0 : mod(-y0, c.p);
  return { x, y };
}
