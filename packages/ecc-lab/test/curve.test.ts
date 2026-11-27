import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TEXTBOOK_CURVE_17 as T17,
  TOY_CURVE as C,
  add,
  double,
  multiply,
  negate,
  isOnCurve,
  pointEquals,
  liftX,
  isProbablePrime,
  isqrt,
  invert,
  mod,
  randomScalar,
  type Point,
} from "../src/index.ts";

// Multiples 1G … 18G of G = (5, 1) on y^2 = x^3 + 2x + 2 over F_17 (the standard textbook example).
const TEXTBOOK_MULTIPLES: [bigint, bigint][] = [
  [5n, 1n], [6n, 3n], [10n, 6n], [3n, 1n], [9n, 16n], [16n, 13n], [0n, 6n], [13n, 7n], [7n, 6n],
  [7n, 11n], [13n, 10n], [0n, 11n], [16n, 4n], [9n, 1n], [3n, 16n], [10n, 11n], [6n, 14n], [5n, 16n],
];

test("field: inverse, primality, isqrt", () => {
  assert.equal(mod(invert(3n, 17n) * 3n, 17n), 1n);
  assert.throws(() => invert(4n, 8n));
  assert.equal(isProbablePrime(C.p), true);
  assert.equal(isProbablePrime(C.n), true);
  assert.equal(isProbablePrime(C.n + 1n), false); // even
  assert.equal(isProbablePrime(561n), false); // Carmichael number
  assert.equal(isqrt(2n ** 64n), 2n ** 32n);
  assert.equal(isqrt(2n ** 64n - 1n), 2n ** 32n - 1n);
});

test("textbook curve: G … 18G match the published table and 19G = O", () => {
  let P: Point = null;
  for (const [x, y] of TEXTBOOK_MULTIPLES) {
    P = add(T17, P, T17.G);
    assert.deepEqual(P, { x, y });
    assert.ok(isOnCurve(T17, P));
  }
  assert.equal(add(T17, P, T17.G), null);
  assert.equal(multiply(T17, 19n, T17.G), null);
});

test("point doubling equals adding a point to itself", () => {
  assert.deepEqual(double(T17, T17.G), { x: 6n, y: 3n });
  for (let i = 0; i < 20; i++) {
    const P = multiply(C, randomScalar(C.n), C.G);
    assert.deepEqual(double(C, P), add(C, P, P));
  }
});

test("identity and inverse laws", () => {
  const P = multiply(C, 12345n, C.G);
  assert.deepEqual(add(C, P, null), P);
  assert.deepEqual(add(C, null, P), P);
  assert.equal(add(C, P, negate(C, P)), null);
  assert.equal(double(C, null), null);
});

test("toy curve parameters are sound", () => {
  assert.ok(C.p < 2n ** 32n && C.p > 2n ** 31n);
  assert.equal(C.p % 4n, 3n);
  assert.notEqual(mod(4n * C.a ** 3n + 27n * C.b ** 2n, C.p), 0n, "non-singular");
  assert.ok(isOnCurve(C, C.G));
  assert.equal(multiply(C, C.n, C.G), null, "n·G = O");
  const hasse = 2n * isqrt(C.p) + 2n;
  assert.ok(C.n >= C.p + 1n - hasse && C.n <= C.p + 1n + hasse, "n inside Hasse interval");
  assert.ok(C.n > 2n * hasse, "so n = #E (cofactor 1)");
  assert.notEqual(C.n, C.p, "not anomalous");
});

test("scalar multiplication is a homomorphism: (a+b)G = aG + bG", () => {
  for (let i = 0; i < 25; i++) {
    const a = randomScalar(C.n);
    const b = randomScalar(C.n);
    assert.ok(
      pointEquals(multiply(C, mod(a + b, C.n), C.G), add(C, multiply(C, a, C.G), multiply(C, b, C.G))),
    );
  }
  assert.ok(pointEquals(multiply(C, -5n, C.G), negate(C, multiply(C, 5n, C.G))));
  assert.ok(pointEquals(multiply(C, C.n + 7n, C.G), multiply(C, 7n, C.G)));
});

test("liftX recovers both y values and rejects x off the curve", () => {
  const P = multiply(C, 987654321n, C.G)!;
  assert.deepEqual(liftX(C, P.x, (P.y & 1n) === 1n), P);
  assert.deepEqual(liftX(C, P.x, (P.y & 1n) === 0n), negate(C, P));
  let offCurve = 0n;
  while (liftX(C, offCurve, false) !== null) offCurve++;
  assert.equal(liftX(C, offCurve, true), null);
});

test("isOnCurve rejects bad points", () => {
  assert.equal(isOnCurve(C, { x: C.G.x, y: C.G.y + 1n }), false);
  assert.equal(isOnCurve(C, { x: C.p, y: 0n }), false);
});
