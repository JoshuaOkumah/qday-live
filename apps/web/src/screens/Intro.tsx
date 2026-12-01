import { DemoVideo, VIDEO_LENGTH, VIDEO_URL } from "../components/DemoVideo.js";
import { PixelIcon } from "../components/PixelIcon.js";
import { SurvivorCount } from "../components/SurvivorCount.js";
import { Term } from "../components/Term.js";
import { WalletCheck } from "../components/WalletCheck.js";
import { Button, ItemSlot, Panel, Pill } from "../components/ui.js";
import { useFocusOnMount } from "../lib/focus.js";

const REPO = "https://github.com/JoshuaOkumah/qday-live";
const EVIDENCE = `${REPO}/blob/main/docs/onchain-evidence.md`;
const REST = "https://api-testnet.qore.host";

/** Real, checkable records (docs/onchain-evidence.md). */
const PROOF = {
  contract: "0x5052F70e70b69B88906A9C3870c0b5B06E87f29a",
  deployTx: "0x8c9865dfed401fafab6abb7b3562060dac7f949bcb10fd33da48b3d65d990fc5",
  hybridTx: "F699BE1BF3104956D8F2792A82EAD4E9F4E9F97AC7B7FD5DAEEC760C5B660EDD",
  windowTx: "A560A3A82A9549250E7E86D4D14848AD36B5684E303E7CD20E11D0BD02071DF3",
  demo: "qor1zd093y0y6lglcv05pvrfxcvjp7zc58xzl9yf0s",
  swapRefusedTx: "C7B6539C4FDDF71C35F1D853402F8C94AB66F2F7689D041EC11AD4A044E9F861",
  takeoverTx: "A2E3C34E6B7EC30641985ACE2C629A156019323245E9EB7396B77FF1B2D81E07",
};

const short = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;

