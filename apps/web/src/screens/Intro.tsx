import { PixelIcon } from "../components/PixelIcon.js";
import { SurvivorCount } from "../components/SurvivorCount.js";
import { Button, ItemSlot, Pill } from "../components/ui.js";
import { useFocusOnMount } from "../lib/focus.js";

export function Intro({ onStart }: { onStart: () => void }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main className="intro">
      <p className="intro__kicker mono">a 2-minute demo · 3 acts</p>
      <h1 ref={headingRef} tabIndex={-1}>
        watch a wallet get broken. then watch qorechain stop it.
      </h1>
      <p className="intro__lede">
        Most crypto wallets have one lock. A big enough quantum computer could pick it. QoreChain adds a second one.
      </p>

      <div className="vaults vaults--hero">
        <ItemSlot title="classic wallet" status={<Pill tone="neutral">1 lock</Pill>}>
          <PixelIcon name="lock-closed" size={112} label="one lock" />
        </ItemSlot>
        <ItemSlot title="qorechain wallet" variant="safe" status={<Pill tone="neutral">2 locks</Pill>}>
          <PixelIcon name="lock-closed" size={112} label="classic lock" />
          <PixelIcon name="lock-closed" tone="lime" size={112} label="post-quantum lock" />
        </ItemSlot>
      </div>

      <div className="intro__start">
        <Button variant="primary" arrow="blink" onClick={onStart}>
          start
        </Button>
        <p className="muted intro__note">
          Act 1 runs in your browser. Acts 2 and 3 use QoreChain&rsquo;s real testnet.
        </p>
        <SurvivorCount />
      </div>
    </main>
  );
}
