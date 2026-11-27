import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";

const txHash = ("0x" + "ab".repeat(32)) as `0x${string}`;
const otherTx = ("0x" + "cd".repeat(32)) as `0x${string}`;
const zeroHash = ("0x" + "00".repeat(32)) as `0x${string}`;
const qor = "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s";
const survivorEvm = "0x135e5891e4d7d1fc31F40B069361920F858a1cc2";

interface SurvivorRecord {
  survivorEvm: string;
  qorAddress: string;
  recordedAt: bigint;
}

const addr = (v: unknown) => String(v).toLowerCase();

describe("SurvivorRegistry", async () => {
  // Hardhat's simulated network; no QoreChain endpoint needed.
  const { viem } = await network.create();
  const [deployer, verifier, stranger] = await viem.getWalletClients();

  const deploy = () => viem.deployContract("SurvivorRegistry", [verifier.account.address]);

  it("sets owner and verifier, starts empty", async () => {
    const reg = await deploy();
    assert.equal(addr(await reg.read.owner()), addr(deployer.account.address));
    assert.equal(addr(await reg.read.verifier()), addr(verifier.account.address));
    assert.equal(await reg.read.count(), 0n);
    assert.equal(await reg.read.isRecorded([txHash]), false);
  });

  it("lets the verifier record a survivor and anyone read it back", async () => {
    const reg = await deploy();
    await viem.assertions.emitWithArgs(
      reg.write.record([survivorEvm, qor, txHash], { account: verifier.account }),
      reg,
      "SurvivorRecorded",
      [txHash, survivorEvm, qor, 1n],
    );
    const s = (await reg.read.getSurvivor([txHash], { account: stranger.account })) as SurvivorRecord;
    assert.equal(addr(s.survivorEvm), addr(survivorEvm));
    assert.equal(s.qorAddress, qor);
    assert.ok(s.recordedAt > 0n);
    assert.equal(await reg.read.isRecorded([txHash]), true);
    assert.equal(await reg.read.count(), 1n);

    await reg.write.record([survivorEvm, qor, otherTx], { account: verifier.account });
    assert.equal(await reg.read.count(), 2n);
  });

  it("rejects writes from anyone but the verifier, including the owner", async () => {
    const reg = await deploy();
    for (const who of [stranger, deployer]) {
      await viem.assertions.revertWithCustomError(
        reg.write.record([survivorEvm, qor, txHash], { account: who.account }),
        reg,
        "NotVerifier",
      );
    }
  });

  it("records each tx hash only once", async () => {
    const reg = await deploy();
    await reg.write.record([survivorEvm, qor, txHash], { account: verifier.account });
    await viem.assertions.revertWithCustomError(
      reg.write.record([survivorEvm, qor, txHash], { account: verifier.account }),
      reg,
      "AlreadyRecorded",
    );
  });

  it("rejects empty fields and unknown lookups", async () => {
    const reg = await deploy();
    await viem.assertions.revertWithCustomError(
      reg.write.record([survivorEvm, qor, zeroHash], { account: verifier.account }),
      reg,
      "EmptyField",
    );
    await viem.assertions.revertWithCustomError(
      reg.write.record([survivorEvm, "", txHash], { account: verifier.account }),
      reg,
      "EmptyField",
    );
    await viem.assertions.revertWithCustomError(
      reg.write.record(["0x0000000000000000000000000000000000000000", qor, txHash], { account: verifier.account }),
      reg,
      "ZeroAddress",
    );
    await viem.assertions.revertWithCustomError(reg.read.getSurvivor([txHash]), reg, "UnknownSurvivor");
  });

  it("only the owner can rotate the verifier or hand over ownership", async () => {
    const reg = await deploy();
    await viem.assertions.revertWithCustomError(
      reg.write.setVerifier([stranger.account.address], { account: stranger.account }),
      reg,
      "NotOwner",
    );
    await reg.write.setVerifier([stranger.account.address], { account: deployer.account });
    assert.equal(addr(await reg.read.verifier()), addr(stranger.account.address));
    await viem.assertions.revertWithCustomError(
      reg.write.record([survivorEvm, qor, txHash], { account: verifier.account }),
      reg,
      "NotVerifier",
    );

    await viem.assertions.revertWithCustomError(
      reg.write.transferOwnership([stranger.account.address], { account: stranger.account }),
      reg,
      "NotOwner",
    );
    await reg.write.transferOwnership([stranger.account.address], { account: deployer.account });
    assert.equal(addr(await reg.read.owner()), addr(stranger.account.address));
  });
});
