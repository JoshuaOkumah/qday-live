import type { ButtonHTMLAttributes, ReactNode } from "react";
import { PixelIcon } from "./PixelIcon.js";

/* ---------- Pill ---------- */

export type PillTone = "neutral" | "lime" | "orange" | "teal" | "muted";

export function Pill({ tone = "neutral", children }: { tone?: PillTone; children: ReactNode }) {
  return <span className={`pill pill--${tone}`}>{children}</span>;
}

/* ---------- Button ---------- */

export type ButtonVariant = "primary" | "attack" | "wallet" | "quiet";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

/** One lime `primary` per screen. `attack` is orange; `wallet` is off-white. */
export function Button({ variant = "quiet", className = "", type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={`btn btn--${variant} ${className}`} {...rest} />;
}

/* ---------- Item slot ---------- */

export interface ItemSlotProps {
  title: string;
  /** `safe` = QoreChain olive frame. */
  variant?: "classic" | "safe";
  /** Round lime badge on top. Only pass true after a real "held" result. */
  badge?: boolean;
  /** Grey "unavailable" state. */
  dimmed?: boolean;
  status?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function ItemSlot({ title, variant = "classic", badge, dimmed, status, children, className = "" }: ItemSlotProps) {
  return (
    <section className={`slot slot--${variant} ${dimmed ? "slot--dimmed" : ""} ${className}`} aria-label={title}>
      {badge && (
        <span className="slot__badge">
          <PixelIcon name="badge" tone="dark" size={22} label="held" />
        </span>
      )}
      <div className="slot__inner">
        <h3 className="slot__title">{title}</h3>
        <div className="slot__art">{children}</div>
        {status && <div className="slot__status">{status}</div>}
      </div>
    </section>
  );
}

/* ---------- Evidence box ---------- */

export interface EvidenceBoxProps {
  /** e.g. "qorechain-diana", or "local simulation". */
  network: string;
  /** `simulated` uses a muted dashed frame so nothing local looks like chain evidence. */
  simulated?: boolean;
  /** The exact response, shown verbatim. */
  response?: unknown;
  txHash?: string;
  txUrl?: string;
  children?: ReactNode;
}

export function EvidenceBox({ network, simulated, response, txHash, txUrl, children }: EvidenceBoxProps) {
  return (
    <figure className={`evidence ${simulated ? "evidence--simulated" : ""}`}>
      <figcaption className="evidence__head">
        <span>network: {network}</span>
        {simulated && <span className="evidence__tag">simulation · not a blockchain</span>}
      </figcaption>
      {children}
      {response !== undefined && (
        <pre className="evidence__response" tabIndex={0} aria-label="exact response">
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
    <nav className="actnav" aria-label="acts">
      <ol>
        {ACTS.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              className="actnav__item"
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
