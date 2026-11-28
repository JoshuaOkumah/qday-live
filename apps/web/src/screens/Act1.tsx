import { useEffect, useRef, useState } from "react";
import {
  TOY_CURVE as C,
  SimulatedLedger,
  addressOf,
  generateKeyPair,
  publicKeyFromAddress,
  recoverPrivateKeyAsync,
  signTransfer,
  type BsgsProgress,
  type SubmitResult,
} from "@qday/ecc-lab";
import { Dialogue } from "../components/Dialogue.js";
import { PixelIcon } from "../components/PixelIcon.js";
import {
  BlockProgress,
  Button,
  EvidenceBox,
  ItemCell,
  ItemSlot,
  KeyDigits,
  Panel,
  Pill,
  useShake,
} from "../components/ui.js";
import { flyCoins } from "../lib/coinFlight.js";
import { useFocusOnMount } from "../lib/focus.js";
import { hex, num } from "../lib/format.js";
import { nextFrame, sleep, useReducedMotion } from "../lib/motion.js";

const START_BALANCE = 100;
const COIN_VALUE = 10; // one flying coin sprite = 10 demo coins
const FORGED_TRANSFERS = 5;
const FORGED_AMOUNT = START_BALANCE / FORGED_TRANSFERS;

type Stage = "empty" | "ready" | "recovering" | "recovered" | "draining" | "drained" | "error";

interface Wallet {
  privateKey: bigint;
  address: string;
  attackerAddress: string;
}

interface Recovered {
  privateKey: bigint;
  babySteps: number;
  giantSteps: number;
  computeMs: number;
}

interface LogRow {
  label: string;
  amount: number;
  result: SubmitResult;
}

export const ACT1_CAPTION =
  "A laptop can only do this because the key is tiny. At real size this needs Shor's algorithm on a large quantum computer.";

const STORY: Record<Stage, string[]> = {
  empty: [
    "This is a classic wallet: one lock, one key. Most crypto wallets work like this today.",
    "Let's make a real one, right here in your browser, on a deliberately tiny curve.",
    "It gets 100 demo coins on a simulated ledger. No real money, no network.",
  ],
  ready: [
    "Your address is public. Anyone can see it. On this curve, your address is your public key.",
    "The attacker copies it, then works backwards to your private key.",
  ],
  recovering: [
    "Searching. Every number on this screen is the real state of the search, not an animation.",
  ],
  recovered: [
    "Found it. The recovered key matches yours, digit for digit.",
    "Now the attacker can sign transfers that look exactly like yours.",
  ],
  draining: [
    "First a control: the same transfer with a tampered signature. Then five forged transfers.",
  ],
  drained: [
    "The ledger accepted every forged transfer. Each one carried a valid signature for your key.",
    "It refused the tampered one, so it is checking. It just can't tell you apart from someone holding your key.",
    "Next: the same attack against a wallet with two locks, on QoreChain's real testnet.",
  ],
  error: ["Something went wrong in your browser, so there is no result to show. Nothing was sent anywhere."],
};

