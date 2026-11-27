import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TOY_CURVE as C,
  SimulatedLedger,
  addressOf,
  publicKeyFromAddress,
  generateKeyPair,
  recoverPrivateKey,
  signTransfer,
  type Transfer,
} from "../src/index.ts";

function setup() {
  const ledger = new SimulatedLedger(C);
  const victim = generateKeyPair(C);
  const victimAddr = addressOf(C, victim.publicKey);
  const attackerAddr = addressOf(C, generateKeyPair(C).publicKey);
  ledger.credit(victimAddr, 100);
  return { ledger, victim, victimAddr, attackerAddr };
}

test("address round-trips to the public key", () => {
  for (let i = 0; i < 10; i++) {
    const { publicKey } = generateKeyPair(C);
    const addr = addressOf(C, publicKey);
    assert.match(addr, /^0[23][0-9a-f]{8}$/);
    assert.deepEqual(publicKeyFromAddress(C, addr), publicKey);
  }
  assert.equal(publicKeyFromAddress(C, "04abcdef12"), null);
  assert.equal(publicKeyFromAddress(C, "02ffffffff"), null); // x ≥ p
});

test("owner's signed transfer is accepted", async () => {
  const { ledger, victim, victimAddr, attackerAddr } = setup();
  const t: Transfer = { from: victimAddr, to: attackerAddr, amount: 30, nonce: 0 };
  const res = await ledger.submit(await signTransfer(C, t, victim.privateKey));
  assert.equal(res.accepted, true);
  assert.equal(ledger.balanceOf(victimAddr), 70);
  assert.equal(ledger.balanceOf(attackerAddr), 30);
  assert.equal(ledger.history.length, 1);
});

test("forgery: key recovered from the public address drains the wallet to 0", async () => {
  const { ledger, victim, victimAddr, attackerAddr } = setup();
  // The attacker starts from nothing but the public address.
  const pub = publicKeyFromAddress(C, victimAddr);
  const { privateKey: stolen } = recoverPrivateKey(C, pub);
  assert.equal(stolen, victim.privateKey);
  for (let i = 0; i < 5; i++) {
    const t = { from: victimAddr, to: attackerAddr, amount: 20, nonce: ledger.nonceOf(victimAddr) };
    const res = await ledger.submit(await signTransfer(C, t, stolen));
    assert.equal(res.accepted, true, `forged transfer ${i} accepted`);
  }
  assert.equal(ledger.balanceOf(victimAddr), 0);
  assert.equal(ledger.balanceOf(attackerAddr), 100);
});

test("tampered signature, wrong key, replay, overspend and junk are rejected", async () => {
  const { ledger, victim, victimAddr, attackerAddr } = setup();
  const t: Transfer = { from: victimAddr, to: attackerAddr, amount: 10, nonce: 0 };
  const good = await signTransfer(C, t, victim.privateKey);
  const bump = (v: bigint) => (v % (C.n - 1n)) + 1n;

  const tampered = { ...good, signature: { r: good.signature.r, s: bump(good.signature.s) } };
  assert.deepEqual(await ledger.submit(tampered), { accepted: false, reason: "bad-signature" });

  const changedAmount = { ...good, transfer: { ...t, amount: 99 } };
  assert.deepEqual(await ledger.submit(changedAmount), { accepted: false, reason: "bad-signature" });

  const wrongKey = await signTransfer(C, t, generateKeyPair(C).privateKey);
  assert.deepEqual(await ledger.submit(wrongKey), { accepted: false, reason: "bad-signature" });

  assert.equal((await ledger.submit(good)).accepted, true);
  assert.deepEqual(await ledger.submit(good), { accepted: false, reason: "bad-nonce" });

  const over = await signTransfer(C, { ...t, amount: 1000, nonce: 1 }, victim.privateKey);
  assert.deepEqual(await ledger.submit(over), { accepted: false, reason: "insufficient-funds" });

  const zero = await signTransfer(C, { ...t, amount: 0, nonce: 1 }, victim.privateKey);
  assert.deepEqual(await ledger.submit(zero), { accepted: false, reason: "malformed" });

  const badTo = await signTransfer(C, { ...t, to: "nope", nonce: 1 }, victim.privateKey);
  assert.deepEqual(await ledger.submit(badTo), { accepted: false, reason: "bad-address" });

  assert.equal(ledger.balanceOf(victimAddr), 90);
});
