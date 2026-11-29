import { useEffect, useState, type MouseEvent } from "react";
import { ICONS } from "./PixelIcon.js";

const SITE = "https://qday-live.vercel.app";
const SITE_SHORT = "qday-live.vercel.app";

// Design tokens (CLAUDE.md §7). Canvas can't read CSS variables, so the hex values are repeated here.
const C = { bg: "#090D0C", surface: "#151D19", slot: "#3A423D", safe: "#56613A", lime: "#D6FF5F", teal: "#55D9C2", text: "#E8EEE9", muted: "#89978D" };

export interface SurvivorCardProps {
  txHash: string;
  qorAddress: string;
  /** Set for a replay of a past run: the card then says "recorded run" and never "I survived". */
  recordedOn?: string;
}

const shortHash = (h: string) => `${h.slice(0, 8)}…${h.slice(-6)}`;
const shortAddr = (a: string) => `${a.slice(0, 10)}…${a.slice(-4)}`;

export function cardText({ txHash, recordedOn }: SurvivorCardProps) {
  const tx = shortHash(txHash);
  if (recordedOn) {
    return {
      alt: `Survivor card, recorded run from ${recordedOn}: a wallet survived Q-Day on QoreChain. Its transaction ${tx} carries a verified ML-DSA-87 signature. ${SITE_SHORT}`,
      post: `Watched a recorded run on Q-Day Live: a QoreChain wallet whose transaction carries a verified ML-DSA-87 post-quantum signature (${tx}). Try it yourself: ${SITE} #BuildBeforeQDay`,
    };
  }
  return {
    alt: `Survivor card: I survived Q-Day on QoreChain. My transaction ${tx} carries a verified ML-DSA-87 signature. ${SITE_SHORT}`,
    post: `I survived Q-Day on QoreChain: my wallet's transaction carries a verified ML-DSA-87 post-quantum signature (${tx}). Try it: ${SITE} #BuildBeforeQDay`,
  };
}

function pixelArt(ctx: CanvasRenderingContext2D, rows: readonly string[], x: number, y: number, scale: number, main: string) {
  rows.forEach((row, ry) =>
    [...row].forEach((ch, rx) => {
      if (ch === ".") return;
      ctx.fillStyle = ch === "k" ? C.bg : main;
      ctx.globalAlpha = ch === "b" ? 0.82 : 1;
      ctx.fillRect(x + rx * scale, y + ry * scale, scale, scale);
    }),
  );
  ctx.globalAlpha = 1;
}

/** Notched (pixel-stair) frame, like the app's .box. */
function notchedFrame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, n: number, colour: string, width: number) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x + 2 * n, y);
  ctx.lineTo(x + w - 2 * n, y);
  ctx.lineTo(x + w - 2 * n, y + n);
  ctx.lineTo(x + w - n, y + n);
  ctx.lineTo(x + w - n, y + 2 * n);
  ctx.lineTo(x + w, y + 2 * n);
  ctx.lineTo(x + w, y + h - 2 * n);
  ctx.lineTo(x + w - n, y + h - 2 * n);
  ctx.lineTo(x + w - n, y + h - n);
  ctx.lineTo(x + w - 2 * n, y + h - n);
  ctx.lineTo(x + w - 2 * n, y + h);
  ctx.lineTo(x + 2 * n, y + h);
  ctx.lineTo(x + 2 * n, y + h - n);
  ctx.lineTo(x + n, y + h - n);
  ctx.lineTo(x + n, y + h - 2 * n);
  ctx.lineTo(x, y + h - 2 * n);
  ctx.lineTo(x, y + 2 * n);
  ctx.lineTo(x + n, y + 2 * n);
  ctx.lineTo(x + n, y + n);
  ctx.lineTo(x + 2 * n, y + n);
  ctx.closePath();
  ctx.stroke();
}

