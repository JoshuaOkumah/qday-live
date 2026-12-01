/**
 * npm run verify:evidence
 *
 * Re-checks Q-Day Live's on-chain evidence against Diana testnet's public REST
 * API and EVM RPC. Read-only: no keys, no wallet, no .env, nothing written.
 * Exit 0 only when every check passes; 2 when Diana can't be reached.
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { allPassed, loadExpected, preflight, runChecks, UnreachableError, type CheckResult } from "../src/evidence/verify.js";
import { loadExpectedV2, runV2Checks } from "../src/evidence/v2.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

function print(c: CheckResult) {
  console.log(`${c.status.padEnd(8)} ${c.id.padEnd(3)} ${c.title}`);
  for (const line of c.detail) console.log(`             ${line}`);
}

async function main() {
  const expected = await loadExpected(root);
  console.log("Q-Day Live · evidence check (read-only)");
  console.log(`network: ${expected.chainId} · REST ${expected.rest} · EVM ${expected.evmRpc} (chain id ${expected.evmChainId})`);
  console.log("expected values: docs/evidence/*.json and contracts/ignition/deployments/{chain-9800,survivor-registry-v2-diana}\n");

  try {
    await preflight(expected, { fetch });
    const r = await runChecks(expected, { fetch });
    r.checks.forEach(print);
    console.log("");
    print(r.control);
    console.log("\nSurvivorRegistryV2 (the contract verifies the survivor's own ML-DSA-87 signature)\n");
    const v2 = await runV2Checks(await loadExpectedV2(root), { fetch });
    v2.checks.forEach(print);
    console.log("");
    print(v2.control);
    const passed = allPassed(r) && allPassed(v2);
    const all = [...r.checks, ...v2.checks];
    const n = all.length + 2;
    const good = all.filter((c) => c.status === "PASS" || c.status === "RECORDED").length + [r.control, v2.control].filter((c) => c.status === "PASS").length;
    console.log(`\n${passed ? "ALL CHECKS PASSED" : "SOME CHECKS FAILED"} · ${good}/${n} · checked ${new Date().toISOString()}`);
    process.exitCode = passed ? 0 : 1;
  } catch (e) {
    if (e instanceof UnreachableError) {
      console.error(`\nNETWORK UNAVAILABLE: ${e.message}`);
      console.error("Nothing was reported as passed. Try again in a minute.");
      process.exitCode = 2;
      return;
    }
    throw e;
  }
}

main().catch((e) => {
  console.error(`\nERROR: ${(e as Error).message}`);
  process.exitCode = 1;
});
