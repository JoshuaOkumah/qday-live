import { inspectTransaction } from "@qorechain/qoresign/network";
import { createApp } from "./app.js";
import { createWalletChecker } from "./wallet/check.js";
import { createAct2Service } from "./act2/service.js";
import { notConfiguredRecorder, qoreChainRecorder } from "./act3/recorder.js";
import { createAct3Service } from "./act3/service.js";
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

const act3 = createAct3Service({
  sessions: memorySessions(),
  inspect: (txhash) => inspectTransaction({ rest: config.rest, chainId: config.chainId, txhash }),
  recorder,
  store: jsonSurvivorStore(config.act3.survivorsFile),
  rest: config.rest,
});

// Our own test account (the Act 2 demo account) is left out of the wallet count.
const ownTestAccounts = config.act2.demoPrivateKey ? [classicKeyFromPrivate(config.act2.demoPrivateKey).address] : [];
const stats = registry
  ? survivorStats({ evmRpc: config.evmRpc, evmChainId: config.evmChainId, registry, fromBlock: config.act3.registryFromBlock, exclude: ownTestAccounts })
  : undefined;

createApp({ corsOrigins: config.corsOrigins, act2, act3, stats, wallet: createWalletChecker({ rest: config.rest, chainId: config.chainId }) }).listen(config.port, () => {
  console.log(`qday-live server listening on http://localhost:${config.port}`);
  console.log(`act 2: ${config.act2.demoPrivateKey && config.act2.attackerAddress ? "configured" : "NOT configured (set ACT2_* in .env)"}`);
  console.log(`act 3 recording: ${recorder.configured ? `on (registry ${registry})` : "off (set VERIFIER_* and SURVIVOR_REGISTRY_ADDRESS)"}`);
});
