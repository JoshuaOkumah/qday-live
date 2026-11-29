/** Request → Response for the card page and image. Kept apart from the Vercel entry files so tests can call them. */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import satori from "satori";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { inspectTransaction } from "@qorechain/qoresign/network";
import { cardElement, cardPage, CHAIN_ID, REST, verifySurvivor, type Inspect } from "./card.js";

const require = createRequire(import.meta.url);
let resvgReady: Promise<void> | undefined;
function initResvg(): Promise<void> {
  resvgReady ??= readFile(require.resolve("@resvg/resvg-wasm/index_bg.wasm"))
    .then((b) => initWasm(b))
    .catch((e) => {
      resvgReady = undefined;
      throw e;
    });
  return resvgReady;
}

/** Card element → PNG bytes: satori lays it out as SVG, resvg (WebAssembly) rasterises it. */
export async function renderPng(v: Parameters<typeof cardElement>[0]): Promise<Uint8Array> {
  const [loaded] = await Promise.all([loadFonts(), initResvg()]);
  const svg = await satori(cardElement(v), { width: 1200, height: 630, fonts: loaded });
  return new Resvg(svg, { fitTo: { mode: "width", value: 1200 } }).render().asPng();
}

export const inspectOnDiana: Inspect = (txhash) => inspectTransaction({ rest: REST, chainId: CHAIN_ID, txhash });

const KEEP = "public, max-age=3600, s-maxage=86400";
const SHORT = "public, max-age=0, s-maxage=60";

function params(request: Request) {
  const u = new URL(request.url);
  return { tx: u.searchParams.get("tx"), run: u.searchParams.get("run") };
}

export async function pageResponse(request: Request, inspect: Inspect = inspectOnDiana): Promise<Response> {
  const { tx, run } = params(request);
  const v = await verifySurvivor(tx, run, inspect);
  return new Response(cardPage(v, tx), {
    status: v.ok ? 200 : v.status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": v.ok ? KEEP : v.status === 503 ? "no-store" : SHORT },
  });
}

type Font = { name: string; data: ArrayBuffer; weight: 400 | 600; style: "normal" };
let fonts: Promise<Font[]> | undefined;

async function readFont(file: string): Promise<ArrayBuffer> {
  const here = (() => {
    try {
      return fileURLToPath(new URL("../_fonts/", import.meta.url));
    } catch {
      return "";
    }
  })();
  const dirs = [here, join(process.cwd(), "api/_fonts"), join(process.cwd(), "apps/web/api/_fonts")].filter(Boolean);
  for (const d of dirs) {
    try {
      const b = await readFile(join(d, file));
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    } catch {
      /* try the next place */
    }
  }
  throw new Error(`font ${file} not found`);
}

function loadFonts(): Promise<Font[]> {
  fonts ??= Promise.all([
    readFont("pixelify-sans-latin-600-normal.woff").then((data) => ({ name: "Pixelify Sans", data, weight: 600 as const, style: "normal" as const })),
    readFont("ibm-plex-mono-latin-400-normal.woff").then((data) => ({ name: "IBM Plex Mono", data, weight: 400 as const, style: "normal" as const })),
    readFont("ibm-plex-mono-latin-600-normal.woff").then((data) => ({ name: "IBM Plex Mono", data, weight: 600 as const, style: "normal" as const })),
  ]).catch((e) => {
    fonts = undefined;
    throw e;
  });
  return fonts;
}

export async function imageResponse(request: Request, inspect: Inspect = inspectOnDiana): Promise<Response> {
  const { tx, run } = params(request);
  const v = await verifySurvivor(tx, run, inspect);
  if (!v.ok) {
    return new Response(`No survivor card: ${v.reason}.\n`, {
      status: v.status,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": v.status === 503 ? "no-store" : SHORT },
    });
  }
  const png = await renderPng(v);
  return new Response(png.slice().buffer as ArrayBuffer, { status: 200, headers: { "content-type": "image/png", "cache-control": KEEP } });
}
