import { PixelIcon } from "../components/PixelIcon.js";
import { Button, ItemSlot, Pill } from "../components/ui.js";
import { useFocusOnMount } from "../lib/focus.js";

export function Intro({ onStart }: { onStart: () => void }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main className="page intro">
      <h1 ref={headingRef} tabIndex={-1}>
        watch a wallet get broken. then watch qorechain stop it.
      </h1>
      <p className="muted intro__lede">
        Most crypto wallets have one lock. A big enough quantum computer could pick it. QoreChain adds a second
        lock. Three short acts: the first runs in your browser, the other two on QoreChain&rsquo;s real testnet.
      </p>

      <div className="vaults">
        <ItemSlot title="classic wallet" status={<Pill tone="neutral">1 lock</Pill>}>
          <PixelIcon name="lock-closed" size={56} />
        </ItemSlot>
        <ItemSlot title="qorechain wallet" variant="safe" status={<Pill tone="neutral">2 locks</Pill>}>
          <PixelIcon name="lock-closed" size={56} />
          <PixelIcon name="lock-closed" tone="lime" size={56} />
        </ItemSlot>
      </div>

      <div className="actions">
        <Button variant="primary" onClick={onStart}>
          start
        </Button>
      </div>
    </main>
  );
}
