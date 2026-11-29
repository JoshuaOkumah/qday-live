/**
 * Act 2 control group: the same classic-only attack on an account with NO
 * registered ML-DSA-87 key, then a takeover: the attacker, holding only the
 * classic key, registers ITS OWN ML-DSA-87 key on the account. Then the owner
 * (who also only has the classic key) tries to move funds and to register a key.
 *
 * Every step records Diana's exact reply (code, codespace, raw_log, txhash,
 * height). Nothing here decides an outcome; the chain does.
 *
 *   npx tsx scripts/act2-control.ts keygen         create a fresh throwaway account (key → .env.act2-control, never printed)
 *   npx tsx scripts/act2-control.ts fund <uqor>    send it test QOR from the Act 2 demo account (hybrid-signed)
 *   npx tsx scripts/act2-control.ts run            the experiment; writes docs/evidence/act2-control-run.json
 *
 * Keys: the control account's classic key lives only in apps/server/.env.act2-control
 * (git-ignored). The attacker's and the owner's ML-DSA-87 keys are generated in
 * memory and discarded. Only addresses and chain replies are printed.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { secp256k1 } from "@noble/curves/secp256k1";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";
import {
  EthNativeSigner,
  buildRegisterPqcKeyMsg,
  generatePqcRecoveryCode,
  signProofOfPossession,
  unifiedAccountFromSeed,
} from "@qorechain/sdk";
import { classicKeyFromPrivate, forgeClassicOnlySend, MSG_SEND_TYPE_URL } from "../src/act2/attacker.js";
import { dianaClient, type TxResponse } from "../src/diana.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SERVER = join(HERE, "..");
const REPO = join(SERVER, "..", "..");
const CONTROL_ENV = join(SERVER, ".env.act2-control");
const OUT = join(REPO, "docs", "evidence", "act2-control-run.json");

const CHAIN_ID = "qorechain-diana";
const REST = "https://api-testnet.qore.host";
const diana = dianaClient(REST);

/** Native-lane fee for the larger messages (hybrid or carrying a 2.6 KB ML-DSA key), as in contracts/scripts/window.ts. */
const BIG_FEE = { amount: [{ denom: "uqor", amount: "100000" }], gas: "800000" };
/** Same fee as the live Act 2 attack (200,000 gas at Diana's 0.1 uqor minimum). */
const SEND_GAS = 200_000;
const SEND_FEE = "20000";

function readEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) out[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
  }
  return out;
}

function need(env: Record<string, string>, key: string, file: string): string {
  const v = env[key];
  if (!v) throw new Error(`${key} missing in ${file}`);
  return v;
}

const seedOf = (hex: string) => hexToBytes(hex.replace(/^0x/, ""));

async function waitForTx(hash: string, timeoutMs = 60_000): Promise<TxResponse | undefined> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const tx = await diana.getTx(hash).catch(() => undefined);
    if (tx) return tx;
    await new Promise((r) => setTimeout(r, 2_000));
  }
  return undefined;
}

/** Broadcast and, if CheckTx passed, wait for the block result. Returns both replies verbatim. */
async function submit(label: string, txBytes: Uint8Array) {
  const checkTx = await diana.broadcastSync(txBytes);
  console.log(`\n[${label}] broadcast (CheckTx): ${JSON.stringify(checkTx)}`);
  let block: TxResponse | undefined;
  if (checkTx.code === 0 && checkTx.txhash) {
    block = await waitForTx(checkTx.txhash);
    console.log(`[${label}] in block:          ${block ? JSON.stringify(block) : "not found within 60 s"}`);
  }
  return { checkTx, block: block ?? null };
}

async function accountState(address: string) {
  const [acc, balance, pqc] = await Promise.all([diana.getAccount(address), diana.getBalanceUqor(address), diana.getPqcAccount(address)]);
  return {
    exists: !!acc,
    accountNumber: acc?.accountNumber.toString() ?? null,
    sequence: acc?.sequence.toString() ?? null,
    balanceUqor: balance.toString(),
    pqcKey: pqc,
  };
}

