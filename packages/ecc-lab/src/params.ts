import type { Curve } from "./curve.ts";

/**
 * The deliberately tiny curve used in Act 1: y^2 = x^3 - 3x + 31 over F_p, p = 2^32 - 5.
 * The group order n is a 32-bit prime (cofactor 1), so a laptop can solve its
 * discrete log by baby-step giant-step in about 2^16 steps. Found and proved prime
 * by scripts/find-curve.ts. NOT SECURE: real curves (secp256k1) use 256-bit numbers.
 */
export const TOY_CURVE: Curve = Object.freeze({
  name: "toy-32",
  p: 4294967291n,
  a: 4294967288n, // -3 mod p
  b: 31n,
  G: Object.freeze({ x: 2n, y: 2120051858n }),
  n: 4294959973n,
  h: 1n,
});

/** Textbook curve y^2 = x^3 + 2x + 2 over F_17, generator (5, 1) of order 19. For tests. */
export const TEXTBOOK_CURVE_17: Curve = Object.freeze({
  name: "textbook-17",
  p: 17n,
  a: 2n,
  b: 2n,
  G: Object.freeze({ x: 5n, y: 1n }),
  n: 19n,
  h: 1n,
});
