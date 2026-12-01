#!/usr/bin/env node
/**
 * Is a qor1 account protected? Read-only, keyless, no server: asks Diana's public REST API.
 *
 *   npm run check:wallets -- qor1… qor1…
 *   npm run check:wallets -- --file addresses.txt --json
 *
 * Exit codes (for CI): 0 = nothing at risk and every address checked;
 * 1 = at least one address is at risk; 2 = at least one address couldn't be checked
 * (bad address or Diana unreachable) and none is at risk.
 */
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createWalletChecker, isQorAddress, WalletCheckError, type FetchLike, type WalletCheck } from "./check.js";
import { FIX_NOTE, VERDICT, verdictOf, WHOSE_KEY_NOTE, type Verdict } from "./verdict.js";

export const DEFAULT_REST = "https://api-testnet.qore.host";
export const CHAIN_ID = "qorechain-diana";
const APP = "https://qday-live.vercel.app";

const USAGE = `Usage: npm run check:wallets -- [options] <qor1…> [qor1…]

Checks each qor1 account on QoreChain's Diana testnet (read-only, nothing signed):
is a post-quantum (ML-DSA-87) second lock registered, and is the public key exposed?

Options:
  --file <path>   read addresses from a file, one per line (# comments and blank lines ignored); repeatable
  --json          print machine-readable JSON instead of text
  --rest <url>    Diana REST endpoint (default ${DEFAULT_REST})
  -h, --help      show this help

Exit codes: 0 nothing at risk · 1 at least one address at risk · 2 an address couldn't be checked`;

export interface CliDeps {
  fetchImpl?: FetchLike;
  readText?: (path: string) => Promise<string>;
  out?: (line: string) => void;
  err?: (line: string) => void;
  now?: () => number;
}

export interface CliResult {
  address: string;
  verdict: Verdict | "error";
  word: string;
  text: string;
  publicKeyExposed?: boolean;
  pqcKey?: WalletCheck["pqcKey"];
  evmWindowOpen?: boolean;
  shareLink?: string;
  error?: { code: string; message: string };
}

type Parsed = { addresses: string[]; json: boolean; rest: string; files: string[]; help: boolean; bad?: string };

export function parseArgs(argv: string[]): Parsed {
  const p: Parsed = { addresses: [], json: false, rest: DEFAULT_REST, files: [], help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--json") p.json = true;
    else if (a === "-h" || a === "--help") p.help = true;
    else if (a === "--file" || a === "--rest") {
      const v = argv[++i];
      if (!v) return { ...p, bad: `${a} needs a value` };
      if (a === "--file") p.files.push(v);
      else p.rest = v;
    } else if (a.startsWith("--")) return { ...p, bad: `unknown option ${a}` };
    else p.addresses.push(a.trim());
  }
  return p;
}

export function addressesFromText(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*/, "").trim())
    .filter(Boolean);
}

const LABEL: Record<CliResult["verdict"], string> = {
  protected: "PROTECTED",
  "at-risk": "AT RISK",
  "not-signed": "NOT SIGNED",
  unknown: "UNKNOWN",
  error: "NOT CHECKED",
};

