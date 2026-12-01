import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";
import { concat, encodePacked, keccak256, stringToBytes, toHex, type Hex } from "viem";

// Hardhat's simulated network, with a mock of QoreChain's PQC precompiles placed at their real
// addresses (0x0A01 pqcVerify, 0x0A02 pqcKeyStatus). The live check against Diana's real
// precompiles is in SurvivorRegistryV2.live.ts.

const PQC_VERIFY = "0x0000000000000000000000000000000000000a01";
const PQC_KEY_STATUS = "0x0000000000000000000000000000000000000a02";
const CHAIN = "qorechain-diana";
const TX = ("0x" + "ab".repeat(32)) as Hex;
const TX2 = ("0x" + "cd".repeat(32)) as Hex;
const ML_DSA_87 = 1;

// Mock signature: keccak256(pubkey ++ message), as MockQorePQC expects.
const mockSign = (pubkey: Hex, message: Hex) => keccak256(encodePacked(["bytes", "bytes"], [pubkey, message]));
const lower = (v: unknown) => String(v).toLowerCase();

describe("SurvivorRegistryV2", async () => {
  const { viem, networkHelpers } = await network.create();
  const [relayer, alice, bob] = await viem.getWalletClients();
  const pub = await viem.getPublicClient();

  // Put the mock's runtime code at both precompile addresses.
  const template = await viem.deployContract("MockQorePQC");
  const mockCode = (await pub.getCode({ address: template.address }))!;
  await networkHelpers.setCode(PQC_VERIFY, mockCode);
  await networkHelpers.setCode(PQC_KEY_STATUS, mockCode);
  const keyStatus = await viem.getContractAt("MockQorePQC", PQC_KEY_STATUS);

  const aliceKey = toHex(stringToBytes("alice's ML-DSA-87 public key (mock)"));
  const bobKey = toHex(stringToBytes("bob's ML-DSA-87 public key (mock)"));
  await keyStatus.write.setKey([alice.account.address, true, ML_DSA_87, aliceKey]);
  await keyStatus.write.setKey([bob.account.address, true, ML_DSA_87, bobKey]);

  const deploy = () => viem.deployContract("SurvivorRegistryV2", [CHAIN]);
  const signFor = async (reg: Awaited<ReturnType<typeof deploy>>, account: Hex, tx: Hex, key = aliceKey) =>
    mockSign(key, (await reg.read.signBytes([account, tx])) as Hex);

  it("builds the signed bytes itself: message-signing-v1 domain, tag, chain id, contract, account, nonce, tx", async () => {
    const reg = await deploy();
    const msg = await reg.read.message([alice.account.address, TX]);
    const chainId = await pub.getChainId();
    assert.equal(
      msg,
      `QDAYLIVE-SURVIVOR-V2|evm-chain:${chainId}|contract:${lower(reg.address)}|account:${lower(alice.account.address)}|nonce:0|native-tx:${"AB".repeat(32)}`,
    );
    assert.equal((await reg.read.signBytes([alice.account.address, TX])) as Hex, toHex(concat([stringToBytes(`qorechain-msg-v1|${CHAIN}|`), stringToBytes(msg)])));
    assert.equal(lower(await reg.read.PQC_VERIFY()), PQC_VERIFY);
    assert.equal(lower(await reg.read.PQC_KEY_STATUS()), PQC_KEY_STATUS);
  });

  it("records with the account's own valid signature; anyone may relay; nonce bumps; event matches", async () => {
    const reg = await deploy();
    const sig = await signFor(reg, alice.account.address, TX);
    await viem.assertions.emitWithArgs(
      reg.write.recordSurvivor([alice.account.address, TX, sig], { account: relayer.account }),
      reg,
      "SurvivorVerified",
      [alice.account.address, TX, 0n, 1n, keccak256(aliceKey)],
    );
    assert.equal(await reg.read.isRecorded([TX]), true);
    assert.equal(await reg.read.count(), 1n);
    assert.equal(await reg.read.nonces([alice.account.address]), 1n);
    const s = (await reg.read.getSurvivor([TX])) as { account: string; nonce: bigint; pqPubkeyHash: Hex };
    assert.equal(lower(s.account), lower(alice.account.address));
    assert.equal(s.nonce, 0n);
    assert.equal(s.pqPubkeyHash, keccak256(aliceKey));
  });

  it("rejects a tampered signature", async () => {
    const reg = await deploy();
    const sig = await signFor(reg, alice.account.address, TX);
    const bad = (sig.slice(0, -2) + (sig.endsWith("00") ? "01" : "00")) as Hex;
    await viem.assertions.revertWithCustomError(reg.write.recordSurvivor([alice.account.address, TX, bad]), reg, "InvalidSignature");
    assert.equal(await reg.read.count(), 0n);
  });

  it("rejects a signature for the wrong account (bob's record signed with alice's key)", async () => {
    const reg = await deploy();
    const sigOverBob = mockSign(aliceKey, (await reg.read.signBytes([bob.account.address, TX])) as Hex);
    await viem.assertions.revertWithCustomError(reg.write.recordSurvivor([bob.account.address, TX, sigOverBob]), reg, "InvalidSignature");
    // and alice's signature can't be moved to another tx hash
    const sig = await signFor(reg, alice.account.address, TX);
    await viem.assertions.revertWithCustomError(reg.write.recordSurvivor([alice.account.address, TX2, sig]), reg, "InvalidSignature");
  });

  it("rejects replay: the same tx again, and an old-nonce signature for a new tx", async () => {
    const reg = await deploy();
    const sig0tx2 = await signFor(reg, alice.account.address, TX2); // signed at nonce 0, for TX2
    const sig0 = await signFor(reg, alice.account.address, TX);
    await reg.write.recordSurvivor([alice.account.address, TX, sig0]);
    await viem.assertions.revertWithCustomErrorWithArgs(reg.write.recordSurvivor([alice.account.address, TX, sig0]), reg, "AlreadyRecorded", [TX]);
    // nonce is now 1, so the nonce-0 signature for TX2 no longer verifies
    await viem.assertions.revertWithCustomError(reg.write.recordSurvivor([alice.account.address, TX2, sig0tx2]), reg, "InvalidSignature");
    const sig1tx2 = await signFor(reg, alice.account.address, TX2);
    await reg.write.recordSurvivor([alice.account.address, TX2, sig1tx2]);
    assert.equal(await reg.read.nonces([alice.account.address]), 2n);
  });

  it("rejects an account with no registered key", async () => {
    const reg = await deploy();
    const [, , , carol] = await viem.getWalletClients();
    const sig = mockSign(aliceKey, (await reg.read.signBytes([carol.account.address, TX])) as Hex);
    await viem.assertions.revertWithCustomErrorWithArgs(
      reg.write.recordSurvivor([carol.account.address, TX, sig]),
      reg,
      "KeyNotRegistered",
      [carol.account.address],
    );
  });

  it("rejects a key that isn't ML-DSA-87", async () => {
    const reg = await deploy();
    const [, , , , dave] = await viem.getWalletClients();
    const daveKey = toHex(stringToBytes("dave's other-algorithm key"));
    await keyStatus.write.setKey([dave.account.address, true, 2, daveKey]);
    const sig = mockSign(daveKey, (await reg.read.signBytes([dave.account.address, TX])) as Hex);
    await viem.assertions.revertWithCustomErrorWithArgs(reg.write.recordSurvivor([dave.account.address, TX, sig]), reg, "NotMlDsa87", [2]);
  });

  it("rejects empty fields and unknown lookups; has no owner or verifier role", async () => {
    const reg = await deploy();
    const zero = ("0x" + "00".repeat(32)) as Hex;
    await viem.assertions.revertWithCustomError(reg.write.recordSurvivor([alice.account.address, zero, "0x01"]), reg, "EmptyField");
    await viem.assertions.revertWithCustomError(reg.write.recordSurvivor([alice.account.address, TX, "0x"]), reg, "EmptyField");
    await viem.assertions.revertWithCustomErrorWithArgs(reg.read.getSurvivor([TX]), reg, "UnknownSurvivor", [TX]);
    const names = (reg.abi as readonly { type: string; name?: string }[]).filter((x) => x.type === "function").map((x) => x.name);
    for (const role of ["owner", "verifier", "setVerifier", "transferOwnership", "record"]) assert.ok(!names.includes(role), `unexpected ${role}`);
  });
});