async function drawCard(p: SurvivorCardProps): Promise<Blob> {
  await Promise.all([
    document.fonts.load('600 64px "Pixelify Sans"'),
    document.fonts.load('400 26px "IBM Plex Mono"'),
    document.fonts.load('600 26px "IBM Plex Mono"'),
  ]).catch(() => undefined);
  const W = 1200;
  const H = 630;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const pixel = (size: number, weight = 600) => `${weight} ${size}px "Pixelify Sans", monospace`;
  const mono = (size: number, weight = 400) => `${weight} ${size}px "IBM Plex Mono", monospace`;

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(232,238,233,0.05)";
  for (let y = 8; y < H; y += 16) for (let x = 8; x < W; x += 16) ctx.fillRect(x, y, 2, 2);

  notchedFrame(ctx, 14, 14, W - 28, H - 28, 6, C.slot, 6);
  // Header bar
  ctx.fillStyle = C.surface;
  ctx.fillRect(20, 20, W - 40, 70);
  pixelArt(ctx, ICONS["lock-closed"], 48, 34, 3, C.lime);
  ctx.fillStyle = C.text;
  ctx.font = pixel(32);
  ctx.textBaseline = "middle";
  ctx.fillText("q-day live", 96, 56);
  const tag = p.recordedOn ? `recorded run · ${p.recordedOn.toLowerCase()}` : "diana testnet";
  ctx.font = mono(22);
  const tw = ctx.measureText(tag).width;
  ctx.strokeStyle = C.teal;
  ctx.lineWidth = 2;
  if (p.recordedOn) ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.roundRect(W - 52 - tw - 32, 36, tw + 32, 40, 20);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = C.teal;
  ctx.fillText(tag, W - 52 - tw - 16, 57);

  // Badge in an olive item slot
  notchedFrame(ctx, 60, 130, 330, 420, 6, C.safe, 6);
  pixelArt(ctx, ICONS.badge, 99, 162, 21, C.lime);

  // Words
  ctx.textBaseline = "alphabetic";
  const x = 440;
  if (p.recordedOn) {
    ctx.fillStyle = C.teal;
    ctx.font = pixel(56);
    ctx.fillText("recorded run", x, 210);
    ctx.fillStyle = C.text;
    ctx.font = pixel(40);
    ctx.fillText("a wallet survived q-day", x, 272);
    ctx.fillText("on qorechain", x, 322);
  } else {
    ctx.fillStyle = C.lime;
    ctx.font = pixel(64);
    ctx.fillText("i survived q-day", x, 220);
    ctx.fillStyle = C.text;
    ctx.font = pixel(48);
    ctx.fillText("on qorechain", x, 286);
  }
  ctx.font = mono(26, 600);
  ctx.fillStyle = C.text;
  ctx.fillText(`tx ${shortHash(p.txHash)}`, x, 384);
  ctx.font = mono(22);
  ctx.fillStyle = C.muted;
  ctx.fillText("ML-DSA-87 signature verified · tier pqc", x, 424);
  ctx.fillText(shortAddr(p.qorAddress), x, 460);

  ctx.font = mono(26, 600);
  ctx.fillStyle = C.teal;
  ctx.fillText(SITE_SHORT, x, 536);
  ctx.font = mono(22);
  ctx.fillStyle = C.muted;
  ctx.fillText("#BuildBeforeQDay", x + ctx.measureText(SITE_SHORT).width + 160, 536);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("could not draw the card"))), "image/png"),
  );
}

/** Phones and tablets: the share sheet can hand X the image and the text together. */
function canShareImage(file: File): boolean {
  try {
    return window.matchMedia("(pointer: coarse)").matches && !!navigator.canShare?.({ files: [file] });
  } catch {
    return false;
  }
}

async function copyImage(blob: Blob): Promise<boolean> {
  try {
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) return false;
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return true;
  } catch {
    return false;
  }
}

export function SurvivorCard(props: SurvivorCardProps) {
  const { txHash, qorAddress, recordedOn } = props;
  const [card, setCard] = useState<{ blob: Blob; url: string } | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    let live = true;
    let url = "";
    void drawCard({ txHash, qorAddress, recordedOn })
      .then((blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        setCard({ blob, url });
      })
      .catch(() => live && setNote("Couldn't draw the card image in this browser; the post text still works."));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [txHash, qorAddress, recordedOn]);

  const text = cardText(props);
  const fileName = recordedOn ? "q-day-recorded-run.png" : "i-survived-q-day.png";
  const postUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(text.post)}`;

  // The link still works on its own (text only). With the image ready we do better:
  // phones get the share sheet with image + text; laptops get the image copied, then X opens to paste it.
  async function post(e: MouseEvent<HTMLAnchorElement>) {
    if (!card) return;
    e.preventDefault();
    const file = new File([card.blob], fileName, { type: "image/png" });
    if (canShareImage(file)) {
      try {
        await navigator.share({ files: [file], text: text.post });
        setNote("");
        return;
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
      }
    }
    const copied = await copyImage(card.blob);
    window.open(postUrl, "_blank", "noopener,noreferrer");
    setNote(
      copied
        ? "Image copied. In the X window, paste it into your post (Ctrl+V, or ⌘V on a Mac)."
        : "X opened with the text. To add the image, use download image, then attach it in X.",
    );
  }

  return (
    <figure className="survivorcard">
      {card ? (
        <img className="survivorcard__img" src={card.url} alt={text.alt} width={1200} height={630} />
      ) : (
        <div className="survivorcard__img survivorcard__img--loading" role="img" aria-label="drawing the survivor card" />
      )}
      <figcaption className="survivorcard__actions">
        <a className="btn px btn--wallet btn--small" href={postUrl} target="_blank" rel="noreferrer" onClick={post}>
          post on x
        </a>
        {card && (
          <a className="btn px btn--quiet btn--small" href={card.url} download={fileName}>
            download image
          </a>
        )}
      </figcaption>
      <p className="survivorcard__note muted" role="status">
        {note}
      </p>
    </figure>
  );
}
