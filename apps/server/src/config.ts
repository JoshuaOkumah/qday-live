import { isValidRecoveryCode } from "@qorechain/sdk";
/** Server configuration, read once from the environment. Secrets never leave this object. */
export interface Config {
  port: number;
  corsOrigins: string[];
  chainId: string;
  rest: string;
  rpc: string;
  evmRpc: string;
  evmChainId: number;
  act2: Act2Config;
  act3: Act3Config;
}

export interface Act3Config {
  /** Verifier account (classic key + PQC recovery code); records survivors. All three set = recording on. */
  verifierPrivateKey?: string;
  verifierRecoveryCode?: string;
  registry?: string;
  windowBlocks: number;
  windowTxs: number;
  /** First EVM block to scan for SurvivorRegistry events (the deploy block). */
  registryFromBlock: bigint;
  /** Optional JSON file of verified survivors. */
  survivorsFile?: string;
  /** SurvivorRegistryV2 address. Feature flag: unset = V2 off (V1 stays the live path). */
  registryV2?: string;
}

export interface Act2Config {
  /** 0x + 64 hex classic secp256k1 key of the throwaway demo account. Undefined = Act 2 not configured. */
  demoPrivateKey?: string;
  /** qor1… address that receives the forged 1 uqor. */
  attackerAddress?: string;
  /** Gas limit for the forged MsgSend. */
  gasLimit: number;
  /** Fee in uqor (must cover gasLimit × min gas price, 0.1 uqor on Diana). */
  feeUqor: string;
  /** A live result younger than this is reused instead of broadcasting again. */
  reuseMs: number;
  /** Optional JSON file to keep the latest real result across restarts. */
  cacheFile?: string;
  /**
   * QRC1 recovery code for the THIEF's own ML-DSA-87 key, used in the takeover
   * attempt (register/replace the demo account's key with the classic key only).
   * Kept so the account stays recoverable if Diana ever accepted it.
   */
  thiefRecoveryCode?: string;
  /** Fee and gas for the takeover attempt (it carries a 2.6 KB key and a proof of possession). */
  takeoverFeeUqor: string;
  takeoverGasLimit: number;
}

const PRIVATE_KEY_RE = /^0x[0-9a-fA-F]{64}$/;

function env(name: string, source: NodeJS.ProcessEnv): string | undefined {
  const v = source[name]?.trim();
  return v ? v : undefined;
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  const demoPrivateKey = env("ACT2_DEMO_PRIVATE_KEY", source);
  if (demoPrivateKey && !PRIVATE_KEY_RE.test(demoPrivateKey)) {
    // Never echo the value.
    throw new Error("ACT2_DEMO_PRIVATE_KEY must be 0x followed by 64 hex characters");
  }
  const gasLimit = Number(env("ACT2_GAS_LIMIT", source) ?? 200_000);
  const thiefCode = env("ACT2_THIEF_RECOVERY_CODE", source);
  if (thiefCode && !isValidRecoveryCode(thiefCode)) throw new Error("ACT2_THIEF_RECOVERY_CODE is not a valid QRC1 recovery code");
  const verifierPrivateKey = env("VERIFIER_PRIVATE_KEY", source);
  if (verifierPrivateKey && !PRIVATE_KEY_RE.test(verifierPrivateKey)) {
    throw new Error("VERIFIER_PRIVATE_KEY must be 0x followed by 64 hex characters");
  }
  const registry = env("SURVIVOR_REGISTRY_ADDRESS", source);
  if (registry && !/^0x[0-9a-fA-F]{40}$/.test(registry)) throw new Error("SURVIVOR_REGISTRY_ADDRESS must be a 0x address");
  return {
    port: Number(env("PORT", source) ?? 8787),
    corsOrigins: (env("CORS_ORIGINS", source) ?? "http://localhost:5173")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    chainId: env("QORE_CHAIN_ID", source) ?? "qorechain-diana",
    rest: (env("QORE_REST_URL", source) ?? "https://api-testnet.qore.host").replace(/\/+$/, ""),
    rpc: env("QORE_RPC_URL", source) ?? "https://rpc-testnet.qore.host",
    evmRpc: env("QORE_EVM_RPC_URL", source) ?? "https://evm-testnet.qore.host",
    evmChainId: Number(env("QORE_EVM_CHAIN_ID", source) ?? 9800),
    act3: {
      verifierPrivateKey,
      verifierRecoveryCode: env("VERIFIER_PQC_RECOVERY_CODE", source),
      registry,
      windowBlocks: Number(env("VERIFIER_WINDOW_BLOCKS", source) ?? 600),
      windowTxs: Number(env("VERIFIER_WINDOW_TXS", source) ?? 5),
      survivorsFile: env("SURVIVORS_FILE", source),
      registryFromBlock: BigInt(env("SURVIVOR_REGISTRY_FROM_BLOCK", source) ?? 0),
      /** Feature flag: set to turn on V2 (the contract checks the survivor's own ML-DSA-87 signature). Unset = off. */
      registryV2: env("SURVIVOR_REGISTRY_V2_ADDRESS", source),
    },
    act2: {
      demoPrivateKey,
      attackerAddress: env("ACT2_ATTACKER_ADDRESS", source),
      gasLimit,
      // Diana's minimum gas price is 0.1 uqor/gas (checked via /cosmos/base/node/v1beta1/config).
      feeUqor: env("ACT2_FEE_UQOR", source) ?? String(Math.ceil(gasLimit * 0.1)),
      reuseMs: Number(env("ACT2_REUSE_MS", source) ?? 60_000),
      cacheFile: env("ACT2_CACHE_FILE", source),
      thiefRecoveryCode: env("ACT2_THIEF_RECOVERY_CODE", source),
      takeoverGasLimit: Number(env("ACT2_TAKEOVER_GAS_LIMIT", source) ?? 800_000),
      takeoverFeeUqor: env("ACT2_TAKEOVER_FEE_UQOR", source) ?? "100000",
    },
  };
}
