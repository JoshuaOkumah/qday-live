import { test } from "node:test";
import assert from "node:assert/strict";
import { addressesFromText, parseArgs, runCli } from "../src/cli.js";
import { verdictOf, VERDICT } from "../src/verdict.js";

// TEST-ONLY addresses (valid bech32) and replies shaped like Diana's REST API.
const PROTECTED = "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s";
const AT_RISK = "qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3";
const NOT_SIGNED = "qor1h6u2uq48rc0xk4tamxp89sk5u64vp0cg5hdksv";
const UNKNOWN = "qor1weadd6hmg9ckkjqrrd5ccva5lvszh35qcj9ech";

type Stub = { account: [number, unknown]; pqc: unknown; window?: unknown };
const STUBS: Record<string, Stub> = {
  [PROTECTED]: {
    account: [200, { account: { pub_key: { "@type": "/cosmos.crypto.secp256k1.PubKey" } } }],
    pqc: { found: true, account: { algorithm_name: "dilithium5", key_type: "hybrid", possession_proven: true, created_at_height: "10855188" } },
  },
  [AT_RISK]: { account: [200, { account: { pub_key: { "@type": "/cosmos.crypto.secp256k1.PubKey" } } }], pqc: { found: false }, window: { live: true } },
  [NOT_SIGNED]: { account: [200, { account: { pub_key: null } }], pqc: { found: false } },
  [UNKNOWN]: { account: [404, { code: 5, message: "not found" }], pqc: { found: false } },
};

function fakeDiana(opts: { down?: boolean } = {}) {
  const calls: string[] = [];
  const f = async (url: string) => {
    calls.push(url);
    if (opts.down) throw new TypeError("fetch failed");
    const addr = url.split("/").pop()!;
    const s = STUBS[addr]!;
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (url.includes("/cosmos/auth/")) return json(s.account[0], s.account[1]);
    if (url.includes("/pqc/v1/account/")) return json(200, s.pqc);
    return json(200, s.window ?? { found: false, live: false });
  };
  return { f, calls };
}

async function run(argv: string[], deps: Parameters<typeof runCli>[1] = {}) {
  const lines: string[] = [];
  const errs: string[] = [];
  const code = await runCli(argv, { fetchImpl: fakeDiana().f, out: (l) => lines.push(l), err: (l) => errs.push(l), now: () => Date.parse("2026-12-02T00:00:00Z"), ...deps });
  return { code, out: lines.join("\n"), err: errs.join("\n") };
}

test("verdicts come only from Diana's fields", () => {
  assert.equal(verdictOf({ pqcKey: { registered: true }, publicKey: { accountOnChain: true, exposed: true } }), "protected");
  assert.equal(verdictOf({ pqcKey: { registered: false }, publicKey: { accountOnChain: true, exposed: true } }), "at-risk");
  assert.equal(verdictOf({ pqcKey: { registered: false }, publicKey: { accountOnChain: true, exposed: false } }), "not-signed");
  assert.equal(verdictOf({ pqcKey: { registered: false }, publicKey: { accountOnChain: false, exposed: false } }), "unknown");
  assert.match(VERDICT["at-risk"].text, /could register their own second lock/);
});

test("protected only: one line each, the honest note, exit 0", async () => {
  const r = await run([PROTECTED]);
  assert.equal(r.code, 0);
  assert.match(r.out, /PROTECTED\s+qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s/);
  assert.match(r.out, /protected: this account has its own second lock \(ML-DSA-87\)\./);
  assert.match(r.out, /key since block 10855188 · proof of possession proven/);
  assert.match(r.out, /Diana can’t say whose key it is/);
  assert.match(r.out, /exit 0: nothing at risk/);
});

test("at risk anywhere: exit 1, with 'could', the fix link and an open EVM window flagged", async () => {
  const r = await run([PROTECTED, AT_RISK, NOT_SIGNED, UNKNOWN]);
  assert.equal(r.code, 1);
  assert.match(r.out, /AT RISK\s+qor1kyak/);
  assert.match(r.out, /at risk: anyone holding this account’s classic key could register their own second lock and take it over\./);
  assert.match(r.out, /fix: https:\/\/qday-live\.vercel\.app\/\?a=qor1kyak37z3h37cyykll34a28hnr59p0eqcjmpuj3/);
  assert.match(r.out, /EVM window open now/);
  assert.match(r.out, /NOT SIGNED\s+qor1h6u2/);
  assert.match(r.out, /not signed yet: this account exists on Diana but has never signed a transaction/);
  assert.match(r.out, /UNKNOWN\s+qor1weadd/);
  assert.match(r.out, /unknown: Diana has no record of this address/);
  assert.match(r.out, /4 checked · 1 protected · 1 at risk · 1 not signed yet · 1 unknown · 0 not checked/);
});

test("never signed and unknown are not 'at risk': exit 0", async () => {
  assert.equal((await run([NOT_SIGNED, UNKNOWN])).code, 0);
});

test("a bad address is not checked (no request) and gives exit 2", async () => {
  const d = fakeDiana();
  const r = await run(["qor1nope"], { fetchImpl: d.f });
  assert.equal(r.code, 2);
  assert.equal(d.calls.length, 0);
  assert.match(r.out, /NOT CHECKED\s+qor1nope/);
});

test("Diana unreachable: 'not checked', never a verdict, exit 2", async () => {
  const r = await run([PROTECTED], { fetchImpl: fakeDiana({ down: true }).f });
  assert.equal(r.code, 2);
  assert.doesNotMatch(r.out, /PROTECTED/);
  assert.match(r.out, /no verdict/);
});

test("--json: results, summary and exit code for scripts", async () => {
  const r = await run(["--json", PROTECTED, AT_RISK]);
  assert.equal(r.code, 1);
  const j = JSON.parse(r.out);
  assert.deepEqual(j.results.map((x: { verdict: string }) => x.verdict), ["protected", "at-risk"]);
  assert.deepEqual(j.summary, { checked: 2, protected: 1, atRisk: 1, notSigned: 0, unknown: 0, notChecked: 0 });
  assert.equal(j.exitCode, 1);
  assert.equal(j.network.chainId, "qorechain-diana");
  assert.match(j.notes.whoseKey, /can’t say whose key/);
});

test("--file reads one address per line, ignores comments and blanks, de-duplicates", async () => {
  const file = `# treasury\n${PROTECTED}\n\n${PROTECTED}   # again\n${NOT_SIGNED}\n`;
  const r = await run(["--file", "accounts.txt", "--json"], { readText: async () => file });
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(r.out).results.map((x: { address: string }) => x.address), [PROTECTED, NOT_SIGNED]);
  assert.deepEqual(addressesFromText("a\n# b\n c # d\n"), ["a", "c"]);
});

test("usage errors exit 2; --help exits 0", async () => {
  assert.equal((await run([])).code, 2);
  assert.equal((await run(["--wat"])).code, 2);
  assert.equal((await run(["--file"])).code, 2);
  const h = await run(["--help"]);
  assert.equal(h.code, 0);
  assert.match(h.out, /Exit codes/);
  assert.equal(parseArgs(["--rest", "https://x"]).rest, "https://x");
});
