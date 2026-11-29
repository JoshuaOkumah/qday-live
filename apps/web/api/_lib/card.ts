/**
 * Survivor card served from a link, so X can show it as the picture under a post.
 *
 * Honesty (CLAUDE.md §6): the card only says "i survived" after Diana itself
 * confirms the transaction is a protected Q-Day Live run, using the same rules
 * as Act 3 on our server (code 0 · ML-DSA-87 layer present and verified · tier
 * pqc · Q-Day Live memo · exactly 1 uqor from the signer to the signer). The
 * per-visit nonce can't be checked here (no session), so the memo check is the
 * "QDAYLIVE v1 " prefix. Anything else gets no card.
 */
import { createElement as h, type ReactElement } from "react";
import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx";
import type { InspectedTransaction } from "@qorechain/qoresign/network";
import { ICONS } from "../../src/lib/pixel-art.js";

export const SITE = "https://qday-live.vercel.app";
const SITE_SHORT = "qday-live.vercel.app";
export const REST = "https://api-testnet.qore.host";
export const CHAIN_ID = "qorechain-diana";

/** The first real Act 3 run (docs/onchain-evidence.md); the only one shown as a "recorded run". */
export const RECORDED = { txHash: "F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD", on: "27 nov 2026" };

const C = { bg: "#090D0C", surface: "#151D19", slot: "#3A423D", safe: "#56613A", lime: "#D6FF5F", teal: "#55D9C2", text: "#E8EEE9", muted: "#89978D" };

export type Run = "live" | "recorded";
export type Verdict =
  | { ok: true; txHash: string; address: string; run: Run }
  | { ok: false; status: 400 | 404 | 503; reason: string };

export type Inspect = (txhash: string) => Promise<InspectedTransaction | undefined>;

const HEX64 = /^[0-9A-Fa-f]{64}$/;
const MSG_SEND = "/cosmos.bank.v1beta1.MsgSend";

function selfSendOk(tx: InspectedTransaction): boolean {
  if (tx.messages.length !== 1 || tx.messages[0]!.typeUrl !== MSG_SEND) return false;
  try {
    const s = MsgSend.decode(Buffer.from(tx.messages[0]!.value, "base64"));
    const me = tx.signer?.address;
    return !!me && s.fromAddress === me && s.toAddress === me && s.amount.length === 1 && s.amount[0]!.denom === "uqor" && s.amount[0]!.amount === "1";
  } catch {
    return false;
  }
}

/** Reasons in plain words; the first failing rule is reported. */
export function judge(tx: InspectedTransaction): string | null {
  if (tx.code !== 0) return `Diana did not accept it (code ${tx.code}${tx.codespace ? ` · ${tx.codespace}` : ""})`;
  if (!tx.pqLayer.present) return "it carries no ML-DSA-87 signature";
  if (tx.pqLayer.verified !== true) return `its ML-DSA-87 signature is not verified${tx.pqLayer.reason ? ` (${tx.pqLayer.reason})` : ""}`;
  if (tx.tier !== "pqc") return `its security tier is ${tx.tier}, not pqc`;
  if (!tx.memo.startsWith("QDAYLIVE v1 ")) return "it isn't a Q-Day Live transaction (memo)";
  if (!selfSendOk(tx)) return "it isn't the Q-Day Live 1 uqor self-send";
  return null;
}

const verified = new Map<string, Verdict & { ok: true }>();

export async function verifySurvivor(rawTx: string | null, rawRun: string | null, inspect: Inspect): Promise<Verdict> {
  if (!rawTx || !HEX64.test(rawTx)) return { ok: false, status: 400, reason: "that isn't a transaction hash" };
  const txHash = rawTx.toUpperCase();
  const run: Run = rawRun === "recorded" ? "recorded" : "live";
  if (run === "recorded" && txHash !== RECORDED.txHash) return { ok: false, status: 404, reason: "only the 27 Nov run is a recorded run" };
  const key = `${run}:${txHash}`;
  const hit = verified.get(key);
  if (hit) return hit;
  let tx: InspectedTransaction | undefined;
  try {
    tx = await inspect(txHash);
  } catch {
    return { ok: false, status: 503, reason: "we couldn't reach Diana testnet just now" };
  }
  if (!tx) return { ok: false, status: 404, reason: "Diana testnet doesn't know this transaction" };
  const why = judge(tx);
  if (why) return { ok: false, status: 404, reason: why };
  const v = { ok: true as const, txHash, address: tx.signer!.address, run };
  verified.set(key, v);
  return v;
}

