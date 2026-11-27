import { Dialogue } from "../components/Dialogue.js";
import { PixelIcon } from "../components/PixelIcon.js";
import { ItemSlot, Pill } from "../components/ui.js";
import { useFocusOnMount } from "../lib/focus.js";

const COPY = {
  act2: {
    title: "act 2 · try it on qorechain",
    line: "The same attack, sent to QoreChain's real Diana testnet. This act isn't built yet, so nothing is sent and there is no result to show.",
  },
  act3: {
    title: "act 3 · protect yourself",
    line: "Connect QoreX and send one hybrid-signed transaction to yourself. This act isn't built yet, so nothing is sent and there is no result to show.",
  },
} as const;

export function NotBuiltYet({ act }: { act: keyof typeof COPY }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main>
      <h1 ref={headingRef} tabIndex={-1}>
        {COPY[act].title}
      </h1>
      <div className="vaults vaults--single">
        <ItemSlot title="qorechain wallet" variant="safe" dimmed status={<Pill tone="muted">coming soon</Pill>}>
          <PixelIcon name="lock-closed" size={80} tone="muted" />
          <PixelIcon name="lock-closed" size={80} tone="muted" />
        </ItemSlot>
      </div>
      <Dialogue key={act} lines={[COPY[act].line]} />
    </main>
  );
}
