import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

/**
 * Deploys SurvivorRegistryV2 (no constructor roles: nobody can write a record without the
 * account's own ML-DSA-87 signature). `cosmosChainId` is the native chain id the wallet signs
 * under; it defaults to Diana's.
 *
 * Deploy into its own deployment id so V1's record (ignition/deployments/chain-9800) is untouched:
 *   npx hardhat ignition deploy ignition/modules/SurvivorRegistryV2.ts \
 *     --network qorechainTestnet --deployment-id survivor-registry-v2-diana
 *
 * Like any EVM transaction on QoreChain, the deployer needs a registered ML-DSA-87 key and an
 * open EVM window without allowed_targets first (`npm run window -- open`).
 */
export default buildModule("SurvivorRegistryV2Module", (m) => {
  const cosmosChainId = m.getParameter("cosmosChainId", "qorechain-diana");
  const registry = m.contract("SurvivorRegistryV2", [cosmosChainId]);
  return { registry };
});