async function keygen(): Promise<void> {
  if (existsSync(CONTROL_ENV)) throw new Error(`${CONTROL_ENV} already exists; refusing to overwrite a key`);
  const priv = secp256k1.utils.randomPrivateKey();
  const key = classicKeyFromPrivate(`0x${bytesToHex(priv)}`);
  writeFileSync(
    CONTROL_ENV,
    `# Act 2 control-group THROWAWAY account (no PQC key at creation). Never commit.\nACT2_CONTROL_PRIVATE_KEY=${key.privateKeyHex}\n`,
    { mode: 0o600 },
  );
  console.log(`control account: ${key.address}`);
}

async function fund(amountUqor: string): Promise<void> {
  if (!/^\d+$/.test(amountUqor)) throw new Error("usage: fund <uqor>");
  const control = classicKeyFromPrivate(need(readEnvFile(CONTROL_ENV), "ACT2_CONTROL_PRIVATE_KEY", ".env.act2-control"));
  const demoFile = join(REPO, "contracts", ".env.act2-demo");
  const demoEnv = readEnvFile(demoFile);
  const demo = unifiedAccountFromSeed(seedOf(need(demoEnv, "PRIVATE_KEY", demoFile)), { recoveryCode: need(demoEnv, "QORE_PQC_RECOVERY_CODE", demoFile) });
  const acc = await diana.getAccount(demo.cosmos);
  if (!acc) throw new Error("demo account not found on chain");
  const signer = new EthNativeSigner(demo, { signMode: "hybrid", rest: REST });
  const signBytesVersion = await signer.resolveSignBytesVersion(CHAIN_ID);
  const { txRawBytes } = signer.sign({
    chainId: CHAIN_ID,
    accountNumber: acc.accountNumber,
    sequence: acc.sequence,
    fee: BIG_FEE,
    memo: "QDAYLIVE act2 control: funding",
    signBytesVersion,
    messages: [{ typeUrl: MSG_SEND_TYPE_URL, value: { fromAddress: demo.cosmos, toAddress: control.address, amount: [{ denom: "uqor", amount: amountUqor }] } }],
  });
  console.log(`funding ${control.address} with ${amountUqor} uqor from ${demo.cosmos}`);
  await submit("fund", txRawBytes);
}