export function Act1({ onNext, onDone }: { onNext: () => void; onDone?: () => void }) {
  const reducedMotion = useReducedMotion();
  const shake = useShake();
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const ledgerRef = useRef<SimulatedLedger | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const walletCoinsRef = useRef<HTMLSpanElement>(null);
  const attackerCoinsRef = useRef<HTMLSpanElement>(null);

  const [stage, setStage] = useState<Stage>("empty");
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [progress, setProgress] = useState<BsgsProgress | null>(null);
  const [recovered, setRecovered] = useState<Recovered | null>(null);
  const [log, setLog] = useState<LogRow[]>([]);
  const [balance, setBalance] = useState(0);
  const [attackerBalance, setAttackerBalance] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showMaths, setShowMaths] = useState(false);

  useEffect(() => () => abortRef.current?.abort(), []);

  function createWallet() {
    abortRef.current?.abort();
    const owner = generateKeyPair(C);
    const attacker = generateKeyPair(C);
    const address = addressOf(C, owner.publicKey);
    const ledger = new SimulatedLedger(C);
    ledger.credit(address, START_BALANCE);
    ledgerRef.current = ledger;
    setWallet({ privateKey: owner.privateKey, address, attackerAddress: addressOf(C, attacker.publicKey) });
    setBalance(ledger.balanceOf(address));
    setAttackerBalance(0);
    setProgress(null);
    setRecovered(null);
    setLog([]);
    setError(null);
    setStage("ready");
    setAnnouncement(`Wallet created with ${START_BALANCE} demo coins.`);
  }

  async function recoverKey() {
    if (!wallet) return;
    const ac = new AbortController();
    abortRef.current = ac;
    setProgress(null);
    setStage("recovering");
    setAnnouncement("Attack started. Recovering the private key from the public address.");
    try {
      // The attacker starts from the public address only.
      const publicKey = publicKeyFromAddress(C, wallet.address);
      const result = await recoverPrivateKeyAsync(C, publicKey, setProgress, {
        signal: ac.signal,
        // Paced one chunk per animation frame so you can watch it. The compute time shown is real.
        progressEvery: reducedMotion ? 16384 : 512,
        pause: reducedMotion ? undefined : nextFrame,
      });
      setRecovered(result);
      setStage("recovered");
      shake();
      setAnnouncement(`Private key recovered: ${hex(result.privateKey)}. It matches the owner's key.`);
    } catch (e) {
      if (ac.signal.aborted) return;
      setError(e instanceof Error ? e.message : String(e));
      setStage("error");
    }
  }

  async function drain() {
    const ledger = ledgerRef.current;
    if (!wallet || !recovered || !ledger) return;
    const ac = new AbortController();
    abortRef.current = ac;
    setStage("draining");
    const rows: LogRow[] = [];
    const push = (row: LogRow) => {
      rows.push(row);
      setLog([...rows]);
      setBalance(ledger.balanceOf(wallet.address));
      setAttackerBalance(ledger.balanceOf(wallet.attackerAddress));
    };
    const pace = () => (reducedMotion ? Promise.resolve() : sleep(300));
    const transfer = () => ({
      from: wallet.address,
      to: wallet.attackerAddress,
      amount: FORGED_AMOUNT,
      nonce: ledger.nonceOf(wallet.address),
    });

    try {
      // Control check: the ledger really verifies signatures, so a tampered one is refused.
      const probe = await signTransfer(C, transfer(), recovered.privateKey);
      const tampered = { ...probe, signature: { r: probe.signature.r, s: (probe.signature.s % (C.n - 1n)) + 1n } };
      push({ label: "control · tampered signature", amount: FORGED_AMOUNT, result: await ledger.submit(tampered) });
      await pace();

      for (let i = 1; i <= FORGED_TRANSFERS; i++) {
        if (ac.signal.aborted) return;
        const result = await ledger.submit(await signTransfer(C, transfer(), recovered.privateKey));
        // Coins fly only after the ledger has accepted the transfer.
        if (result.accepted) await flyCoins(walletCoinsRef.current, attackerCoinsRef.current, FORGED_AMOUNT / COIN_VALUE);
        push({ label: `forged ${i}/${FORGED_TRANSFERS}`, amount: FORGED_AMOUNT, result });
        setAnnouncement(`Forged transfer ${i}: ${result.accepted ? "accepted" : `rejected, ${result.reason}`}.`);
        await pace();
      }
    } catch (e) {
      if (ac.signal.aborted) return;
      setError(e instanceof Error ? e.message : String(e));
      setStage("error");
      return;
    }
    setStage("drained");
    onDone?.();
    setAnnouncement(`Wallet balance is now ${ledger.balanceOf(wallet.address)}. Every forged transfer was accepted.`);
  }

  const lockOpen = recovered !== null;
  const drained = wallet !== null && balance === 0 && log.length > 0;
  const lastResult = log.at(-1)?.result;

  return (
    <main className="act1">
      <h1 ref={headingRef} tabIndex={-1}>
        act 1 · break a wallet
      </h1>

      <div className="stage">
        <div className="vaults">
          <ItemSlot
            title="classic wallet"
            items={
              <ItemCell ref={walletCoinsRef} icon="coin" count={wallet ? balance : 0} label="demo coins in wallet" alert={drained} />
            }
            status={
              wallet ? (
                <>
                  <Pill tone={lockOpen ? "orange" : "neutral"}>lock 1 · {lockOpen ? "opened" : "closed"}</Pill>
                  {drained && <Pill tone="orange">drained</Pill>}
                </>
              ) : (
                <Pill tone="muted">no wallet yet</Pill>
              )
            }
          >
            <span className={`lock ${lockOpen ? "lock--popped" : ""}`}>
              <PixelIcon
                name={lockOpen ? "lock-open" : "lock-closed"}
                tone={lockOpen ? "orange" : wallet ? "neutral" : "muted"}
                size={96}
                label={lockOpen ? "lock opened" : "lock closed"}
              />
            </span>
          </ItemSlot>

          <ItemSlot
            title="attacker"
            items={
              <ItemCell
                ref={attackerCoinsRef}
                icon="coin"
                tone={attackerBalance > 0 ? "orange" : "muted"}
                count={attackerBalance}
                label="demo coins taken by attacker"
                alert={attackerBalance > 0}
              />
            }
            status={<Pill tone={recovered ? "orange" : "muted"}>{recovered ? "has your private key" : "has your address"}</Pill>}
          >
            <PixelIcon name="key" tone={recovered ? "orange" : "muted"} size={96} label={recovered ? "stolen key" : "no key yet"} />
          </ItemSlot>
        </div>
        <p className="caption" role="note">
          {ACT1_CAPTION}
        </p>
      </div>

      <div className="act-flow">
        <Dialogue key={stage} lines={STORY[stage]} />

        {/* One-line status: real progress while searching, then the result and the real-size note. */}
        {stage === "recovering" && <RecoveryProgress progress={progress} />}
        {recovered && wallet && (
          <ul className="statuslog mono" aria-label="attack log">
            <li>
              recovered the tiny 32-bit key {hex(recovered.privateKey)} in {num(Math.round(recovered.computeMs))} ms ·{" "}
              {recovered.privateKey === wallet.privateKey ? "matches the owner’s key" : "does not match"}
            </li>
            {log.length > 0 && (
              <li>
                ledger: {log.filter((r) => r.result.accepted).length} forged transfers accepted, tampered signature rejected
              </li>
            )}
            <li className="statuslog__note">at real 256-bit size, this search is out of reach for any classical computer</li>
          </ul>
        )}

        <div className="actions">
          {stage === "empty" && (
            <Button variant="primary" arrow onClick={createWallet}>
              create wallet
            </Button>
          )}
          {stage === "ready" && (
            <Button variant="attack" arrow onClick={recoverKey}>
              attack: recover the key
            </Button>
          )}
          {stage === "recovered" && (
            <Button variant="attack" arrow onClick={drain}>
              sign forged transfers
            </Button>
          )}
          {stage === "drained" && (
            <Button variant="primary" arrow onClick={onNext}>
              next: try it on qorechain
            </Button>
          )}
          {stage === "error" && (
            <Button variant="primary" onClick={createWallet}>
              make a new wallet
            </Button>
          )}
        </div>
        {stage === "error" && <p className="mono muted error-detail">error: {error}</p>}

        <button
          type="button"
          className="maths-toggle px"
          aria-expanded={showMaths}
          aria-controls="act1-maths"
          onClick={() => setShowMaths((v) => !v)}
        >
          {showMaths ? "hide the maths" : "show the maths"}
        </button>
      </div>

      <div id="act1-maths" className="maths" hidden={!showMaths}>
        <Panel title="the keys">
          {wallet ? (
            <dl className="kv">
              <dt>your address</dt>
              <dd className="mono">
                {wallet.address} <span className="muted">(public)</span>
              </dd>
              <dt>your private key</dt>
              <dd className="mono">{recovered ? `${hex(wallet.privateKey)} · tiny 32-bit key` : "hidden · only you have it (a tiny 32-bit key)"}</dd>
              {(stage === "recovering" || recovered) && (
                <>
                  <dt>{recovered ? "recovered key" : "keys ruled out"}</dt>
                  <dd>
                    {recovered ? (
                      <KeyDigits value={recovered.privateKey} found />
                    ) : (
                      <span className="ruled-out">
                        <span className="mono muted">below</span>
                        <KeyDigits value={progress?.phase === "giant" ? progress.searchedBelow : 0n} found={false} />
                      </span>
                    )}
                  </dd>
                </>
              )}
              {recovered && (
                <>
                  <dt>real compute</dt>
                  <dd className="mono">
                    {num(Math.round(recovered.computeMs))} ms · {num(recovered.babySteps)} baby + {num(recovered.giantSteps)} giant steps
                  </dd>
                </>
              )}
            </dl>
          ) : (
            <p className="muted panel-empty">No wallet yet. Create one to see its keys here.</p>
          )}
        </Panel>

        {log.length > 0 && (
          <Panel title="simulated ledger">
            <ol className="txlog">
              {log.map((row, i) => (
                <li key={i} className={row.result.accepted ? "txlog--accepted" : "txlog--rejected"}>
                  <span className="txlog__label">{row.label}</span>
                  <span className="txlog__amount">{row.amount} → attacker</span>
                  <span className={`txlog__result ${row.result.accepted ? "is-accepted" : "is-rejected"}`}>
                    {row.result.accepted ? `accepted · tx ${row.result.txId}` : `rejected · ${row.result.reason}`}
                  </span>
                </li>
              ))}
            </ol>
            {lastResult && (
              <EvidenceBox network="local simulation (in your browser)" simulated response={lastResult}>
                <p className="muted evidence-note">Exact response for the last transfer:</p>
              </EvidenceBox>
            )}
          </Panel>
        )}

        <Panel title="the tiny curve">
          <dl className="kv">
            <dt>curve</dt>
            <dd className="mono">y² = x³ − 3x + {C.b.toString()} over F_p</dd>
            <dt>p</dt>
            <dd className="mono">{C.p.toString()} (2³² − 5)</dd>
            <dt>G</dt>
            <dd className="mono">
              ({C.G.x.toString()}, {C.G.y.toString()})
            </dd>
            <dt>n</dt>
            <dd className="mono">{C.n.toString()} (prime, 32 bits)</dd>
            <dt>real wallets</dt>
            <dd className="mono">secp256k1: n ≈ 2²⁵⁶</dd>
          </dl>
          <div className="tech">
            <p>
              Signatures are standard ECDSA over SHA-256. The attack is baby-step giant-step: store j·G for j &lt; m = ⌈√n⌉
              (65,536 points), then step Q − i·(m·G) until it hits the table. That gives d = i·m + j in about 2√n group
              operations.
            </p>
            <p>
              On secp256k1 the same classical method would need about 2¹²⁸ steps, far beyond any classical computer.
              Shor&rsquo;s algorithm on a large, fault-tolerant quantum computer could solve it efficiently. That machine
              doesn&rsquo;t exist yet; the threat is that it might.
            </p>
          </div>
        </Panel>

        {stage === "drained" && (
          <Button variant="quiet" small onClick={createWallet}>
            run act 1 again
          </Button>
        )}
      </div>

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </main>
  );
}

function RecoveryProgress({ progress }: { progress: BsgsProgress | null }) {
  const m = progress && progress.phase !== "found" ? progress.total : 65536;
  let done = 0;
  let label = "starting…";
  if (progress?.phase === "baby") {
    done = progress.done;
    label = `step 1/2 · table of ${num(progress.total)} baby steps (j·G)`;
  } else if (progress?.phase === "giant") {
    done = progress.total + progress.done;
    label = "step 2/2 · giant steps: Q − i·(m·G) vs the table";
  }
  const searched = progress?.phase === "giant" ? progress.searchedBelow : 0n;
  return (
    <div className="recovery">
      <p className="mono muted recovery__label">{label}</p>
      <BlockProgress value={(done / (2 * m)) * 100} label="key recovery work done (worst case)" />
      <p className="mono recovery__stat">
        {((Number(searched) / Number(C.n)) * 100).toFixed(1)}% of all {num(C.n)} keys ruled out
      </p>
    </div>
  );
}