export const cardPath = (txHash: string, run: Run) => `/card/${txHash}${run === "recorded" ? "?run=recorded" : ""}`;
export const imagePath = (txHash: string, run: Run) => `/card/${txHash}.png${run === "recorded" ? "?run=recorded" : ""}`;
const shortHash = (x: string) => `${x.slice(0, 8)}…${x.slice(-6)}`;
const shortAddr = (a: string) => `${a.slice(0, 10)}…${a.slice(-4)}`;

// ---- image (Satori via @vercel/og) ----

function pixelRects(rows: readonly string[], x: number, y: number, s: number, main: string): string {
  let out = "";
  rows.forEach((row, ry) =>
    [...row].forEach((ch, rx) => {
      if (ch === ".") return;
      const fill = ch === "k" ? C.bg : main;
      const op = ch === "b" ? ' fill-opacity="0.82"' : "";
      out += `<rect x="${x + rx * s}" y="${y + ry * s}" width="${s}" height="${s}" fill="${fill}"${op}/>`;
    }),
  );
  return out;
}

/** Notched (pixel-stair) outline, like the app's .box. */
function notch(x: number, y: number, w: number, hh: number, n: number, colour: string, width: number): string {
  const p = [
    [x + 2 * n, y], [x + w - 2 * n, y], [x + w - 2 * n, y + n], [x + w - n, y + n], [x + w - n, y + 2 * n], [x + w, y + 2 * n],
    [x + w, y + hh - 2 * n], [x + w - n, y + hh - 2 * n], [x + w - n, y + hh - n], [x + w - 2 * n, y + hh - n], [x + w - 2 * n, y + hh],
    [x + 2 * n, y + hh], [x + 2 * n, y + hh - n], [x + n, y + hh - n], [x + n, y + hh - 2 * n], [x, y + hh - 2 * n], [x, y + 2 * n],
    [x + n, y + 2 * n], [x + n, y + n], [x + 2 * n, y + n],
  ];
  return `<polygon points="${p.map(([a, b]) => `${a},${b}`).join(" ")}" fill="none" stroke="${colour}" stroke-width="${width}" shape-rendering="crispEdges"/>`;
}

/** Everything that isn't text, as one crisp SVG: dot grid, frames, header bar, logo lock, badge. */
export function backgroundSvg(): string {
  const W = 1200;
  const H = 630;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges">` +
    `<defs><pattern id="d" width="16" height="16" patternUnits="userSpaceOnUse"><rect x="8" y="8" width="2" height="2" fill="${C.text}" fill-opacity="0.05"/></pattern></defs>` +
    `<rect width="${W}" height="${H}" fill="${C.bg}"/><rect width="${W}" height="${H}" fill="url(#d)"/>` +
    notch(14, 14, W - 28, H - 28, 6, C.slot, 6) +
    `<rect x="20" y="20" width="${W - 40}" height="70" fill="${C.surface}"/>` +
    pixelRects(ICONS["lock-closed"], 48, 34, 3, C.lime) +
    notch(60, 130, 330, 420, 6, C.safe, 6) +
    pixelRects(ICONS.badge, 99, 162, 21, C.lime) +
    `</svg>`
  );
}

export function cardElement(v: { txHash: string; address: string; run: Run }): ReactElement {
  const recorded = v.run === "recorded";
  const at = (top: number, left: number, style: Record<string, unknown>, text: string) =>
    h("div", { style: { position: "absolute", top, left, display: "flex", whiteSpace: "nowrap", ...style } }, text);
  const pixel = (size: number, color: string) => ({ fontFamily: "Pixelify Sans", fontWeight: 600, fontSize: size, color, lineHeight: 1 });
  const mono = (size: number, color: string, weight = 400) => ({ fontFamily: "IBM Plex Mono", fontWeight: weight, fontSize: size, color, lineHeight: 1 });
  const tag = recorded ? `recorded run · ${RECORDED.on}` : "diana testnet";
  const bg = `data:image/svg+xml;base64,${Buffer.from(backgroundSvg()).toString("base64")}`;
  const x = 440;
  return h(
    "div",
    { style: { width: 1200, height: 630, display: "flex", position: "relative", background: C.bg } },
    h("img", { src: bg, width: 1200, height: 630, style: { position: "absolute", top: 0, left: 0 } }),
    at(38, 96, pixel(32, C.text), "q-day live"),
    h(
      "div",
      {
        style: {
          position: "absolute", top: 36, right: 52, height: 40, padding: "0 16px", display: "flex", alignItems: "center",
          border: `2px ${recorded ? "dashed" : "solid"} ${C.teal}`, borderRadius: 20, ...mono(22, C.teal),
        },
      },
      tag,
    ),
    ...(recorded
      ? [at(162, x, pixel(56, C.teal), "recorded run"), at(238, x, pixel(40, C.text), "a wallet survived q-day"), at(288, x, pixel(40, C.text), "on qorechain")]
      : [at(166, x, pixel(64, C.lime), "i survived q-day"), at(246, x, pixel(48, C.text), "on qorechain")]),
    at(360, x, mono(26, C.text, 600), `tx ${shortHash(v.txHash)}`),
    at(404, x, mono(22, C.muted), "ML-DSA-87 signature verified · tier pqc"),
    at(440, x, mono(22, C.muted), shortAddr(v.address)),
    at(512, x, mono(26, C.teal, 600), SITE_SHORT),
    at(515, x + 470, mono(22, C.muted), "#BuildBeforeQDay"),
  );
}

