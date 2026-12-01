import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  allPassed,
  loadExpected,
  PQC_HYBRID_TYPE,
  preflight,
  tamperPqSignatures,
  UnreachableError,
  type CheckResult,
} from "../src/evidence/verify.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

test("expected values load from the evidence files and the Ignition record", async () => {
  const e = await loadExpected(root);
  assert.equal(e.chainId, "qorechain-diana");
  assert.equal(e.evmChainId, 9800);
  assert.match(e.act3.txhash, /^[0-9A-F]{64}$/);
  assert.match(e.registry.address, /^0x[0-9a-fA-F]{40}$/);
  assert.match(e.registry.deployTx, /^0x[0-9a-f]{64}$/);
  assert.ok(e.registry.deployBlock > 0 && e.record.blockNumber > e.registry.deployBlock);
  assert.match(e.takeover.txhash, /^[0-9A-F]{64}$/);
  assert.match(e.takeover.thiefKeyPrefix, /^[0-9a-f]{16}$/);
  assert.equal(e.refusal.code, 234);
  assert.equal(e.refusal.codespace, "pqc");
  assert.equal(e.refusal.height, "0");
  assert.match(e.demoAccount.address, /^qor1/);
});

test("every hash and address the README and project page quote is in the evidence files", async () => {
  const e = await loadExpected(root);
  const known = [e.act3.txhash, e.registry.address, e.registry.deployTx, e.record.evmTxHash, e.takeover.txhash, e.refusal.txhash];
  const evidenceDoc = await readFile(resolve(root, "docs/onchain-evidence.md"), "utf8");
  for (const v of known) assert.ok(evidenceDoc.includes(v), `${v} missing from docs/onchain-evidence.md`);
  for (const file of ["README.md", "docs/project-page.md"]) {
    const text = await readFile(resolve(root, file), "utf8");
    for (const v of known) assert.ok(text.includes(v), `${file} doesn't quote ${v}`);
    // Any 64-hex hash quoted there must appear in the evidence doc too (no typos, no invented hashes).
    for (const h of text.match(/\b(?:0x)?[0-9A-Fa-f]{64}\b/g) ?? []) {
      assert.ok(evidenceDoc.toLowerCase().includes(h.toLowerCase()), `${file} quotes ${h}, which isn't in the evidence doc`);
    }
  }
});

test("tamperPqSignatures flips exactly one byte of each ML-DSA-87 signature", () => {
  const sig = Buffer.alloc(4627, 7);
  const reply = {
    tx: { body: { extension_options: [{ "@type": PQC_HYBRID_TYPE, algorithm_id: 1, pqc_signature: sig.toString("base64") }] } },
    tx_response: { tx: { body: { extension_options: [{ "@type": PQC_HYBRID_TYPE, pqc_signature: sig.toString("base64") }] } } },
  };
  assert.equal(tamperPqSignatures(reply), 2);
  const after = Buffer.from(reply.tx.body.extension_options[0]!.pqc_signature, "base64");
  assert.equal(after.length, sig.length);
  const diff = [...after].filter((b, i) => b !== sig[i]).length;
  assert.equal(diff, 1);
});

test("tamperPqSignatures changes nothing on a classic-only tx", () => {
  const reply = { tx: { body: { extension_options: [] }, signatures: ["AAAA"] } };
  assert.equal(tamperPqSignatures(reply), 0);
});

test("an unreachable network is reported as unreachable, never as a pass", async () => {
  const e = await loadExpected(root);
  const down = (async () => {
    throw new TypeError("fetch failed");
  }) as unknown as typeof fetch;
  await assert.rejects(preflight(e, { fetch: down }), UnreachableError);
});

test("a REST node for another chain is refused", async () => {
  const e = await loadExpected(root);
  const other = (async () =>
    new Response(JSON.stringify({ default_node_info: { network: "some-other-chain" } }), { status: 200 })) as typeof fetch;
  await assert.rejects(preflight(e, { fetch: other }), /expected "qorechain-diana"/);
});

test("allPassed needs every check and the tamper control", () => {
  const c = (status: CheckResult["status"]): CheckResult => ({ id: "x", title: "x", status, detail: [] });
  assert.equal(allPassed({ checks: [c("PASS"), c("RECORDED")], control: c("PASS") }), true);
  assert.equal(allPassed({ checks: [c("PASS"), c("FAIL")], control: c("PASS") }), false);
  assert.equal(allPassed({ checks: [c("PASS")], control: c("FAIL") }), false);
  assert.equal(allPassed({ checks: [c("PASS"), c("UNCHECKED")], control: c("PASS") }), false);
});

test("V2 expected values load from the V2 run record and V2's own Ignition deployment", async () => {
  const { loadExpectedV2 } = await import("../src/evidence/v2.js");
  const e = await loadExpectedV2(root);
  assert.match(e.contract.address, /^0x[0-9a-fA-F]{40}$/);
  assert.match(e.contract.deployTx, /^0x[0-9a-f]{64}$/);
  assert.match(e.contract.deployedBytecode, /^0x[0-9a-f]+$/);
  assert.match(e.run.recordTx, /^0x[0-9a-f]{64}$/);
  assert.match(e.run.hybridTx, /^[0-9A-F]{64}$/);
  assert.ok(e.run.recordBlock > e.contract.deployBlock && e.run.recordBlock > e.run.hybridHeight);
  // V1's record is a separate deployment and stays untouched.
  const v1 = await loadExpected(root);
  assert.notEqual(e.contract.address.toLowerCase(), v1.registry.address.toLowerCase());
});
