/**
 * Read-only evidence checker: re-reads Q-Day Live's on-chain evidence from
 * Diana's public REST API and EVM RPC and compares it with what the repo
 * recorded. No keys, no wallet, no .env, no writes.
 *
 * Expected values come from the evidence files (docs/evidence/*.json) and the
 * Hardhat Ignition deployment record, never from copies typed in here.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ALGORITHM_ML_DSA_87 } from "@qorechain/qoresign";
import { fetchPqKeyStatus, inspectTransaction, type FetchLike } from "@qorechain/qoresign/network";

export const PQC_HYBRID_TYPE = "/qorechain.pqc.v1.PQCHybridSignature";
export const REGISTER_V2_TYPE = "/qorechain.pqc.v1.MsgRegisterPQCKeyV2";

export interface Expected {
  chainId: string;
  rest: string;
  evmRpc: string;
  evmChainId: number;
  act3: { txhash: string; height: number; signer: string; source: string };
  registry: { address: string; deployTx: string; deployBlock: number; source: string };
  record: { evmTxHash: string; blockNumber: number; source: string };
  takeover: { txhash: string; height: number; account: string; thiefKeyPrefix: string; source: string };
  refusal: { txhash: string; code: number; codespace: string; rawLog: string; height: string; source: string };
  demoAccount: { address: string; source: string };
}

export type Status = "PASS" | "FAIL" | "RECORDED" | "UNCHECKED";
export interface CheckResult {
  id: string;
  title: string;
  status: Status;
  detail: string[];
}

/** Thrown when Diana can't be reached; the caller must not report a pass. */
export class UnreachableError extends Error {}

const readJson = async (root: string, rel: string) => JSON.parse(await readFile(join(root, rel), "utf8"));

/** Load every expected value from the files the repo already keeps. */
export async function loadExpected(root: string): Promise<Expected> {
  const act3File = "docs/evidence/act3-first-qorex-run.json";
  const controlFile = "docs/evidence/act2-control-run.json";
  const refusalFile = "docs/evidence/act2-swap-refused-run.json";
  const journalFile = "contracts/ignition/deployments/chain-9800/journal.jsonl";
  const addressesFile = "contracts/ignition/deployments/chain-9800/deployed_addresses.json";

  const act3 = await readJson(root, act3File);
  const control = await readJson(root, controlFile);
  const refusal = await readJson(root, refusalFile);
  const addresses = await readJson(root, addressesFile);

  const address: string = addresses["SurvivorRegistryModule#SurvivorRegistry"];
  const journal = (await readFile(join(root, journalFile), "utf8"))
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
  const confirmed = journal.find(
    (e) => e.futureId === "SurvivorRegistryModule#SurvivorRegistry" && e.receipt?.contractAddress,
  );
  if (!address || !confirmed) throw new Error(`no SurvivorRegistry deployment found in ${journalFile}`);

  const step = control.steps.find((s: { step: string }) => s.step === "takeover");
  if (!step?.block) throw new Error(`no included takeover step in ${controlFile}`);

  return {
    chainId: act3.network.chainId,
    rest: act3.network.rest,
    evmRpc: act3.network.evmRpc,
    evmChainId: act3.network.evmChainId,
    act3: { ...act3.hybridTx, source: act3File },
    registry: {
      address,
      deployTx: confirmed.hash,
      deployBlock: Number(confirmed.receipt.blockNumber),
      source: journalFile,
    },
    record: { ...act3.survivorRecord, source: act3File },
    takeover: {
      txhash: step.block.txhash,
      height: Number(step.block.height),
      account: control.control,
      thiefKeyPrefix: step.sent.attackerPqcPublicKeyPrefix,
      source: controlFile,
    },
    refusal: {
      txhash: refusal.takeover.response.txhash,
      code: refusal.takeover.response.code,
      codespace: refusal.takeover.response.codespace,
      rawLog: refusal.takeover.response.raw_log,
      height: refusal.takeover.response.height,
      source: refusalFile,
    },
    demoAccount: { address: refusal.takeover.sent.from, source: refusalFile },
  };
}