// ---- share page (what X reads for the preview, and what people see if they tap the link) ----

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function cardPage(v: Verdict, rawTx: string | null): string {
  const ok = v.ok;
  const title = ok ? (v.run === "recorded" ? "Recorded run: a wallet survived Q-Day on QoreChain" : "I survived Q-Day on QoreChain") : "Q-Day Live";
  const desc = ok
    ? `Transaction ${shortHash(v.txHash)} on QoreChain's Diana testnet carries a verified ML-DSA-87 post-quantum signature. Watch a wallet get broken, then try it yourself.`
    : "Watch a crypto wallet get broken. Then watch QoreChain stop the same attack.";
  const img = ok ? `${SITE}${imagePath(v.txHash, v.run)}` : `${SITE}/og.png`;
  const url = ok ? `${SITE}${cardPath(v.txHash, v.run)}` : SITE;
  const alt = ok
    ? v.run === "recorded"
      ? `Survivor card, recorded run from ${RECORDED.on}: a wallet survived Q-Day on QoreChain. Transaction ${shortHash(v.txHash)}, ML-DSA-87 signature verified.`
      : `Survivor card: I survived Q-Day on QoreChain. Transaction ${shortHash(v.txHash)}, ML-DSA-87 signature verified.`
    : "Q-Day Live: a classic wallet with one lock next to a QoreChain wallet with two.";
  const body = ok
    ? `<img class="card" src="${esc(imagePath(v.txHash, v.run))}" width="1200" height="630" alt="${esc(alt)}">
  <p class="hint">Long-press (phone) or right-click (laptop) the card to save it, or <a href="${esc(imagePath(v.txHash, v.run))}" download="${v.run === "recorded" ? "q-day-recorded-run.png" : "i-survived-q-day.png"}">download it</a>.</p>
  <div class="proof"><span class="k">diana testnet</span><a href="${REST}/cosmos/tx/v1beta1/txs/${v.txHash}">${v.txHash}</a><span>code 0 · ML-DSA-87 verified · tier pqc · ${esc(v.address)}</span></div>`
    : `<p class="err">No survivor card here: ${esc(v.reason)}.</p>${rawTx && HEX64.test(rawTx) && v.status === 503 ? `<p class="hint">Try this page again in a minute.</p>` : ""}`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Q-Day Live</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Q-Day Live">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(img)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(alt)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(img)}"><meta name="twitter:image:alt" content="${esc(alt)}">
<link rel="icon" href="/favicon.svg">
<style>
:root{color-scheme:dark}
body{margin:0;background:${C.bg};color:${C.text};font:15px/1.5 "IBM Plex Mono",ui-monospace,Consolas,monospace;padding:24px 16px 48px}
main{max-width:720px;margin:0 auto;display:grid;gap:16px}
h1{font:600 22px/1.2 "Pixelify Sans",ui-monospace,monospace;text-transform:lowercase;margin:0}
.card{width:100%;height:auto;border:3px solid ${C.slot}}
.hint{color:${C.muted};margin:0}
a{color:${C.teal}}
.proof{border:2px solid ${C.teal};padding:12px;display:grid;gap:4px;word-break:break-all}
.k{color:${C.muted}}
.err{border:2px solid ${C.muted};padding:12px;margin:0}
.go{justify-self:start;background:${C.lime};color:${C.bg};font-weight:600;text-decoration:none;padding:12px 20px;border-bottom:4px solid #9DBB3F}
.go:focus-visible{outline:3px solid ${C.text};outline-offset:2px}
</style></head>
<body><main>
  <h1>${ok ? esc(v.run === "recorded" ? "recorded run · a wallet survived q-day" : "survived q-day on qorechain") : "q-day live"}</h1>
  ${body}
  <a class="go" href="/">try q-day live ▶</a>
</main></body></html>`;
}
