import { useId, useState, type ReactNode } from "react";

/** One-line plain meanings, shown on tap. */
export const GLOSSARY = {
  "ML-DSA-87":
    "A post-quantum signature standard (NIST FIPS 204, also called Dilithium-5). Shor's algorithm doesn't break it.",
  "EVM window":
    "A short, limited permission, signed with both keys, that lets an account send Ethereum-style (EVM) transactions on QoreChain.",
} as const;

export type TermName = keyof typeof GLOSSARY;

/** A tappable term: tap to show its one-line meaning right after it. */
export function Term({ name, children }: { name: TermName; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button type="button" className="term" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        {children ?? name}
      </button>
      <span id={id} className="term__def" hidden={!open}>
        {" "}
        ({GLOSSARY[name]})
      </span>
    </>
  );
}

const TERM_RE = /(ML-DSA-87|EVM window)/g;

/** Wrap known terms in a piece of our own UI text. */
export function withTerms(text: string): ReactNode {
  const parts = text.split(TERM_RE);
  if (parts.length === 1) return text;
  return parts.map((p, i) => (p === "ML-DSA-87" || p === "EVM window" ? <Term key={i} name={p} /> : p));
}
