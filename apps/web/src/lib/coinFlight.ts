import { ICONS } from "../components/PixelIcon.js";
import { prefersReducedMotion } from "./motion.js";

function coinSvg(colour: string): string {
  const rects: string[] = [];
  ICONS.coin.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === ".") return;
      const fill = ch === "k" ? "#090D0C" : colour;
      rects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}"${ch === "b" ? ' fill-opacity="0.82"' : ""}/>`);
    }),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 14" width="22" height="26" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${rects.join("")}</svg>`;
}

/**
 * Decorative: `count` coin sprites hop from one element to another in pixel steps.
 * Resolves when they land. Resolves immediately with reduced motion.
 * Only called AFTER the ledger has accepted the transfer it illustrates.
 */
export async function flyCoins(from: Element | null, to: Element | null, count: number): Promise<void> {
  if (!from || !to || prefersReducedMotion() || typeof document.body.animate !== "function") return;
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const svg = coinSvg("#FF704F");
  const flights: Promise<unknown>[] = [];
  for (let i = 0; i < count; i++) {
    const el = document.createElement("div");
    el.className = "flying-coin";
    el.innerHTML = svg;
    el.style.left = `${a.left + a.width / 2 - 11}px`;
    el.style.top = `${a.top + a.height / 2 - 13}px`;
    document.body.appendChild(el);
    const anim = el.animate(
      [
        { transform: "translate(0, 0)", opacity: 1 },
        { transform: `translate(${dx / 2}px, ${dy / 2 - 36}px)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${dx}px, ${dy}px)`, opacity: 0.9 },
      ],
      { duration: 520, delay: i * 110, easing: "steps(10, end)", fill: "forwards" },
    );
    flights.push(anim.finished.catch(() => {}).finally(() => el.remove()));
  }
  await Promise.all(flights);
}
