import { inspectTransaction } from "@qorechain/qoresign/network";
import { createApp } from "./app.js";
import { createWalletChecker } from "./wallet/check.js";
import { createAct2Service } from "./act2/service.js";
import { notConfiguredRecorder, qoreChainRecorder } from "./act3/recorder.js";
import { createAct3Service } from "./act3/service.js";
import { createV2Service, notConfiguredV2, qoreChainV2Relay } from "./act3/v2.js";
import { memorySessions } from "./act3/sessions.js";
import { survivorStats } from "./act3/stats.js";
import { classicKeyFromPrivate } from "./act2/attacker.js";
import { jsonSurvivorStore } from "./act3/store.js";
import { loadConfig } from "./config.js";
import { dianaClient } from "./diana.js";

const config = loadConfig();
const diana = dianaClient(config.rest);
const act2 = createAct2Service({ config: config.act2, chainId: config.chainId, rest: config.rest, diana });

const { verifierPrivateKey, verifierRecoveryCode, registry } = config.act3;
const recorder =
  verifierPrivateKey && verifierRecoveryCode && registry
    ? qoreChainRecorder({
        verifierPrivateKey,
        verifierRecoveryCode,
        registry,
        chainId: config.chainId,
        evmChainId: config.evmChainId,
        rest: config.rest,
        rpc: config.rpc,
        evmRpc: config.evmRpc,
        windowBlocks: config.act3.windowBlocks,
        windowTxs: config.act3.windowTxs,
      })
    : notConfiguredRecorder;

const sessions = memorySessions();
const survivorStore = jsonSurvivorStore(config.act3.survivorsFile);
const act3 = createAct3Service({
  sessions,
  inspect: (txhash) => inspectTransaction({ rest: config.rest, chainId: config.chainId, txhash }),
  recorder,
  store: survivorStore,
  rest: config.rest,
});

// Our own test account (the Act 2 demo account) is left out of the wallet count.
const ownTestAccounts = config.act2.demoPrivateKey ? [classicKeyFromPrivate(config.act2.demoPrivateKey).address] : [];
const stats = registry
  ? survivorStats({ evmRpc: config.evmRpc, evmChainId: config.evmChainId, registry, fromBlock: config.act3.registryFromBlock, exclude: ownTestAccounts })
  : undefined;

const { registryV2 } = config.act3;
const v2 = createV2Service({
  sessions,
  store: survivorStore,
  chainId: config.chainId,
  relay:
    verifierPrivateKey && verifierRecoveryCode && registryV2
      ? qoreChainV2Relay({
          verifierPrivateKey,
          verifierRecoveryCode,
          registryV2,
          registryV1: registry,
          chainId: config.chainId,
          evmChainId: config.evmChainId,
          rest: config.rest,
          rpc: config.rpc,
          evmRpc: config.evmRpc,
          windowBlocks: config.act3.windowBlocks,
          windowTxs: config.act3.windowTxs,
        })
      : notConfiguredV2,
});

createApp({ corsOrigins: config.corsOrigins, act2, act3, v2, stats, wallet: createWalletChecker({ rest: config.rest, chainId: config.chainId }) }).listen(config.port, () => {
  console.log(`qday-live server listening on http://localhost:${config.port}`);
  console.log(`act 2: ${config.act2.demoPrivateKey && config.act2.attackerAddress ? "configured" : "NOT configured (set ACT2_* in .env)"}`);
  console.log(`act 3 recording: ${recorder.configured ? `on (registry ${registry})` : "off (set VERIFIER_* and SURVIVOR_REGISTRY_ADDRESS)"}`);
});
