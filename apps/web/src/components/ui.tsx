import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { PixelIcon, type IconName, type Tone } from "./PixelIcon.js";
import { prefersReducedMotion } from "../lib/motion.js";

/* ---------- Pill ---------- */

export type PillTone = "neutral" | "lime" | "orange" | "teal" | "muted";

export function Pill({ tone = "neutral", children }: { tone?: PillTone; children: ReactNode }) {
  return <span className={`pill pill--${tone}`}>{children}</span>;
}

/* ---------- Button ---------- */

export type ButtonVariant = "primary" | "attack" | "wallet" | "quiet";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  small?: boolean;
  /** Pixel ▶ after the label (decorative). `blink` = subtle "press start" blink. */
  arrow?: boolean | "blink";
}

/** One lime `primary` per screen. `attack` is orange; `wallet` is off-white. */
export function Button({ variant = "quiet", small, arrow, className = "", type = "button", children, ...rest }: ButtonProps) {
  return (
    <button type={type} className={`btn px btn--${variant} ${small ? "btn--small" : ""} ${className}`} {...rest}>
      {children}
      {arrow && <span className={`btn__arrow ${arrow === "blink" ? "btn__arrow--blink" : ""}`} aria-hidden="true" />}
    </button>
  );
}

/* ---------- Console (game frame) + shake ---------- */

const ShakeCtx = createContext<() => void>(() => {});
/** Subtle screen shake. Does nothing with reduced motion. */
export const useShake = () => useContext(ShakeCtx);

export type ActBanner = { kind: "sim" | "live" | "recorded"; text: string };

export function GameFrame({ meta, banner, children }: { meta?: ReactNode; banner?: ActBanner; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const shake = useCallback(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    el.classList.remove("shake");
    void el.offsetWidth; // restart the animation
    el.classList.add("shake");
  }, []);
  return (
    <ShakeCtx.Provider value={shake}>
      <div ref={ref} className="console box" onAnimationEnd={(e) => e.currentTarget.classList.remove("shake")}>
        <header className="console__head">
        <div className="console__bar">
          <span className="console__logo">
            <PixelIcon name="lock-closed" tone="lime" size={18} />
            q-day live
          </span>
          {meta && <span className="console__meta">{meta}</span>}
        </div>
        {banner && (
          <p className={`actbanner actbanner--${banner.kind}`} role="note">
            <span className="actbanner__dot" aria-hidden="true" />
            {banner.text}
          </p>
        )}
        </header>
        <div className="console__screen">{children}</div>
      </div>
    </ShakeCtx.Provider>
  );
}

/* ---------- Inventory cell (item slot) ---------- */

export interface ItemSlotProps {
  title: string;
  /** `safe` = QoreChain olive frame. */
  variant?: "classic" | "safe";
  /** Round lime badge on top. Only pass true after a real "held" result. */
  badge?: boolean;
  /** Grey "unavailable" state. */
  dimmed?: boolean;
  /** Small item cells under the art (e.g. a coin stack). */
  items?: ReactNode;
  status?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function ItemSlot({ title, variant = "classic", badge, dimmed, items, status, children, className = "" }: ItemSlotProps) {
  return (
    <div className={`slot-wrap ${className}`}>
      {badge && (
        <span className="slot__badge">
          <PixelIcon name="badge" tone="dark" size={22} label="held" />
        </span>
      )}
      <section className={`slot box slot--${variant} ${dimmed ? "slot--dimmed" : ""}`} aria-label={title}>
        <div className="slot__inner box">
          <h2 className="slot__title">{title}</h2>
          <div className="slot__art">{children}</div>
          {items && <div className="slot__items">{items}</div>}
          {status && <div className="slot__status">{status}</div>}
        </div>
      </section>
    </div>
  );
}

/** Inventory sub-cell: an icon with a stack counter, e.g. coin ×100. */
export const ItemCell = forwardRef<HTMLSpanElement, { icon: IconName; tone?: Tone; count: number; label: string; alert?: boolean }>(
  function ItemCell({ icon, tone = "neutral", count, label, alert }, ref) {
    const [bump, setBump] = useState(false);
    const prev = useRef(count);
    useEffect(() => {
      if (prev.current !== count) {
        prev.current = count;
        setBump(true);
      }
    }, [count]);
    return (
      <span
        ref={ref}
        className={`itemcell box ${alert ? "itemcell--orange" : ""} ${bump ? "itemcell--bump" : ""}`}
        onAnimationEnd={() => setBump(false)}
        role="img"
        aria-label={`${label}: ${count}`}
      >
        <PixelIcon name={icon} tone={tone} size={22} />
        <span className="itemcell__count" aria-hidden="true">
          ×{count}
        </span>
      </span>
    );
  },
);

/* ---------- Panel ---------- */

export function Panel({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`panel box ${className}`} aria-label={title}>
      {title && <h2 className="panel__title">{title}</h2>}
      {children}
    </section>
  );
}

/* ---------- Evidence box ---------- */