/** Flip one byte of every ML-DSA-87 signature in a REST tx reply. Returns how many were changed. */
export function tamperPqSignatures(reply: unknown): number {
  let changed = 0;
  const visit = (o: unknown) => {
    if (Array.isArray(o)) return o.forEach(visit);
    if (!o || typeof o !== "object") return;
    const rec = o as Record<string, unknown>;
    if (rec["@type"] === PQC_HYBRID_TYPE && typeof rec.pqc_signature === "string") {
      const sig = Buffer.from(rec.pqc_signature, "base64");
      sig[sig.length >> 1] ^= 0x01;
      rec.pqc_signature = sig.toString("base64");
      changed++;
    }
    Object.values(rec).forEach(visit);
  };
  visit(reply);
  return changed;
}

/** A fetch that hands back tx replies with their ML-DSA-87 signature tampered (in memory only). */
export function tamperingFetch(inner: typeof fetch, counter: { changed: number }): FetchLike {
  return async (url, init) => {
    const res = await inner(url, init as RequestInit);
    if (!/\/cosmos\/tx\/v1beta1\/txs\/[0-9A-Fa-f]{64}$/.test(url)) return res;
    const body = await res.json();
    counter.changed += tamperPqSignatures(body);
    return { ok: res.ok, status: res.status, json: async () => body };
  };
}

interface Deps {
  fetch: typeof fetch;
  timeoutMs?: number;
}

function withTimeout(f: typeof fetch, ms: number): typeof fetch {
  return (input, init) => f(input, { ...init, signal: AbortSignal.timeout(ms) });
}

async function rest(d: Deps, base: string, path: string): Promise<{ status: number; body: any }> {
  let res: Response;
  try {
    res = await d.fetch(`${base}${path}`);
  } catch (e) {
    throw new UnreachableError(`Diana REST ${base} did not answer (${(e as Error).message})`);
  }
  if (res.status >= 500) throw new UnreachableError(`Diana REST ${base} answered HTTP ${res.status}`);
  return { status: res.status, body: await res.json().catch(() => null) };
}

/** POST with a short retry on 503/429: Diana's public EVM RPC rate-limits bursts ("too many concurrent requests"). */
export async function postWithRetry(f: typeof fetch, url: string, body: string, tries = 4): Promise<Response> {
  for (let i = 0; ; i++) {
    const res = await f(url, { method: "POST", headers: { "content-type": "application/json" }, body });
    if ((res.status !== 503 && res.status !== 429) || i >= tries - 1) return res;
    await new Promise((r) => setTimeout(r, 750 * (i + 1)));
  }
}

async function rpc(d: Deps, url: string, method: string, params: unknown[]): Promise<any> {
  let res: Response;
  try {
    res = await postWithRetry(d.fetch, url, JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }));
  } catch (e) {
    throw new UnreachableError(`Diana EVM RPC ${url} did not answer (${(e as Error).message})`);
  }
  if (!res.ok) throw new UnreachableError(`Diana EVM RPC ${url} answered HTTP ${res.status}`);
  const j = await res.json();
  if (j.error) throw new Error(`${method}: ${j.error.message}`);
  return j.result;
}

/** Fail fast, with a clear message, when either endpoint is down. */
export async function preflight(e: Expected, deps: Deps): Promise<void> {
  const d = { ...deps, fetch: withTimeout(deps.fetch, deps.timeoutMs ?? 20_000) };
  const info = await rest(d, e.rest, "/cosmos/base/tendermint/v1beta1/node_info");
  const network = info.body?.default_node_info?.network;
  if (network !== e.chainId) throw new UnreachableError(`REST answered for chain "${network}", expected "${e.chainId}"`);
  const chainId = parseInt(await rpc(d, e.evmRpc, "eth_chainId", []), 16);
  if (chainId !== e.evmChainId) throw new UnreachableError(`EVM RPC answered chain id ${chainId}, expected ${e.evmChainId}`);
}

const ok = (cond: boolean, yes: string, no: string) => ({ cond, text: cond ? `✓ ${yes}` : `✗ ${no}` });

function result(id: string, title: string, lines: { cond: boolean; text: string }[], extra: string[] = []): CheckResult {
  return { id, title, status: lines.every((l) => l.cond) ? "PASS" : "FAIL", detail: [...lines.map((l) => l.text), ...extra] };
}

const hasPqExtension = (tx: any) =>
  [...(tx?.body?.extension_options ?? []), ...(tx?.body?.non_critical_extension_options ?? [])].some(
    (x: any) => x?.["@type"] === PQC_HYBRID_TYPE,
  );

