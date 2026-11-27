/**
 * The five pixel-art pieces (CLAUDE.md §7), drawn on a 12×14 grid.
 * Legend: o = outline/main colour, b = fill, k = detail (drawn in the page background colour).
 */
export type IconName = "lock-closed" | "lock-open" | "key" | "coin" | "badge";
export type Tone = "neutral" | "lime" | "orange" | "teal" | "muted" | "dark";

// prettier-ignore
export const ICONS: Record<IconName, readonly string[]> = {
  "lock-closed": [
    "............",
    "...oooooo...",
    "..oo....oo..",
    "..o......o..",
    "..o......o..",
    ".bbbbbbbbbb.",
    ".bbbbbbbbbb.",
    ".bbbbkkbbbb.",
    ".bbbbkkbbbb.",
    ".bbbbbkbbbb.",
    ".bbbbbkbbbb.",
    ".bbbbbbbbbb.",
    ".bbbbbbbbbb.",
    "............",
  ],
  "lock-open": [
    "...oooooo...",
    "..oo....oo..",
    "..o......o..",
    ".........o..",
    ".........o..",
    ".bbbbbbbbbb.",
    ".bbbbbbbbbb.",
    ".bbbbkkbbbb.",
    ".bbbbkkbbbb.",
    ".bbbbbkbbbb.",
    ".bbbbbkbbbb.",
    ".bbbbbbbbbb.",
    ".bbbbbbbbbb.",
    "............",
  ],
  key: [
    "............",
    "....oooo....",
    "...o....o...",
    "...o....o...",
    "...o....o...",
    "....oooo....",
    ".....oo.....",
    ".....oo.....",
    ".....oooo...",
    ".....oo.....",
    ".....ooo....",
    ".....oo.....",
    ".....oo.....",
    "............",
  ],
  coin: [
    "............",
    "....oooo....",
    "..oobbbboo..",
    ".obbbbbbbbo.",
    ".obbbkkkbbo.",
    "obbbkbbbbbbo",
    "obbbkbbbbbbo",
    "obbbkbbbbbbo",
    "obbbkbbbbbbo",
    ".obbbkkkbbo.",
    ".obbbbbbbbo.",
    "..oobbbboo..",
    "....oooo....",
    "............",
  ],
  badge: [
    "....oooo....",
    "..oobbbboo..",
    ".obbbbbbbbo.",
    ".obbbbbbkbo.",
    "obbbbbbkbbbo",
    "obkbbbbkbbbo",
    "obbkbbkbbbbo",
    "obbbkkbbbbbo",
    ".obbbbbbbbo.",
    "..oobbbboo..",
    "...oooooo...",
    "..oo....oo..",
    ".oo......oo.",
    "............",
  ],
};

const TONE_COLOUR: Record<Tone, string> = {
  neutral: "var(--text)",
  lime: "var(--lime)",
  orange: "var(--orange)",
  teal: "var(--teal)",
  muted: "var(--muted)",
  dark: "var(--bg)",
};

export interface PixelIconProps {
  name: IconName;
  tone?: Tone;
  /** Rendered width in px (height keeps the 12:14 ratio). */
  size?: number;
  /** Accessible label; omit for decorative icons. */
  label?: string;
  className?: string;
}

export function PixelIcon({ name, tone = "neutral", size = 48, label, className }: PixelIconProps) {
  const rows = ICONS[name];
  const main = TONE_COLOUR[tone];
  const rects: JSX.Element[] = [];
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === ".") return;
      const fill = ch === "k" ? (tone === "dark" ? "var(--lime)" : "var(--bg)") : main;
      const opacity = ch === "b" ? 0.82 : 1;
      rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={fill} fillOpacity={opacity} />);
    });
  });
  return (
    <svg
      className={className}
      viewBox="0 0 12 14"
      width={size}
      height={(size * 14) / 12}
      shapeRendering="crispEdges"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      {rects}
    </svg>
  );
}
