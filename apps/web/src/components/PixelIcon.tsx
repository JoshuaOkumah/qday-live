import { ICONS, type IconName } from "../lib/pixel-art.js";

export { ICONS, type IconName };
export type Tone = "neutral" | "lime" | "orange" | "teal" | "muted" | "dark";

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
