import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TOY_CURVE as C,
  TEXTBOOK_CURVE_17 as T17,
  generateKeyPair,
  multiply,
  recoverPrivateKey,
  recoverPrivateKeyAsync,
  bsgsSteps,
  type BsgsProgress,
} from "../src/index.ts";

test("recovers every key on the textbook curve", () => {
  for (let d = 1n; d < T17.n; d++) {
    assert.equal(recoverPrivateKey(T17, multiply(T17, d, T17.G)).privateKey, d);
  }
});

test("recovers random keys on the toy curve", () => {
  for (let i = 0; i < 5; i++) {
    const { privateKey, publicKey } = generateKeyPair(C);
    assert.equal(recoverPrivateKey(C, publicKey).privateKey, privateKey);
  }
});

test("recovers edge-case keys 1, 2, m-1, m, m+1, n-1", () => {
  for (const d of [1n, 2n, 65535n, 65536n, 65537n, C.n - 1n]) {
    assert.equal(recoverPrivateKey(C, multiply(C, d, C.G)).privateKey, d);
  }
});

test("takes at most ⌈√n⌉ baby steps and ⌈√n⌉ giant steps", () => {
  const { publicKey } = generateKeyPair(C);
  const r = recoverPrivateKey(C, publicKey);
  assert.equal(r.babySteps, 65536);
  assert.ok(r.giantSteps >= 1 && r.giantSteps <= 65536);
});

test("rejects the point at infinity", () => {
  assert.throws(() => bsgsSteps(C, null).next());
});

test("async recovery reports monotonic, real progress and ends with 'found'", async () => {
  const { privateKey, publicKey } = generateKeyPair(C);
  const events: BsgsProgress[] = [];
  const r = await recoverPrivateKeyAsync(C, publicKey, (p) => events.push(p), { progressEvery: 4096 });
  assert.equal(r.privateKey, privateKey);
  const last = events.at(-1)!;
  assert.equal(last.phase, "found");
  const babies = events.filter((e) => e.phase === "baby");
  const lastBaby = babies.at(-1)!;
  assert.equal(lastBaby.done, lastBaby.total);
  let prev = -1n;
  for (const e of events) {
    if (e.phase === "giant") {
      assert.ok(e.searchedBelow > prev);
      assert.ok(e.searchedBelow <= privateKey, "only rules out keys below the real one");
      prev = e.searchedBelow;
    }
  }
});

test("async recovery can be aborted", async () => {
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    recoverPrivateKeyAsync(C, generateKeyPair(C).publicKey, undefined, { signal: ac.signal }),
  );
});