/** Run every check. Throws UnreachableError if the network drops out midway. */
export async function runChecks(e: Expected, deps: Deps): Promise<{ checks: CheckResult[]; control: CheckResult }> {
  const d = { ...deps, fetch: withTimeout(deps.fetch, deps.timeoutMs ?? 30_000) };
  const qs = { rest: e.rest, fetch: d.fetch as unknown as FetchLike };
  const checks: CheckResult[] = [];
  const short = (h: string) => `${h.slice(0, 8)}…${h.slice(-4)}`;

  // 1 · Act 3 hybrid tx
  {
    const t = e.act3;
    let it;
    try {
      it = await inspectTransaction({ ...qs, chainId: e.chainId, txhash: t.txhash });
    } catch (err) {
      throw new UnreachableError(`inspectTransaction failed: ${(err as Error).message}`);
    }
    if (!it) {
      checks.push(result("1", `Act 3 hybrid tx ${short(t.txhash)}`, [ok(false, "", "Diana doesn't know this hash")]));
    } else {
      checks.push(
        result(`1`, `Act 3 hybrid tx ${short(t.txhash)} (QoreSign inspectTransaction)`, [
          ok(it.code === 0, "code 0", `code ${it.code} (${it.codespace})`),
          ok(Number(it.height) === t.height, `in block ${t.height}`, `in block ${it.height}, recorded ${t.height}`),
          ok(it.pqLayer.present, "ML-DSA-87 layer present", "no ML-DSA-87 layer"),
          ok(it.pqLayer.algorithmId === ALGORITHM_ML_DSA_87, "algorithm ML-DSA-87", `algorithm id ${it.pqLayer.algorithmId}`),
          ok(it.pqLayer.verified === true, "layer verified against the signer's registered key", `not verified (${it.pqLayer.reason ?? "no reason"})`),
          ok(it.tier === "pqc", "tier pqc", `tier ${it.tier}`),
          ok(it.signer?.address === t.signer, `signer ${t.signer}`, `signer ${it.signer?.address}`),
        ]),
      );
    }
  }

  // 2 · SurvivorRegistry code
  {
    const code: string = await rpc(d, e.evmRpc, "eth_getCode", [e.registry.address, "latest"]);
    const bytes = code && code !== "0x" ? (code.length - 2) / 2 : 0;
    checks.push(
      result("2", `SurvivorRegistry ${e.registry.address}`, [
        ok(bytes > 0, `contract code exists (${bytes} bytes, eth_getCode)`, "no contract code at this address"),
      ]),
    );
  }

  // 3 · deploy + record receipts
  {
    const dep = await rpc(d, e.evmRpc, "eth_getTransactionReceipt", [e.registry.deployTx]);
    const rec = await rpc(d, e.evmRpc, "eth_getTransactionReceipt", [e.record.evmTxHash]);
    const lc = (s?: string | null) => (s ?? "").toLowerCase();
    checks.push(
      result("3a", `deploy tx ${short(e.registry.deployTx)}`, [
        ok(!!dep, "receipt found", "no receipt"),
        ok(dep?.status === "0x1", "status success", `status ${dep?.status}`),
        ok(dep && parseInt(dep.blockNumber, 16) === e.registry.deployBlock, `block ${e.registry.deployBlock}`, `block ${dep && parseInt(dep.blockNumber, 16)}, recorded ${e.registry.deployBlock}`),
        ok(lc(dep?.contractAddress) === lc(e.registry.address), "created the SurvivorRegistry address", `created ${dep?.contractAddress}`),
      ]),
      result("3b", `survivor record tx ${short(e.record.evmTxHash)}`, [
        ok(!!rec, "receipt found", "no receipt"),
        ok(rec?.status === "0x1", "status success", `status ${rec?.status}`),
        ok(rec && parseInt(rec.blockNumber, 16) === e.record.blockNumber, `block ${e.record.blockNumber}`, `block ${rec && parseInt(rec.blockNumber, 16)}, recorded ${e.record.blockNumber}`),
        ok(lc(rec?.to) === lc(e.registry.address), "sent to SurvivorRegistry", `sent to ${rec?.to}`),
      ]),
    );
  }

  // 4 · Act 2 takeover, classic-only
  {
    const t = e.takeover;
    const { status, body } = await rest(d, e.rest, `/cosmos/tx/v1beta1/txs/${t.txhash}`);
    const r = body?.tx_response;
    const tx = body?.tx;
    const msgs: string[] = (tx?.body?.messages ?? []).map((m: any) => m["@type"]);
    const msg = tx?.body?.messages?.[0];
    const keyHex = typeof msg?.public_key === "string" ? Buffer.from(msg.public_key, "base64").toString("hex") : "";
    checks.push(
      result(`4`, `Act 2 takeover ${short(t.txhash)} on ${t.account}`, [
        ok(status === 200 && !!r, "found on Diana", `HTTP ${status}`),
        ok(r?.code === 0, "code 0 (accepted)", `code ${r?.code}`),
        ok(Number(r?.height) === t.height, `in block ${t.height}`, `in block ${r?.height}, recorded ${t.height}`),
        ok(msgs.length === 1 && msgs[0] === REGISTER_V2_TYPE, "MsgRegisterPQCKeyV2", `messages ${msgs.join(", ")}`),
        ok(!hasPqExtension(tx) && (tx?.signatures?.length ?? 0) === 1, "signed classic-only (one secp256k1 signature, no ML-DSA-87 layer)", "carries a post-quantum layer or extra signatures"),
        ok(msg?.sender === t.account, `account ${t.account}`, `account ${msg?.sender}`),
        ok(
          keyHex.startsWith(t.thiefKeyPrefix),
          `registered key is the thief's (starts ${t.thiefKeyPrefix}, as recorded)`,
          `registered key starts ${keyHex.slice(0, 16)}, recorded ${t.thiefKeyPrefix}`,
        ),
      ]),
    );
  }

  // 5 · Act 2 refusal: recorded, never in a block, so not fetched
  {
    const f = e.refusal;
    const lines = [
      ok(f.code === 234, "saved reply: code 234", `saved reply: code ${f.code}`),
      ok(f.codespace === "pqc", "codespace pqc", `codespace ${f.codespace}`),
      ok(f.height === "0", "height 0 (refused at CheckTx)", `height ${f.height}`),
    ];
    const allGood = lines.every((l) => l.cond);
    checks.push({
      id: "5",
      title: `Act 2 key swap refused ${short(f.txhash)}`,
      status: allGood ? "RECORDED" : "FAIL",
      detail: [
        `RECORDED · refused before any block, code ${f.code}, see ${f.source}`,
        ...lines.map((l) => l.text),
        `"${f.rawLog}"`,
      ],
    });
  }

  // 6 · demo account still has its ML-DSA-87 key
  {
    let s;
    try {
      s = await fetchPqKeyStatus({ ...qs, address: e.demoAccount.address });
    } catch (err) {
      throw new UnreachableError(`fetchPqKeyStatus failed: ${(err as Error).message}`);
    }
    checks.push(
      result("6", `demo account ${e.demoAccount.address}`, [
        ok(s.registered, "ML-DSA-87 key registered now (live)", "no post-quantum key registered"),
        ok(s.algorithmId === ALGORITHM_ML_DSA_87, "algorithm ML-DSA-87", `algorithm id ${s.algorithmId}`),
      ], [`key type ${s.keyType ?? "?"} · proof of possession ${s.possessionProven ? "proven" : "not proven"}`]),
    );
  }

  // Control: the same check must FAIL on a tampered signature.
  const counter = { changed: 0 };
  let control: CheckResult;
  try {
    const it = await inspectTransaction({
      rest: e.rest,
      fetch: tamperingFetch(d.fetch, counter),
      chainId: e.chainId,
      txhash: e.act3.txhash,
    });
    const rejected = counter.changed > 0 && !!it && it.pqLayer.present && it.pqLayer.verified !== true;
    control = {
      id: "control",
      title: "control: one byte of the Act 3 ML-DSA-87 signature flipped in memory",
      status: rejected ? "PASS" : "FAIL",
      detail: rejected
        ? [`control: tampered signature rejected ✓ (${it!.pqLayer.reason ?? "verified: false"})`]
        : [counter.changed === 0 ? "✗ no signature found to tamper with" : "✗ the tampered signature still verified"],
    };
  } catch (err) {
    if (err instanceof UnreachableError) throw err;
    control = {
      id: "control",
      title: "control: one byte of the Act 3 ML-DSA-87 signature flipped in memory",
      status: "FAIL",
      detail: [`✗ couldn't run the control: ${(err as Error).message}`],
    };
  }

  return { checks, control };
}

export function allPassed(r: { checks: CheckResult[]; control: CheckResult }): boolean {
  return r.checks.every((c) => c.status === "PASS" || c.status === "RECORDED") && r.control.status === "PASS";
}
