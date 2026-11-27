/** Server configuration, read once from the environment. Secrets never leave this object. */
export interface Config {
  port: number;
  corsOrigins: string[];
  chainId: string;
  rest: string;
  act2: Act2Config;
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
  return {
    port: Number(env("PORT", source) ?? 8787),
    corsOrigins: (env("CORS_ORIGINS", source) ?? "http://localhost:5173")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    chainId: env("QORE_CHAIN_ID", source) ?? "qorechain-diana",
    rest: (env("QORE_REST_URL", source) ?? "https://api-testnet.qore.host").replace(/\/+$/, ""),
    act2: {
      demoPrivateKey,
      attackerAddress: env("ACT2_ATTACKER_ADDRESS", source),
      gasLimit,
      // Diana's minimum gas price is 0.1 uqor/gas (checked via /cosmos/base/node/v1beta1/config).
      feeUqor: env("ACT2_FEE_UQOR", source) ?? String(Math.ceil(gasLimit * 0.1)),
      reuseMs: Number(env("ACT2_REUSE_MS", source) ?? 60_000),
      cacheFile: env("ACT2_CACHE_FILE", source),
    },
  };
}