export interface EvidenceBoxProps {
  /** e.g. "qorechain-diana", or "local simulation". */
  network: string;
  /** `simulated` uses a dotted grey frame so nothing local looks like chain evidence. */
  simulated?: boolean;
  /** The exact response, shown verbatim. */
  response?: unknown;
  txHash?: string;
  txUrl?: string;
  children?: ReactNode;
}

export function EvidenceBox({ network, simulated, response, txHash, txUrl, children }: EvidenceBoxProps) {
  return (
    <figure className={`evidence box ${simulated ? "evidence--simulated" : ""}`}>
      <figcaption className="evidence__head">
        <span>network: {network}</span>
        {simulated && <Pill tone="muted">simulation · not a blockchain</Pill>}
      </figcaption>
      {children}
      {response !== undefined && (
        <pre className="evidence__response px" tabIndex={0} aria-label="exact response">
          {typeof response === "string" ? response : JSON.stringify(response, bigintReplacer, 2)}
        </pre>
      )}
      {txHash && (
        <p className="evidence__tx break-all">
          tx:{" "}
          {txUrl ? (
            <a href={txUrl} target="_blank" rel="noreferrer">
              {txHash}
            </a>
          ) : (
            <span>{txHash}</span>
          )}
        </p>
      )}
    </figure>
  );
}

function bigintReplacer(_key: string, value: unknown): unknown {
  return typeof value === "bigint" ? value.toString() : value;
}

/* ---------- Segmented progress ---------- */

export function BlockProgress({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const on = Math.round((pct / 100) * 24);
  return (
    <div className="blocks box" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      {Array.from({ length: 24 }, (_, i) => (
        <i key={i} className={i < on ? "on" : ""} />
      ))}
    </div>
  );
}

/* ---------- Key digits: 8 hex tiles ---------- */

/**
 * While searching, tiles show the real lower bound of the search (keys below it are ruled out).
 * When found, tiles lock into the recovered key left to right (instantly with reduced motion).
 */
export function KeyDigits({ value, found }: { value: bigint; found: boolean }) {
  const text = value.toString(16).padStart(8, "0");
  const lastSearched = useRef(text);
  const [locked, setLocked] = useState(found && prefersReducedMotion() ? 8 : 0);
  useEffect(() => {
    if (!found) {
      lastSearched.current = text;
      setLocked(0);
      return;
    }
    if (prefersReducedMotion()) {
      setLocked(8);
      return;
    }
    let i = 0;
    const id = setInterval(() => {
      i++;
      setLocked(i);
      if (i >= 8) clearInterval(id);
    }, 70);
    return () => clearInterval(id);
  }, [found, text]);
  const shown = found ? [...text].map((d, i) => (i < locked ? d : lastSearched.current[i] ?? "0")) : [...text];
  return (
    <span className={`digits ${found ? "" : "digits--searching"}`}>
      <span className="visually-hidden">0x{text}</span>
      <span className="digits__prefix" aria-hidden="true">
        0x
      </span>
      {shown.map((d, i) => (
        <span key={i} className={`digit px ${found && i < locked ? "digit--locked" : ""}`} aria-hidden="true">
          {d}
        </span>
      ))}
    </span>
  );
}

/* ---------- Pixel spinner ---------- */

export function PixelSpinner({ label }: { label: string }) {
  return (
    <span className="spinner" role="status">
      <span className="spinner__dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span>{label}</span>
    </span>
  );
}

/* ---------- Act nav ---------- */

export type ActId = "intro" | "act1" | "act2" | "act3";

const ACTS: { id: Exclude<ActId, "intro">; label: string }[] = [
  { id: "act1", label: "1 · break" },
  { id: "act2", label: "2 · try" },
  { id: "act3", label: "3 · protect" },
];

export function ActNav({ current, onSelect }: { current: ActId; onSelect: (id: ActId) => void }) {
  return (
    <nav className="actnav box" aria-label="acts">
      <ol>
        {ACTS.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              className="actnav__item px"
              aria-current={current === a.id ? "step" : undefined}
              onClick={() => onSelect(a.id)}
            >
              {a.label}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* ---------- Stepper: break → try → protect, ticks for finished acts ---------- */

const STEPS: { id: Exclude<ActId, "intro">; label: string }[] = [
  { id: "act1", label: "break" },
  { id: "act2", label: "try" },
  { id: "act3", label: "protect" },
];

export function Stepper({ current, done }: { current: ActId; done: ReadonlySet<string> }) {
  return (
    <ol className="stepper" aria-label="progress">
      {STEPS.map((s, i) => (
        <li
          key={s.id}
          className={`stepper__step ${current === s.id ? "is-current" : ""} ${done.has(s.id) ? "is-done" : ""}`}
          aria-current={current === s.id ? "step" : undefined}
        >
          {i > 0 && (
            <span className="stepper__arrow" aria-hidden="true">
              →
            </span>
          )}
          {done.has(s.id) && (
            <span className="stepper__tick" aria-hidden="true">
              ✓
            </span>
          )}
          {s.label}
          {done.has(s.id) && <span className="visually-hidden"> (done)</span>}
        </li>
      ))}
    </ol>
  );
}
