import { createRoot } from "react-dom/client";
import "@fontsource/pixelify-sans/400.css";
import "@fontsource/pixelify-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/600.css";
import "../src/styles/tokens.css";
import "../src/styles/base.css";
import "../src/components/components.css";
import "../src/styles/app.css";
import "./cover.css";
import { PixelIcon } from "../src/components/PixelIcon.js";
import { ItemCell, ItemSlot, Pill } from "../src/components/ui.js";

/** The two vaults, as they end up after Acts 1 and 2. Same components and art as the app. */
function Cover() {
  return (
    <div className="cover console box">
      <header className="console__bar">
        <span className="console__logo">
          <PixelIcon name="lock-closed" tone="lime" size={22} />
          q-day live
        </span>
        <span className="console__meta">
          <Pill tone="teal">qorechain diana testnet</Pill>
        </span>
      </header>
      <div className="console__screen cover__screen">
        <h1 className="cover__title">watch a wallet get broken. then watch qorechain stop it.</h1>
        <div className="vaults cover__vaults">
          <ItemSlot
            title="classic wallet"
            items={<ItemCell icon="coin" tone="orange" count={0} label="coins left" alert />}
            status={
              <>
                <Pill tone="orange">lock 1 · opened</Pill>
                <Pill tone="orange">drained</Pill>
              </>
            }
          >
            <PixelIcon name="lock-open" tone="orange" size={120} />
          </ItemSlot>
          <ItemSlot
            title="qorechain wallet"
            variant="safe"
            badge
            status={
              <>
                <Pill tone="orange">lock 1 · key stolen</Pill>
                <Pill tone="lime">lock 2 · held</Pill>
              </>
            }
          >
            <PixelIcon name="lock-open" tone="orange" size={120} />
            <PixelIcon name="lock-closed" tone="lime" size={120} />
          </ItemSlot>
        </div>
        <p className="cover__foot mono">secp256k1 + ML-DSA-87 · real chain responses · Quantum Pass · #BuildBeforeQDay</p>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Cover />);
