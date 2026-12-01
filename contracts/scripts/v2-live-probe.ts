/**
 * Pre-deploy proof for SurvivorRegistryV2 against Diana's REAL PQC precompiles, at zero cost.
 *
 *   npx tsx scripts/v2-live-probe.ts
 *
 * Runs SurvivorRegistryV2Probe's creation code with plain eth_call (no state overrides,
 * which would hide the precompiles). Nothing is deployed, signed on chain or spent.
 * It signs a V2 record with the server's verifier account (its ML-DSA-87 key is registered
 * on Diana), in memory only: keys come from apps/server/.env and are never printed.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { createPublicClient, decodeAbiParameters, decodeErrorResult, encodeDeployData, http, toHex, type Hex } from "viem";
import { unifiedAccountFromSeed } from "@qorechain/sdk";
import { messagePqSignBytes, pqSign } from "@qorechain/qoresign";

const here = dirname(fileURLToPath(import.meta.url));
const CHAIN = "qorechain-diana";
const RPC = "https://evm-testnet.qore.host";
const TX = "0xF699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD" as Hex; // any 32 bytes work for the probe

const art = (name: string, file: string) =>
  JSON.parse(readFileSync(resolve(here, `../artifacts/contracts/${file}/${name}.json`), "utf8")) as { abi: any[]; bytecode: Hex };
const probe = art("SurvivorRegistryV2Probe", "probes/SurvivorRegistryV2Probe.sol");
const v2 = art("SurvivorRegistryV2", "SurvivorRegistryV2.sol");

process.loadEnvFile(resolve(here, "../../apps/server/.env"));
const seed = process.env.VERIFIER_PRIVATE_KEY, code = process.env.VERIFIER_PQC_RECOVERY_CODE;
if (!seed || !code) throw new Error("VERIFIER_PRIVATE_KEY / VERIFIER_PQC_RECOVERY_CODE missing in apps/server/.env");
const acc = unifiedAccountFromSeed(Uint8Array.from(Buffer.from(seed.replace(/^0x/, ""), "hex")), { recoveryCode: code });

const client = createPublicClient({ transport: http(RPC) });
const from = toHex(randomBytes(20)) as Hex; // fresh caller, nonce 0, so the probe's V2 address is the same in every call

async function run(mode: 0 | 1, account: Hex, sig: Hex) {
  const data = encodeDeployData({ abi: probe.abi, bytecode: probe.bytecode, args: [CHAIN, mode, account, TX, sig] });
  const r = await client.call({ account: from, data });
  return { data, out: r.data! };
}
function outcome(out: Hex) {
  const [recorded, err, count, nonce] = decodeAbiParameters(
    [{ type: "bool" }, { type: "bytes" }, { type: "uint256" }, { type: "uint64" }],
    out,
  ) as [boolean, Hex, bigint, bigint];
  let reason = "";
  if (!recorded) {
    try {
      const e = decodeErrorResult({ abi: v2.abi, data: err });
      reason = `${e.errorName}(${(e.args ?? []).join(",")})`;
    } catch {
      reason = `raw ${err}`;
    }
  }
  return { recorded, reason, count, nonce };
}

const account = acc.evm.toLowerCase() as Hex;
console.log(`account: ${acc.cosmos} = ${acc.evm} (verifier; ML-DSA-87 key registered on Diana)`);

// 1 · the contract builds the bytes; check they are exactly QoreSign's message-signing-v1 bytes
const { out: signBytes } = await run(0, account, "0x");
const text = Buffer.from(signBytes.slice(2), "hex").toString("utf8");
const message = text.slice(`qorechain-msg-v1|${CHAIN}|`.length);
const same = toHex(messagePqSignBytes(CHAIN, message)) === signBytes;
console.log(`signBytes from the contract (${(signBytes.length - 2) / 2} B):\n  ${text}\n  equals QoreSign messagePqSignBytes(chainId, message): ${same}`);

// 2 · the account's own ML-DSA-87 signature over those bytes (what QoreX signArbitrary returns)
const sig = toHex(pqSign(acc.pqc.secretKey, Uint8Array.from(Buffer.from(signBytes.slice(2), "hex"))));
const good = outcome((await run(1, account, sig)).out);
console.log(`valid signature        -> recorded=${good.recorded} count=${good.count} nextNonce=${good.nonce} ${good.reason}`);

const bad = Buffer.from(sig.slice(2), "hex");
bad[bad.length >> 1] ^= 1;
const t = outcome((await run(1, account, toHex(bad))).out);
console.log(`1 byte flipped         -> recorded=${t.recorded} ${t.reason}`);

const demo = "0x135e5891e4d7d1fc31f40b069361920f858a1cc2" as Hex; // Act 2 demo account: registered, but a different key
const w = outcome((await run(1, demo, sig)).out);
console.log(`someone else's account -> recorded=${w.recorded} ${w.reason}`);

const nobody = toHex(randomBytes(20)) as Hex;
const u = outcome((await run(1, nobody, sig)).out);
console.log(`unregistered account   -> recorded=${u.recorded} ${u.reason}`);

// gas, for the cost estimate (estimates only; nothing is sent)
const gasDeploy = await client.estimateGas({ account: from, data: encodeDeployData({ abi: v2.abi, bytecode: v2.bytecode, args: [CHAIN] }) });
const g0 = await client.estimateGas({ account: from, data: (await run(0, account, "0x")).data });
const g1 = await client.estimateGas({ account: from, data: (await run(1, account, sig)).data });
const price = await client.getGasPrice();
const q = (g: bigint) => (Number(g * price) / 1e18).toFixed(4);
console.log(`gas: deploy V2 ~${gasDeploy} (${q(gasDeploy)} QOR) · recordSurvivor ~${g1 - g0} (+ calldata, ~${q(g1 - g0)} QOR) at ${Number(price) / 1e9} gwei`);
