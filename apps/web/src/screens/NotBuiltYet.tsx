import { useFocusOnMount } from "../lib/focus.js";

const COPY = {
  act2: {
    title: "act 2 · try it on qorechain",
    body: "The same attack, sent to QoreChain's real Diana testnet. This act isn't built yet, so nothing is sent and there is no result to show.",
  },
  act3: {
    title: "act 3 · protect yourself",
    body: "Connect QoreX and send one hybrid-signed transaction to yourself. This act isn't built yet, so nothing is sent and there is no result to show.",
  },
} as const;

export function NotBuiltYet({ act }: { act: keyof typeof COPY }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main className="page">
      <h1 ref={headingRef} tabIndex={-1}>
        {COPY[act].title}
      </h1>
      <p>{COPY[act].body}</p>
    </main>
  );
}