async function run(): Promise<void> {
  const control = classicKeyFromPrivate(need(readEnvFile(CONTROL_ENV), "ACT2_CONTROL_PRIVATE_KEY", ".env.act2-control"));
  const serverEnv = readEnvFile(join(SERVER, ".env"));
  const attackerAddress = need(serverEnv, "ACT2_ATTACKER_ADDRESS", "apps/server/.env");
  const record: Record<string, unknown> = {
    network: { name: "diana testnet", chainId: CHAIN_ID, rest: REST },
    startedAt: new Date().toISOString(),
    control: control.address,
    attacker: attackerAddress,
    steps: [] as unknown[],
  };
  const steps = record.steps as unknown[];
  const log = (step: string, what: string, data: Record<string, unknown>) => steps.push({ step, what, at: new Date().toISOString(), ...data });

  const before = await accountState(control.address);
  console.log(`control account ${control.address}: ${JSON.stringify(before)}`);
  if (!before.exists) throw new Error("control account does not exist on chain yet: fund it first");
  if (before.pqcKey.found) throw new Error("control account already has a PQC key; this run needs a fresh one (keygen + fund)");
  log("before", "account state before the attack", { state: before });

  // 1. The same classic-only attack as Act 2: 1 uqor to the attacker, no ML-DSA-87 signature.
  {
    const acc = (await diana.getAccount(control.address))!;
    const forged = forgeClassicOnlySend({
      key: control, chainId: CHAIN_ID, accountNumber: acc.accountNumber, sequence: acc.sequence,
      toAddress: attackerAddress, amountUqor: "1", feeUqor: SEND_FEE, gasLimit: SEND_GAS, memo: "QDAYLIVE act2 control: classic-only attack",
    });
    log("attack", "classic-only MsgSend of 1 uqor to the attacker (no ML-DSA-87 signature)", { sent: forged.summary, ...(await submit("attack", forged.txBytes)) });
  }

  // 2. Takeover: the attacker generates ITS OWN ML-DSA-87 key and registers it, signing with the classic key only.
  {
    const thief = unifiedAccountFromSeed(seedOf(control.privateKeyHex), { recoveryCode: generatePqcRecoveryCode() });
    if (thief.cosmos !== control.address) throw new Error("address mismatch");
    const acc = (await diana.getAccount(control.address))!;
    const proofOfPossession = signProofOfPossession({ chainId: CHAIN_ID, account: thief.cosmos, keypair: thief.pqc });
    const msg = buildRegisterPqcKeyMsg(thief.cosmos, { pqcKeypair: thief.pqc, proofOfPossession });
    const { txRawBytes } = new EthNativeSigner(thief, { signMode: "classical", rest: REST }).sign({
      chainId: CHAIN_ID, accountNumber: acc.accountNumber, sequence: acc.sequence, fee: BIG_FEE, memo: "QDAYLIVE act2 control: attacker registers own PQC key",
      messages: [msg],
    });
    const thiefKeyPrefix = bytesToHex(thief.pqc.publicKey).slice(0, 16);
    log("takeover", "attacker registers its own ML-DSA-87 key, signed with the classic key only", {
      sent: { message: msg.typeUrl, signatures: "classic secp256k1 only", attackerPqcPublicKeyPrefix: thiefKeyPrefix },
      ...(await submit("takeover", txRawBytes)),
    });
    const after = await accountState(control.address);
    console.log(`\nafter takeover: ${JSON.stringify(after)}`);
    log("after-takeover", "account state after the takeover", { state: after });
  }

  // 3. The owner (classic key only) tries to move their own funds.
  {
    const acc = (await diana.getAccount(control.address))!;
    const forged = forgeClassicOnlySend({
      key: control, chainId: CHAIN_ID, accountNumber: acc.accountNumber, sequence: acc.sequence,
      toAddress: control.address, amountUqor: "1", feeUqor: SEND_FEE, gasLimit: SEND_GAS, memo: "QDAYLIVE act2 control: owner tries to send",
    });
    log("owner-send", "owner tries a classic-signed MsgSend (they don't have the attacker's ML-DSA-87 key)", { sent: forged.summary, ...(await submit("owner-send", forged.txBytes)) });
  }

  // 4. The owner tries to take the account back by registering their own ML-DSA-87 key (classic-signed, as the attacker did).
  {
    const owner = unifiedAccountFromSeed(seedOf(control.privateKeyHex), { recoveryCode: generatePqcRecoveryCode() });
    const acc = (await diana.getAccount(control.address))!;
    const proofOfPossession = signProofOfPossession({ chainId: CHAIN_ID, account: owner.cosmos, keypair: owner.pqc });
    const msg = buildRegisterPqcKeyMsg(owner.cosmos, { pqcKeypair: owner.pqc, proofOfPossession });
    const { txRawBytes } = new EthNativeSigner(owner, { signMode: "classical", rest: REST }).sign({
      chainId: CHAIN_ID, accountNumber: acc.accountNumber, sequence: acc.sequence, fee: BIG_FEE, memo: "QDAYLIVE act2 control: owner tries to register a key",
      messages: [msg],
    });
    log("owner-register", "owner tries to register their own ML-DSA-87 key, classic-signed", {
      sent: { message: msg.typeUrl, signatures: "classic secp256k1 only" },
      ...(await submit("owner-register", txRawBytes)),
    });
  }

  const final = await accountState(control.address);
  log("final", "account state at the end", { state: final });
  record.finishedAt = new Date().toISOString();
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(record, null, 2) + "\n");
  console.log(`\nfinal: ${JSON.stringify(final)}\nwrote ${OUT}`);
}

const cmds: Record<string, () => Promise<void>> = { keygen, fund: () => fund(process.argv[3] ?? ""), run };
const cmd = cmds[process.argv[2] ?? ""];
if (!cmd) {
  console.error("usage: act2-control.ts keygen | fund <uqor> | run");
  process.exit(1);
}
await cmd();