export async function runCli(argv: string[], deps: CliDeps = {}): Promise<number> {
  const out = deps.out ?? ((l: string) => process.stdout.write(l + "\n"));
  const err = deps.err ?? ((l: string) => process.stderr.write(l + "\n"));
  const args = parseArgs(argv);
  if (args.help) {
    out(USAGE);
    return 0;
  }
  if (args.bad) {
    err(`${args.bad}\n\n${USAGE}`);
    return 2;
  }

  const readText = deps.readText ?? ((p: string) => readFile(p, "utf8"));
  const addresses = [...args.addresses];
  for (const f of args.files) {
    try {
      addresses.push(...addressesFromText(await readText(f)));
    } catch (e) {
      err(`couldn't read ${f}: ${(e as Error).message}`);
      return 2;
    }
  }
  const unique = [...new Set(addresses)];
  if (unique.length === 0) {
    err(`no addresses given\n\n${USAGE}`);
    return 2;
  }

  const checker = createWalletChecker({ rest: args.rest, chainId: CHAIN_ID, fetchImpl: deps.fetchImpl, cacheMs: 0, now: deps.now });
  const results: CliResult[] = [];
  // A few at a time, in input order.
  for (let i = 0; i < unique.length; i += 4) {
    const batch = await Promise.all(unique.slice(i, i + 4).map((a) => checkOne(checker, a)));
    results.push(...batch);
  }

  const count = (v: CliResult["verdict"]) => results.filter((r) => r.verdict === v).length;
  const summary = {
    checked: results.length,
    protected: count("protected"),
    atRisk: count("at-risk"),
    notSigned: count("not-signed"),
    unknown: count("unknown"),
    notChecked: count("error"),
  };
  const exitCode = summary.atRisk > 0 ? 1 : summary.notChecked > 0 ? 2 : 0;

  if (args.json) {
    out(
      JSON.stringify(
        {
          network: { name: "diana testnet", chainId: CHAIN_ID, rest: args.rest },
          checkedAt: new Date((deps.now ?? Date.now)()).toISOString(),
          results,
          summary,
          exitCode,
          notes: { whoseKey: WHOSE_KEY_NOTE, fix: FIX_NOTE },
        },
        null,
        2,
      ),
    );
    return exitCode;
  }

  out(`Q-Day Live · wallet check (read-only, nothing signed) · Diana testnet via ${args.rest}`);
  out("");
  for (const r of results) {
    out(`${LABEL[r.verdict].padEnd(12)}${r.address}`);
    out(`${" ".repeat(12)}${r.word} ${r.text}`);
    if (r.verdict === "protected" && r.pqcKey) {
      const bits = [
        r.pqcKey.sinceHeight ? `key since block ${r.pqcKey.sinceHeight}` : null,
        r.pqcKey.possessionProven === null ? null : `proof of possession ${r.pqcKey.possessionProven ? "proven" : "not proven"}`,
      ].filter(Boolean);
      if (bits.length) out(`${" ".repeat(12)}${bits.join(" · ")}`);
    }
    if (r.evmWindowOpen) out(`${" ".repeat(12)}EVM window open now: the EVM side accepts this account's classic key alone until it closes.`);
    if (r.verdict === "at-risk") out(`${" ".repeat(12)}fix: ${r.shareLink}`);
  }
  out("");
  out(
    `${summary.checked} checked · ${summary.protected} protected · ${summary.atRisk} at risk · ${summary.notSigned} not signed yet · ${summary.unknown} unknown · ${summary.notChecked} not checked`,
  );
  if (summary.protected) out(`note: ${WHOSE_KEY_NOTE}`);
  if (summary.atRisk) out(`at risk: ${FIX_NOTE} Add it in QoreX, or in Act 3 of ${APP}.`);
  out(
    exitCode === 0 ? "exit 0: nothing at risk" : exitCode === 1 ? "exit 1: at least one account is at risk" : "exit 2: at least one address couldn't be checked",
  );
  return exitCode;
}

async function checkOne(checker: ReturnType<typeof createWalletChecker>, address: string): Promise<CliResult> {
  if (!isQorAddress(address)) {
    return { address, verdict: "error", word: "not checked:", text: "that isn't a qor1 account address.", error: { code: "bad-address", message: "not a qor1 account address" } };
  }
  try {
    const r = await checker.check(address);
    const v = verdictOf(r);
    return {
      address,
      verdict: v,
      word: VERDICT[v].word,
      text: VERDICT[v].text,
      publicKeyExposed: r.publicKey.exposed,
      pqcKey: r.pqcKey,
      evmWindowOpen: r.evmWindow.open,
      shareLink: `${APP}/?a=${address}`,
    };
  } catch (e) {
    const code = e instanceof WalletCheckError ? e.code : "internal";
    return { address, verdict: "error", word: "not checked:", text: "Diana didn't give a usable answer, so there's no verdict.", error: { code, message: (e as Error).message } };
  }
}

// Run when invoked directly (not when imported by tests).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (e) => {
      process.stderr.write(`error: ${(e as Error).message}\n`);
      process.exitCode = 2;
    },
  );
}