export function Intro({ onStart, onProtect }: { onStart: () => void; onProtect?: () => void }) {
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  return (
    <main className="intro">
      {/* First screen: fits a phone without scrolling. */}
      <section className="hero" aria-labelledby="hero-title">
        <div className="vaults vaults--hero">
          <ItemSlot title="classic wallet" status={<Pill tone="neutral">1 lock</Pill>}>
            <PixelIcon name="lock-closed" size={112} label="one lock" />
          </ItemSlot>
          <ItemSlot title="qorechain wallet" variant="safe" status={<Pill tone="neutral">2 locks</Pill>}>
            <PixelIcon name="lock-closed" size={112} label="classic lock" />
            <PixelIcon name="lock-closed" tone="lime" size={112} label="post-quantum lock" />
          </ItemSlot>
        </div>
        <h1 id="hero-title" ref={headingRef} tabIndex={-1}>
          watch a wallet get broken. then watch qorechain stop it.
        </h1>
        <div className="intro__start">
          <Button variant="primary" arrow="blink" onClick={onStart}>
            start
          </Button>
          <p className="muted intro__note">takes 2 minutes · no wallet needed until act 3</p>
        </div>
      </section>

      <section className="landing" aria-labelledby="what-title">
        <h2 id="what-title">what is q-day?</h2>
        <ul className="lines">
          <li>Q-Day is the day a quantum computer gets big enough to break the signatures that protect most crypto wallets.</li>
          <li>Your public key is already on-chain, so from that day anyone could work backwards from it to your private key.</li>
          <li>No such computer exists yet, and nobody knows when one will. Keys published today stay public.</li>
        </ul>
      </section>

      <section className="landing" aria-labelledby="how-title">
        <h2 id="how-title">how it works</h2>
        <ol className="howcards">
          <li>
            <ItemSlot title="1 · break" status={<Pill tone="muted">local simulation</Pill>}>
              <PixelIcon name="lock-open" tone="orange" size={64} label="broken lock" />
            </ItemSlot>
            <p>Watch a wallet on a deliberately tiny curve get its key recovered and drained, right in your browser.</p>
          </li>
          <li>
            <ItemSlot title="2 · try" variant="safe" status={<Pill tone="teal">live · diana testnet</Pill>}>
              <PixelIcon name="lock-closed" tone="lime" size={64} label="lock holds" />
            </ItemSlot>
            <p>
              The thief takes the classic key to QoreChain&rsquo;s real testnet. Without a second lock, they add their own; with
              one, the chain refuses.
            </p>
          </li>
          <li>
            <ItemSlot title="3 · protect" variant="safe" status={<Pill tone="teal">live · diana testnet</Pill>}>
              <PixelIcon name="badge" tone="lime" size={64} label="survived badge" />
            </ItemSlot>
            <p>
              Send 0.000001 QOR to yourself with QoreX, signed with your classic key and an <Term name="ML-DSA-87" /> key.
            </p>
          </li>
        </ol>
      </section>

      <section className="landing" aria-labelledby="real-title">
        <h2 id="real-title">what&rsquo;s real</h2>
        <dl className="realgrid">
          <div className="realgrid__item realgrid__item--sim">
            <dt>act 1 · simulation</dt>
            <dd>A toy-key wallet in your browser. Real ECDSA maths on a 32-bit curve; nothing touches a network.</dd>
          </div>
          <div className="realgrid__item realgrid__item--live">
            <dt>acts 2–3 · real</dt>
            <dd>Real transactions on QoreChain&rsquo;s Diana testnet. Every result is the chain&rsquo;s own reply, with its hash.</dd>
          </div>
        </dl>
      </section>

      <section className="landing" aria-labelledby="video-title">
        <h2 id="video-title">watch the demo</h2>
        <DemoVideo />
      </section>

      <div className="landing">
        <WalletCheck onProtect={onProtect} readUrl />
      </div>

      <section className="landing" aria-labelledby="proof-title">
        <h2 id="proof-title">proof</h2>
        <Panel title="on diana testnet">
          <dl className="kv">
            <dt>survivor registry</dt>
            <dd className="mono break-all">
              {PROOF.contract}
              <span className="proof-hint">The contract on Diana&rsquo;s EVM that lists every wallet our server verified.</span>
            </dd>
            <dt>its deploy tx (evm)</dt>
            <dd className="mono break-all">
              {short(PROOF.deployTx)}
              <span className="proof-hint">The transaction that created that contract.</span>
            </dd>
            <dt>hybrid tx via qorex</dt>
            <dd className="mono break-all">
              <a href={`${REST}/cosmos/tx/v1beta1/txs/${PROOF.hybridTx}`} target="_blank" rel="noreferrer">
                {short(PROOF.hybridTx)}
              </a>
              <span className="proof-hint">
                Look for &ldquo;code&rdquo;: 0 and, under extension_options, /qorechain.pqc.v1.PQCHybridSignature: the second,
                post-quantum signature.
              </span>
            </dd>
            <dt>evm window (hybrid)</dt>
            <dd className="mono break-all">
              <a href={`${REST}/cosmos/tx/v1beta1/txs/${PROOF.windowTx}`} target="_blank" rel="noreferrer">
                {short(PROOF.windowTx)}
              </a>
              <span className="proof-hint">
                Look for MsgOpenEVMWindow carrying the same PQCHybridSignature: even opening the EVM lane takes both keys.
              </span>
            </dd>
            <dt>act 2 demo account</dt>
            <dd className="mono break-all">
              <a href={`${REST}/qorechain/pqc/v1/account/${PROOF.demo}`} target="_blank" rel="noreferrer">
                {short(PROOF.demo)}
              </a>
              <span className="proof-hint">
                Look for &ldquo;found&rdquo;: true and &ldquo;algorithm_name&rdquo;: &ldquo;dilithium5&rdquo;: its registered
                ML-DSA-87 key.
              </span>
            </dd>
            <dt>act 2 · key swap refused</dt>
            <dd className="mono break-all">
              code 234 · pqc · {short(PROOF.swapRefusedTx)}
              <span className="proof-hint">
                The thief&rsquo;s classic-signed key swap on the protected account. Refused before any block, so there is no
                chain page for it; Diana&rsquo;s exact reply is in the evidence doc.
              </span>
            </dd>
            <dt>act 2 · unprotected account taken</dt>
            <dd className="mono break-all">
              <a href={`${REST}/cosmos/tx/v1beta1/txs/${PROOF.takeoverTx}`} target="_blank" rel="noreferrer">
                {short(PROOF.takeoverTx)}
              </a>
              <span className="proof-hint">
                Look for MsgRegisterPQCKeyV2 with &ldquo;code&rdquo;: 0 and no PQCHybridSignature: the thief&rsquo;s key, registered
                with the classic signature alone on an account that had no second lock.
              </span>
            </dd>
          </dl>
          <p className="landing__more">
            Every hash, address and verbatim reply:{" "}
            <a className="mono" href={EVIDENCE} target="_blank" rel="noreferrer">
              docs/onchain-evidence.md
            </a>
          </p>
          <SurvivorCount />
        </Panel>
      </section>

      <div className="intro__start intro__start--again">
        <Button variant="primary" arrow onClick={onStart}>
          start
        </Button>
        <p className="muted intro__note">takes 2 minutes · no wallet needed until act 3</p>
      </div>

      <footer className="landing__footer mono">
        <p>Build Before Q-Day · Quantum Pass</p>
        <p>
          <a href={REPO} target="_blank" rel="noreferrer">
            github.com/JoshuaOkumah/qday-live
          </a>{" "}
          ·{" "}
          <a href={VIDEO_URL} target="_blank" rel="noreferrer">
            demo video ({VIDEO_LENGTH})
          </a>
        </p>
        <p>made by Joshua, student at FUTO</p>
      </footer>
    </main>
  );
}
