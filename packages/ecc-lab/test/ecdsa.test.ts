import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TOY_CURVE as C,
  TEXTBOOK_CURVE_17 as T17,
  generateKeyPair,
  publicKeyOf,
  sign,
  verify,
  signDigest,
  verifyDigest,
  hashToScalar,
  sha256Int,
  multiply,
} from "../src/index.ts";

test("sha256Int matches the known digest of 'abc'", async () => {
  assert.equal(
    (await sha256Int("abc")).toString(16),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});

test("hashToScalar keeps the leftmost bitlen(n) bits", () => {
  assert.equal(hashToScalar(C, (1n << 256n) - 1n), (1n << 32n) - 1n);
});

test("publicKeyOf rejects out-of-range keys", () => {
  assert.throws(() => publicKeyOf(C, 0n));
  assert.throws(() => publicKeyOf(C, C.n));
});

test("sign then verify succeeds", async () => {
  for (let i = 0; i < 10; i++) {
    const { privateKey, publicKey } = generateKeyPair(C);
    const sig = await sign(C, `pay 10 coins #${i}`, privateKey);
    assert.equal(await verify(C, `pay 10 coins #${i}`, sig, publicKey), true);
  }
});

test("verify rejects a changed message, tampered signature, or wrong key", async () => {
  const { privateKey, publicKey } = generateKeyPair(C);
  const other = generateKeyPair(C);
  const sig = await sign(C, "pay 10 coins", privateKey);
  const bump = (v: bigint) => (v % (C.n - 1n)) + 1n;
  assert.equal(await verify(C, "pay 99 coins", sig, publicKey), false);
  assert.equal(await verify(C, "pay 10 coins", { r: sig.r, s: bump(sig.s) }, publicKey), false);
  assert.equal(await verify(C, "pay 10 coins", { r: bump(sig.r), s: sig.s }, publicKey), false);
  assert.equal(await verify(C, "pay 10 coins", sig, other.publicKey), false);
  assert.equal(await verify(C, "pay 10 coins", { r: 0n, s: sig.s }, publicKey), false);
  assert.equal(await verify(C, "pay 10 coins", { r: sig.r, s: C.n }, publicKey), false);
  assert.equal(await verify(C, "pay 10 coins", sig, null), false);
});

test("signDigest with a fixed nonce is deterministic and verifies on the textbook curve", () => {
  const d = 7n;
  const Q = multiply(T17, d, T17.G);
  const sig = signDigest(T17, 5n, d, 10n);
  assert.deepEqual(sig, signDigest(T17, 5n, d, 10n));
  assert.equal(sig.r, 7n); // 10G = (7, 11), so r = 7 mod 19
  assert.equal(verifyDigest(T17, 5n, sig, Q), true);
  assert.equal(verifyDigest(T17, 6n, sig, Q), false);
});
