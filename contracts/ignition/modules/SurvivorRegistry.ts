import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

/**
 * Deploys SurvivorRegistry. Pass the server's verifier address as the
 * `verifier` parameter; it defaults to the deployer.
 *
 * On QoreChain the deployer needs a registered ML-DSA-87 key and a live EVM
 * authorisation window first (`npm run window -- open`), which is a
 * hybrid-signed native transaction.
 */
export default buildModule("SurvivorRegistryModule", (m) => {
  const verifier = m.getParameter("verifier", m.getAccount(0));
  const registry = m.contract("SurvivorRegistry", [verifier]);
  return { registry };
});
