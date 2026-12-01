/**
 * Read-only check of the DEPLOYED SurvivorRegistryV2 on Diana (plain eth_call, nothing sent).
 *
 *   npx tsx scripts/v2-deployed-check.ts
 *
 * Confirms the constants, that the on-chain code matches this repo's compiled artifact, and
 * simulates recordSurvivor with a real ML-DSA-87 signature (the server's verifier account,
 * keys in memory from apps/server/.env, never printed): valid must pass, tampered must revert.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BaseError, ContractFunctionRevertedError, createPublicClient, http, toHex, type Hex } from "viem";
import { unifiedAccountFromSeed } from "@qorechain/sdk";
import { pqSign } from "@qorechain/qoresign";

const here = dirname(fileURLToPath(import.meta.url));
const dep = JSON.parse(readFileSync(resolve(here, "../ignition/deployments/survivor-registry-v2-diana/deployed_addresses.json"), "utf8"));
const address = dep["SurvivorRegistryV2Module#SurvivorRegistryV2"] as Hex;
const art = JSON.parse(readFileSync(resolve(here, "../artifacts/contracts/SurvivorRegistryV2.sol/SurvivorRegistryV2.json"), "utf8")) as { abi: any[]; deployedBytecode: Hex };
const client = createPublicClient({ transport: http("https://evm-testnet.qore.host") });
const read = (functionName: string, args: unknown[] = []) => client.readContract({ address, abi: art.abi, functionName, args }) as Promise<any>;

process.loadEnvFile(resolve(here, "../../apps/server/.env"));
const acc = unifiedAccountFromSeed(Uint8Array.from(Buffer.from(process.env.VERIFIER_PRIVATE_KEY!.replace(/^0x/, ""), "hex")), {
  recoveryCode: process.env.VERIFIER_PQC_RECOVERY_CODE!,
});
const account = acc.evm as Hex;
const TX = ("0x" + "F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD".toLowerCase()) as Hex;

const code = await client.getCode({ address });
console.log(`contract ${address}: ${(code!.length - 2) / 2} bytes of code; matches the compiled artifact: ${code!.toLowerCase() === art.deployedBytecode.toLowerCase()}`);
console.log(`PQC_VERIFY ${await read("PQC_VERIFY")} · PQC_KEY_STATUS ${await read("PQC_KEY_STATUS")} · cosmosChainId ${await read("cosmosChainId")} · count ${await read("count")}`);

const sb = (await read("signBytes", [account, TX])) as Hex;
console.log(`signBytes: ${Buffer.from(sb.slice(2), "hex").toString("utf8")}`);
const sig = pqSign(acc.pqc.secretKey, Uint8Array.from(Buffer.from(sb.slice(2), "hex")));

async function simulate(s: Uint8Array) {
  try {
    await client.simulateContract({ address, abi: art.abi, functionName: "recordSurvivor", args: [account, TX, toHex(s)], account });
    return "would record (simulation passed; nothing sent)";
  } catch (e) {
    const r = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : null;
    return r instanceof ContractFunctionRevertedError ? `reverts ${r.data?.errorName}` : `error ${(e as Error).message.slice(0, 120)}`;
  }
}
console.log(`valid signature: ${await simulate(sig)}`);
const bad = new Uint8Array(sig);
bad[bad.length >> 1] ^= 1;
console.log(`1 byte flipped:  ${await simulate(bad)}`);
